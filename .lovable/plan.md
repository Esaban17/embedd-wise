
# MVP — Asistente AI embebible para sitios web

> **Nota técnica:** El proyecto está sobre **TanStack Start + React 19 + Vite** (Cloudflare Workers), no Next.js. Construyo el equivalente exacto: file-based routing, server functions tipo RPC y server routes para APIs públicas. Stack final: TanStack Start, Tailwind v4, shadcn/ui, **Lovable Cloud** (Supabase gestionado con pgvector), **Lovable AI Gateway** para LLM (Gemini/GPT), **OpenAI text-embedding-3-small** para embeddings.

---

## 1. Landing page (`/`)

Reemplazo la placeholder por una landing en español, estética Linear/Vercel:

- **Hero**: título "Asistente AI para tu sitio web en 5 minutos", subtítulo, CTAs "Probar demo" (abre el chatbot demo flotante) y "Crear cuenta" (lleva a `/auth`).
- **Sección "Cómo funciona"** — 3 pasos con iconos: ① Sube tus documentos · ② Copia el snippet · ③ Listo, tu bot responde.
- **Sección "Features"**: streaming en tiempo real, citas a fuentes, personalización de marca, embed en una línea.
- **CTA final** + footer minimalista.
- **Chatbot demo flotante real** en esquina inferior derecha, pre-cargado con conocimiento sobre el propio producto (FAQ tipo "¿qué es?", "¿cuánto cuesta?", "¿cómo lo instalo?"). Usa el mismo widget que se embebe, apuntando a un bot demo público.

Diseño: fondo blanco/neutro, acento violeta `#7C3AED`, Inter, `rounded-lg`, sombras suaves. Modo oscuro automático según preferencia del sistema.

---

## 2. Auth (`/auth`)

- Login + registro con email/password (Lovable Cloud auth).
- Confirmación de email **desactivada** para que el flujo MVP sea instantáneo.
- Tras login → redirección a `/dashboard`.

---

## 3. Dashboard admin (`/dashboard/*`) — protegido

Layout con sidebar izquierdo (logo, selector de bot activo, nav) y header con avatar/logout.

### `/dashboard` — selector de bots
Lista de bots del usuario en cards, botón "Crear nuevo bot" (modal: nombre + mensaje de bienvenida).

### `/dashboard/$botId/knowledge` — Knowledge base
- Drag-and-drop / botón "Subir archivo" (`.txt`, `.md`).
- Tabla con columnas: **nombre**, **estado** (badge: `procesando` amarillo / `listo` verde / `error` rojo), **chunks**, **tamaño**, **fecha**, **eliminar**.
- Polling cada 2s sobre documentos en estado `procesando` para refrescar UI.
- Al subir: se chunkea en cliente o server (~500 tokens, overlap 50), se llama a server function que genera embeddings con OpenAI y guarda en `chunks` con `embedding vector(1536)`.

### `/dashboard/$botId/playground`
Chat de prueba: dos columnas — izquierda historial visual del chat con burbujas + streaming token a token, derecha panel "Fuentes consultadas" mostrando los chunks recuperados con su score y documento de origen. Las respuestas incluyen footnotes `[1] [2]` clickables que destacan el chunk correspondiente.

### `/dashboard/$botId/settings`
Form con: nombre del bot, color primario (color picker), mensaje de bienvenida, system prompt (textarea grande con placeholder de ejemplo). Botón "Guardar". Vista previa en vivo del widget al lado.

### `/dashboard/$botId/embed`
- Snippet `<script>` listo para copiar:
  ```html
  <script src="https://tu-dominio/widget.js" data-bot-id="abc123" async></script>
  ```
- Botón "Copiar". Instrucciones cortas. Vista previa del widget tal como se verá.

### `/dashboard/$botId/conversations`
- Tabla: timestamp, primer mensaje del usuario (truncado), nº de turnos, origen (playground / embed).
- Click en fila → drawer lateral con la conversación completa, incluidas las fuentes citadas en cada respuesta.

---

## 4. Widget embebible

### Ruta pública `/embed/$botId` (iframe)
Pantalla que renderiza solo el chat (sin sidebar/header de la app):
- Burbuja flotante 56×56 esquina inferior derecha con el color primario del bot.
- Click → ventana 380×600px con animación suave: header (avatar + nombre del bot + botón cerrar), área de mensajes con burbujas estilo iMessage (usuario violeta a la derecha, bot gris a la izquierda), input + botón enviar.
- Streaming token a token.
- Mensaje de bienvenida al abrir.
- Footnotes `[1] [2]` en respuestas, expandibles a "Fuentes" al pie del mensaje.

### Loader script público `/widget.js` (server route)
Devuelve un JS que:
1. Lee `data-bot-id` del `<script>` que lo cargó.
2. Inyecta un `<iframe>` posicionado fixed bottom-right, sin bordes, con `src="https://tu-dominio/embed/{botId}"`.
3. El iframe gestiona internamente abrir/cerrar y postMessage para ajustar tamaño.

Esto permite el embed real en cualquier HTML con una sola línea.

---

## 5. APIs (server routes y server functions)

- **Server function `chatWithBot`** — recibe `{ botId, conversationId?, messages }`, hace búsqueda vectorial top-3 en `chunks` (cosine similarity con pgvector), arma contexto, llama a Lovable AI Gateway con streaming SSE, va guardando la conversación, devuelve stream al cliente. Inyecta marcadores `[1] [2]` en el system prompt para que el modelo los use al citar.
- **Server function `ingestDocument`** — recibe archivo, lo chunkea, llama a OpenAI embeddings en lote, inserta en `documents` + `chunks`, actualiza estado.
- **Server route público `/api/public/widget/$botId/config`** — devuelve `{ name, primaryColor, welcomeMessage }` (sin secretos, sin auth).
- **Server route público `/api/public/widget/$botId/chat`** — endpoint del widget embebido, mismo flujo que `chatWithBot` pero sin auth de usuario admin (el bot es público por diseño una vez embebido). Rate-limit básico por IP.
- **Server route `/widget.js`** — sirve el JS loader.

---

## 6. Modelo de datos (Lovable Cloud / Postgres + pgvector)

- `bots` — `id`, `user_id` (FK auth.users), `name`, `system_prompt`, `primary_color`, `welcome_message`, `created_at`.
- `documents` — `id`, `bot_id`, `filename`, `status` (`processing|ready|error`), `chunks_count`, `size_bytes`, `created_at`.
- `chunks` — `id`, `document_id`, `bot_id` (denormalizado para queries rápidos), `content`, `embedding vector(1536)`, `metadata jsonb` (índice del chunk, página). Índice IVFFlat para cosine similarity.
- `conversations` — `id`, `bot_id`, `source` (`playground|embed`), `started_at`, `messages jsonb` (array de `{role, content, sources?}`).
- **RLS** estricto: solo el `user_id` dueño accede a sus bots/docs/chunks/conversaciones desde el dashboard. Las rutas públicas usan service role acotado por `bot_id`.

Secret necesario: **`OPENAI_API_KEY`** (te lo pediré al implementar para los embeddings). `LOVABLE_API_KEY` ya está aprovisionado.

---

## 7. Criterios de aceptación

1. ✅ Registro → crear bot → subir `.md`/`.txt` → estado pasa a `listo`.
2. ✅ Playground responde citando el contenido del archivo con `[1] [2]` y panel de fuentes.
3. ✅ Snippet `<script>` pegado en cualquier HTML hace aparecer el widget funcional.
4. ✅ Streaming token a token visible (no bloque final).
5. ✅ Historial de conversaciones (playground + embed) consultable con detalle.

---

## Fuera de scope (explícito)

- Pagos / planes / multi-tenancy avanzado.
- Soporte de PDF y URLs (acordamos solo `.txt`/`.md` para el MVP).
- Multi-idioma del UI (español únicamente).
- Analytics avanzados, A/B testing del bot.

Tras tu aprobación implemento todo end-to-end y te pido el `OPENAI_API_KEY` cuando llegue el paso de embeddings.
