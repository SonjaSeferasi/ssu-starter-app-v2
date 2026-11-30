-- Sprint 6: enforce policies inside the existing server-only RPCs.
BEGIN;

CREATE ROLE socialu_presence_access NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE socialu_explorer_access NOLOGIN NOINHERIT NOBYPASSRLS;
GRANT socialu_presence_access, socialu_explorer_access TO CURRENT_USER;
GRANT USAGE, CREATE ON SCHEMA socialu TO socialu_presence_access, socialu_explorer_access;

GRANT SELECT, INSERT ON socialu.game_presence_preferences TO socialu_presence_access;
GRANT UPDATE (visible) ON socialu.game_presence_preferences TO socialu_presence_access;
GRANT SELECT, INSERT, DELETE ON socialu.game_presence_sessions TO socialu_presence_access;
GRANT UPDATE (location, seen_at) ON socialu.game_presence_sessions TO socialu_presence_access;
GRANT SELECT ON socialu.world_explorer_destinations TO socialu_explorer_access;
GRANT SELECT, INSERT ON socialu.world_explorer_progress, socialu.world_explorer_runs TO socialu_explorer_access;
GRANT UPDATE (completed, best_coins, attempts, stars_earned, discovered_fact_ids, completed_at, best_time_ms)
    ON socialu.world_explorer_progress TO socialu_explorer_access;

ALTER TABLE socialu.game_presence_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE socialu.game_presence_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE socialu.world_explorer_destinations ENABLE ROW LEVEL SECURITY;
ALTER TABLE socialu.world_explorer_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE socialu.world_explorer_runs ENABLE ROW LEVEL SECURITY;

CREATE POLICY presence_preferences_select
ON socialu.game_presence_preferences FOR SELECT TO socialu_presence_access
USING (
    student_id = nullif(current_setting('socialu.presence_student', true), '')::bigint
    OR (
        visible
        AND EXISTS (
            SELECT 1
            FROM jsonb_to_recordset(coalesce(nullif(current_setting('socialu.presence_friends', true), ''), '[]')::jsonb)
                AS eligible(student_id bigint)
            WHERE eligible.student_id = game_presence_preferences.student_id
        )
    )
);

CREATE POLICY presence_preferences_insert
ON socialu.game_presence_preferences FOR INSERT TO socialu_presence_access
WITH CHECK (student_id = nullif(current_setting('socialu.presence_student', true), '')::bigint);

CREATE POLICY presence_preferences_update
ON socialu.game_presence_preferences FOR UPDATE TO socialu_presence_access
USING (student_id = nullif(current_setting('socialu.presence_student', true), '')::bigint)
WITH CHECK (student_id = nullif(current_setting('socialu.presence_student', true), '')::bigint);

CREATE POLICY presence_sessions_select
ON socialu.game_presence_sessions FOR SELECT TO socialu_presence_access
USING (
    student_id = nullif(current_setting('socialu.presence_student', true), '')::bigint
    OR (
        seen_at > statement_timestamp() - interval '60 seconds'
        AND EXISTS (
            SELECT 1 FROM socialu.game_presence_preferences AS preference
            WHERE preference.student_id = game_presence_sessions.student_id AND preference.visible
        )
    )
);

CREATE POLICY presence_sessions_insert
ON socialu.game_presence_sessions FOR INSERT TO socialu_presence_access
WITH CHECK (
    student_id = nullif(current_setting('socialu.presence_student', true), '')::bigint
    AND EXISTS (
        SELECT 1 FROM socialu.game_presence_preferences AS preference
        WHERE preference.student_id = game_presence_sessions.student_id AND preference.visible
    )
);

CREATE POLICY presence_sessions_update
ON socialu.game_presence_sessions FOR UPDATE TO socialu_presence_access
USING (student_id = nullif(current_setting('socialu.presence_student', true), '')::bigint)
WITH CHECK (
    student_id = nullif(current_setting('socialu.presence_student', true), '')::bigint
    AND EXISTS (
        SELECT 1 FROM socialu.game_presence_preferences AS preference
        WHERE preference.student_id = game_presence_sessions.student_id AND preference.visible
    )
);

CREATE POLICY presence_sessions_delete
ON socialu.game_presence_sessions FOR DELETE TO socialu_presence_access
USING (student_id = nullif(current_setting('socialu.presence_student', true), '')::bigint);

CREATE POLICY explorer_destinations_select
ON socialu.world_explorer_destinations FOR SELECT TO socialu_explorer_access
USING (nullif(current_setting('socialu.explorer_student', true), '') IS NOT NULL);

CREATE POLICY explorer_progress_select
ON socialu.world_explorer_progress FOR SELECT TO socialu_explorer_access
USING (student_id = nullif(current_setting('socialu.explorer_student', true), '')::bigint);

CREATE POLICY explorer_progress_insert
ON socialu.world_explorer_progress FOR INSERT TO socialu_explorer_access
WITH CHECK (student_id = nullif(current_setting('socialu.explorer_student', true), '')::bigint);

CREATE POLICY explorer_progress_update
ON socialu.world_explorer_progress FOR UPDATE TO socialu_explorer_access
USING (student_id = nullif(current_setting('socialu.explorer_student', true), '')::bigint)
WITH CHECK (student_id = nullif(current_setting('socialu.explorer_student', true), '')::bigint);

CREATE POLICY explorer_runs_select
ON socialu.world_explorer_runs FOR SELECT TO socialu_explorer_access
USING (student_id = nullif(current_setting('socialu.explorer_student', true), '')::bigint);

CREATE POLICY explorer_runs_insert
ON socialu.world_explorer_runs FOR INSERT TO socialu_explorer_access
WITH CHECK (student_id = nullif(current_setting('socialu.explorer_student', true), '')::bigint);

-- The RPC alone resolves the account, locks it, and determines eligible
-- friends. The helper only receives those server-derived inputs.
CREATE FUNCTION socialu.game_presence_with_rls(
    me bigint, eligible_friends jsonb, p_action text, p_session uuid, p_location text, p_visible boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, socialu, pg_temp AS $presence$
DECLARE
  enabled boolean; stamp timestamptz; friends jsonb; result jsonb;
  previous_student text := current_setting('socialu.presence_student', true);
  previous_friends text := current_setting('socialu.presence_friends', true);
BEGIN
  PERFORM set_config('socialu.presence_student', me::text, true);
  PERFORM set_config('socialu.presence_friends', eligible_friends::text, true);
  stamp := clock_timestamp();
  SELECT visible INTO enabled FROM socialu.game_presence_preferences WHERE student_id=me;
  enabled := coalesce(enabled,false);
  DELETE FROM socialu.game_presence_sessions WHERE student_id=me AND seen_at <= stamp - interval '60 seconds';
  IF p_action='visibility' THEN
    IF p_visible IS NULL THEN RAISE EXCEPTION 'Visibility required' USING ERRCODE='22023'; END IF;
    INSERT INTO socialu.game_presence_preferences VALUES(me,p_visible)
      ON CONFLICT(student_id) DO UPDATE SET visible=EXCLUDED.visible;
    enabled := p_visible;
    IF NOT enabled THEN DELETE FROM socialu.game_presence_sessions WHERE student_id=me; END IF;
  ELSIF p_action IN ('heartbeat','leave') THEN
    IF p_session IS NULL THEN RAISE EXCEPTION 'Session required' USING ERRCODE='22023'; END IF;
    IF p_action='leave' THEN
      DELETE FROM socialu.game_presence_sessions WHERE student_id=me AND session_id=p_session;
    ELSE
      IF p_location IS NULL OR p_location NOT IN ('game-room','jumpyland','dormspace','world-explorer') THEN
        RAISE EXCEPTION 'Invalid game' USING ERRCODE='22023';
      END IF;
      IF enabled THEN
        INSERT INTO socialu.game_presence_sessions VALUES(me,p_session,p_location,stamp)
          ON CONFLICT(student_id,session_id) DO UPDATE SET location=EXCLUDED.location,seen_at=EXCLUDED.seen_at;
        DELETE FROM socialu.game_presence_sessions WHERE student_id=me AND session_id IN (
          SELECT session_id FROM socialu.game_presence_sessions WHERE student_id=me ORDER BY seen_at DESC,session_id OFFSET 32
        );
      END IF;
    END IF;
  END IF;
  -- Do not return other students' presence from mutation requests.
  IF p_action <> 'read' THEN
    result := jsonb_build_object('visible',enabled);
  ELSE
    SELECT coalesce(jsonb_agg(jsonb_build_object('username',s.username,'name',s.display_name,
      'location',live.location,'expiresAt',live.seen_at+interval '60 seconds') ORDER BY lower(s.display_name),s.student_id),'[]'::jsonb)
  INTO friends FROM jsonb_to_recordset(eligible_friends) AS s(student_id bigint, username text, display_name text)
  JOIN socialu.game_presence_preferences pref ON pref.student_id=s.student_id AND pref.visible
  JOIN LATERAL (SELECT location,seen_at FROM socialu.game_presence_sessions gs
    WHERE gs.student_id=s.student_id AND gs.seen_at>stamp-interval '60 seconds'
    ORDER BY seen_at DESC,session_id LIMIT 1) live ON true;
    result := jsonb_build_object('visible',enabled,'serverTime',stamp,'friends',friends);
  END IF;
  PERFORM set_config('socialu.presence_student', coalesce(previous_student, ''), true);
  PERFORM set_config('socialu.presence_friends', coalesce(previous_friends, '[]'), true);
  RETURN result;
END;
$presence$;

CREATE FUNCTION socialu.world_explorer_with_rls(me bigint, p_action text, p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, socialu, pg_temp AS $passport$
DECLARE
 previous_student text := current_setting('socialu.explorer_student', true);
 item RECORD; destination RECORD; summary JSONB;
 incoming JSONB; answer JSONB; coin_count INTEGER; star_count INTEGER; attempt_count INTEGER;
 complete BOOLEAN; facts TEXT[]; stamp TIMESTAMPTZ; duration INTEGER;
 fresh_run INTEGER:=0; increment_attempt BOOLEAN:=FALSE; run_country TEXT;
BEGIN
 PERFORM set_config('socialu.explorer_student', me::text, true);
 IF p_action NOT IN ('read','merge','result') THEN RAISE EXCEPTION 'Invalid passport action' USING ERRCODE='22023'; END IF;
 IF jsonb_typeof(p_payload) IS DISTINCT FROM 'object' OR octet_length(p_payload::TEXT)>250000 THEN
  RAISE EXCEPTION 'Invalid passport payload' USING ERRCODE='22023';
 END IF;

 IF p_action='merge' THEN
  IF p_payload->>'version' IS DISTINCT FROM '1' OR jsonb_typeof(p_payload->'countries') IS DISTINCT FROM 'object'
     OR p_payload-ARRAY['version','countries']<>'{}'::JSONB THEN
   RAISE EXCEPTION 'Invalid passport snapshot' USING ERRCODE='22023';
  END IF;
  incoming:=p_payload->'countries';
 ELSIF p_action='result' THEN
  IF p_payload-ARRAY['code','runId','completed','coins','stars','elapsedMs','discoveryFound']<>'{}'::JSONB
     OR jsonb_typeof(p_payload->'runId') IS DISTINCT FROM 'string'
     OR p_payload->>'runId' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
     OR jsonb_typeof(p_payload->'completed') IS DISTINCT FROM 'boolean'
     OR jsonb_typeof(p_payload->'discoveryFound') IS DISTINCT FROM 'boolean'
     OR jsonb_typeof(p_payload->'coins') IS DISTINCT FROM 'number'
     OR p_payload->>'coins' !~ '^\d+$'
     OR jsonb_typeof(p_payload->'stars') IS DISTINCT FROM 'number'
     OR p_payload->>'stars' !~ '^\d+$'
     OR jsonb_typeof(p_payload->'elapsedMs') IS DISTINCT FROM 'number'
     OR p_payload->>'elapsedMs' !~ '^\d+$' THEN
   RAISE EXCEPTION 'Invalid country result' USING ERRCODE='22023';
  END IF;
  SELECT * INTO destination FROM socialu.world_explorer_destinations WHERE code=p_payload->>'code';
  IF NOT FOUND OR (p_payload->>'coins')::NUMERIC>10000 OR (p_payload->>'stars')::NUMERIC>3 OR (p_payload->>'elapsedMs')::NUMERIC>86400000 THEN
   RAISE EXCEPTION 'Invalid country result' USING ERRCODE='22023';
  END IF;
  INSERT INTO socialu.world_explorer_runs(student_id,run_id,country_id)
   VALUES(me,(p_payload->>'runId')::UUID,destination.country_id) ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS fresh_run=ROW_COUNT;
  IF fresh_run=0 THEN
   SELECT country_id INTO run_country FROM socialu.world_explorer_runs WHERE student_id=me AND run_id=(p_payload->>'runId')::UUID;
   IF run_country<>destination.country_id THEN RAISE EXCEPTION 'Run already belongs to another destination' USING ERRCODE='22023'; END IF;
   incoming:='{}'::JSONB;
  ELSE
   increment_attempt:=TRUE;
   incoming:=jsonb_build_object(destination.code,jsonb_build_object(
    'completed',p_payload->'completed','bestCoins',p_payload->'coins','starsEarned',p_payload->'stars','attempts',1,
    'discoveredFactIds',CASE WHEN (p_payload->>'discoveryFound')::BOOLEAN THEN jsonb_build_array(destination.discovery_id) ELSE '[]'::JSONB END,
    'completedAt',CASE WHEN (p_payload->>'completed')::BOOLEAN THEN to_jsonb(NOW()) ELSE 'null'::JSONB END,
    'bestTimeMs',CASE WHEN (p_payload->>'completed')::BOOLEAN AND (p_payload->>'elapsedMs')::INTEGER>0 THEN p_payload->'elapsedMs' ELSE 'null'::JSONB END));
  END IF;
 ELSE incoming:='{}'::JSONB;
 END IF;

 FOR item IN SELECT key,value FROM jsonb_each(incoming) LOOP
  SELECT * INTO destination FROM socialu.world_explorer_destinations WHERE code=item.key;
  summary:=item.value;
  IF NOT FOUND OR jsonb_typeof(summary) IS DISTINCT FROM 'object'
     OR summary-ARRAY['completed','bestCoins','attempts','starsEarned','discoveredFactIds','completedAt','bestTimeMs']<>'{}'::JSONB
     OR jsonb_typeof(summary->'completed') IS DISTINCT FROM 'boolean'
     OR jsonb_typeof(summary->'bestCoins') IS DISTINCT FROM 'number' OR summary->>'bestCoins' !~ '^\d+$'
     OR jsonb_typeof(summary->'attempts') IS DISTINCT FROM 'number' OR summary->>'attempts' !~ '^\d+$'
     OR jsonb_typeof(summary->'starsEarned') IS DISTINCT FROM 'number' OR summary->>'starsEarned' !~ '^\d+$'
     OR jsonb_typeof(summary->'discoveredFactIds') IS DISTINCT FROM 'array' THEN
   RAISE EXCEPTION 'Invalid country summary' USING ERRCODE='22023';
  END IF;
  IF (summary->>'bestCoins')::NUMERIC>10000 OR (summary->>'attempts')::NUMERIC>1000000 OR (summary->>'starsEarned')::NUMERIC>3
     OR jsonb_array_length(summary->'discoveredFactIds')>1
     OR EXISTS(SELECT 1 FROM jsonb_array_elements(summary->'discoveredFactIds') f WHERE jsonb_typeof(f)<>'string' OR f#>>'{}'<>destination.discovery_id) THEN
   RAISE EXCEPTION 'Invalid country summary bounds' USING ERRCODE='22023';
  END IF;
  coin_count:=(summary->>'bestCoins')::INTEGER;star_count:=(summary->>'starsEarned')::INTEGER;
  attempt_count:=(summary->>'attempts')::INTEGER;complete:=(summary->>'completed')::BOOLEAN;
  facts:=CASE WHEN jsonb_array_length(summary->'discoveredFactIds')=1 THEN ARRAY[destination.discovery_id] ELSE '{}'::TEXT[] END;
  stamp:=NULL;duration:=NULL;
  IF complete AND summary->>'completedAt' IS NOT NULL THEN
   BEGIN stamp:=(summary->>'completedAt')::TIMESTAMPTZ;
   EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'Invalid completion date' USING ERRCODE='22023'; END;
   IF stamp<'2000-01-01'::TIMESTAMPTZ OR stamp>='2101-01-01'::TIMESTAMPTZ THEN RAISE EXCEPTION 'Invalid completion date' USING ERRCODE='22023'; END IF;
  END IF;
  IF complete AND summary->>'bestTimeMs' IS NOT NULL THEN
   IF jsonb_typeof(summary->'bestTimeMs')<>'number' OR summary->>'bestTimeMs' !~ '^\d+$' OR (summary->>'bestTimeMs')::NUMERIC NOT BETWEEN 1 AND 86400000 THEN
    RAISE EXCEPTION 'Invalid completion time' USING ERRCODE='22023';
   END IF;
   duration:=(summary->>'bestTimeMs')::INTEGER;
  END IF;
  INSERT INTO socialu.world_explorer_progress AS saved(student_id,country_id,level_id,completed,best_coins,attempts,stars_earned,discovered_fact_ids,completed_at,best_time_ms)
   VALUES(me,destination.country_id,destination.level_id,complete,coin_count,attempt_count,star_count,facts,stamp,duration)
   ON CONFLICT(student_id,country_id) DO UPDATE SET
    completed=saved.completed OR EXCLUDED.completed,
    best_coins=GREATEST(saved.best_coins,EXCLUDED.best_coins),
    attempts=CASE WHEN increment_attempt THEN LEAST(1000000,saved.attempts+1) ELSE GREATEST(saved.attempts,EXCLUDED.attempts) END,
    stars_earned=GREATEST(saved.stars_earned,EXCLUDED.stars_earned),
    discovered_fact_ids=CASE WHEN cardinality(saved.discovered_fact_ids)>0 THEN saved.discovered_fact_ids ELSE EXCLUDED.discovered_fact_ids END,
    completed_at=LEAST(saved.completed_at,EXCLUDED.completed_at),best_time_ms=LEAST(saved.best_time_ms,EXCLUDED.best_time_ms);
 END LOOP;
 SELECT jsonb_build_object('version',1,'countries',COALESCE(jsonb_object_agg(d.code,
  jsonb_build_object('completed',p.completed,'bestCoins',p.best_coins,'attempts',p.attempts,'starsEarned',p.stars_earned,'discoveredFactIds',to_jsonb(p.discovered_fact_ids))
  ||jsonb_strip_nulls(jsonb_build_object('completedAt',p.completed_at,'bestTimeMs',p.best_time_ms))),'{}'::JSONB)) INTO answer
  FROM socialu.world_explorer_progress p JOIN socialu.world_explorer_destinations d USING(country_id) WHERE p.student_id=me;
 PERFORM set_config('socialu.explorer_student', coalesce(previous_student, ''), true);
 RETURN answer;
END;
$passport$;

REVOKE ALL ON FUNCTION socialu.game_presence_with_rls(bigint,jsonb,text,uuid,text,boolean)
    FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION socialu.world_explorer_with_rls(bigint,text,jsonb)
    FROM PUBLIC, anon, authenticated, service_role;
ALTER FUNCTION socialu.game_presence_with_rls(bigint,jsonb,text,uuid,text,boolean) OWNER TO socialu_presence_access;
ALTER FUNCTION socialu.world_explorer_with_rls(bigint,text,jsonb) OWNER TO socialu_explorer_access;
GRANT EXECUTE ON FUNCTION socialu.game_presence_with_rls(bigint,jsonb,text,uuid,text,boolean) TO CURRENT_USER;
GRANT EXECUTE ON FUNCTION socialu.world_explorer_with_rls(bigint,text,jsonb) TO CURRENT_USER;
REVOKE CREATE ON SCHEMA socialu FROM socialu_presence_access, socialu_explorer_access;

CREATE OR REPLACE FUNCTION public.socialu_game_presence(
    p_auth_id uuid, p_action text DEFAULT 'read', p_session uuid DEFAULT NULL,
    p_location text DEFAULT NULL, p_visible boolean DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, socialu, pg_temp AS $presence$
DECLARE
    me bigint;
    eligible_friends jsonb := '[]'::jsonb;
BEGIN
    me := public.socialu_require_student(p_auth_id);
    IF p_action IS NULL OR p_action NOT IN ('read','visibility','heartbeat','leave') THEN
        RAISE EXCEPTION 'Invalid presence action' USING ERRCODE = '22023';
    END IF;
    PERFORM 1 FROM socialu.students WHERE student_id = me FOR UPDATE;
    IF p_action = 'read' THEN
        SELECT coalesce(jsonb_agg(jsonb_build_object(
            'student_id', s.student_id, 'username', s.username,
            'display_name', coalesce(sp.display_name, s.full_name)
        )), '[]'::jsonb)
        INTO eligible_friends
        FROM socialu.students s
        LEFT JOIN socialu.student_profiles sp ON sp.student_id = s.student_id
        WHERE s.student_id <> me AND s.is_active AND s.email_verified_at IS NOT NULL AND NOT s.reverification_required
          AND socialu.are_friends(me, s.student_id) AND NOT socialu.is_blocked(me, s.student_id);
    END IF;
    RETURN socialu.game_presence_with_rls(me, eligible_friends, p_action, p_session, p_location, p_visible);
END;
$presence$;

CREATE OR REPLACE FUNCTION public.socialu_world_explorer(
    p_action text, p_auth_id uuid, p_payload jsonb DEFAULT '{}'::jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, socialu, pg_temp AS $passport$
DECLARE
    profile jsonb;
BEGIN
    profile := public.socialu_account('read', p_auth_id);
    IF profile IS NULL THEN
        RAISE EXCEPTION 'Linked active account required' USING ERRCODE = '42501';
    END IF;
    RETURN socialu.world_explorer_with_rls((profile->>'id')::bigint, p_action, p_payload);
END;
$passport$;

REVOKE ALL ON FUNCTION public.socialu_game_presence(uuid,text,uuid,text,boolean)
    FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.socialu_world_explorer(text,uuid,jsonb)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.socialu_game_presence(uuid,text,uuid,text,boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.socialu_world_explorer(text,uuid,jsonb) TO service_role;

REVOKE socialu_presence_access, socialu_explorer_access FROM CURRENT_USER;
NOTIFY pgrst, 'reload schema';
COMMIT;
