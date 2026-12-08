-- SRS-214.1 (#1495): opted-in Online availability on ordinary SocialU pages.
--
-- UR-630 (SS) already tracks a friend inside Game Room, Jumpyland, DormSpace and World Explorer.
-- lib/game-presence.ts returns null for every other path, so /messages and the rest of the app have no
-- presence at all. This adds that half.
--
-- It is a SEPARATE bridge, deliberately. socialu.game_presence_sessions.location carries
--   CHECK(location IN ('game-room','jumpyland','dormspace','world-explorer'))
-- and presenceLabels is the matching list, so an 'online' value would mean altering SS's constraint and
-- her label map, and non-game friends would start appearing in Game Room's "Friends playing now".
-- Nothing of hers is written here. Two things of hers are READ:
--   * game_presence_preferences.visible -- one opt-in governs both, rather than a second confusing toggle;
--   * game_presence_sessions           -- so a live game beats Online (SRS-214.3), decided on the server.
-- The shared preference is NOT yet agreed with SS. This merged on 2026-12-04 (PR #1498) before she
-- was asked, so her game_presence_preferences.visible row now has a second consumer she has not
-- signed off. The reading is one-way and nothing of hers is written, but the decision is hers to
-- confirm or refuse: if she wants them separate, Chat needs its own preference and this reads that
-- instead. Raise it; do not treat this comment as agreement.
--
-- Rules, the same ones her function enforces:
--   * nothing is recorded unless the student has visibility ON (default OFF);
--   * a session lives 60 seconds from its last heartbeat and then stops counting, so an abrupt
--     disconnect expires by itself and no client can assert that it is still here;
--   * only a current accepted friend, not blocked either way, active, verified and not awaiting
--     reverification, is ever returned;
--   * a mutation never returns anyone else's presence.
--
-- "Offline" is never returned. A friend who is absent from the list is hidden, expired or not opted in,
-- and the three are indistinguishable on purpose (SRS-214.2).
BEGIN;

CREATE TABLE IF NOT EXISTS socialu.online_presence_sessions (
  student_id BIGINT NOT NULL REFERENCES socialu.students(student_id) ON DELETE CASCADE,
  session_id UUID NOT NULL,
  seen_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (student_id, session_id)
);
ALTER TABLE socialu.online_presence_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON socialu.online_presence_sessions FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.socialu_online_presence(
  p_auth_id UUID, p_action TEXT DEFAULT 'read', p_session UUID DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, socialu, pg_temp AS $online$
DECLARE me BIGINT; enabled BOOLEAN; stamp TIMESTAMPTZ; friends JSONB;
BEGIN
  me := public.socialu_require_student(p_auth_id);
  IF p_action IS NULL OR p_action NOT IN ('read', 'heartbeat', 'leave') THEN
    RAISE EXCEPTION 'Invalid presence action' USING ERRCODE = '22023';
  END IF;
  -- Serialise this account's heartbeats, including other tabs, exactly as the game publisher does.
  PERFORM 1 FROM socialu.students WHERE student_id = me FOR UPDATE;
  stamp := clock_timestamp();
  SELECT visible INTO enabled FROM socialu.game_presence_preferences WHERE student_id = me;
  enabled := coalesce(enabled, false);
  DELETE FROM socialu.online_presence_sessions WHERE student_id = me AND seen_at <= stamp - interval '60 seconds';

  IF p_action IN ('heartbeat', 'leave') THEN
    IF p_session IS NULL THEN RAISE EXCEPTION 'Session required' USING ERRCODE = '22023'; END IF;
    IF p_action = 'leave' THEN
      DELETE FROM socialu.online_presence_sessions WHERE student_id = me AND session_id = p_session;
    ELSIF enabled THEN
      INSERT INTO socialu.online_presence_sessions VALUES (me, p_session, stamp)
        ON CONFLICT (student_id, session_id) DO UPDATE SET seen_at = EXCLUDED.seen_at;
      -- A browser cannot grow this without bound by opening tabs.
      DELETE FROM socialu.online_presence_sessions WHERE student_id = me AND session_id IN (
        SELECT session_id FROM socialu.online_presence_sessions WHERE student_id = me
        ORDER BY seen_at DESC, session_id OFFSET 32);
    END IF;
    -- SRS-214.1: a mutation answers only about the caller.
    RETURN jsonb_build_object('visible', enabled);
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'username', s.username,
      'name', coalesce(sp.display_name, s.full_name),
      -- SRS-214.3: a live game wins. Decided here, not in the browser.
      'status', CASE WHEN game.seen_at IS NOT NULL THEN 'playing' ELSE 'online' END,
      'location', game.location,
      'expiresAt', greatest(coalesce(game.seen_at, onl.seen_at), coalesce(onl.seen_at, game.seen_at)) + interval '60 seconds')
      ORDER BY lower(coalesce(sp.display_name, s.full_name)), s.student_id), '[]'::jsonb)
  INTO friends
  FROM socialu.students s
  JOIN socialu.game_presence_preferences pref ON pref.student_id = s.student_id AND pref.visible
  LEFT JOIN socialu.student_profiles sp ON sp.student_id = s.student_id
  LEFT JOIN LATERAL (
    SELECT gs.location, gs.seen_at FROM socialu.game_presence_sessions gs
    WHERE gs.student_id = s.student_id AND gs.seen_at > stamp - interval '60 seconds'
    ORDER BY gs.seen_at DESC, gs.session_id LIMIT 1) game ON true
  LEFT JOIN LATERAL (
    SELECT os.seen_at FROM socialu.online_presence_sessions os
    WHERE os.student_id = s.student_id AND os.seen_at > stamp - interval '60 seconds'
    ORDER BY os.seen_at DESC, os.session_id LIMIT 1) onl ON true
  WHERE s.student_id <> me AND s.is_active AND s.email_verified_at IS NOT NULL
    AND NOT s.reverification_required
    AND socialu.are_friends(me, s.student_id) AND NOT socialu.is_blocked(me, s.student_id)
    AND (game.seen_at IS NOT NULL OR onl.seen_at IS NOT NULL);

  RETURN jsonb_build_object('visible', enabled, 'serverTime', stamp, 'friends', friends);
END;
$online$;

REVOKE ALL ON FUNCTION public.socialu_online_presence(UUID, TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.socialu_online_presence(UUID, TEXT, UUID) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
