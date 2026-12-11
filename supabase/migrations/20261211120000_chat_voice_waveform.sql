-- SRS-215.15 (proposed UR-215, #1562) show the shape of the recording, and move along it.
-- "The system shall show the shape of the recording and the position reached during playback, and shall
--  let a student move to a point in it."
--
-- Absorbs the former SRS-215.16 (#1563): the waveform IS the seek control, so they are one widget.
--
-- THE DECISION THE CARD ASKS FOR. Drawing a waveform needs peak amplitudes, and there are two ways to
-- get them:
--
--   computed once while recording, stored    needs a column; both people see the same picture; nothing
--     with the message (this migration)      extra is downloaded to draw it
--   decoded by each recipient on playback    no schema change, but every play must download and decode
--                                            the whole recording BEFORE anything can be drawn
--
-- The second contradicts SRS-215.13, which fetches audio with preload="none" precisely so a conversation
-- full of recordings downloads nothing until somebody asks. A waveform that forces the download would
-- undo that for every message on screen. It would also let two browsers disagree about the same
-- recording, since they would each decode it themselves.
--
-- So: stored. The sender already has the samples in memory while recording -- the microphone stream is
-- right there -- so computing them costs nothing extra and needs no decoding at all.
--
-- WHAT IS STORED. Up to 64 small integers, each 0-100, describing loudness over the recording. Not the
-- audio: you cannot reconstruct speech from 64 amplitude buckets, any more than you can from the length.
-- It sits on media_assets beside duration_ms because it describes the stored object, and it is NULLABLE
-- because every recording sent before this card has none -- a fact about them, not an error.
--
-- Like the duration, these numbers come from the sender's own device and nothing verifies them. That is
-- acceptable for the same reason: nothing is decided by them. A dishonest waveform draws a wrong picture
-- and changes nothing else.
--
-- socialu_send_voice gains an argument, so it must be DROPPED by its old signature and recreated --
-- Postgres will not change an argument list in place, and two live signatures would let a send silently
-- keep taking the old path. The body below is 20261210120000's, unchanged except where marked.
--
-- Apply after 20261210120000_chat_voice_duration.sql. Safe to re-run.

BEGIN;

ALTER TABLE socialu.media_assets
  ADD COLUMN IF NOT EXISTS peaks SMALLINT[];

DO $guard$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conrelid = 'socialu.media_assets'::regclass
                    AND conname = 'media_assets_peaks_check') THEN
    -- Shape only. The values are checked in the function, where a bad one can be dropped rather than
    -- losing the message: a CHECK here would refuse the whole send over a cosmetic number.
    ALTER TABLE socialu.media_assets
      ADD CONSTRAINT media_assets_peaks_check
      CHECK (peaks IS NULL OR (array_ndims(peaks) = 1 AND array_length(peaks, 1) BETWEEN 1 AND 64));
  END IF;
END;
$guard$;

DROP FUNCTION IF EXISTS public.socialu_send_voice(UUID, BIGINT, TEXT, TEXT, BIGINT, BIGINT);

CREATE OR REPLACE FUNCTION public.socialu_send_voice(p_auth_id UUID, p_conversation_id BIGINT,
  p_storage_key TEXT, p_mime_type TEXT, p_byte_count BIGINT, p_duration_ms BIGINT DEFAULT NULL,
  p_peaks SMALLINT[] DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  s socialu.students%ROWTYPE;
  c socialu.conversations%ROWTYPE;
  m socialu.messages%ROWTYPE;
  asset BIGINT;
  duration BIGINT;
  shape SMALLINT[];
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

  -- SRS-215.15: the same bargain for the shape, and for the same reason. A waveform that is missing,
  -- empty, too long, or carries a value outside 0-100 is stored as nothing and the player falls back to
  -- a plain bar. Clamping rather than refusing, because a wrong picture is a smaller harm than a lost
  -- recording -- and these numbers come from the sender's device, so they are not to be trusted anyway.
  shape := CASE
    WHEN p_peaks IS NULL OR array_length(p_peaks, 1) IS NULL THEN NULL
    WHEN array_ndims(p_peaks) <> 1 OR array_length(p_peaks, 1) > 64 THEN NULL
    WHEN EXISTS (SELECT 1 FROM unnest(p_peaks) AS v WHERE v IS NULL OR v < 0 OR v > 100) THEN NULL
    ELSE p_peaks
  END;

  INSERT INTO socialu.media_assets (owner_id, storage_key, upload_context, mime_type, byte_count, duration_ms, peaks)
  VALUES (s.student_id, p_storage_key, 'chat_voice', p_mime_type, p_byte_count, duration, shape)
  RETURNING asset_id INTO asset;

  INSERT INTO socialu.messages (conversation_id, sender_id, kind, asset_id, status, sent_at)
  VALUES (c.conversation_id, s.student_id, 'voice', asset, 'sent', now())
  RETURNING * INTO m;

  -- The duration and the shape ride along, so the sender's own page can draw the message it just sent
  -- without waiting for the history. The storage key still does not: a key is only useful with a signed
  -- URL.
  payload := jsonb_build_object('id', m.message_id::text, 'conversation_id', m.conversation_id::text,
    'sender_id', m.sender_id::text, 'text', '', 'sent_at', m.sent_at, 'kind', m.kind,
    'asset_id', m.asset_id::text)
    || CASE WHEN duration IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('duration_ms', duration) END
    || CASE WHEN shape IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('peaks', to_jsonb(shape)) END;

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

REVOKE ALL ON FUNCTION public.socialu_send_voice(UUID, BIGINT, TEXT, TEXT, BIGINT, BIGINT, SMALLINT[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.socialu_send_voice(UUID, BIGINT, TEXT, TEXT, BIGINT, BIGINT, SMALLINT[]) TO service_role;

-- The history carries the shape beside the storage key, the same way SRS-215.13 added the duration.
DO $patch$
DECLARE
  d TEXT;
  before CONSTANT TEXT := '''duration_ms'', a.duration_ms';
  after  CONSTANT TEXT := '''duration_ms'', a.duration_ms, ''peaks'', to_jsonb(a.peaks)';
BEGIN
  SELECT pg_get_functiondef('public.socialu_conversation_messages(uuid, bigint)'::regprocedure) INTO d;

  IF position(after IN d) > 0 THEN
    RAISE NOTICE 'SRS-215.15: the history already carries the waveform; nothing to do.';
  ELSIF position(before IN d) = 0 THEN
    RAISE EXCEPTION 'SRS-215.15: socialu_conversation_messages no longer maps media with %. Update this migration.', before;
  ELSE
    EXECUTE replace(d, before, after);
    RAISE NOTICE 'SRS-215.15: the history now carries the waveform.';
  END IF;
END;
$patch$;

COMMIT;

NOTIFY pgrst, 'reload schema';
