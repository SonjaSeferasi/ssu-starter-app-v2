-- SRS-215.1 (#1548, UR-215): a conversation may carry a voice recording, stored under a rule of its own.
--
-- The decision this card exists to make, and why it went this way.
--
-- A voice recording could have had its own storage bucket and its own table, the way
-- 20261116053034_dormspace_personal_music.sql does, touching nothing shared. That looked safer and is not.
-- socialu.media_assets carries
--     FOREIGN KEY (upload_context, mime_type) REFERENCES upload_policies(upload_context, mime_type)
-- so anything NOT in upload_policies cannot be recorded as a media asset at all -- and then a voice note
-- would need its own ownership check beside require_media, its own signed-link path beside lib/media.ts,
-- and its own deletion beside the photo one. SRS-215.4 and SRS-215.18 both say to reuse those rather than
-- build a second set, and a second set of access rules is exactly how one of them ends up wrong.
--
-- DormSpace music went its own way because it is a room's property with its own schema. A voice note is a
-- message attachment, which is what media_assets is for.
--
-- So this widens two CHECK constraints instead. Both are ADDITIVE: every row that satisfied the old
-- predicate satisfies the new one, so no existing data in any of the six contexts can be invalidated, and
-- nothing that was refused before is accepted now except audio under chat_voice.
--
-- The constraint names are discovered rather than assumed. Postgres names them automatically, and a
-- migration that guesses `upload_policies_mime_type_check` and guesses wrong fails on the hosted project
-- after it has already dropped something else.
--
-- Re-runnable: the widening is skipped where it has already happened, and the rows upsert.
-- Apply once. No function, route or client change belongs in this card.

BEGIN;

DO $widen$
DECLARE c RECORD; widened INTEGER := 0;
BEGIN
  FOR c IN
    SELECT con.conname, pg_catalog.pg_get_constraintdef(con.oid) AS def
      FROM pg_catalog.pg_constraint con
      JOIN pg_catalog.pg_class rel ON rel.oid = con.conrelid
      JOIN pg_catalog.pg_namespace ns ON ns.oid = rel.relnamespace
     WHERE ns.nspname = 'socialu' AND rel.relname = 'upload_policies' AND con.contype = 'c'
  LOOP
    -- The list of contexts: add chat_voice, keep every existing one.
    IF c.def LIKE '%upload_context%' AND c.def NOT LIKE '%chat_voice%' THEN
      -- Only replace a constraint that is the one this migration was written against. If someone has
      -- changed it since, dropping it would silently discard their rule; stop and let a person look.
      IF NOT (c.def LIKE '%profile%' AND c.def LIKE '%avatar_face%' AND c.def LIKE '%post_photo%'
              AND c.def LIKE '%chat_photo%' AND c.def LIKE '%chat_gif%' AND c.def LIKE '%snipe%') THEN
        RAISE EXCEPTION 'SRS-215.1: upload_context check is not the expected one, refusing to replace it: %', c.def;
      END IF;
      EXECUTE pg_catalog.format('ALTER TABLE socialu.upload_policies DROP CONSTRAINT %I', c.conname);
      EXECUTE pg_catalog.format($add$ALTER TABLE socialu.upload_policies ADD CONSTRAINT %I
        CHECK (upload_context IN ('profile','avatar_face','post_photo','chat_photo','chat_gif','snipe','chat_voice'))$add$, c.conname);
      widened := widened + 1;
    -- The MIME rule: audio alongside image, not instead of it.
    ELSIF c.def LIKE '%mime_type%' AND c.def NOT LIKE '%audio/%' THEN
      IF c.def NOT LIKE '%image/%%' THEN
        RAISE EXCEPTION 'SRS-215.1: mime_type check is not the expected one, refusing to replace it: %', c.def;
      END IF;
      EXECUTE pg_catalog.format('ALTER TABLE socialu.upload_policies DROP CONSTRAINT %I', c.conname);
      EXECUTE pg_catalog.format($add$ALTER TABLE socialu.upload_policies ADD CONSTRAINT %I
        CHECK (mime_type LIKE 'image/%%' OR mime_type LIKE 'audio/%%')$add$, c.conname);
      widened := widened + 1;
    END IF;
  END LOOP;
  RAISE NOTICE 'SRS-215.1: widened % constraint(s) on socialu.upload_policies', widened;
END;
$widen$;

-- The formats MediaRecorder actually produces, and nothing else. Written when the formats were a clause
-- of their own; that clause was the former SRS-215.3 and is now part of SRS-215.1. Judging the uploaded
-- bytes against this list is server-side work and belongs with SRS-215.10's route.
-- 10 MB bounds abuse rather than describing a voice note: a minute of Opus is well under a megabyte.
-- SRS-215.2 limits the DURATION, which is the limit a student will actually meet.
INSERT INTO socialu.upload_policies(upload_context, mime_type, max_bytes) VALUES
  ('chat_voice','audio/webm',10000000),
  ('chat_voice','audio/mp4', 10000000),
  ('chat_voice','audio/ogg', 10000000)
ON CONFLICT (upload_context, mime_type) DO UPDATE SET max_bytes = EXCLUDED.max_bytes;

-- Refuse to finish in a state the next migration would build on wrongly.
DO $verify$
DECLARE n INTEGER;
BEGIN
  SELECT count(*) INTO n FROM socialu.upload_policies WHERE upload_context = 'chat_voice';
  IF n <> 3 THEN RAISE EXCEPTION 'SRS-215.1: expected 3 chat_voice policies, found %', n; END IF;
  -- Every pre-existing context must still be there: widening must not have dropped anything.
  SELECT count(DISTINCT upload_context) INTO n FROM socialu.upload_policies
   WHERE upload_context IN ('profile','avatar_face','chat_photo','chat_gif');
  IF n <> 4 THEN RAISE EXCEPTION 'SRS-215.1: an existing upload context went missing (% of 4)', n; END IF;
END;
$verify$;

NOTIFY pgrst, 'reload schema';
COMMIT;
