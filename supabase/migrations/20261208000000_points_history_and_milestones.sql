-- DP shared points completion. Approved by Darrin on 8 December 2026.
-- Forward-only: existing ledger amounts are never rewritten or backfilled.
BEGIN;
UPDATE socialu.reward_rules r SET is_current=false
FROM (VALUES (7,50),(14,100),(30,250)) AS approved(days,points)
WHERE r.category='streak_milestone' AND r.is_current
  AND r.milestone_days=approved.days AND r.points_per_unit<>approved.points;
INSERT INTO socialu.reward_rules(category,points_per_unit,milestone_days,eligibility_text)
SELECT 'streak_milestone',points,days,'Bonus when a shared streak first reaches '||days||' qualifying days.'
FROM (VALUES (7,50),(14,100),(30,250)) AS approved(days,points)
WHERE NOT EXISTS (SELECT 1 FROM socialu.reward_rules r
  WHERE r.category='streak_milestone' AND r.milestone_days=approved.days AND r.is_current);

CREATE OR REPLACE FUNCTION socialu.credit_streak_milestone() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE qualified bigint;
BEGIN
  -- All participation writers and spending serialize on the same account row.
  PERFORM 1 FROM socialu.students WHERE student_id=NEW.student_id FOR UPDATE;
  SELECT count(*) INTO qualified FROM socialu.participation_days
    WHERE student_id=NEW.student_id AND streak_id=NEW.streak_id AND state='played';
  IF qualified IN (7,14,30) THEN
    INSERT INTO socialu.point_transactions
      (student_id,category,points_change,action_key,reward_rule_id,reward_units,streak_id,milestone_days)
    SELECT NEW.student_id,'streak_milestone',r.points_per_unit,gen_random_uuid(),r.rule_id,1,NEW.streak_id,r.milestone_days
    FROM socialu.reward_rules r WHERE r.category='streak_milestone' AND r.is_current AND r.milestone_days=qualified
    ON CONFLICT (student_id,streak_id,milestone_days) WHERE category='streak_milestone' DO NOTHING;
    IF NOT FOUND AND NOT EXISTS (SELECT 1 FROM socialu.point_transactions
      WHERE student_id=NEW.student_id AND streak_id=NEW.streak_id AND milestone_days=qualified AND category='streak_milestone')
    THEN RAISE EXCEPTION 'Milestone reward configuration is unavailable'; END IF;
  END IF;
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION socialu.credit_streak_milestone() FROM PUBLIC,anon,authenticated,service_role;
DROP TRIGGER IF EXISTS credit_streak_milestone ON socialu.participation_days;
CREATE TRIGGER credit_streak_milestone AFTER INSERT ON socialu.participation_days
FOR EACH ROW WHEN (NEW.state='played') EXECUTE FUNCTION socialu.credit_streak_milestone();

CREATE OR REPLACE FUNCTION public.socialu_points_history(p_auth_id uuid,p_before bigint DEFAULT NULL,p_limit integer DEFAULT 30)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE student bigint:=public.socialu_require_student(p_auth_id); result jsonb;
BEGIN
  IF p_limit IS NULL OR p_limit<1 OR p_limit>50 OR (p_before IS NOT NULL AND p_before<1)
  THEN RAISE EXCEPTION 'Invalid history page' USING ERRCODE='22023'; END IF;
  WITH page AS (
    SELECT h.*, item.name AS item_name, s.status AS snipe_status
    FROM socialu.points_history h
    LEFT JOIN socialu.catalog_items item ON item.item_id=h.purchased_item_id
    LEFT JOIN socialu.snipe_requests s ON s.snipe_id=h.snipe_id
    WHERE h.student_id=student AND (p_before IS NULL OR h.transaction_id<p_before)
    ORDER BY h.transaction_id DESC LIMIT p_limit+1
  ), visible AS (SELECT * FROM page ORDER BY transaction_id DESC LIMIT p_limit)
  SELECT jsonb_build_object(
    'balance',coalesce((SELECT balance FROM socialu.points_balances WHERE student_id=student),0),
    'entries',coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id',transaction_id::text,'recordedAt',recorded_at,'category',category,
      'change',points_change,'balance',resulting_balance,
      'source',CASE category
        WHEN 'purchase' THEN coalesce(item_name,'Furniture purchase')
        WHEN 'snipe' THEN 'Snipe #'||snipe_id||CASE WHEN snipe_status='approved' THEN '' ELSE ' (photo unavailable)' END
        WHEN 'daily_participation' THEN 'Daily participation · '||participation_date
        WHEN 'streak_milestone' THEN milestone_days||'-day shared streak milestone'
        WHEN 'level_completion' THEN 'Jumpyland completion' END
    ) ORDER BY transaction_id DESC) FROM visible),'[]'::jsonb),
    'nextCursor',CASE WHEN (SELECT count(*) FROM page)>p_limit THEN (SELECT min(transaction_id)::text FROM visible) ELSE NULL END
  ) INTO result;
  RETURN result;
END; $$;
REVOKE ALL ON FUNCTION public.socialu_points_history(uuid,bigint,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.socialu_points_history(uuid,bigint,integer) TO service_role;
CREATE OR REPLACE FUNCTION public.socialu_game_participation(
  p_auth_id uuid, p_activity text DEFAULT NULL, p_zone text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  student bigint := public.socialu_require_student(p_auth_id);
  zone text;
  today date;
  week_start date;
  active_streak bigint;
  new_event uuid;
  boards jsonb;
  reward_points bigint;
  -- Capture one instant for the date boundary and the participation event.
  recorded_at timestamptz;
BEGIN
  PERFORM 1 FROM socialu.students WHERE student_id = student FOR UPDATE;
  recorded_at := clock_timestamp();
  IF p_activity IS NOT NULL THEN
    IF p_activity NOT IN ('dormspace', 'explorer')
      OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name = p_zone)
    THEN RAISE EXCEPTION 'Invalid participation activity or time zone' USING ERRCODE = '22023'; END IF;
    INSERT INTO socialu.participation_settings (student_id, time_zone)
    VALUES (student, p_zone) ON CONFLICT DO NOTHING;
  END IF;

  SELECT time_zone INTO zone FROM socialu.participation_settings WHERE student_id = student;
  today := (recorded_at AT TIME ZONE coalesce(zone, 'America/New_York'))::date;
  week_start := today - extract(dow FROM today)::integer;
  active_streak := socialu.settle_participation_days(student, today);
  IF p_activity IS NOT NULL THEN
    -- Repeated opens of a game on the same day do not create more activity rows.
    IF NOT EXISTS (
      SELECT 1 FROM socialu.participation_events
      WHERE student_id = student AND activity_code = p_activity
        AND occurred_at >= today::timestamp AT TIME ZONE zone
        AND occurred_at < (today + 1)::timestamp AT TIME ZONE zone
    ) THEN
      new_event := gen_random_uuid();
      INSERT INTO socialu.participation_events (event_id, student_id, activity_code, occurred_at)
      VALUES (new_event, student, p_activity, recorded_at);
      IF active_streak IS NULL THEN
        INSERT INTO socialu.streak_instances (student_id, started_on)
        VALUES (student, today) RETURNING streak_id INTO active_streak;
      END IF;
      INSERT INTO socialu.participation_days (student_id, participation_date, state, streak_id, first_event_id)
      VALUES (student, today, 'played', active_streak, new_event) ON CONFLICT DO NOTHING;
    END IF;
    -- A played day may predate the reward trigger (or come from another game).
    -- Credit it on this real play request; the unique ledger key prevents repeats.
    INSERT INTO socialu.point_transactions
      (student_id, category, points_change, action_key, reward_rule_id, reward_units, participation_date)
    SELECT student, rule.category, rule.points_per_unit, gen_random_uuid(), rule.rule_id, 1, today
    FROM socialu.reward_rules rule
    WHERE rule.category = 'daily_participation' AND rule.is_current
      AND EXISTS (SELECT 1 FROM socialu.participation_days WHERE student_id = student AND participation_date = today AND state = 'played')
    ON CONFLICT (student_id, participation_date) WHERE category = 'daily_participation' DO NOTHING;
    RETURN jsonb_build_object('recorded', true);
  END IF;

  -- Ranking uses distinct dates in each student's saved zone. The current
  -- consecutive run stays active through today until today's deadline passes.
  WITH daily AS (
    SELECT DISTINCT e.student_id, e.activity_code, s.username,
      (e.occurred_at AT TIME ZONE settings.time_zone)::date AS play_date,
      (recorded_at AT TIME ZONE settings.time_zone)::date AS local_today
    FROM socialu.participation_events e
    JOIN socialu.participation_settings settings USING (student_id)
    JOIN socialu.students s USING (student_id)
    WHERE e.activity_code IN ('dormspace', 'explorer')
      AND s.is_active AND s.email_verified_at IS NOT NULL AND NOT s.reverification_required
      AND s.email_domain = (SELECT email_domain FROM socialu.students WHERE student_id = student)
  ), runs AS (
    SELECT *, play_date - (row_number() OVER (PARTITION BY student_id, activity_code ORDER BY play_date))::integer AS run
    FROM daily WHERE play_date <= local_today
  ), current_runs AS (
    SELECT student_id, activity_code, username, count(*) AS days
    FROM runs GROUP BY student_id, activity_code, username, local_today, run
    HAVING max(play_date) >= local_today - 1
  ), ranked AS (
    SELECT *, row_number() OVER (PARTITION BY activity_code ORDER BY days DESC, lower(username), student_id) AS position
    FROM current_runs
  )
  SELECT coalesce(jsonb_object_agg(activity_code, entries), '{}'::jsonb) INTO boards
  FROM (
    SELECT activity_code, jsonb_agg(jsonb_build_object('username', username, 'days', days) ORDER BY position) AS entries
    FROM ranked WHERE position <= 10 GROUP BY activity_code
  ) top_games;

  SELECT points_per_unit INTO reward_points FROM socialu.reward_rules
  WHERE category = 'daily_participation' AND is_current;
  RETURN jsonb_build_object(
    'count', (SELECT count(*) FROM socialu.participation_days WHERE student_id = student AND streak_id = active_streak AND state = 'played'),
    'qualifiedToday', EXISTS (SELECT 1 FROM socialu.participation_days WHERE student_id = student AND participation_date = today AND state = 'played'),
    'forgivenRemaining', 3 - (SELECT count(*) FROM socialu.participation_days WHERE student_id = student AND state = 'forgiven' AND participation_date BETWEEN week_start AND today),
    'rewardPoints', coalesce(reward_points, 0),
    'earnedPointsToday', coalesce((
      SELECT points_change FROM socialu.point_transactions
      WHERE student_id = student AND category = 'daily_participation' AND participation_date = today
    ), 0),
    'leaderboards', boards,
    'timeZone',zone,'dayBoundary','00:00',
    'milestones',(SELECT jsonb_agg(jsonb_build_object('days',r.milestone_days,'points',r.points_per_unit,
      'awarded',EXISTS(SELECT 1 FROM socialu.point_transactions t WHERE t.student_id=student
        AND t.streak_id=active_streak AND t.category='streak_milestone' AND t.milestone_days=r.milestone_days)) ORDER BY r.milestone_days)
      FROM socialu.reward_rules r WHERE r.category='streak_milestone' AND r.is_current),
    'earningRates',(SELECT jsonb_object_agg(category,points_per_unit) FROM socialu.reward_rules
      WHERE is_current AND category IN ('snipe','level_completion','daily_participation'))
  );
END;
$$;
REVOKE ALL ON FUNCTION public.socialu_game_participation(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.socialu_game_participation(uuid, text, text) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
