-- SRS-215.13 (proposed UR-215, #1560) play a voice message -- the half that has to be stored.
-- "The system shall let a student play a voice message they may read and pause it, shall show its
--  duration before it is played, and shall play no more than one at a time."
--
-- Playing and pausing need no schema. Showing the duration BEFORE it is played does, and that is the
-- clause this migration exists for (the former SRS-215.14, absorbed by #1575).
--
-- Why it cannot be read from the file. MediaRecorder writes WebM without a duration in its header --
-- the encoder does not know the length until it stops, and never goes back to fill it in. A browser
-- handed that file reports `Infinity` for duration until the whole recording has been downloaded and
-- scanned. So "show the duration before it is played" and "read it from the file" are opposites: the
-- second requires the download the first exists to avoid. The sender knows the number already, because
-- SRS-215.2 timed the recording to show the clock. It travels with the message.
--
-- WHERE IT LIVES: media_assets, beside byte_count. The duration describes the stored object, not the
-- message that points at one, and a second audio feature would want it in the same place. Nullable on
-- purpose -- every recording sent before this card has none, and that is a fact about them rather than
-- an error. The player says nothing rather than guessing, and SRS-215.15's waveform will have the same
-- shape of gap to handle.
--
-- A LABEL, NOT A LIMIT. The number comes from the sender's own clock, so a handwritten request can lie
-- about it. That is cosmetic and bounded: the duration grants no access, and what actually bounds a
-- recording is the byte ceiling the chat_voice policy enforces (#1548) and the recorder stopping itself
-- at two minutes (#1549). Nothing is decided by this column, which is why it is allowed to be a claim.
--
-- WHY THE FUNCTION IS DROPPED AND RECREATED rather than replaced: socialu_send_voice gains a parameter,
-- and Postgres will not let CREATE OR REPLACE change a function's argument list. The drop is explicit
-- and names the old signature, so it cannot take anything else with it by accident.
--
-- Apply once after 20261209160000_chat_voice_access.sql. Safe to re-run.

BEGIN;

-- 1. Somewhere to keep it.
ALTER TABLE socialu.media_assets
  ADD COLUMN IF NOT EXISTS duration_ms BIGINT;

DO $check$
BEGIN
  -- Positive when present, absent otherwise. A recording of zero length is not a short recording, it is
  -- a mistake, and storing it as 0 would print "0:00" beside a message somebody can hear.
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
     WHERE conrelid = 'socialu.media_assets'::regclass AND conname = 'media_assets_duration_ms_check'
  ) THEN
    ALTER TABLE socialu.media_assets
      ADD CONSTRAINT media_assets_duration_ms_check
      CHECK (duration_ms IS NULL OR duration_ms > 0);
  END IF;
END;
$check$;

-- 2. Writing it. Same body as 20261209120000, with the duration carried into the asset row.
DROP FUNCTION IF EXISTS public.socialu_send_voice(UUID, BIGINT, TEXT, TEXT, BIGINT);

CREATE OR REPLACE FUNCTION public.socialu_send_voice(p_auth_id UUID, p_conversation_id BIGINT,
  p_storage_key TEXT, p_mime_type TEXT, p_byte_count BIGINT, p_duration_ms BIGINT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  s socialu.students%ROWTYPE;
  c socialu.conversations%ROWTYPE;
  m socialu.messages%ROWTYPE;
  asset BIGINT;
  duration BIGINT;
  payload JSONB;
  recipient UUID;
BEGIN
  SELECT * INTO s FROM socialu.students
    WHERE auth_user_id = p_auth_id AND is_active AND NOT reverification_required
      AND email_verified_at IS NOT NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'A verified, active university account is required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO c FROM socialu.conversations WHERE conversation_id = p_conversation_id;
  IF NOT FOUND OR NOT socialu.is_current_participant(c.conversation_id, s.student_id) THEN
    RAISE EXCEPTION 'Conversation not available.' USING ERRCODE = 'SC404';
  END IF;

  IF c.kind = 'private' AND NOT socialu.can_send_private(c.private_student_low, c.private_student_high) THEN
    RAISE EXCEPTION 'Messaging is not available for this conversation.' USING ERRCODE = 'SC403';
  END IF;

  IF p_storage_key IS NULL OR btrim(p_storage_key) = '' THEN
    RAISE EXCEPTION 'The recording was not stored. Please try again.' USING ERRCODE = 'SCV02';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM socialu.upload_policies p
                  WHERE p.upload_context = 'chat_voice' AND p.mime_type = p_mime_type
                    AND p_byte_count BETWEEN 1 AND p.max_bytes) THEN
    RAISE EXCEPTION 'That recording cannot be sent in a conversation.' USING ERRCODE = 'SCV01';
  END IF;

  -- A duration that is absent, zero or negative is stored as nothing rather than refusing the send. The
  -- recording is the message; its label is not worth losing it over, and the player copes with silence.
  duration := CASE WHEN p_duration_ms IS NOT NULL AND p_duration_ms > 0 THEN p_duration_ms END;

  INSERT INTO socialu.media_assets (owner_id, storage_key, upload_context, mime_type, byte_count, duration_ms)
  VALUES (s.student_id, p_storage_key, 'chat_voice', p_mime_type, p_byte_count, duration)
  RETURNING asset_id INTO asset;

  INSERT INTO socialu.messages (conversation_id, sender_id, kind, asset_id, status, sent_at)
  VALUES (c.conversation_id, s.student_id, 'voice', asset, 'sent', now())
  RETURNING * INTO m;

  -- The duration rides along, so the sender's own page can label the message it just sent without
  -- waiting for the history. The storage key still does not: a key is only useful with a signed URL.
  payload := jsonb_build_object('id', m.message_id::text, 'conversation_id', m.conversation_id::text,
    'sender_id', m.sender_id::text, 'text', '', 'sent_at', m.sent_at, 'kind', m.kind,
    'asset_id', m.asset_id::text)
    || CASE WHEN duration IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('duration_ms', duration) END;

  FOR recipient IN
    SELECT st.auth_user_id FROM socialu.students st
    WHERE st.auth_user_id IS NOT NULL AND (
      (c.kind = 'private' AND st.student_id IN (c.private_student_low, c.private_student_high))
      OR (c.kind = 'group' AND st.student_id IN (
        SELECT gm.student_id FROM socialu.group_memberships gm
        WHERE gm.conversation_id = c.conversation_id AND gm.left_at IS NULL)))
  LOOP
    PERFORM socialu.send_to_active_sessions(payload, 'message_created', 'student:' || recipient::text, true);
  END LOOP;

  RETURN payload;
END;
$$;

REVOKE ALL ON FUNCTION public.socialu_send_voice(UUID, BIGINT, TEXT, TEXT, BIGINT, BIGINT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.socialu_send_voice(UUID, BIGINT, TEXT, TEXT, BIGINT, BIGINT) TO service_role;

-- 3. Reading it back. The media map SRS-215.4 put voice into now carries the duration beside the key,
-- so the page can label a message before anyone asks for the audio -- which is the whole clause.
DO $patch$
DECLARE
  d TEXT;
  map_before CONSTANT TEXT := '''storage_key'', a.storage_key, ''mime_type'', a.mime_type';
  map_after  CONSTANT TEXT := '''storage_key'', a.storage_key, ''mime_type'', a.mime_type, ''duration_ms'', a.duration_ms';
BEGIN
  SELECT pg_get_functiondef('public.socialu_conversation_messages(uuid,bigint)'::regprocedure) INTO d;

  IF position(map_after IN d) > 0 THEN
    RAISE NOTICE 'SRS-215.13: socialu_conversation_messages already returns duration_ms; nothing to do.';
    RETURN;
  END IF;

  IF position(map_before IN d) = 0 THEN
    RAISE EXCEPTION 'SRS-215.13: socialu_conversation_messages no longer builds its media entry with %. Update this migration.', map_before;
  END IF;

  d := replace(d, map_before, map_after);
  EXECUTE d;
  RAISE NOTICE 'SRS-215.13: a recording''s duration now travels with the message.';
END;
$patch$;

COMMIT;

NOTIFY pgrst, 'reload schema';
