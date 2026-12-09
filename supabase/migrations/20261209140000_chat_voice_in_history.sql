-- SRS-215.11 (proposed UR-215, #1558) return voice messages in the conversation history.
-- "The system shall return voice messages in the conversation history, in the same order and under the
--  same access rules as every other message."
--
-- #1557 writes a message of kind 'voice' and broadcasts it, but the history never returns one:
-- socialu_conversation_messages selects `msg.kind IN ('text', 'emoji', 'photo', 'gif_upload',
-- 'gif_library')`. So a sent recording is visible to its sender, from the message the send returned, and
-- disappears on the next reload. This makes the history return it.
--
-- ONE replacement, because there is only one history path. The card's own warning was that a separate
-- path for audio would be a second place to get the former-member window (SRS-213.6) and the participant
-- checks right, and two places drift. There is no second place to patch: the former-member window lives
-- INSIDE this function (20261116130000, #1222), as do the read status, the reply quotes, the sender
-- photos and the deleted-photo flag. Adding 'voice' to the kinds it returns therefore puts voice under
-- every one of those rules at once, which is what "the same access rules as every other message" means.
--
-- Why pg_get_functiondef and replace, rather than a fresh CREATE OR REPLACE with the whole body:
-- socialu_conversation_messages has been redefined by eight migrations and patched by two more, and each
-- carries rules from the ones before it. Copying the body here would freeze today's version into this
-- file and quietly undo anything that lands between writing this and applying it. The same idiom is used
-- by 20261124130000_chat_gif_in_history.sql and 20261126130000_chat_gif_library_in_history.sql, which is
-- the shape this card follows.
--
-- NOT the signed link. A voice message comes back with its kind and its asset id; it does not join the
-- 'photos' map, so no audio URL is signed. Playing a recording is SRS-215.13 and withholding one from
-- someone who may not read it is SRS-215.4, and both want saying properly rather than falling out of a
-- line changed here. Until then the conversation shows that a voice message is there, which is the whole
-- of this clause.
--
-- ALSO NOT HERE: socialu_conversation_list's preview (20261116130000 line 207) and
-- socialu_message_notifications (20261112120000) each filter kinds of their own, so a voice message makes
-- no Messages-list preview and no notification. That gap is not new and not voice's: a photo-only
-- conversation has shown "No messages yet" since #1409, and uploaded GIFs were never added to either.
-- __tests__/database/chat-photo-bugs.test.ts documents it as a confirmed bug. Fixing it for one kind
-- would leave the others still broken and hide the real defect, so it stays one problem, reported once.
--
-- The replacement is checked both ways: already applied is a no-op, and a phrase that has changed since
-- this was written fails loudly rather than applying nothing and leaving voice messages invisible.
--
-- Apply once after 20261209120000_chat_send_voice.sql. Safe to re-run.
-- Nothing else changes: no new table, no new column, no change to what any other kind returns.

DO $patch$
DECLARE
  d TEXT;
  kinds_before CONSTANT TEXT := 'msg.kind IN (''text'', ''emoji'', ''photo'', ''gif_upload'', ''gif_library'')';
  kinds_after  CONSTANT TEXT := 'msg.kind IN (''text'', ''emoji'', ''photo'', ''gif_upload'', ''gif_library'', ''voice'')';
BEGIN
  SELECT pg_get_functiondef('public.socialu_conversation_messages(uuid,bigint)'::regprocedure) INTO d;

  IF position(kinds_after IN d) > 0 THEN
    RAISE NOTICE 'SRS-215.11: socialu_conversation_messages already returns voice; nothing to do.';
    RETURN;
  END IF;

  IF position(kinds_before IN d) = 0 THEN
    RAISE EXCEPTION 'SRS-215.11: socialu_conversation_messages no longer filters kinds with %. Apply 20261126130000 first, or update this migration.', kinds_before;
  END IF;

  d := replace(d, kinds_before, kinds_after);
  EXECUTE d;
  RAISE NOTICE 'SRS-215.11: socialu_conversation_messages now returns voice messages.';
END;
$patch$;

NOTIFY pgrst, 'reload schema';
