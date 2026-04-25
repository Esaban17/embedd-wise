import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { chunkText, embedBatch } from "./rag.server";

const ingestSchema = z.object({
  botId: z.string().uuid(),
  filename: z.string().min(1).max(255),
  content: z.string().min(1).max(2_000_000), // ~2MB text cap
});

export const ingestDocument = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => ingestSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { userId } = context;

    // Verify bot ownership
    const { data: bot, error: botErr } = await supabaseAdmin
      .from("bots")
      .select("id, user_id")
      .eq("id", data.botId)
      .single();
    if (botErr || !bot || bot.user_id !== userId) {
      throw new Error("Bot no encontrado o no autorizado");
    }

    // Insert document row (status: processing)
    const { data: doc, error: docErr } = await supabaseAdmin
      .from("documents")
      .insert({
        bot_id: data.botId,
        user_id: userId,
        filename: data.filename,
        status: "processing",
        size_bytes: new TextEncoder().encode(data.content).length,
      })
      .select("id")
      .single();
    if (docErr || !doc) throw new Error("No se pudo crear el documento");

    // Process chunks + embeddings (do it inline for MVP simplicity)
    try {
      const pieces = chunkText(data.content);
      if (pieces.length === 0) throw new Error("Documento vacío");

      // Embed in batches of 64 to be safe
      const embeddings: number[][] = [];
      for (let i = 0; i < pieces.length; i += 64) {
        const batch = pieces.slice(i, i + 64);
        const embs = await embedBatch(batch);
        embeddings.push(...embs);
      }

      const rows = pieces.map((content, i) => ({
        document_id: doc.id,
        bot_id: data.botId,
        user_id: userId,
        content,
        embedding: embeddings[i] as unknown as string,
        metadata: { index: i },
      }));

      const { error: insErr } = await supabaseAdmin.from("chunks").insert(rows);
      if (insErr) throw insErr;

      await supabaseAdmin
        .from("documents")
        .update({ status: "ready", chunks_count: pieces.length })
        .eq("id", doc.id);

      return { ok: true, documentId: doc.id, chunks: pieces.length };
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Error desconocido";
      console.error("ingest error:", msg);
      await supabaseAdmin
        .from("documents")
        .update({ status: "error", error_message: msg.slice(0, 300) })
        .eq("id", doc.id);
      return { ok: false, error: msg };
    }
  });

const deleteSchema = z.object({ documentId: z.string().uuid() });

export const deleteDocument = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => deleteSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { userId } = context;
    const { error } = await supabaseAdmin
      .from("documents")
      .delete()
      .eq("id", data.documentId)
      .eq("user_id", userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
