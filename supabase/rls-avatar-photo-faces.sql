-- Sprint 6, SS, issue #1379. Apply after 20261117060000_avatar_photo_faces.sql.
BEGIN;

-- The public RPC's owner can bypass RLS. Run only its face-table operations
-- through private helpers owned by a role that does not own the table.
DO $role$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'socialu_avatar_face_access') THEN
        CREATE ROLE socialu_avatar_face_access NOLOGIN NOINHERIT NOBYPASSRLS;
    END IF;
    IF EXISTS (
        SELECT FROM pg_roles
        WHERE rolname = 'socialu_avatar_face_access'
          AND (rolcanlogin OR rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication)
    ) OR (SELECT tableowner FROM pg_tables
          WHERE schemaname = 'socialu' AND tablename = 'avatar_photo_faces') = 'socialu_avatar_face_access' THEN
        RAISE EXCEPTION 'The avatar face role must be a restricted non-owner role';
    END IF;
END;
$role$;

GRANT socialu_avatar_face_access TO CURRENT_USER;
GRANT USAGE, CREATE ON SCHEMA socialu TO socialu_avatar_face_access;
GRANT SELECT (student_id, face_id, photo_id),
      INSERT (student_id, photo_id, crop_x, crop_y, crop_width, crop_height)
    ON socialu.avatar_photo_faces TO socialu_avatar_face_access;
GRANT SELECT (student_id, photo_face_id) ON socialu.student_avatars TO socialu_avatar_face_access;
GRANT SELECT (asset_id, owner_id, storage_key, upload_context) ON socialu.media_assets TO socialu_avatar_face_access;
GRANT USAGE ON SEQUENCE socialu.avatar_photo_faces_face_id_seq TO socialu_avatar_face_access;
GRANT EXECUTE ON FUNCTION socialu.require_media(BIGINT, BIGINT, TEXT) TO socialu_avatar_face_access;

ALTER TABLE socialu.avatar_photo_faces ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS avatar_face_read_selected_owned ON socialu.avatar_photo_faces;
CREATE POLICY avatar_face_read_selected_owned ON socialu.avatar_photo_faces
    FOR SELECT TO socialu_avatar_face_access
    USING (
        student_id = NULLIF(current_setting('socialu.avatar_face_student', true), '')::BIGINT
        AND EXISTS (
            SELECT 1 FROM socialu.student_avatars AS avatar
            WHERE avatar.student_id = avatar_photo_faces.student_id
              AND avatar.photo_face_id = avatar_photo_faces.face_id
        )
    );

DROP POLICY IF EXISTS avatar_face_insert_owned ON socialu.avatar_photo_faces;
CREATE POLICY avatar_face_insert_owned ON socialu.avatar_photo_faces
    FOR INSERT TO socialu_avatar_face_access
    WITH CHECK (
        student_id = NULLIF(current_setting('socialu.avatar_face_student', true), '')::BIGINT
        AND EXISTS (
            SELECT 1 FROM socialu.media_assets AS media
            WHERE media.asset_id = avatar_photo_faces.photo_id
              AND media.owner_id = avatar_photo_faces.student_id
              AND media.upload_context = 'avatar_face'
        )
    );

-- Each helper gets the verified student from the service-only RPC. It restores
-- the caller's transaction-local setting before returning, including on pooled connections.
CREATE OR REPLACE FUNCTION socialu.read_selected_avatar_face(p_student_id BIGINT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $read$
DECLARE
    previous_student TEXT := current_setting('socialu.avatar_face_student', true);
    result JSONB;
BEGIN
    PERFORM set_config('socialu.avatar_face_student', p_student_id::TEXT, true);
    SELECT jsonb_build_object('id', face.face_id::TEXT, 'key', media.storage_key) INTO result
    FROM socialu.avatar_photo_faces AS face
    JOIN socialu.media_assets AS media ON media.asset_id = face.photo_id AND media.owner_id = face.student_id
    WHERE face.student_id = p_student_id;
    PERFORM set_config('socialu.avatar_face_student', COALESCE(previous_student, ''), true);
    RETURN result;
END;
$read$;

CREATE OR REPLACE FUNCTION socialu.insert_owned_avatar_face(p_student_id BIGINT, p_photo_id BIGINT, p_crop JSONB)
RETURNS BIGINT LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $insert$
DECLARE
    previous_student TEXT := current_setting('socialu.avatar_face_student', true);
    face_id BIGINT;
BEGIN
    PERFORM set_config('socialu.avatar_face_student', p_student_id::TEXT, true);
    INSERT INTO socialu.avatar_photo_faces (student_id, photo_id, crop_x, crop_y, crop_width, crop_height)
    VALUES (p_student_id, p_photo_id, (p_crop->>'x')::NUMERIC, (p_crop->>'y')::NUMERIC,
            (p_crop->>'width')::NUMERIC, (p_crop->>'height')::NUMERIC);

    -- The new face is still unselected, so the SELECT policy hides it from RETURNING.
    face_id := currval('socialu.avatar_photo_faces_face_id_seq'::REGCLASS);
    PERFORM set_config('socialu.avatar_face_student', COALESCE(previous_student, ''), true);
    RETURN face_id;
END;
$insert$;

ALTER FUNCTION socialu.read_selected_avatar_face(BIGINT) OWNER TO socialu_avatar_face_access;
ALTER FUNCTION socialu.insert_owned_avatar_face(BIGINT, BIGINT, JSONB) OWNER TO socialu_avatar_face_access;
REVOKE CREATE ON SCHEMA socialu FROM socialu_avatar_face_access;
REVOKE ALL ON FUNCTION socialu.read_selected_avatar_face(BIGINT),
    socialu.insert_owned_avatar_face(BIGINT, BIGINT, JSONB) FROM PUBLIC, anon, authenticated, service_role;

-- Keep the existing service-only RPC signature, validation, and atomic avatar save.
CREATE OR REPLACE FUNCTION public.socialu_avatar_photo(
    p_auth_id UUID, p_key TEXT DEFAULT NULL, p_bytes BIGINT DEFAULT NULL, p_crop JSONB DEFAULT NULL
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, socialu, pg_temp AS $photo$
DECLARE
    profile JSONB;
    student BIGINT;
    asset BIGINT;
    face BIGINT;
BEGIN
    profile := public.socialu_account('read', p_auth_id);
    IF profile IS NULL THEN
        RAISE EXCEPTION 'Linked account required' USING ERRCODE = '42501';
    END IF;
    student := (profile->>'id')::BIGINT;

    IF p_key IS NOT NULL THEN
        IF p_key !~ ('^avatar-face/' || p_auth_id::TEXT || '/[0-9a-f-]{36}\.jpg$')
            OR p_bytes IS NULL OR p_bytes NOT BETWEEN 1 AND 500000
            OR p_crop IS NULL OR jsonb_typeof(p_crop) <> 'object'
            OR jsonb_typeof(p_crop->'x') IS DISTINCT FROM 'number'
            OR jsonb_typeof(p_crop->'y') IS DISTINCT FROM 'number'
            OR jsonb_typeof(p_crop->'width') IS DISTINCT FROM 'number'
            OR jsonb_typeof(p_crop->'height') IS DISTINCT FROM 'number'
            OR (p_crop->>'x')::NUMERIC < 0 OR (p_crop->>'y')::NUMERIC < 0
            OR (p_crop->>'width')::NUMERIC <= 0 OR (p_crop->>'height')::NUMERIC <= 0
            OR (p_crop->>'x')::NUMERIC + (p_crop->>'width')::NUMERIC > 1
            OR (p_crop->>'y')::NUMERIC + (p_crop->>'height')::NUMERIC > 1 THEN
            RAISE EXCEPTION 'Invalid photograph' USING ERRCODE = '22023';
        END IF;

        PERFORM public.socialu_game_room('read', p_auth_id);
        IF NOT EXISTS (SELECT 1 FROM socialu.student_avatars WHERE student_id = student) THEN
            RAISE EXCEPTION 'Choose an available outfit first' USING ERRCODE = '22023';
        END IF;

        INSERT INTO socialu.media_assets (owner_id, storage_key, upload_context, mime_type, byte_count)
        VALUES (student, p_key, 'avatar_face', 'image/jpeg', p_bytes)
        RETURNING asset_id INTO asset;

        face := socialu.insert_owned_avatar_face(student, asset, p_crop);
        UPDATE socialu.student_avatars SET default_face_id = NULL, photo_face_id = face WHERE student_id = student;
    END IF;

    RETURN socialu.read_selected_avatar_face(student);
END;
$photo$;

-- CREATE OR REPLACE retains the public RPC's owner. Grant the private entry
-- points to that owner even when the deployment role and RPC owner differ.
DO $grant_helpers$
DECLARE
    rpc_owner NAME;
BEGIN
    SELECT pg_get_userbyid(proowner) INTO STRICT rpc_owner
    FROM pg_proc WHERE oid = 'public.socialu_avatar_photo(UUID,TEXT,BIGINT,JSONB)'::REGPROCEDURE;
    EXECUTE format('GRANT EXECUTE ON FUNCTION socialu.read_selected_avatar_face(BIGINT), '
                   'socialu.insert_owned_avatar_face(BIGINT,BIGINT,JSONB) TO %I', rpc_owner);
END;
$grant_helpers$;

REVOKE ALL ON FUNCTION public.socialu_avatar_photo(UUID, TEXT, BIGINT, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.socialu_avatar_photo(UUID, TEXT, BIGINT, JSONB) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
