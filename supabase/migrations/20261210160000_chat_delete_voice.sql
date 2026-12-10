-- SRS-215.18 (proposed UR-215, #1565) delete a voice message you sent.
-- "The system shall let a sender delete a voice message they sent, on the same terms as a photo."
--
-- SRS-201.8 (#1106) already does this for photographs, and the card says to follow it rather than invent
-- new terms. So the rules here are not new ones: only the sender, only a message that is still sent, the
-- row keeps its place and the stored object goes, deleting twice is not an error, and every current
-- participant is told at once over the channel the send used.
--
-- WHY THIS IS A SECOND FUNCTION AND NOT A WIDER FIRST ONE. socialu_delete_photo refuses anything whose
-- kind is not 'photo'. Three ways to get voice deleted:
--
--   1. widen it to accept both kinds        -- one copy of the policy, but the name stops being true and
--                                              the photos endpoint would start accepting voice ids
--   2. extract the shared policy, two thin  -- the right shape eventually, but it rewrites a working,
--      public functions over it                security-critical function to add a feature next to it
--   3. a parallel function (this one)       -- no risk to the photo path, at the cost of a second copy
--
-- This takes 3, and the cost is real: the participant check, the lock and the sender rule now exist
-- twice, and a future fix to one must be made to the other. That is guarded behaviourally rather than by
-- hoping -- __tests__/database/voice-delete.test.ts drives BOTH functions through the same refusals and
-- asserts they answer alike, so the two drifting apart fails the suite. If a third media kind ever wants
-- deleting, stop and do 2 instead; at that point the duplication has earned the refactor.
--
-- WHAT DIFFERS FROM THE PHOTO, AND WHY:
--
--   * One stored object, not two. A photograph has an original and the -display copy from SRS-201.6; a
--     recording is just the one asset.
--   * Its own error codes. SCD01 and SCD02 are mapped to photo wording in lib/chat-access.ts, and a
--     student deleting a recording should not be told about a photo. SCD03 and SCD04 say the same things
--     about a voice message.
--
-- The broadcast is deliberately the SAME event, 'message_deleted', with the same payload shape. The page
-- already drops a deleted message's link the moment that event arrives, which is what stops a recording
-- from staying playable on a signed link that keeps working for up to an hour (SRS-215.4). Inventing a
-- second event would mean a second handler that could be forgotten.
--
-- Depends on 20261210120000_chat_voice_duration.sql and nothing later. SRS-215.12's migration carries an
-- earlier timestamp (…140000) but sits on its own unmerged branch; the two touch different functions and
-- neither needs the other, so they may land in either order. Safe to re-run.

BEGIN;

CREATE OR REPLACE FUNCTION public.socialu_delete_voice(p_auth_id UUID, p_message_id BIGINT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  s socialu.students%ROWTYPE;
  c socialu.conversations%ROWTYPE;
  m socialu.messages%ROWTYPE;
  recording TEXT;
  payload JSONB;
  recipient UUID;
BEGIN
  -- The API derives p_auth_id from the verified token, never from the request body.
  SELECT * INTO s FROM socialu.students
    WHERE auth_user_id = p_auth_id AND is_active AND NOT reverification_required
      AND email_verified_at IS NOT NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'A verified, active university account is required.' USING ERRCODE = '42501';
  END IF;

  -- Locked, so two taps on the delete button cannot both pass the checks below. #1218: a message id that
  -- does not exist answers exactly as a conversation the caller cannot see does, so neither can be probed.
  SELECT * INTO m FROM socialu.messages WHERE message_id = p_message_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Conversation not available.' USING ERRCODE = 'SC404';
  END IF;

  -- The same participant check every Chat function uses, and the first thing decided about the message
  -- itself, so someone outside the conversation learns nothing beyond "not available" (SRS-213.1).
  SELECT * INTO c FROM socialu.conversations WHERE conversation_id = m.conversation_id;
  IF NOT FOUND OR NOT socialu.is_current_participant(c.conversation_id, s.student_id) THEN
    RAISE EXCEPTION 'Conversation not available.' USING ERRCODE = 'SC404';
  END IF;

  -- Only a participant ever reaches this, so naming the kind tells an outsider nothing. This function
  -- deletes recordings, nothing else: pointed at a photo it refuses, exactly as the photo function
  -- refuses a recording.
  IF m.kind <> 'voice' OR m.status <> 'sent' THEN
    RAISE EXCEPTION 'That voice message is no longer available.' USING ERRCODE = 'SCD04';
  END IF;

  -- Only the sender. A group owner or administrator gets the same refusal as anyone else here.
  IF m.sender_id <> s.student_id THEN
    RAISE EXCEPTION 'You can only delete voice messages you sent.' USING ERRCODE = 'SCD03';
  END IF;

  -- Deleting twice is not an error: the second call reports success and names no objects, because the
  -- first call already had them removed. That keeps a retry after a dropped connection harmless.
  IF EXISTS (SELECT 1 FROM socialu.deleted_messages d WHERE d.message_id = m.message_id) THEN
    RETURN jsonb_build_object('id', m.message_id::text, 'conversation_id', m.conversation_id::text,
      'already_deleted', true, 'storage_keys', '[]'::jsonb);
  END IF;

  INSERT INTO socialu.deleted_messages (message_id, deleted_by) VALUES (m.message_id, s.student_id);

  -- The object the API removes once this commits. The row stays; the recording does not.
  SELECT a.storage_key INTO recording FROM socialu.media_assets a WHERE a.asset_id = m.asset_id;

  payload := jsonb_build_object('id', m.message_id::text, 'conversation_id', m.conversation_id::text);

  -- Tell every current participant, on the same private channels the send used, so the recording leaves
  -- their screen instead of sitting there behind a signed link that still works for up to an hour.
  -- realtime.send only warns on failure, so a broadcast problem never undoes the deletion.
  FOR recipient IN
    SELECT st.auth_user_id FROM socialu.students st
    WHERE st.auth_user_id IS NOT NULL AND (
      (c.kind = 'private' AND st.student_id IN (c.private_student_low, c.private_student_high))
      OR (c.kind = 'group' AND st.student_id IN (
        SELECT gm.student_id FROM socialu.group_memberships gm
        WHERE gm.conversation_id = c.conversation_id AND gm.left_at IS NULL)))
  LOOP
    PERFORM realtime.send(payload, 'message_deleted', 'student:' || recipient::text, true);
  END LOOP;

  RETURN payload || jsonb_build_object('already_deleted', false, 'storage_keys',
    to_jsonb(ARRAY(SELECT k FROM unnest(ARRAY[recording]) AS k WHERE k IS NOT NULL)));
END;
$$;

-- Server-only, like every other chat function.
REVOKE ALL ON FUNCTION public.socialu_delete_voice(UUID, BIGINT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.socialu_delete_voice(UUID, BIGINT) TO service_role;

COMMIT;

NOTIFY pgrst, 'reload schema';
