-- ==============================================================================
-- Migração: Adicionar coluna last_login_at em public.profiles + Backfill
-- Data: 2026-12-19
-- ------------------------------------------------------------------------------
-- 1. Adiciona last_login_at TIMESTAMPTZ em public.profiles
-- 2. Preenche o histórico dos alunos existentes a partir de auth.users.last_sign_in_at
--    e da data mais recente em public.activity
-- ==============================================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;

WITH latest_act AS (
  SELECT
    user_id,
    MAX(date::date)::timestamptz AS last_activity_at
  FROM public.activity
  WHERE date ~ '^\d{4}-\d{2}-\d{2}$'
  GROUP BY user_id
)
UPDATE public.profiles p
SET last_login_at = COALESCE(
  GREATEST(u.last_sign_in_at, la.last_activity_at),
  u.last_sign_in_at,
  la.last_activity_at
)
FROM auth.users u
LEFT JOIN latest_act la ON la.user_id = u.id
WHERE p.id = u.id
  AND p.last_login_at IS NULL
  AND (u.last_sign_in_at IS NOT NULL OR la.last_activity_at IS NOT NULL);
