-- RLS for the 11 tables Merieme (MS) personally created: post_mentions,
-- comment_mentions, whisper_confessions, whisper_comments,
-- whisper_participants, whisper_reactions, whisper_confession_reports,
-- whisper_comment_reports, whisper_comment_mentions,
-- whisper_comment_reactions, comment_reactions.
--
-- Design: ENABLE ROW LEVEL SECURITY with ZERO policies on every one of
-- these tables. This is deliberate, not an oversight -- read the next
-- three paragraphs before adding a policy to any of them.
--
-- 1. RLS controls which ROWS a query can see; it cannot hide COLUMNS. Every
--    one of these tables has at least one column that must never reach a
--    browser directly (author_id, reporter_id, or a mention's student_id
--    tied to an anonymous confession). The app's own SECURITY DEFINER RPCs
--    (socialu_whisper_list, socialu_whisper_create, socialu_whisper_react,
--    sync_post_mentions, etc.) already implement the real anonymity and
--    visibility rules correctly -- they resolve aliases, omit author_id,
--    and enforce same-school/blocking checks before building a response.
--    A table-level SELECT policy permissive enough to be useful (e.g. "any
--    same-school student may read whisper_confessions") would hand back
--    author_id in the same row, which is exactly what the anonymity design
--    exists to prevent. The only policy that cannot leak identity is no
--    policy at all.
-- 2. None of these tables are reachable from the Data API today regardless
--    of RLS: `socialu` is not in this project's exposed-schemas list
--    (supabase/config.toml), the schema itself has `REVOKE ALL ... FROM
--    PUBLIC` from its very first migration, and most of these 11 tables
--    already carry an explicit `REVOKE ALL ... FROM PUBLIC, anon,
--    authenticated` from the migration that created them. This migration
--    is defense-in-depth against a future misconfiguration (the schema
--    being exposed, or a grant being added) -- not a fix for a currently
--    exploitable hole.
-- 3. Enabling RLS with no policies changes nothing for the app itself.
--    Every one of these tables is written and read exclusively through
--    `SECURITY DEFINER` functions, which run as the function owner and are
--    exempt from RLS by default (no `FORCE ROW LEVEL SECURITY` is set
--    here). Existing functionality is unaffected; this has been verified
--    against the real schema in __tests__/security/merieme-tables-rls.test.ts.

ALTER TABLE socialu.post_mentions ENABLE ROW LEVEL SECURITY;
ALTER TABLE socialu.comment_mentions ENABLE ROW LEVEL SECURITY;
ALTER TABLE socialu.whisper_confessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE socialu.whisper_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE socialu.whisper_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE socialu.whisper_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE socialu.whisper_confession_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE socialu.whisper_comment_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE socialu.whisper_comment_mentions ENABLE ROW LEVEL SECURITY;
ALTER TABLE socialu.whisper_comment_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE socialu.comment_reactions ENABLE ROW LEVEL SECURITY;

-- Restate the revoke explicitly for every table, including the ones that
-- already had it from their own creation migration, and comment_reactions,
-- which never had an explicit one -- so this migration is a complete,
-- self-contained security statement for all 11 tables, not reliant on
-- cross-referencing older files.
REVOKE ALL ON socialu.post_mentions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON socialu.comment_mentions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON socialu.whisper_confessions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON socialu.whisper_comments FROM PUBLIC, anon, authenticated;
REVOKE ALL ON socialu.whisper_participants FROM PUBLIC, anon, authenticated;
REVOKE ALL ON socialu.whisper_reactions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON socialu.whisper_confession_reports FROM PUBLIC, anon, authenticated;
REVOKE ALL ON socialu.whisper_comment_reports FROM PUBLIC, anon, authenticated;
REVOKE ALL ON socialu.whisper_comment_mentions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON socialu.whisper_comment_reactions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON socialu.comment_reactions FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
