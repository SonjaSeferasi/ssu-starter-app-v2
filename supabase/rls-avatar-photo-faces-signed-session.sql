-- Apply after the avatar photo RLS and PNG scripts. Deploy the app after this SQL.
-- Browser roles keep no direct table access. Only the server can stage a normalized upload.
BEGIN;

CREATE TABLE IF NOT EXISTS socialu.avatar_photo_pending_saves (
  save_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_uid uuid NOT NULL,
  storage_key text NOT NULL,
  byte_count bigint NOT NULL CHECK (byte_count BETWEEN 1 AND 500000),
  crop jsonb NOT NULL,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '5 minutes'
);
CREATE INDEX IF NOT EXISTS avatar_photo_pending_saves_expiry
ON socialu.avatar_photo_pending_saves (expires_at);
ALTER TABLE socialu.avatar_photo_pending_saves ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON socialu.avatar_photo_pending_saves FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION socialu.avatar_photo_matches_request(p_student_id bigint)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $owner$
  SELECT CASE
    WHEN auth.uid() IS NOT NULL THEN EXISTS (
      SELECT 1 FROM socialu.students s
      WHERE s.student_id = p_student_id AND s.auth_user_id = auth.uid()
    )
    -- Keep the previous server-only RPC working during deployment and rollback.
    ELSE p_student_id = nullif(current_setting('socialu.avatar_face_student', true), '')::bigint
  END;
$owner$;
REVOKE ALL ON FUNCTION socialu.avatar_photo_matches_request(bigint) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION socialu.avatar_photo_matches_request(bigint) TO socialu_avatar_face_access;

DROP POLICY IF EXISTS avatar_face_read_selected_owned ON socialu.avatar_photo_faces;
CREATE POLICY avatar_face_read_selected_owned ON socialu.avatar_photo_faces
FOR SELECT TO socialu_avatar_face_access
USING (socialu.avatar_photo_matches_request(student_id) AND EXISTS (
  SELECT 1 FROM socialu.student_avatars a
  WHERE a.student_id = avatar_photo_faces.student_id AND a.photo_face_id = avatar_photo_faces.face_id
));
DROP POLICY IF EXISTS avatar_face_insert_owned ON socialu.avatar_photo_faces;
CREATE POLICY avatar_face_insert_owned ON socialu.avatar_photo_faces
FOR INSERT TO socialu_avatar_face_access
WITH CHECK (socialu.avatar_photo_matches_request(student_id) AND EXISTS (
  SELECT 1 FROM socialu.media_assets m WHERE m.asset_id = avatar_photo_faces.photo_id
    AND m.owner_id = avatar_photo_faces.student_id AND m.upload_context = 'avatar_face'
));

CREATE OR REPLACE FUNCTION public.socialu_stage_avatar_photo(
  p_owner_uid uuid, p_key text, p_bytes bigint, p_crop jsonb
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $stage$
DECLARE ticket uuid;
BEGIN
  DELETE FROM socialu.avatar_photo_pending_saves WHERE expires_at <= now();
  INSERT INTO socialu.avatar_photo_pending_saves(owner_uid,storage_key,byte_count,crop)
  VALUES(p_owner_uid,p_key,p_bytes,p_crop) RETURNING save_id INTO ticket;
  RETURN ticket;
END;
$stage$;
REVOKE ALL ON FUNCTION public.socialu_stage_avatar_photo(uuid,text,bigint,jsonb)
FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.socialu_stage_avatar_photo(uuid,text,bigint,jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.socialu_avatar_photo_session(p_save_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $session$
DECLARE
  uid uuid := auth.uid();
  claims jsonb := auth.jwt();
  pending socialu.avatar_photo_pending_saves%ROWTYPE;
BEGIN
  IF uid IS NULL OR claims->>'session_id' IS NULL OR claims->>'iat' IS NULL OR
    public.socialu_session_guard('check',uid,(claims->>'session_id')::uuid,
      to_timestamp((claims->>'iat')::double precision)) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Active session required' USING ERRCODE = '42501';
  END IF;
  IF p_save_id IS NULL THEN RETURN public.socialu_avatar_photo(uid); END IF;
  DELETE FROM socialu.avatar_photo_pending_saves
  WHERE save_id=p_save_id AND owner_uid=uid AND expires_at > now()
  RETURNING * INTO pending;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Photo preparation expired or unavailable' USING ERRCODE = '42501';
  END IF;
  RETURN public.socialu_avatar_photo(uid,pending.storage_key,pending.byte_count,pending.crop);
END;
$session$;
REVOKE ALL ON FUNCTION public.socialu_avatar_photo_session(uuid)
FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.socialu_avatar_photo_session(uuid) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
