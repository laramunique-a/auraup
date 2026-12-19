-- ==============================================================================
-- Migração: Índice em profiles(level_id) + Bucket 'card-images' no Storage
-- Data: 2026-12-19
-- ==============================================================================

-- 1. Índice na chave estrangeira public.profiles(level_id)
CREATE INDEX IF NOT EXISTS idx_profiles_level_id
  ON public.profiles (level_id);

-- 2. Bucket público 'card-images' no Supabase Storage (imagens WebP/JPG/PNG/GIF até 5MB)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'card-images',
  'card-images',
  true,
  5242880,
  ARRAY['image/webp', 'image/jpeg', 'image/png', 'image/gif']
)
ON CONFLICT (id) DO NOTHING;

-- 3. Políticas RLS para o bucket 'card-images'
DROP POLICY IF EXISTS "Leitura publica de imagens de cards" ON storage.objects;
CREATE POLICY "Leitura publica de imagens de cards"
  ON storage.objects FOR SELECT
  TO public
  USING (bucket_id = 'card-images');

DROP POLICY IF EXISTS "Upload de imagens de cards por autenticados" ON storage.objects;
CREATE POLICY "Upload de imagens de cards por autenticados"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'card-images');

DROP POLICY IF EXISTS "Atualizacao de imagens de cards por autenticados" ON storage.objects;
CREATE POLICY "Atualizacao de imagens de cards por autenticados"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (bucket_id = 'card-images')
  WITH CHECK (bucket_id = 'card-images');

DROP POLICY IF EXISTS "Exclusao de imagens de cards apenas por admin" ON storage.objects;
CREATE POLICY "Exclusao de imagens de cards apenas por admin"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'card-images' AND (select public.is_admin()));
