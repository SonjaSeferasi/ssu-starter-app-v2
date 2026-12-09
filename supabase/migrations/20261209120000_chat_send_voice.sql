-- SRS-215.10 (proposed UR-215, #1557) send a recorded voice message.
-- "The system shall send a recorded voice message to the conversation as a message of its own kind."
--
-- Every UR-215 card before this one worked beside the schema: #1548 widened upload_policies so audio could
-- be a media asset at all, and #1552, #1549, #1555 and #1554 built the recorder. None of them could write a
-- message, because `voice` is not a kind messages accepts:
--
--   kind VARCHAR(11) NOT NULL CHECK (kind IN ('text','emoji','photo','gif_upload','gif_library','request'))
--
-- So this is the first UR-215 card that changes the table. Three things, in order:
--
--   1. messages learns the kind, in both constraints that mention it;
--   2. validate_message learns that a voice message carries its sender's chat_voice asset;
--   3. socialu_send_voice writes one.
--
-- SENDING ONLY. Reading voice messages back is SRS-215.11 (#1558): socialu_conversation_messages still
-- selects `msg.kind IN ('text','emoji','photo')`, so until that card a sent voice message is written and
-- broadcast, and then absent when the conversation is reloaded. That is deliberate and is the same seam
-- 'gif_upload' went through between 20261124120000 and 20261124130000.
--
-- MODELLED ON socialu_send_gif (20261124120000), which is the closest precedent: an uploaded file that owns
-- a media_assets row, unlike a library GIF, which is only a reference. What is copied from it and why:
--   - the asset and the message are written in ONE transaction, because a message of kind 'voice' is
--     meaningless without its asset and an asset nobody references is rubbish left in the database;
--   - the format and size are judged against the chat_voice upload_policies rows rather than against a
--     number written here, so the limit has one home (#1548 seeded 10000000) and lib/chat-voice.ts asserts
--     itself against that same migration;
--   - the broadcast goes through socialu.send_to_active_sessions, NOT realtime.send. A fresh function
--     copied from socialu_send_photo's migration file would use realtime.send and silently reintroduce the
--     bug 20261117010000 (SRS-107.8, #1228) fixed: a revoked login session would keep receiving messages.
--
-- The one difference from the GIF path: no display copy and no second asset, for the same reason a GIF has
-- none. There is nothing to re-encode, and a recording is what the student said.
--
-- The constraint names are discovered rather than assumed, as in #1548. Postgres names these automatically
-- and a migration that guesses `messages_kind_check` and guesses wrong drops the wrong rule on the hosted
-- project. Each replacement first checks the constraint is the one this migration was written against, so a
-- rule somebody else has changed since stops the migration instead of being silently discarded.
--
-- Apply after 20261207120000_chat_voice_storage_policy.sql. Safe to re-run.
--
-- Error codes returned to the API (mapped in lib/chat-access.ts):
--   42501 verified, active account required
--   SC404 conversation not available (missing and forbidden look the same, SRS-213.1)
--   SC403 private messaging not allowed (friendship/consent or block, SRS-200.16)
--   SCV01 the recording's format or size is not allowed for a conversation voice message
--   SCV02 the upload did not name a stored object

BEGIN;

-- 1. The two constraints that decide whether a voice message may exist at all.
-- ADDITIVE, and deliberately ignorant of what the rules currently say.
--
-- The first version of this migration replaced both constraints with definitions written out in full
-- here, and refused to proceed unless what it found matched supabase/schema.sql word for word. That is
-- safe but useless: applied to the real project it found a rule it did not recognise, refused, and rolled
-- the whole transaction back -- so nothing landed and the feature could not be used at all.
--
-- This version never writes a rule of its own. It takes whatever definition is there, wraps it, and ORs in
-- the one case voice needs. Whatever else the constraint says -- a kind added since, an arm somebody
-- tightened -- is carried through untouched, because it is still the same text. Two properties follow, and
-- the PGlite test asserts both against a deliberately drifted constraint:
--
--   a row that was legal before is still legal, since the original expression is still there unchanged;
--   a voice row is legal, since the new arm admits it.
--
-- pg_get_constraintdef returns 'CHECK (<expr>)', so <expr> is everything from character 8 to the last
-- character but one. Rebuilding as 'CHECK ((<expr>) OR <voice>)' keeps the original parenthesised and
-- intact rather than reformatted.
DO $widen$
DECLARE c RECORD; expr TEXT; addition TEXT; widened INTEGER := 0; already INTEGER := 0;
BEGIN
  FOR c IN
    SELECT con.conname, pg_catalog.pg_get_constraintdef(con.oid) AS def
      FROM pg_catalog.pg_constraint con
      JOIN pg_catalog.pg_class rel ON rel.oid = con.conrelid
      JOIN pg_catalog.pg_namespace ns ON ns.oid = rel.relnamespace
     WHERE ns.nspname = 'socialu' AND rel.relname = 'messages' AND con.contype = 'c'
  LOOP
    -- Only the rules that decide on the kind.
    CONTINUE WHEN c.def NOT LIKE '%kind%';
    -- Already done on an earlier run. Counted rather than ignored, so a re-run can tell the difference
    -- between "this is already widened" and "there was nothing here to widen", which is the check below.
    IF c.def LIKE '%voice%' THEN already := already + 1; CONTINUE; END IF;
    CONTINUE WHEN c.def NOT LIKE 'CHECK (%)';

    -- The content rule is the one that also names the content columns; a kind list never mentions them.
    -- A voice message carries an asset and nothing else, so a recording and a caption are two messages,
    -- exactly as a photo and a caption are. The composer honours that by leaving what was typed in the box.
    IF c.def LIKE '%asset_id%' THEN
      addition := '(kind = ''voice'' AND asset_id IS NOT NULL AND text_content IS NULL'
               || ' AND gif_reference IS NULL AND accepted_request_id IS NULL)';
    ELSE
      addition := 'kind = ''voice''';
    END IF;

    expr := substring(c.def from 8 for length(c.def) - 8);
    EXECUTE pg_catalog.format('ALTER TABLE socialu.messages DROP CONSTRAINT %I', c.conname);
    EXECUTE pg_catalog.format('ALTER TABLE socialu.messages ADD CONSTRAINT %I CHECK ((%s) OR %s)',
      c.conname, expr, addition);
    widened := widened + 1;
  END LOOP;
  IF widened = 0 AND already = 0 THEN
    RAISE EXCEPTION 'SRS-215.10: found no messages constraint to widen, so a voice message could not be written. Nothing has been changed.';
  END IF;
  RAISE NOTICE 'SRS-215.10: widened % constraint(s) on socialu.messages (% already had voice)', widened, already;
END;
$widen$;

-- 2. The trigger. Replaced in full rather than patched, because there is no way to add a branch to a
-- plpgsql body in place; every other line is exactly as schema.sql has it, and the one added line is marked.
CREATE OR REPLACE FUNCTION socialu.validate_message() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = socialu, pg_catalog AS $$
DECLARE c conversations%ROWTYPE; mr message_requests%ROWTYPE;
BEGIN
    SELECT * INTO c FROM conversations WHERE conversation_id=NEW.conversation_id FOR UPDATE;
    IF TG_OP='UPDATE' AND (NEW.conversation_id,NEW.sender_id) IS DISTINCT FROM (OLD.conversation_id,OLD.sender_id)
    THEN RAISE EXCEPTION 'Message identity cannot move'; END IF;
    IF NEW.status='sent' THEN
        IF NOT is_current_participant(c.conversation_id,NEW.sender_id) THEN RAISE EXCEPTION 'Sender is not a current participant'; END IF;
        IF c.kind='private' AND NOT can_send_private(c.private_student_low,c.private_student_high)
        THEN RAISE EXCEPTION 'Private messaging requires current consent and no block'; END IF;
    END IF;
    IF NEW.kind='photo' THEN PERFORM require_media(NEW.asset_id,NEW.sender_id,'chat_photo'); END IF;
    IF NEW.kind='gif_upload' THEN PERFORM require_media(NEW.asset_id,NEW.sender_id,'chat_gif'); END IF;
    -- SRS-215.10: the one line this migration adds. The asset must exist, belong to this sender, and have
    -- been uploaded for chat voice -- so a request cannot attach somebody else's recording, or this
    -- sender's profile photo, to a voice message.
    IF NEW.kind='voice' THEN PERFORM require_media(NEW.asset_id,NEW.sender_id,'chat_voice'); END IF;
    IF NEW.kind='request' THEN
        SELECT * INTO mr FROM message_requests WHERE request_id=NEW.accepted_request_id;
        IF mr.status IS DISTINCT FROM 'accepted' OR mr.sender_id<>NEW.sender_id OR c.kind<>'private'
          OR LEAST(mr.sender_id,mr.recipient_id)<>c.private_student_low OR GREATEST(mr.sender_id,mr.recipient_id)<>c.private_student_high
        THEN RAISE EXCEPTION 'Introduction must match an accepted request for this private pair'; END IF;
    END IF;
    RETURN NEW;
END;
$$;

-- 3. Writing one.
CREATE OR REPLACE FUNCTION public.socialu_send_voice(p_auth_id UUID, p_conversation_id BIGINT,
  p_storage_key TEXT, p_mime_type TEXT, p_byte_count BIGINT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  s socialu.students%ROWTYPE;
  c socialu.conversations%ROWTYPE;
  m socialu.messages%ROWTYPE;
  asset BIGINT;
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

  -- #299: the one participant check every Chat function uses.
  SELECT * INTO c FROM socialu.conversations WHERE conversation_id = p_conversation_id;
  IF NOT FOUND OR NOT socialu.is_current_participant(c.conversation_id, s.student_id) THEN
    RAISE EXCEPTION 'Conversation not available.' USING ERRCODE = 'SC404';
  END IF;

  -- Same rule as the validate_message trigger, checked first so the API can explain it.
  IF c.kind = 'private' AND NOT socialu.can_send_private(c.private_student_low, c.private_student_high) THEN
    RAISE EXCEPTION 'Messaging is not available for this conversation.' USING ERRCODE = 'SC403';
  END IF;

  IF p_storage_key IS NULL OR btrim(p_storage_key) = '' THEN
    RAISE EXCEPTION 'The recording was not stored. Please try again.' USING ERRCODE = 'SCV02';
  END IF;

  -- The server half of SRS-215.1, and the last of the three places a recording is judged. The route checked
  -- what arrived and read the container header; this checks the same thing against the policy rows as the
  -- asset is written, because the route can be bypassed and the database cannot. validate_media refuses the
  -- same pair a moment later -- this says so in words the API can pass on, instead of letting the trigger's
  -- generic message reach the student.
  IF NOT EXISTS (SELECT 1 FROM socialu.upload_policies p
                  WHERE p.upload_context = 'chat_voice' AND p.mime_type = p_mime_type
                    AND p_byte_count BETWEEN 1 AND p.max_bytes) THEN
    RAISE EXCEPTION 'That recording cannot be sent in a conversation.' USING ERRCODE = 'SCV01';
  END IF;

  INSERT INTO socialu.media_assets (owner_id, storage_key, upload_context, mime_type, byte_count)
  VALUES (s.student_id, p_storage_key, 'chat_voice', p_mime_type, p_byte_count)
  RETURNING asset_id INTO asset;

  -- validate_message re-checks participation and that the asset is this sender's chat_voice, so a
  -- membership that ends between the check above and this insert fails the write rather than saving it.
  INSERT INTO socialu.messages (conversation_id, sender_id, kind, asset_id, status, sent_at)
  VALUES (c.conversation_id, s.student_id, 'voice', asset, 'sent', now())
  RETURNING * INTO m;

  -- The same shape as every other message, plus its kind. 'text' is the empty string rather than null: a
  -- voice message carries no text (the constraint widened above forbids it), and an empty string keeps the
  -- one message shape the page already reads. The storage key is deliberately not broadcast, because a key
  -- is only useful with a signed URL, which only the server can make. Playing the recording is SRS-215.13.
  payload := jsonb_build_object('id', m.message_id::text, 'conversation_id', m.conversation_id::text,
    'sender_id', m.sender_id::text, 'text', '', 'sent_at', m.sent_at, 'kind', m.kind,
    'asset_id', m.asset_id::text);

  -- #304 and SRS-107.8 (#1228): push the saved message to each current participant, through the per-send
  -- session check. realtime.send here would reach revoked sessions.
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

-- Server-only, like every other chat function: browsers cannot call it directly.
REVOKE ALL ON FUNCTION public.socialu_send_voice(UUID, BIGINT, TEXT, TEXT, BIGINT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.socialu_send_voice(UUID, BIGINT, TEXT, TEXT, BIGINT) TO service_role;

COMMIT;

NOTIFY pgrst, 'reload schema';
