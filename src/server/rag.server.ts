// Server-only helpers for chunking, embeddings and chat retrieval.
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const OPENAI_EMBED_URL = "https://api.openai.com/v1/embeddings";
const OPENAI_MODEL = "text-embedding-3-small"; // 1536 dim

export function chunkText(text: string, target = 500, overlap = 50): string[] {
  // Approx 4 chars per token ⇒ target chars
  const targetChars = target * 4;
  const overlapChars = overlap * 4;
  const clean = text.replace(/\r\n/g, "\n").trim();
  if (!clean) return [];

  // Split on paragraph boundaries first so chunks stay semantically coherent.
  const paragraphs = clean.split(/\n{2,}/);
  const chunks: string[] = [];
  let buffer = "";

  for (const para of paragraphs) {
    if ((buffer + "\n\n" + para).length <= targetChars) {
      buffer = buffer ? buffer + "\n\n" + para : para;
      continue;
    }
    if (buffer) chunks.push(buffer);
    if (para.length <= targetChars) {
      buffer = para;
    } else {
      // Hard-split a long paragraph
      let i = 0;
      while (i < para.length) {
        chunks.push(para.slice(i, i + targetChars));
        i += targetChars - overlapChars;
      }
      buffer = "";
    }
  }
  if (buffer) chunks.push(buffer);

  // Apply soft overlap between adjacent chunks
  if (overlapChars > 0 && chunks.length > 1) {
    for (let i = 1; i < chunks.length; i++) {
      const prevTail = chunks[i - 1].slice(-overlapChars);
      chunks[i] = prevTail + " " + chunks[i];
    }
  }
  return chunks;
}

export async function embedBatch(inputs: string[]): Promise<number[][]> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("OPENAI_API_KEY no configurada");

  const res = await fetch(OPENAI_EMBED_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ model: OPENAI_MODEL, input: inputs }),
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`OpenAI embeddings ${res.status}: ${txt.slice(0, 200)}`);
  }
  const data: { data: { embedding: number[] }[] } = await res.json();
  return data.data.map((d) => d.embedding);
}

export interface RetrievedChunk {
  id: string;
  document_id: string;
  content: string;
  similarity: number;
  filename: string;
}

export async function retrieveContext(
  botId: string,
  query: string,
  topK = 3,
): Promise<RetrievedChunk[]> {
  const [embedding] = await embedBatch([query]);
  const { data, error } = await supabaseAdmin.rpc("match_chunks", {
    query_embedding: embedding as unknown as string,
    p_bot_id: botId,
    match_count: topK,
  });
  if (error) {
    console.error("match_chunks error:", error);
    return [];
  }
  if (!data || data.length === 0) return [];

  // Fetch filenames for sources
  const docIds = Array.from(new Set(data.map((d: any) => d.document_id)));
  const { data: docs } = await supabaseAdmin
    .from("documents")
    .select("id, filename")
    .in("id", docIds);
  const nameOf = new Map((docs ?? []).map((d) => [d.id, d.filename]));

  return data.map((d: any) => ({
    id: d.id,
    document_id: d.document_id,
    content: d.content,
    similarity: d.similarity,
    filename: nameOf.get(d.document_id) ?? "documento",
  }));
}

const LOVABLE_AI_URL = "https://ai.gateway.lovable.dev/v1/chat/completions";

export async function streamChatCompletion(opts: {
  systemPrompt: string;
  messages: { role: "user" | "assistant"; content: string }[];
  context: RetrievedChunk[];
}): Promise<Response> {
  const apiKey = process.env.LOVABLE_API_KEY;
  if (!apiKey) throw new Error("LOVABLE_API_KEY no configurada");

  const contextBlock =
    opts.context.length > 0
      ? "\n\nCONTEXTO RECUPERADO (usa esto para responder y cita con [N]):\n" +
        opts.context.map((c, i) => `[${i + 1}] (de ${c.filename})\n${c.content}`).join("\n\n---\n\n")
      : "\n\nNo hay contexto recuperado para esta consulta.";

  const system = opts.systemPrompt + contextBlock;

  const res = await fetch(LOVABLE_AI_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "google/gemini-3-flash-preview",
      stream: true,
      messages: [{ role: "system", content: system }, ...opts.messages],
    }),
  });

  if (!res.ok) {
    if (res.status === 429)
      return new Response(JSON.stringify({ error: "Demasiadas peticiones, espera un momento." }), {
        status: 429,
        headers: { "Content-Type": "application/json" },
      });
    if (res.status === 402)
      return new Response(
        JSON.stringify({ error: "Sin créditos en Lovable AI. Añade créditos en Workspace > Usage." }),
        { status: 402, headers: { "Content-Type": "application/json" } },
      );
    const txt = await res.text();
    console.error("AI gateway error:", res.status, txt);
    return new Response(JSON.stringify({ error: "Error al contactar el modelo" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
  return res;
}
