-- SS #1481. Rules were recorded before this correction on December 3.
-- Preserve the actual photo rows, keys, foreign keys and the legacy app API.
-- Requires the existing avatar-photo RLS helpers and PNG compatibility patch.
-- Review candidate. Kept outside migrations so a deploy cannot apply it automatically.
BEGIN;
SELECT pg_advisory_xact_lock(hashtext('ss-avatar-photo-public-rls'));
DO $move$
BEGIN
  IF to_regclass('public.avatar_photo_faces') IS NULL THEN
    ALTER TABLE socialu.avatar_photo_faces SET SCHEMA public;
  ELSIF (SELECT relkind FROM pg_class WHERE oid='public.avatar_photo_faces'::regclass) <> 'r' THEN
    RAISE EXCEPTION 'Expected the existing avatar photo table';
  END IF;
END;
$move$;

ALTER TABLE public.avatar_photo_faces ADD COLUMN IF NOT EXISTS owner_auth_id UUID
  REFERENCES auth.users(id) DEFAULT auth.uid();
UPDATE public.avatar_photo_faces f SET owner_auth_id=s.auth_user_id
FROM socialu.students s WHERE s.student_id=f.student_id
  AND f.owner_auth_id IS DISTINCT FROM s.auth_user_id;
-- Legacy unlinked rows are retained with NULL identity and are never browser-readable.
CREATE INDEX IF NOT EXISTS avatar_photo_faces_owner_auth_idx ON public.avatar_photo_faces(owner_auth_id);

CREATE OR REPLACE FUNCTION socialu.validate_public_avatar_face() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE linked UUID;
BEGIN
  SELECT auth_user_id INTO linked FROM socialu.students WHERE student_id=NEW.student_id;
  IF linked IS NULL THEN RAISE EXCEPTION 'Linked photo owner required' USING ERRCODE='23514'; END IF;
  IF NEW.owner_auth_id IS NULL THEN NEW.owner_auth_id:=linked; END IF;
  IF NEW.owner_auth_id IS DISTINCT FROM linked THEN
    RAISE EXCEPTION 'Photo owner must match the linked student' USING ERRCODE='23514';
  END IF;
  PERFORM socialu.require_media(NEW.photo_id,NEW.student_id,'avatar_face');
  RETURN NEW;
END;
$fn$;
REVOKE ALL ON FUNCTION socialu.validate_public_avatar_face() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS validate_avatar_face ON public.avatar_photo_faces;
CREATE TRIGGER validate_avatar_face BEFORE INSERT OR UPDATE ON public.avatar_photo_faces
FOR EACH ROW EXECUTE FUNCTION socialu.validate_public_avatar_face();

-- Narrow boolean lookups do not expose private student/media tables through REST.
CREATE OR REPLACE FUNCTION socialu.avatar_face_is_selected(p_student BIGINT,p_face BIGINT)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $fn$
  SELECT EXISTS(SELECT 1 FROM socialu.student_avatars a JOIN socialu.students s USING(student_id)
    WHERE a.student_id=p_student AND a.photo_face_id=p_face AND s.auth_user_id=auth.uid());
$fn$;
CREATE OR REPLACE FUNCTION socialu.avatar_face_media_is_owned(p_student BIGINT,p_media BIGINT)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $fn$
  SELECT EXISTS(SELECT 1 FROM socialu.media_assets m JOIN socialu.students s ON s.student_id=m.owner_id
    WHERE s.student_id=p_student AND s.auth_user_id=auth.uid()
      AND m.asset_id=p_media AND m.upload_context='avatar_face');
$fn$;
REVOKE ALL ON FUNCTION socialu.avatar_face_is_selected(BIGINT,BIGINT),
  socialu.avatar_face_media_is_owned(BIGINT,BIGINT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION socialu.avatar_face_is_selected(BIGINT,BIGINT),
  socialu.avatar_face_media_is_owned(BIGINT,BIGINT) TO socialu_avatar_face_access;
GRANT USAGE ON SCHEMA auth TO socialu_avatar_face_access;
GRANT EXECUTE ON FUNCTION auth.uid() TO socialu_avatar_face_access;

DROP POLICY IF EXISTS avatar_face_read_selected_owned ON public.avatar_photo_faces;
DROP POLICY IF EXISTS avatar_face_insert_owned ON public.avatar_photo_faces;
ALTER TABLE public.avatar_photo_faces ENABLE ROW LEVEL SECURITY;
CREATE POLICY avatar_face_read_selected_owned ON public.avatar_photo_faces FOR SELECT
TO socialu_avatar_face_access
USING (auth.uid()=owner_auth_id AND socialu.avatar_face_is_selected(student_id,face_id));
CREATE POLICY avatar_face_insert_owned ON public.avatar_photo_faces FOR INSERT
TO socialu_avatar_face_access
WITH CHECK (auth.uid()=owner_auth_id AND socialu.avatar_face_media_is_owned(student_id,photo_id));
REVOKE ALL ON public.avatar_photo_faces FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT (face_id,student_id,photo_id,owner_auth_id),
  INSERT (student_id,photo_id,owner_auth_id,crop_x,crop_y,crop_width,crop_height)
ON public.avatar_photo_faces TO socialu_avatar_face_access;
REVOKE ALL ON SEQUENCE public.avatar_photo_faces_face_id_seq FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SEQUENCE public.avatar_photo_faces_face_id_seq TO socialu_avatar_face_access;

-- Existing callers retain their old columns/name and cannot bypass RLS via a view.
CREATE OR REPLACE VIEW socialu.avatar_photo_faces WITH(security_invoker=true) AS
SELECT face_id,student_id,photo_id,crop_x,crop_y,crop_width,crop_height,processed_face_key
FROM public.avatar_photo_faces;
REVOKE ALL ON socialu.avatar_photo_faces FROM PUBLIC,anon,authenticated;

-- The service-only public RPC already verifies p_auth_id and resolves student_id.
-- Its non-login, non-bypass helpers set a transaction-local JWT subject, restoring it
-- even when an operation raises. Browser roles cannot execute these helpers.
CREATE OR REPLACE FUNCTION socialu.read_selected_avatar_face(p_student_id BIGINT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $read$
DECLARE previous_sub TEXT:=current_setting('request.jwt.claim.sub',true); identity UUID; result JSONB;
BEGIN
  SELECT auth_user_id INTO identity FROM socialu.students WHERE student_id=p_student_id;
  IF identity IS NULL THEN RAISE EXCEPTION 'Linked photo owner required' USING ERRCODE='42501'; END IF;
  PERFORM set_config('request.jwt.claim.sub',identity::TEXT,true);
  SELECT jsonb_build_object('id',f.face_id::TEXT,'key',m.storage_key) INTO result
  FROM public.avatar_photo_faces f JOIN socialu.media_assets m
    ON m.asset_id=f.photo_id AND m.owner_id=f.student_id WHERE f.student_id=p_student_id;
  PERFORM set_config('request.jwt.claim.sub',COALESCE(previous_sub,''),true);
  RETURN result;
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('request.jwt.claim.sub',COALESCE(previous_sub,''),true); RAISE;
END;
$read$;
CREATE OR REPLACE FUNCTION socialu.insert_owned_avatar_face(p_student_id BIGINT,p_photo_id BIGINT,p_crop JSONB)
RETURNS BIGINT LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $insert$
DECLARE previous_sub TEXT:=current_setting('request.jwt.claim.sub',true); identity UUID; face BIGINT;
BEGIN
  SELECT auth_user_id INTO identity FROM socialu.students WHERE student_id=p_student_id;
  IF identity IS NULL THEN RAISE EXCEPTION 'Linked photo owner required' USING ERRCODE='42501'; END IF;
  PERFORM set_config('request.jwt.claim.sub',identity::TEXT,true);
  INSERT INTO public.avatar_photo_faces(student_id,photo_id,owner_auth_id,crop_x,crop_y,crop_width,crop_height)
  VALUES(p_student_id,p_photo_id,identity,(p_crop->>'x')::NUMERIC,(p_crop->>'y')::NUMERIC,
    (p_crop->>'width')::NUMERIC,(p_crop->>'height')::NUMERIC);
  face:=currval('public.avatar_photo_faces_face_id_seq'::regclass);
  PERFORM set_config('request.jwt.claim.sub',COALESCE(previous_sub,''),true);
  RETURN face;
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('request.jwt.claim.sub',COALESCE(previous_sub,''),true); RAISE;
END;
$insert$;
GRANT SELECT(student_id,auth_user_id) ON socialu.students TO socialu_avatar_face_access;
ALTER FUNCTION socialu.read_selected_avatar_face(BIGINT) OWNER TO socialu_avatar_face_access;
ALTER FUNCTION socialu.insert_owned_avatar_face(BIGINT,BIGINT,JSONB) OWNER TO socialu_avatar_face_access;
REVOKE ALL ON FUNCTION socialu.read_selected_avatar_face(BIGINT),
  socialu.insert_owned_avatar_face(BIGINT,BIGINT,JSONB) FROM PUBLIC,anon,authenticated,service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
