-- ==============================================================================
-- Migração: Correção de Avisos do Security Advisor e Performance Advisor (AuraUP)
-- Data: 2026-12-19
-- ------------------------------------------------------------------------------
-- SECURITY ADVISOR:
-- 1. Fixa search_path em public.handle_new_user() (elimina function_search_path_mutable)
-- 2. Remove políticas legadas permissivas em public.profiles ("Atualização de perfis",
--    "Inserção de perfis", "Leitura de perfis") e em public.feedback
--    ("Allow anonymous read on feedback") (elimina rls_policy_always_true)
--
-- PERFORMANCE ADVISOR:
-- 3. Substitui auth.uid() por (select auth.uid()) em todas as políticas RLS
--    para avaliação única por query via InitPlan (elimina auth_rls_initplan)
-- 4. Separa políticas de gestão de admin (FOR ALL -> INSERT/UPDATE/DELETE) em
--    levels, official_decks e words_of_the_day, evitando sobreposição com SELECT
--    (elimina multiple_permissive_policies)
--
-- NOTA: As 3 RPCs admin_* (admin_create_student, admin_delete_user,
-- admin_update_user_password) permanecem SECURITY DEFINER propositalmente pois
-- operam em auth.users/auth.identities e validam public.is_admin() internamente.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. SECURITY: Fixar search_path de handle_new_user (trigger de auth.users)
-- ------------------------------------------------------------------------------
ALTER FUNCTION public.handle_new_user()
  SET search_path = public, extensions, auth;

REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------------------------
-- 2. PROFILES: Remover políticas legadas permissivas e otimizar InitPlan
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Atualização de perfis" ON public.profiles;
DROP POLICY IF EXISTS "Inserção de perfis" ON public.profiles;
DROP POLICY IF EXISTS "Leitura de perfis" ON public.profiles;

DROP POLICY IF EXISTS "Perfis visíveis para autenticados" ON public.profiles;
CREATE POLICY "Perfis visíveis para autenticados"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Usuário edita seu próprio perfil ou admin edita qualquer um" ON public.profiles;
CREATE POLICY "Usuário edita seu próprio perfil ou admin edita qualquer um"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) = id OR (select public.is_admin()))
  WITH CHECK ((select auth.uid()) = id OR (select public.is_admin()));

DROP POLICY IF EXISTS "Permitir inserção de perfil" ON public.profiles;
CREATE POLICY "Permitir inserção de perfil"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK ((select auth.uid()) = id OR (select public.is_admin()));

-- ------------------------------------------------------------------------------
-- 3. DECKS, CARDS, REVIEWS, ACTIVITY: Otimizar auth.uid() com (select auth.uid())
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Usuário gerencia seus próprios decks" ON public.decks;
CREATE POLICY "Usuário gerencia seus próprios decks"
  ON public.decks FOR ALL
  TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));

DROP POLICY IF EXISTS "Usuário gerencia cartões de seus decks" ON public.cards;
CREATE POLICY "Usuário gerencia cartões de seus decks"
  ON public.cards FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.decks
      WHERE decks.id = cards.deck_id AND decks.user_id = (select auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.decks
      WHERE decks.id = cards.deck_id AND decks.user_id = (select auth.uid())
    )
  );

DROP POLICY IF EXISTS "Usuário gerencia apenas suas próprias revisões" ON public.reviews;
CREATE POLICY "Usuário gerencia apenas suas próprias revisões"
  ON public.reviews FOR ALL
  TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));

DROP POLICY IF EXISTS "Usuário gerencia sua própria atividade" ON public.activity;
CREATE POLICY "Usuário gerencia sua própria atividade"
  ON public.activity FOR ALL
  TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));

-- ------------------------------------------------------------------------------
-- 4. FEEDBACK: Remover política legada "Allow anonymous read on feedback" e otimizar
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Allow anonymous read on feedback" ON public.feedback;
DROP POLICY IF EXISTS "Allow anonymous select on feedback" ON public.feedback;
DROP POLICY IF EXISTS "Allow anonymous insert on feedback" ON public.feedback;
DROP POLICY IF EXISTS "Allow anonymous update on feedback" ON public.feedback;
DROP POLICY IF EXISTS "Allow anonymous delete on feedback" ON public.feedback;

DROP POLICY IF EXISTS "Usuarios autenticados enviam seu proprio feedback" ON public.feedback;
CREATE POLICY "Usuarios autenticados enviam seu proprio feedback"
  ON public.feedback FOR INSERT
  TO authenticated
  WITH CHECK (
    (select auth.uid()) IS NOT NULL
    AND (user_id IS NULL OR user_id::text = (select auth.uid())::text)
  );

DROP POLICY IF EXISTS "Leitura de feedbacks pelo autor ou admin" ON public.feedback;
CREATE POLICY "Leitura de feedbacks pelo autor ou admin"
  ON public.feedback FOR SELECT
  TO authenticated
  USING (
    user_id IS NULL
    OR user_id::text = (select auth.uid())::text
    OR (select public.is_admin())
  );

DROP POLICY IF EXISTS "Apenas admins atualizam feedbacks" ON public.feedback;
CREATE POLICY "Apenas admins atualizam feedbacks"
  ON public.feedback FOR UPDATE
  TO authenticated
  USING ((select public.is_admin()))
  WITH CHECK ((select public.is_admin()));

DROP POLICY IF EXISTS "Apenas admins excluem feedbacks" ON public.feedback;
CREATE POLICY "Apenas admins excluem feedbacks"
  ON public.feedback FOR DELETE
  TO authenticated
  USING ((select public.is_admin()));

-- ------------------------------------------------------------------------------
-- 5. LEVELS: Separar política de admin (INSERT/UPDATE/DELETE) para não duplicar SELECT
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Gestão de turmas apenas por admins" ON public.levels;
DROP POLICY IF EXISTS "Leitura de turmas por usuários autenticados" ON public.levels;
DROP POLICY IF EXISTS "Admin insere turmas" ON public.levels;
DROP POLICY IF EXISTS "Admin atualiza turmas" ON public.levels;
DROP POLICY IF EXISTS "Admin exclui turmas" ON public.levels;

CREATE POLICY "Leitura de turmas por usuários autenticados"
  ON public.levels FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Admin insere turmas"
  ON public.levels FOR INSERT
  TO authenticated
  WITH CHECK ((select public.is_admin()));

CREATE POLICY "Admin atualiza turmas"
  ON public.levels FOR UPDATE
  TO authenticated
  USING ((select public.is_admin()))
  WITH CHECK ((select public.is_admin()));

CREATE POLICY "Admin exclui turmas"
  ON public.levels FOR DELETE
  TO authenticated
  USING ((select public.is_admin()));

-- ------------------------------------------------------------------------------
-- 6. OFFICIAL_DECKS: Separar política de admin para não duplicar SELECT
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Gestão de decks oficiais restrita a admin" ON public.official_decks;
DROP POLICY IF EXISTS "Leitura de decks oficiais" ON public.official_decks;
DROP POLICY IF EXISTS "Admin insere decks oficiais" ON public.official_decks;
DROP POLICY IF EXISTS "Admin atualiza decks oficiais" ON public.official_decks;
DROP POLICY IF EXISTS "Admin exclui decks oficiais" ON public.official_decks;

CREATE POLICY "Leitura de decks oficiais"
  ON public.official_decks FOR SELECT
  TO authenticated
  USING (is_published = TRUE OR (select public.is_admin()));

CREATE POLICY "Admin insere decks oficiais"
  ON public.official_decks FOR INSERT
  TO authenticated
  WITH CHECK ((select public.is_admin()));

CREATE POLICY "Admin atualiza decks oficiais"
  ON public.official_decks FOR UPDATE
  TO authenticated
  USING ((select public.is_admin()))
  WITH CHECK ((select public.is_admin()));

CREATE POLICY "Admin exclui decks oficiais"
  ON public.official_decks FOR DELETE
  TO authenticated
  USING ((select public.is_admin()));

-- ------------------------------------------------------------------------------
-- 7. WORDS_OF_THE_DAY: Separar política de admin para não duplicar SELECT
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Gestão de palavras do dia restrita a admin" ON public.words_of_the_day;
DROP POLICY IF EXISTS "Leitura pública de palavras do dia" ON public.words_of_the_day;
DROP POLICY IF EXISTS "Admin insere palavras do dia" ON public.words_of_the_day;
DROP POLICY IF EXISTS "Admin atualiza palavras do dia" ON public.words_of_the_day;
DROP POLICY IF EXISTS "Admin exclui palavras do dia" ON public.words_of_the_day;

CREATE POLICY "Leitura pública de palavras do dia"
  ON public.words_of_the_day FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Admin insere palavras do dia"
  ON public.words_of_the_day FOR INSERT
  TO authenticated
  WITH CHECK ((select public.is_admin()));

CREATE POLICY "Admin atualiza palavras do dia"
  ON public.words_of_the_day FOR UPDATE
  TO authenticated
  USING ((select public.is_admin()))
  WITH CHECK ((select public.is_admin()));

CREATE POLICY "Admin exclui palavras do dia"
  ON public.words_of_the_day FOR DELETE
  TO authenticated
  USING ((select public.is_admin()));
