-- SRS-216.5 (#1660, task #1678): a student's own picture as a conversation's background.
--
-- The nine presets came first (20261212010000_chat_backgrounds.sql). This is the other half of the clause:
-- "presets or upload an image". An uploaded background is stored the way every other uploaded picture in
-- this application is stored -- as a socialu.media_assets row under its own upload context -- rather than as
-- a second, private idea of what an upload is.
--
-- That choice is the point of this migration. media_assets already answers, for every picture in the app:
-- who owns it, what format it is, how large it was allowed to be, and where the object lives. A background
-- that sat outside it would need all four answered again, and the copies would drift.

-- 1. A new upload context, alongside the ones already there.
--
-- Written first as a list of the six the baseline shipped plus this one. The live database refused it:
-- 20261207120000_chat_voice_storage_policy.sql had already added a seventh, chat_voice, and a list that
-- did not know about it would have dropped voice notes on the way past. Restating a list means knowing
-- every value anyone has added since -- which is not knowable from this file, and will be less true next
-- term than it is today.
--
-- So the old definition is read and extended rather than replaced: whatever upload_policies allows now,
-- it allows afterwards, plus chat_background. The name is looked up too, because the baseline did not
-- name the constraint and the name is Postgres's own.
DO $ctx$
DECLARE con TEXT; olddef TEXT;
BEGIN
  SELECT c.conname, pg_get_constraintdef(c.oid) INTO con, olddef
    FROM pg_constraint c
   WHERE c.conrelid = 'socialu.upload_policies'::regclass
     AND c.contype = 'c'
     AND pg_get_constraintdef(c.oid) LIKE '%upload_context%';

  IF con IS NULL THEN
    RAISE EXCEPTION 'upload_policies has no upload_context check to extend';
  END IF;
  IF olddef LIKE '%chat_background%' THEN
    RETURN;
  END IF;

  -- pg_get_constraintdef returns 'CHECK (...)'; everything from the seventh character is the condition,
  -- parentheses included, which is exactly what belongs on the left of the OR.
  EXECUTE format('ALTER TABLE socialu.upload_policies DROP CONSTRAINT %I', con);
  EXECUTE format('ALTER TABLE socialu.upload_policies ADD CONSTRAINT %I CHECK (%s OR upload_context = %L)',
                 con, substring(olddef from 7), 'chat_background');
END;
$ctx$;
-- The same three formats and the same 15 MB as a chat photo (SRS-NFR-28). A background is a photograph by
-- another name, and a student who may send a picture may just as well sit it behind the conversation.
INSERT INTO socialu.upload_policies (upload_context, mime_type, max_bytes) VALUES
    ('chat_background','image/jpeg',15000000),
    ('chat_background','image/png',15000000),
    ('chat_background','image/webp',15000000)
ON CONFLICT (upload_context, mime_type) DO NOTHING;

-- 2. 'upload' becomes a tenth choice, and it is the only one that carries an asset.
DO $col$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'socialu' AND table_name = 'chat_backgrounds' AND column_name = 'asset_id') THEN
    ALTER TABLE socialu.chat_backgrounds
      ADD COLUMN asset_id BIGINT REFERENCES socialu.media_assets(asset_id);
  END IF;
END;
$col$;

DO $chk$
DECLARE con TEXT;
BEGIN
  SELECT c.conname INTO con FROM pg_constraint c
   WHERE c.conrelid = 'socialu.chat_backgrounds'::regclass
     AND c.contype = 'c'
     AND pg_get_constraintdef(c.oid) LIKE '%background%'
     AND pg_get_constraintdef(c.oid) NOT LIKE '%asset_id%';
  IF con IS NOT NULL AND pg_get_constraintdef(
       (SELECT oid FROM pg_constraint WHERE conname = con
         AND conrelid = 'socialu.chat_backgrounds'::regclass)) NOT LIKE '%upload%' THEN
    EXECUTE format('ALTER TABLE socialu.chat_backgrounds DROP CONSTRAINT %I', con);
    EXECUTE format($sql$ALTER TABLE socialu.chat_backgrounds ADD CONSTRAINT %I
      CHECK (background IN ('none','upload','emerald_gradient','campus_illustration','minimal_wave',
                            'sky_clouds','leaves','sunset_gradient','abstract_bubbles','night_mode',
                            'watercolor'))$sql$, con);
  END IF;
END;
$chk$;

-- An upload without its picture, or a preset carrying one, would both be rows that cannot be drawn.
ALTER TABLE socialu.chat_backgrounds DROP CONSTRAINT IF EXISTS chat_background_upload_has_asset;
ALTER TABLE socialu.chat_backgrounds ADD CONSTRAINT chat_background_upload_has_asset
  CHECK ((background = 'upload') = (asset_id IS NOT NULL));

-- 3. The two functions learn about the asset.
--
-- get returns the storage key, not a link: signing it is the route's work, and a key that reached the
-- browser unsigned would be a link that never expires.
CREATE OR REPLACE FUNCTION public.socialu_get_chat_backgrounds(p_auth_id UUID) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE me BIGINT; every JSONB; per JSONB;
BEGIN
  me := public.socialu_require_student(p_auth_id);

  SELECT jsonb_build_object('background', b.background, 'storageKey', a.storage_key)
    INTO every
    FROM socialu.chat_backgrounds b
    LEFT JOIN socialu.media_assets a ON a.asset_id = b.asset_id
   WHERE b.student_id = me AND b.conversation_id IS NULL;

  SELECT coalesce(jsonb_object_agg(b.conversation_id::text,
           jsonb_build_object('background', b.background, 'storageKey', a.storage_key)), '{}'::jsonb)
    INTO per
    FROM socialu.chat_backgrounds b
    LEFT JOIN socialu.media_assets a ON a.asset_id = b.asset_id
   WHERE b.student_id = me AND b.conversation_id IS NOT NULL;

  RETURN jsonb_build_object('all', every, 'byConversation', per);
END;
$$;

-- set takes an asset, and hands back the object the choice displaced.
--
-- A replaced upload is nobody's picture any more: its row is gone, and nothing else can reach it. The
-- storage object would stay behind for good, so the key comes back in 'removed' and the route deletes it.
-- The order matters -- the row goes first, and the object only after the delete has committed -- because an
-- object deleted beside a row that survives is a background that cannot be drawn, while a row deleted
-- beside an object that survives is a few hundred kilobytes.
DROP FUNCTION IF EXISTS public.socialu_set_chat_background(UUID, BIGINT, TEXT);
CREATE OR REPLACE FUNCTION public.socialu_set_chat_background(
  p_auth_id UUID, p_conversation_id BIGINT, p_background TEXT, p_asset_id BIGINT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE me BIGINT; displaced BIGINT; removed TEXT;
BEGIN
  me := public.socialu_require_student(p_auth_id);

  -- A background for a conversation this student cannot open would be a row about somebody else's
  -- conversation. SRS-213's access rules decide what a student may see; this follows them rather than
  -- inventing a second answer.
  IF p_conversation_id IS NOT NULL
     AND NOT socialu.is_current_participant(p_conversation_id, me) THEN
    RAISE EXCEPTION 'This conversation is not available.' USING ERRCODE = 'SCB01';
  END IF;

  -- An asset belongs to the student who uploaded it, under the context it was uploaded for. require_media
  -- is the same check every other picture in the application passes; pointing a background at someone
  -- else's photograph fails here rather than in the browser.
  IF p_background = 'upload' THEN
    IF p_asset_id IS NULL THEN
      RAISE EXCEPTION 'An uploaded background needs its picture.' USING ERRCODE = 'SCB02';
    END IF;
    PERFORM socialu.require_media(p_asset_id, me, 'chat_background');
  ELSIF p_asset_id IS NOT NULL THEN
    RAISE EXCEPTION 'Only an uploaded background carries a picture.' USING ERRCODE = 'SCB03';
  END IF;

  SELECT asset_id INTO displaced FROM socialu.chat_backgrounds
   WHERE student_id = me AND conversation_id IS NOT DISTINCT FROM p_conversation_id;

  IF p_background IS NULL THEN
    DELETE FROM socialu.chat_backgrounds
     WHERE student_id = me
       AND conversation_id IS NOT DISTINCT FROM p_conversation_id;
  ELSIF p_conversation_id IS NULL THEN
    INSERT INTO socialu.chat_backgrounds (student_id, conversation_id, background, asset_id)
    VALUES (me, NULL, p_background, p_asset_id)
    ON CONFLICT (student_id) WHERE conversation_id IS NULL
    DO UPDATE SET background = excluded.background, asset_id = excluded.asset_id, chosen_at = now();
  ELSE
    INSERT INTO socialu.chat_backgrounds (student_id, conversation_id, background, asset_id)
    VALUES (me, p_conversation_id, p_background, p_asset_id)
    ON CONFLICT (student_id, conversation_id) WHERE conversation_id IS NOT NULL
    DO UPDATE SET background = excluded.background, asset_id = excluded.asset_id, chosen_at = now();
  END IF;

  -- Only if nothing else still points at it: the same picture may be the background of two conversations.
  IF displaced IS NOT NULL AND displaced IS DISTINCT FROM p_asset_id
     AND NOT EXISTS (SELECT 1 FROM socialu.chat_backgrounds WHERE asset_id = displaced) THEN
    SELECT storage_key INTO removed FROM socialu.media_assets WHERE asset_id = displaced;
    DELETE FROM socialu.media_assets WHERE asset_id = displaced AND owner_id = me;
  END IF;

  RETURN public.socialu_get_chat_backgrounds(p_auth_id) || jsonb_build_object('removed', removed);
END;
$$;

-- 4. Registering the object the route has just stored.
--
-- The route cannot write socialu.media_assets itself -- the schema is not exposed, which is the point --
-- so this is the one way in, and it writes nothing the caller is trusted about: the owner comes from the
-- verified token, the context is fixed here, and the format and size are judged by the same
-- validate_media trigger every other picture in the application passes. A file the trigger refuses never
-- becomes an asset, and the route deletes the object it had already stored.
CREATE OR REPLACE FUNCTION public.socialu_add_chat_background_upload(
  p_auth_id UUID, p_storage_key TEXT, p_mime_type TEXT, p_byte_count BIGINT) RETURNS BIGINT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE me BIGINT; new_asset BIGINT;
BEGIN
  me := public.socialu_require_student(p_auth_id);
  INSERT INTO socialu.media_assets (owner_id, storage_key, upload_context, mime_type, byte_count)
  VALUES (me, p_storage_key, 'chat_background', p_mime_type, p_byte_count)
  RETURNING asset_id INTO new_asset;
  RETURN new_asset;
END;
$$;
REVOKE ALL ON FUNCTION public.socialu_add_chat_background_upload(UUID, TEXT, TEXT, BIGINT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.socialu_add_chat_background_upload(UUID, TEXT, TEXT, BIGINT) TO service_role;

REVOKE ALL ON FUNCTION public.socialu_get_chat_backgrounds(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.socialu_get_chat_backgrounds(UUID) TO service_role;
REVOKE ALL ON FUNCTION public.socialu_set_chat_background(UUID, BIGINT, TEXT, BIGINT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.socialu_set_chat_background(UUID, BIGINT, TEXT, BIGINT) TO service_role;

NOTIFY pgrst, 'reload schema';
