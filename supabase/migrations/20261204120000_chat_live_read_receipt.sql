-- SRS-211.10 (#1531, UR-211): tell the sender their private message was read, while they are still looking.
--
-- SRS-211.8 (#1283) gives a private message a receipt and SRS-211.6 / SRS-211.7 mark messages read the
-- moment the recipient looks. The rows were always written; nobody was ever told. The receipt stayed on
-- "Sent" until the sender navigated away and back, because this function made no broadcast call at all
-- and lib/realtime-client.ts says plainly that "a live event never carries it ... the sender is told by the
-- next load". True for a message that has JUST arrived -- nobody has read it yet. Never extended to the
-- other moment: a message read later, while its sender is still in the conversation.
--
-- Replaces public.socialu_mark_conversation_read (from 20261117020000_chat_delete_former_group_conversation.sql
-- -- NOT the obvious 20261019190100_chat_mark_read.sql, which two later migrations have already replaced).
-- What it marks is untouched: same participant checks, same scope, same return shape, same SC404. The only
-- addition is who is told afterwards.
--
-- Rules:
--   * SRS-211.9: a GROUP broadcasts nothing. The history withholds per-recipient group receipts on purpose,
--     and a live event must not leak what the history refuses. The kind is checked, not assumed.
--   * A sender is told only about their OWN messages -- the ids are grouped by sender, so one student's
--     event never names another's message.
--   * Marking nothing broadcasts nothing: reopening a conversation already read is silent.
--   * It still says WHETHER, never WHEN. read_at is not in the payload.
--   * A sender who is offline loses nothing; the next load reports it exactly as before.
--
-- Error codes returned to the API (mapped in lib/chat-access.ts):
--   42501 verified, active account required (from public.socialu_require_student)
--   SC404 conversation not available (missing and forbidden look the same, SRS-213.1)
-- Apply once after 20261117020000_chat_delete_former_group_conversation.sql.

CREATE OR REPLACE FUNCTION public.socialu_mark_conversation_read(p_auth_id UUID, p_conversation_id BIGINT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE me BIGINT; marked INTEGER; conv_kind TEXT; fresh_ids BIGINT[]; author RECORD;
BEGIN
  me := public.socialu_require_student(p_auth_id);
  IF NOT socialu.was_participant(p_conversation_id, me)
     OR socialu.conversation_hidden(p_conversation_id, me) THEN
    RAISE EXCEPTION 'Conversation not available.' USING ERRCODE = 'SC404';
  END IF;

  -- Unchanged from the previous version, except that the ids just written are kept so their senders can be
  -- told. RETURNING yields only rows actually inserted, so this counts what ROW_COUNT counted before.
  WITH fresh AS (
    INSERT INTO socialu.message_reads (message_id, student_id)
    SELECT msg.message_id, me FROM socialu.messages msg
     WHERE msg.conversation_id = p_conversation_id AND msg.status = 'sent' AND msg.sender_id <> me
       AND socialu.can_read_message(me, msg.message_id)
       AND NOT EXISTS (SELECT 1 FROM socialu.message_reads r WHERE r.message_id = msg.message_id AND r.student_id = me)
    ON CONFLICT (message_id, student_id) DO NOTHING
    RETURNING message_id)
  SELECT count(*)::INTEGER, array_agg(message_id) INTO marked, fresh_ids FROM fresh;

  SELECT c.kind INTO conv_kind FROM socialu.conversations c WHERE c.conversation_id = p_conversation_id;

  -- SRS-211.9 is the reason for the kind test: no group receipt, live or otherwise.
  IF conv_kind = 'private' AND marked > 0 THEN
    FOR author IN
      SELECT m.sender_id, st.auth_user_id, jsonb_agg(m.message_id::text ORDER BY m.message_id) AS own_ids
        FROM socialu.messages m
        JOIN socialu.students st ON st.student_id = m.sender_id
       WHERE m.message_id = ANY(fresh_ids) AND st.auth_user_id IS NOT NULL
       GROUP BY m.sender_id, st.auth_user_id
    LOOP
      -- NOT realtime.send. 20261117010000_realtime_session_revocation.sql routes every student-topic
      -- producer through socialu.send_to_active_sessions, which fans a 'student:<uid>' topic out to the
      -- 'session:<uid>:<session_id>' topics the browser actually subscribes to, and drops sessions that
      -- have been revoked. It rewrote the producers that existed when it ran; anything written since must
      -- call the wrapper itself, as the two GIF migrations do. A direct realtime.send here reaches nobody:
      -- the RLS policy on realtime.messages admits only the per-session topic.
      PERFORM socialu.send_to_active_sessions(
        jsonb_build_object('conversation_id', p_conversation_id::text, 'message_ids', author.own_ids),
        'messages_read', 'student:' || author.auth_user_id::text, true);
    END LOOP;
  END IF;

  RETURN jsonb_build_object('marked', marked);
END;
$$;

-- CREATE OR REPLACE keeps the existing grants (service_role only); restated so the file stands alone.
REVOKE ALL ON FUNCTION public.socialu_mark_conversation_read(UUID, BIGINT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.socialu_mark_conversation_read(UUID, BIGINT) TO service_role;

NOTIFY pgrst, 'reload schema';
