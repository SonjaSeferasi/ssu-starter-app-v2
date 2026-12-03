-- SRS-609.14-609.16: accept transparent PNGs without replacing existing owner/RLS helpers.
-- Patch the installed function so later ownership fixes and grants remain intact.
BEGIN;
DO $patch$
DECLARE original TEXT; updated TEXT;
BEGIN
 original := pg_get_functiondef('public.socialu_avatar_photo(uuid,text,bigint,jsonb)'::regprocedure);
 IF position('\.(jpg|png)$' IN original)>0 AND position('THEN ''image/png''' IN original)>0 THEN
   RETURN; -- Already installed, including the verified hosted update.
 END IF;
 updated := replace(original, $old$\.jpg$$old$, $new$\.(jpg|png)$$new$);
 updated := regexp_replace(updated, $old$'avatar_face',\s*'image/jpeg',\s*p_bytes$old$,
   $new$'avatar_face', CASE WHEN p_key LIKE '%.png' THEN 'image/png' ELSE 'image/jpeg' END, p_bytes$new$);
 IF updated=original OR position('\.(jpg|png)$' IN updated)=0 OR position('THEN ''image/png''' IN updated)=0 THEN
   RAISE EXCEPTION 'Unexpected avatar photo function; no changes applied';
 END IF;
 EXECUTE updated;
END;
$patch$;
NOTIFY pgrst, 'reload schema';
COMMIT;
