-- Fila de aprovação de Reels e posts para Instagram no /admin/automation
CREATE TABLE IF NOT EXISTS public.social_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL DEFAULT 'reel',
  title text NOT NULL,
  caption text NOT NULL DEFAULT '',
  media_url text NOT NULL,
  media_type text NOT NULL DEFAULT 'video',
  source_url text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'published', 'rejected')),
  ig_media_id text,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  published_at timestamptz
);

ALTER TABLE public.social_queue ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage social_queue" ON public.social_queue;
CREATE POLICY "Admins manage social_queue"
  ON public.social_queue
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);
