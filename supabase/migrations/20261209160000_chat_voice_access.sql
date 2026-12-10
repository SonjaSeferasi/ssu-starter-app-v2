-- SRS-215.4 (proposed UR-215, #1551) withhold a recording from anyone who may not read it.
-- "The system shall withhold a voice recording from any student who may not read the message carrying it."
--
-- Said plainly, this clause is about which path the audio travels, not about adding a refusal. The refusal
-- already exists and is not voice's: socialu_conversation_messages returns only messages this student may
-- read, so anything absent from that answer is already withheld -- #1558 proved that for the former-member
-- window. What was missing is the other half. A voice message came back with its asset id and nothing a
-- browser could fetch, because the recording's storage key never left the database.
--
-- So the work is to deliver it, and to deliver it down the ONE path that is already governed:
--
--   socialu_conversation_messages builds a 'photos' map from messages it has already decided this student
--   may read. lib/chat-photo-urls.ts signs those keys with the service credentials and hands back links
--   that expire. A key that is not in the map is never signed, and a message that is not returned has no
--   entry in the map. The access rule and the delivery are the same mechanism.
--
-- Adding 'voice' to that map therefore gives a recording a signed link under exactly the rule a photo
-- already obeys, rather than opening a second way in that would have to be kept in step. #1409 chose this
-- for GIFs for the same reason -- `pm.kind IN ('photo', 'gif_upload')` is that decision, and this adds the
-- third kind to it.
--
-- NO DISPLAY COPY, and nothing to do about it. The map LEFT JOINs chat_photo_displays for the smaller
-- re-encoded copy SRS-201.6 stores for photographs. A recording has none, so the join finds nothing and
-- photoKeyToShow falls back to the original key -- which is the only object there is. An uploaded GIF
-- already works this way.
--
-- Patched through pg_get_functiondef and replace rather than restated, for the reason #1558 gives: the
-- function has been redefined by eight migrations and patched by three, and writing the body out here
-- would freeze today's version into this file.
--
-- Apply once after 20261209140000_chat_voice_in_history.sql. Safe to re-run.
-- Nothing else changes: no new table, no new column, no change to what a photo or a GIF returns.

DO $patch$
DECLARE
  d TEXT;
  map_before CONSTANT TEXT := 'WHERE pm.kind IN (''photo'', ''gif_upload'') AND NOT pm.is_deleted';
  map_after  CONSTANT TEXT := 'WHERE pm.kind IN (''photo'', ''gif_upload'', ''voice'') AND NOT pm.is_deleted';
BEGIN
  SELECT pg_get_functiondef('public.socialu_conversation_messages(uuid,bigint)'::regprocedure) INTO d;

  IF position(map_after IN d) > 0 THEN
    RAISE NOTICE 'SRS-215.4: socialu_conversation_messages already signs voice; nothing to do.';
    RETURN;
  END IF;

  IF position(map_before IN d) = 0 THEN
    RAISE EXCEPTION 'SRS-215.4: socialu_conversation_messages no longer builds its media map with %. Apply 20261124130000 first, or update this migration.', map_before;
  END IF;

  d := replace(d, map_before, map_after);
  EXECUTE d;
  RAISE NOTICE 'SRS-215.4: a voice message now reaches the signer that a photo already goes through.';
END;
$patch$;

NOTIFY pgrst, 'reload schema';
