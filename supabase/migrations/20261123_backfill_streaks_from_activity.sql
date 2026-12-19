-- ==============================================================================
-- Backfill de ofensiva (streak) em public.profiles a partir de public.activity
-- ==============================================================================
-- Recalcula os dias consecutivos de estudo de cada aluno até hoje/ontem
-- (horário America/Sao_Paulo) e atualiza profiles.streak sem reduzir valores
-- maiores já existentes.

WITH user_dates AS (
  SELECT DISTINCT
    user_id,
    date::date AS active_date
  FROM public.activity
  WHERE COALESCE(count, 1) > 0
    AND date ~ '^\d{4}-\d{2}-\d{2}$'
    AND date::date <= (NOW() AT TIME ZONE 'America/Sao_Paulo')::date
),
latest_activity AS (
  SELECT
    user_id,
    MAX(active_date) AS last_date
  FROM user_dates
  GROUP BY user_id
),
active_streaks AS (
  SELECT
    ud.user_id,
    ud.active_date,
    la.last_date,
    (la.last_date - ud.active_date) AS days_diff,
    ROW_NUMBER() OVER (PARTITION BY ud.user_id ORDER BY ud.active_date DESC) - 1 AS rn
  FROM user_dates ud
  JOIN latest_activity la ON la.user_id = ud.user_id
  WHERE la.last_date >= (NOW() AT TIME ZONE 'America/Sao_Paulo')::date - INTERVAL '1 day'
),
computed AS (
  SELECT
    user_id,
    COUNT(*)::integer AS current_streak
  FROM active_streaks
  WHERE days_diff = rn
  GROUP BY user_id
)
UPDATE public.profiles p
SET streak = GREATEST(COALESCE(p.streak, 0), c.current_streak)
FROM computed c
WHERE p.id = c.user_id;
