import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { retrieveContext, streamChatCompletion } from "@/server/rag.server";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const Body = z.object({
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

export const Route = createFileRoute("/api/public/widget/$botId/chat")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: cors }),
      POST: async ({ params, request }) => {
        let body: z.infer<typeof Body>;
        try {
          body = Body.parse(await request.json());
        } catch {
          return new Response(JSON.stringify({ error: "Bad request" }), {
            status: 400,
            headers: { "Content-Type": "application/json", ...cors },
          });
        }

        const { data: bot } = await supabaseAdmin
          .from("bots")
          .select("id, user_id, system_prompt")
          .eq("id", params.botId)
          .maybeSingle();
        if (!bot) {
          return new Response("Not found", { status: 404, headers: cors });
        }

        const lastUser = [...body.messages].reverse().find((m) => m.role === "user");
        if (!lastUser) return new Response("Missing user message", { status: 400, headers: cors });

        const sources = await retrieveContext(params.botId, lastUser.content, 3);

        const upstream = await streamChatCompletion({
          systemPrompt: bot.system_prompt,
          messages: body.messages,
          context: sources,
        });
        if (!upstream.ok || !upstream.body) {
          // Add CORS to error response
          const text = await upstream.text();
          return new Response(text, { status: upstream.status, headers: { ...cors, "Content-Type": "application/json" } });
        }

        const [forward, collect] = upstream.body.tee();

        (async () => {
          let assistantText = "";
          const reader = collect.getReader();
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
                  const p = JSON.parse(j);
                  const d = p.choices?.[0]?.delta?.content;
                  if (d) assistantText += d;
                } catch {}
              }
            }
          } catch (e) {
            console.error("collect err", e);
          }
          const sourceMeta = sources.map((s, i) => ({
            n: i + 1,
            documentId: s.document_id,
            filename: s.filename,
            similarity: Number(s.similarity?.toFixed(3) ?? 0),
            preview: s.content.slice(0, 240),
          }));
          const full = [
            ...body.messages,
            { role: "assistant" as const, content: assistantText, sources: sourceMeta },
          ];
          if (body.conversationId) {
            await supabaseAdmin
              .from("conversations")
              .update({ messages: full as any })
              .eq("id", body.conversationId);
          } else {
            await supabaseAdmin.from("conversations").insert({
              bot_id: params.botId,
              user_id: bot.user_id,
              source: "embed",
              messages: full as any,
            });
          }
        })().catch((e) => console.error("persist", e));

        return new Response(forward, {
          headers: { "Content-Type": "text/event-stream", ...cors },
        });
      },
    },
  },
});
