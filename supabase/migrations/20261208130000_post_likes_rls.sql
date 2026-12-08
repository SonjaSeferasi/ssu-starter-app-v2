-- Enable Row Level Security on socialu.post_likes (Sprint 6, issue #1380).
-- A logged-in user may only read, create and delete their OWN like rows.
--
-- post_likes was created by a teammate in the initial schema, not by MS --
-- this migration secures it as the assigned Sprint 6 table regardless.
-- Verified against the real schema and migrations in
-- __tests__/database/post-likes-rls.test.ts (genuine before/after attack
-- tests, same 5-attack pattern as the course's RLS starter, adapted for
-- post_likes' student_id ownership model).

-- Identity resolution: post_likes.student_id does not equal auth.uid()
-- directly (unlike the course's myapp_profile.id). This helper resolves
-- auth.uid() to the caller's own student_id via socialu.students, as a
-- SECURITY DEFINER function so policies don't need a broad grant on
-- socialu.students itself.
CREATE OR REPLACE FUNCTION public.current_student_id()
RETURNS BIGINT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT student_id FROM socialu.students WHERE auth_user_id = auth.uid()
$$;
REVOKE ALL ON FUNCTION public.current_student_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_student_id() TO authenticated;

-- 1. Turn RLS on. From this moment, every row is hidden from anon and
--    authenticated until a policy allows access.
ALTER TABLE socialu.post_likes ENABLE ROW LEVEL SECURITY;

-- (Re-run safety: remove old versions of these policies if they exist.)
DROP POLICY IF EXISTS "Users can read their own likes"   ON socialu.post_likes;
DROP POLICY IF EXISTS "Users can create their own likes" ON socialu.post_likes;
DROP POLICY IF EXISTS "Users can delete their own likes" ON socialu.post_likes;

-- 2. READ: a logged-in user can see only like rows that are their own.
CREATE POLICY "Users can read their own likes"
  ON socialu.post_likes
  FOR SELECT
  TO authenticated
  USING ( student_id = public.current_student_id() );

-- 3. CREATE: a logged-in user can insert a like only with their own student_id.
CREATE POLICY "Users can create their own likes"
  ON socialu.post_likes
  FOR INSERT
  TO authenticated
  WITH CHECK ( student_id = public.current_student_id() );

-- 4. UPDATE: intentionally NO policy -- likes are never edited in this app,
--    only created or removed, so UPDATE stays denied for everyone.

-- 5. DELETE: a logged-in user can remove only their own like (the real
--    "unlike" feature, SRS-309).
CREATE POLICY "Users can delete their own likes"
  ON socialu.post_likes
  FOR DELETE
  TO authenticated
  USING ( student_id = public.current_student_id() );

-- 6. anon (not logged in): intentionally NO policy, so they see nothing.

-- Defense in depth: even a mistakenly broad future policy can't expose this
-- table to visitors who aren't logged in.
REVOKE ALL ON socialu.post_likes FROM anon;

NOTIFY pgrst, 'reload schema';
