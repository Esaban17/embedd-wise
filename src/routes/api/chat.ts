import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { retrieveContext, streamChatCompletion } from "@/server/rag.server";

const Body = z.object({
  botId: z.string().uuid(),
  conversationId: z.string().uuid().optional(),
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(8000),
      }),
    )
    .min(1)
    .max(40),
});

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Auth: read Bearer token, verify user
        const auth = request.headers.get("authorization") ?? "";
        const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
        if (!token) return new Response("Unauthorized", { status: 401 });

        const SUPABASE_URL = process.env.SUPABASE_URL!;
        const SUPABASE_PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY!;
        const userClient = createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
          global: { headers: { Authorization: `Bearer ${token}` } },
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const { data: claims, error: claimsErr } = await userClient.auth.getClaims(token);
        if (claimsErr || !claims?.claims?.sub) {
          return new Response("Unauthorized", { status: 401 });
        }
        const userId = claims.claims.sub as string;

        let body: z.infer<typeof Body>;
        try {
          body = Body.parse(await request.json());
        } catch (e) {
          return new Response(JSON.stringify({ error: "Bad request" }), {
            status: 400,
            headers: { "Content-Type": "application/json" },
          });
        }

        // Verify bot ownership
        const { data: bot } = await supabaseAdmin
          .from("bots")
          .select("id, user_id, system_prompt")
          .eq("id", body.botId)
          .single();
        if (!bot || bot.user_id !== userId) {
          return new Response("Forbidden", { status: 403 });
        }

        const lastUser = [...body.messages].reverse().find((m) => m.role === "user");
        if (!lastUser) return new Response("Missing user message", { status: 400 });

        const sources = await retrieveContext(body.botId, lastUser.content, 3);

        const upstream = await streamChatCompletion({
          systemPrompt: bot.system_prompt,
          messages: body.messages,
          context: sources,
        });
        if (!upstream.ok || !upstream.body) {
          return upstream;
        }

        // Tee stream: forward to client AND collect full text to persist conversation
        const [forwardStream, collectStream] = upstream.body.tee();

        // Persist conversation in background — fire-and-forget
        (async () => {
          let assistantText = "";
          const reader = collectStream.getReader();
          const dec = new TextDecoder();
          let buf = "";
          try {
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              buf += dec.decode(value, { stream: true });
              let nl: number;
              while ((nl = buf.indexOf("\n")) !== -1) {
                const line = buf.slice(0, nl).trim();
                buf = buf.slice(nl + 1);
                if (!line.startsWith("data: ")) continue;
                const j = line.slice(6).trim();
                if (j === "[DONE]") continue;
                try {
                  const parsed = JSON.parse(j);
                  const delta = parsed.choices?.[0]?.delta?.content;
                  if (delta) assistantText += delta;
                } catch { /* partial */ }
              }
            }
          } catch (e) {
            console.error("collect stream error:", e);
          }

          const sourceMeta = sources.map((s, i) => ({
            n: i + 1,
            documentId: s.document_id,
            filename: s.filename,
            similarity: Number(s.similarity?.toFixed(3) ?? 0),
            preview: s.content.slice(0, 240),
          }));

          const fullMessages = [
            ...body.messages,
            { role: "assistant" as const, content: assistantText, sources: sourceMeta },
          ];

          if (body.conversationId) {
            await supabaseAdmin
              .from("conversations")
              .update({ messages: fullMessages as any })
              .eq("id", body.conversationId)
              .eq("user_id", userId);
          } else {
            await supabaseAdmin.from("conversations").insert({
              bot_id: body.botId,
              user_id: userId,
              source: "playground",
              messages: fullMessages as any,
            });
          }
        })().catch((e) => console.error("persist error:", e));

        return new Response(forwardStream, {
          headers: { "Content-Type": "text/event-stream" },
        });
      },
    },
  },
});
