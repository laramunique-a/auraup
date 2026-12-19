-- ==============================================================================
-- Migração: Adicionar dias da semana e horário às turmas (public.levels)
-- Data: 2026-12-19
-- ==============================================================================

ALTER TABLE public.levels
  ADD COLUMN IF NOT EXISTS schedule_days TEXT[] DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS schedule_time TEXT;
