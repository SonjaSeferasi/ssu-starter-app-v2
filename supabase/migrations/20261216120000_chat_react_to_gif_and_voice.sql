-- SRS-210.1 (SRS-216.6): a GIF and a voice message can be reacted to, changed and un-reacted, exactly as a
-- text, emoji or photo message can.
--
-- SRS-210.1 lets a participant pick "an existing message" and puts no condition on its kind. The two write
-- paths were written on 26 October against the two kinds that existed then, and 20261117040000 widened them
-- to photos when photos turned out to be an existing message too. The same thing has happened twice more
-- since and was not noticed: voice arrived under SRS-215.10 on 9 December and the two GIF kinds under
-- SRS-201.11 / SRS-201.14 in November, and neither revisited this filter. So reacting to any of them
-- answered SCR04 "This message is no longer available." about a message sitting in plain view.
--
-- The list here is the one the conversation itself shows -- socialu_conversation_messages has filtered
-- 'text', 'emoji', 'photo', 'voice', 'gif_upload', 'gif_library' since 20261211160000. Tying the two
-- together is the point: anything the student can see is something the student can react to, and no
-- future kind can be shown without this filter being looked at. 'request' stays out of both, as always
-- (UR-200: message requests are out of scope, and an accepted-request row is not something a student said).
--
-- The tombstone rule in socialu_react_to_message needs no change: socialu_delete_voice writes to
-- socialu.deleted_messages exactly as socialu_delete_photo does, so a removed recording is already
-- excluded by the clause that was written for removed photos. socialu_remove_reaction keeps its lack of a
-- tombstone rule for the same reason as before -- someone who reacted before the sender removed the file
-- must still be able to take that reaction back.
--
-- Patched through pg_get_functiondef and replace rather than restated, following 20261211160000: writing
-- the bodies out here would freeze today's version of the participant check and the private-conversation
-- rule into this file.
--
-- Apply once after 20261212020000_chat_background_uploads.sql. Safe to re-run.

BEGIN;

DO $patch$
DECLARE
  d TEXT;
  fn TEXT;
  before CONSTANT TEXT := 'm.kind IN (''text'', ''emoji'', ''photo'')';
  after  CONSTANT TEXT := 'm.kind IN (''text'', ''emoji'', ''photo'', ''voice'', ''gif_upload'', ''gif_library'')';
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'public.socialu_react_to_message(uuid,bigint,bigint,text)',
    'public.socialu_remove_reaction(uuid,bigint,bigint)'
  ] LOOP
    SELECT pg_get_functiondef(fn::regprocedure) INTO d;

    IF position(after IN d) > 0 THEN
      RAISE NOTICE 'SRS-216.6: % already accepts GIFs and voice messages; nothing to do.', fn;
    ELSIF position(before IN d) = 0 THEN
      RAISE EXCEPTION 'SRS-216.6: % no longer chooses the message with %. Apply 20261117040000 first, or update this migration.', fn, before;
    ELSE
      EXECUTE replace(d, before, after);
      RAISE NOTICE 'SRS-216.6: % now accepts a GIF and a voice message.', fn;
    END IF;
  END LOOP;
END;
$patch$;

COMMIT;
