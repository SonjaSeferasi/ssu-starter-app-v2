-- #1639 (SRS-212.9): notify participants of a new message.
-- "When a message is sent in a private or group conversation, the system shall create a notification for
--  each other current participant that identifies the sender and the conversation."
--
-- A GIF is a message, and no notification is created for one. This is #1217 again, one kind later: that
-- issue found photo messages missing from the Messages list, its sort order and the bell, and
-- 20261112120000_chat_photo_in_list_and_notifications.sql fixed it for photos only. SRS-215.12
-- (20261210140000_chat_voice_in_previews.sql) then did the same for voice and recorded GIFs as still
-- missing, deliberately leaving them to UR-201 rather than fixing them inside a voice card.
--
-- Two surfaces, two functions, the same omission in both:
--
--   socialu_conversation_list        the Messages-list line, from the last readable message
--   socialu_message_notifications    the bell
--
-- Both now filter `kind IN ('text', 'emoji', 'photo', 'voice')`. Adding the two GIF kinds is the whole
-- change. There is no schema change to make: gif_upload and gif_library have been in the messages CHECK
-- constraint since 20260929164656_create_socialu.sql.
--
-- WHY THE HISTORY FUNCTION IS NOT TOUCHED. socialu_conversation_messages already filters
-- `('text', 'emoji', 'photo', 'gif_upload', 'gif_library', 'voice')` -- widened for GIFs by
-- 20261124130000_chat_gif_in_history.sql and 20261126130000_chat_gif_library_in_history.sql when they
-- arrived. That is exactly why GIFs display correctly inside a conversation (SRS-201.15) while being
-- invisible outside it, and why this defect went unnoticed.
--
-- THREE SYMPTOMS, not one. The preview is the visible one, but the sort order is the one that hides a
-- conversation: socialu_conversation_list ends `ORDER BY coalesce(i.last_sent, i.joined_at) DESC`, and
-- last_sent comes from the kind-filtered subquery. With no qualifying message there is no last_sent, so a
-- conversation that has just received a GIF sorts by when the student joined it and sinks down the list
-- instead of rising to the top. The third is the clause above: no notification at all.
--
-- And a fourth, which is why this is worth fixing rather than tolerating: the unread count does NOT filter
-- kinds, so a conversation whose only new message is a GIF can carry an unread badge with an older message
-- as its preview, or none. The badge says something arrived and the line says nothing did.
--
-- WHAT A GIF PREVIEW SAYS. Not decided here. A GIF message carries no text -- the messages CHECK requires
-- text_content IS NULL for both gif_upload and gif_library -- so there is no snippet to show and the
-- database should not be choosing wording. Both functions already return the message's kind; the word is
-- lib/chat-preview.ts's ("GIF", named rather than quoted, as "Photo" and "Voice message" are).
--
-- 'request' stays out of both filters, as it has always been: message requests are out of scope for this
-- project (UR-200), and an accepted-request row is not something a student said.
--
-- The two GIF kinds are appended after 'voice' rather than inserted next to 'photo'. This is a textual
-- patch of the list that is actually in each body today, and the order inside an IN list means nothing.
--
-- Patched through pg_get_functiondef and replace rather than restated: socialu_conversation_list has been
-- redefined by seven migrations and socialu_message_notifications by three, and writing either body out
-- here would freeze today's version -- LN's school-community rule, former-member history, the voice
-- widening -- into this file.
--
-- Apply once after 20261211120000_chat_voice_waveform.sql. Safe to re-run.

BEGIN;

-- 1. The Messages list: the preview line, and the sort order that depends on the same subquery.
DO $patch$
DECLARE
  d TEXT;
  before CONSTANT TEXT := 'msg.kind IN (''text'', ''emoji'', ''photo'', ''voice'')';
  after  CONSTANT TEXT := 'msg.kind IN (''text'', ''emoji'', ''photo'', ''voice'', ''gif_upload'', ''gif_library'')';
BEGIN
  SELECT pg_get_functiondef('public.socialu_conversation_list(uuid)'::regprocedure) INTO d;

  IF position(after IN d) > 0 THEN
    RAISE NOTICE 'SRS-212.9: socialu_conversation_list already previews GIFs; nothing to do.';
  ELSIF position(before IN d) = 0 THEN
    RAISE EXCEPTION 'SRS-212.9: socialu_conversation_list no longer picks its last message with %. Apply 20261210140000 first, or update this migration.', before;
  ELSE
    EXECUTE replace(d, before, after);
    RAISE NOTICE 'SRS-212.9: the Messages list now describes a GIF, and sorts by when it was sent.';
  END IF;
END;
$patch$;

-- 2. The bell.
DO $patch$
DECLARE
  d TEXT;
  before CONSTANT TEXT := 'um.kind IN (''text'', ''emoji'', ''photo'', ''voice'')';
  after  CONSTANT TEXT := 'um.kind IN (''text'', ''emoji'', ''photo'', ''voice'', ''gif_upload'', ''gif_library'')';
BEGIN
  SELECT pg_get_functiondef('public.socialu_message_notifications(uuid)'::regprocedure) INTO d;

  IF position(after IN d) > 0 THEN
    RAISE NOTICE 'SRS-212.9: socialu_message_notifications already notifies for GIFs; nothing to do.';
  ELSIF position(before IN d) = 0 THEN
    RAISE EXCEPTION 'SRS-212.9: socialu_message_notifications no longer filters kinds with %. Apply 20261210140000 first, or update this migration.', before;
  ELSE
    EXECUTE replace(d, before, after);
    RAISE NOTICE 'SRS-212.9: the bell now rings for a GIF.';
  END IF;
END;
$patch$;

COMMIT;

NOTIFY pgrst, 'reload schema';
