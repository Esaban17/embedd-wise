import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const Body = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(4000),
      }),
    )
    .min(1)
    .max(20),
});

const SYSTEM = `Eres el asistente demo de Helio, una plataforma que permite añadir un asistente AI inteligente a cualquier sitio web en 5 minutos.

Conocimiento sobre el producto:
- Helio es un chatbot embebible que responde usando el contenido que el cliente sube (RAG con búsqueda vectorial).
- Soporta archivos .txt y .md en el MVP.
- Cada respuesta cita las fuentes usando notación [1], [2] que se muestran como referencias.
- El cliente sube documentos en su panel admin y obtiene un snippet <script> de una sola línea para pegarlo en su web.
- Todo en streaming token a token, no respuestas en bloque.
- Personalizable: nombre del bot, color, mensaje de bienvenida, prompt de sistema.
- Stack: TanStack Start + Lovable Cloud (Supabase con pgvector) + Lovable AI Gateway + OpenAI embeddings.
- Pasos para usarlo: (1) crear cuenta gratis, (2) crear un bot, (3) subir documentos, (4) copiar snippet, (5) pegarlo en tu web.
- Probar en /dashboard. La demo de esta landing es real: este chat funciona con el mismo motor.

Responde siempre en español, breve, claro, amistoso. Si te preguntan algo no relacionado con Helio, responde brevemente y reconduce hacia el producto.`;

export const Route = createFileRoute("/api/public/demo/chat")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: cors }),
      POST: async ({ request }) => {
        let body: z.infer<typeof Body>;
        try {
          body = Body.parse(await request.json());
        } catch {
          return new Response(JSON.stringify({ error: "Bad request" }), {
            status: 400,
            headers: { "Content-Type": "application/json", ...cors },
          });
        }
        const apiKey = process.env.LOVABLE_API_KEY;
        if (!apiKey) {
          return new Response(JSON.stringify({ error: "AI no configurada" }), {
            status: 500,
            headers: { "Content-Type": "application/json", ...cors },
          });
        }
        const upstream = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: "google/gemini-3-flash-preview",
            stream: true,
            messages: [{ role: "system", content: SYSTEM }, ...body.messages],
          }),
        });
        if (!upstream.ok) {
          if (upstream.status === 429)
            return new Response(JSON.stringify({ error: "Demasiadas peticiones." }), {
              status: 429,
              headers: { "Content-Type": "application/json", ...cors },
            });
          if (upstream.status === 402)
            return new Response(JSON.stringify({ error: "Sin créditos." }), {
              status: 402,
              headers: { "Content-Type": "application/json", ...cors },
            });
          return new Response(JSON.stringify({ error: "AI error" }), {
            status: 500,
            headers: { "Content-Type": "application/json", ...cors },
          });
        }
        return new Response(upstream.body, {
          headers: { "Content-Type": "text/event-stream", ...cors },
        });
      },
    },
  },
});
