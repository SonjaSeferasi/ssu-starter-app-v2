-- SRS-215.12 (proposed UR-215, #1559) describe a voice message without revealing it.
-- "The system shall describe a voice message in the Messages list and in notifications without revealing
--  its contents."
--
-- Two surfaces, two functions, and the same omission in both: each picks the message to describe with a
-- list of kinds, and voice is not in either. So a conversation whose latest message is a recording reads
-- as though the last thing said was whatever came before it -- or "No messages yet" if nothing did -- and
-- the bell stays silent for a message that was sent to this student.
--
--   socialu_conversation_list        the Messages-list line, from the last readable message
--   socialu_message_notifications    the bell
--
-- Both filter `kind IN ('text', 'emoji', 'photo')`. Adding voice is the whole change.
--
-- WHAT IS NOT REVEALED. The clause's second half matters more than its first: the description must not be
-- a transcript. A recording is the one kind of message whose contents cannot be glanced at by accident --
-- you have to choose to play it -- and putting words in a preview would undo that for anyone standing
-- behind the recipient. So the database returns the kind and lib/chat-preview.ts says "Voice message".
-- Nothing here reads the audio, and nothing could: the bytes are in private storage behind a signed link
-- (SRS-215.4) and there is no transcription anywhere in this project.
--
-- The unread count above the preview does NOT filter kinds, so a voice message has always counted towards
-- it. That is why a conversation could show an unread badge and no preview to explain it.
--
-- NOT HERE, AND NOT NEW: uploaded and library GIFs are still missing from both lists. They were never
-- added when SRS-201.14 and SRS-201.11 landed -- 20261112120000 added photos only, which is why photos
-- work and GIFs do not. Fixing that belongs to UR-201, where someone can decide what a GIF preview should
-- say; doing it quietly here would hide a real gap inside a voice card.
--
-- Patched through pg_get_functiondef and replace rather than restated: socialu_conversation_list has been
-- redefined by seven migrations and socialu_message_notifications by two, and writing either body out
-- here would freeze today's version into this file.
--
-- Apply once after 20261210120000_chat_voice_duration.sql. Safe to re-run.

BEGIN;

-- 1. The Messages list.
DO $patch$
DECLARE
  d TEXT;
  before CONSTANT TEXT := 'msg.kind IN (''text'', ''emoji'', ''photo'')';
  after  CONSTANT TEXT := 'msg.kind IN (''text'', ''emoji'', ''photo'', ''voice'')';
BEGIN
  SELECT pg_get_functiondef('public.socialu_conversation_list(uuid)'::regprocedure) INTO d;

  IF position(after IN d) > 0 THEN
    RAISE NOTICE 'SRS-215.12: socialu_conversation_list already previews voice; nothing to do.';
  ELSIF position(before IN d) = 0 THEN
    RAISE EXCEPTION 'SRS-215.12: socialu_conversation_list no longer picks its last message with %. Update this migration.', before;
  ELSE
    EXECUTE replace(d, before, after);
    RAISE NOTICE 'SRS-215.12: the Messages list now describes a voice message.';
  END IF;
END;
$patch$;

-- 2. The bell.
DO $patch$
DECLARE
  d TEXT;
  before CONSTANT TEXT := 'um.kind IN (''text'', ''emoji'', ''photo'')';
  after  CONSTANT TEXT := 'um.kind IN (''text'', ''emoji'', ''photo'', ''voice'')';
BEGIN
  SELECT pg_get_functiondef('public.socialu_message_notifications(uuid)'::regprocedure) INTO d;

  IF position(after IN d) > 0 THEN
    RAISE NOTICE 'SRS-215.12: socialu_message_notifications already notifies for voice; nothing to do.';
  ELSIF position(before IN d) = 0 THEN
    RAISE EXCEPTION 'SRS-215.12: socialu_message_notifications no longer filters kinds with %. Update this migration.', before;
  ELSE
    EXECUTE replace(d, before, after);
    RAISE NOTICE 'SRS-215.12: the bell now rings for a voice message.';
  END IF;
END;
$patch$;

COMMIT;

NOTIFY pgrst, 'reload schema';
