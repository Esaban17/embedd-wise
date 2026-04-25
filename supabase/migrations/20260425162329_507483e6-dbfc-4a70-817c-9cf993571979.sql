
-- Enable pgvector
CREATE EXTENSION IF NOT EXISTS vector;

-- Helper: timestamp updater
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

-- BOTS
CREATE TABLE public.bots (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  system_prompt TEXT NOT NULL DEFAULT 'Eres un asistente útil. Responde en español, de forma clara y concisa, basándote ÚNICAMENTE en el contexto proporcionado. Si la respuesta no está en el contexto, di amablemente que no tienes esa información. Cuando uses información del contexto, cita la fuente con notación [1], [2], etc., correspondiente al orden en que aparecen los fragmentos.',
  primary_color TEXT NOT NULL DEFAULT '#7C3AED',
  welcome_message TEXT NOT NULL DEFAULT '¡Hola! ¿En qué puedo ayudarte hoy?',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_bots_user ON public.bots(user_id);

ALTER TABLE public.bots ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owner can view own bots" ON public.bots FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Owner can insert own bots" ON public.bots FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Owner can update own bots" ON public.bots FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Owner can delete own bots" ON public.bots FOR DELETE USING (auth.uid() = user_id);
-- Public read of bot public config (for embed widget); note: API only exposes safe fields
CREATE POLICY "Public can read bot public config" ON public.bots FOR SELECT USING (true);

CREATE TRIGGER bots_updated_at BEFORE UPDATE ON public.bots
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- DOCUMENTS
CREATE TABLE public.documents (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  bot_id UUID NOT NULL REFERENCES public.bots(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'processing' CHECK (status IN ('processing', 'ready', 'error')),
  error_message TEXT,
  chunks_count INT NOT NULL DEFAULT 0,
  size_bytes INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_documents_bot ON public.documents(bot_id);
CREATE INDEX idx_documents_user ON public.documents(user_id);

ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owner can view own documents" ON public.documents FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Owner can insert own documents" ON public.documents FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Owner can delete own documents" ON public.documents FOR DELETE USING (auth.uid() = user_id);

-- CHUNKS
CREATE TABLE public.chunks (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  document_id UUID NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
  bot_id UUID NOT NULL REFERENCES public.bots(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  embedding vector(1536),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_chunks_bot ON public.chunks(bot_id);
CREATE INDEX idx_chunks_document ON public.chunks(document_id);
-- Vector similarity index (cosine)
CREATE INDEX idx_chunks_embedding ON public.chunks
  USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);

ALTER TABLE public.chunks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owner can view own chunks" ON public.chunks FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Owner can delete own chunks" ON public.chunks FOR DELETE USING (auth.uid() = user_id);
-- Inserts only via server (service role)

-- CONVERSATIONS
CREATE TABLE public.conversations (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  bot_id UUID NOT NULL REFERENCES public.bots(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  source TEXT NOT NULL DEFAULT 'playground' CHECK (source IN ('playground', 'embed')),
  messages JSONB NOT NULL DEFAULT '[]'::jsonb,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_conversations_bot ON public.conversations(bot_id);
CREATE INDEX idx_conversations_user ON public.conversations(user_id);
CREATE INDEX idx_conversations_started ON public.conversations(started_at DESC);

ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owner can view own conversations" ON public.conversations FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Owner can delete own conversations" ON public.conversations FOR DELETE USING (auth.uid() = user_id);
-- Inserts/updates only via server (service role)

CREATE TRIGGER conversations_updated_at BEFORE UPDATE ON public.conversations
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- RAG search function (security definer; called from server with service role)
CREATE OR REPLACE FUNCTION public.match_chunks(
  query_embedding vector(1536),
  p_bot_id UUID,
  match_count INT DEFAULT 3
)
RETURNS TABLE (
  id UUID,
  document_id UUID,
  content TEXT,
  metadata JSONB,
  similarity FLOAT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    c.id,
    c.document_id,
    c.content,
    c.metadata,
    1 - (c.embedding <=> query_embedding) AS similarity
  FROM public.chunks c
  WHERE c.bot_id = p_bot_id AND c.embedding IS NOT NULL
  ORDER BY c.embedding <=> query_embedding
  LIMIT match_count;
$$;
