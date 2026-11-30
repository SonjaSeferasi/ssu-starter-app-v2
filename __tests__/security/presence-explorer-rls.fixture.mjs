import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const { PGlite } = await import(process.env.SOCIALU_PGLITE_MODULE
  ? pathToFileURL(process.env.SOCIALU_PGLITE_MODULE).href
  : '@electric-sql/pglite');

const db = new PGlite();
const fixture = [1, 2, 3, 4].map(id => ({ id, auth: `00000000-0000-0000-0000-00000000000${id}` }));
const [owner, friend, stranger, blocked] = fixture;
await db.exec(`
  CREATE ROLE anon NOLOGIN;
  CREATE ROLE authenticated NOLOGIN;
  CREATE ROLE service_role NOLOGIN BYPASSRLS;
  CREATE SCHEMA socialu;
  CREATE TABLE socialu.students (
      student_id bigint PRIMARY KEY, auth_user_id uuid UNIQUE,
      username text, full_name text, is_active boolean DEFAULT true,
      email_verified_at timestamptz DEFAULT now(), reverification_required boolean DEFAULT false
  );
  CREATE TABLE socialu.student_profiles (student_id bigint PRIMARY KEY, display_name text);
  CREATE FUNCTION public.socialu_require_student(uuid) RETURNS bigint LANGUAGE sql AS $$
    SELECT student_id FROM socialu.students WHERE auth_user_id = $1
  $$;
  CREATE FUNCTION public.socialu_account(text, uuid) RETURNS jsonb LANGUAGE sql AS $$
    SELECT jsonb_build_object('id', student_id) FROM socialu.students WHERE auth_user_id = $2
  $$;
  CREATE FUNCTION socialu.are_friends(bigint, bigint) RETURNS boolean LANGUAGE sql AS $$
    SELECT $1 = 1 AND $2 IN (2,4)
  $$;
  CREATE FUNCTION socialu.is_blocked(bigint, bigint) RETURNS boolean LANGUAGE sql AS $$
    SELECT $1 = 1 AND $2 = 4
  $$;
`);
for (const student of fixture) {
  await db.query('INSERT INTO socialu.students(student_id,auth_user_id,username,full_name) VALUES ($1,$2,$3,$3)',
    [student.id, student.auth, `student-${student.id}`]);
}
for (const file of [
  '20261027000200_world_explorer_progress.sql',
  '20261117090000_game_friend_presence.sql',
  '20261130223000_presence_explorer_rls.sql',
]) {
  await db.exec(await readFile(new URL(`../../supabase/migrations/${file}`, import.meta.url), 'utf8'));
}

const row = async (sql, params = []) => (await db.query(sql, params)).rows[0];
const metadata = await row(`SELECT count(*)::integer AS installed FROM pg_policies
  WHERE schemaname='socialu' AND tablename IN ('game_presence_preferences','game_presence_sessions',
    'world_explorer_destinations','world_explorer_progress','world_explorer_runs')`);
assert.equal(metadata.installed, 13);
const boundary = await row(`SELECT count(*)::integer AS restricted FROM pg_proc p
  JOIN pg_roles r ON r.oid = p.proowner
  WHERE p.proname IN ('game_presence_with_rls', 'world_explorer_with_rls')
    AND p.prosecdef AND NOT r.rolsuper AND NOT r.rolbypassrls AND NOT r.rolcanlogin
    AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
    AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
    AND NOT has_function_privilege('service_role', p.oid, 'EXECUTE')`);
assert.equal(boundary.restricted, 2);
console.log('PASS: 13 policies installed and two private helpers use restricted owners');

const session = '20000000-0000-4000-8000-000000000001';
const presence = async (student, action, sessionId = null, location = null, visible = null) =>
  (await row('SELECT public.socialu_game_presence($1,$2,$3,$4,$5) AS result',
    [student.auth, action, sessionId, location, visible])).result;
const passport = async (student, action, payload = {}) =>
  (await row('SELECT public.socialu_world_explorer($1,$2,$3) AS result', [action, student.auth, payload])).result;

await db.exec('SET ROLE service_role');
for (const student of [friend, stranger, blocked]) {
  await presence(student, 'visibility', null, null, true);
  await presence(student, 'heartbeat', session, 'game-room');
}
assert.deepEqual((await presence(owner, 'read')).friends.map(item => item.username), ['student-2']);
await db.exec('RESET ROLE');
await db.query(`UPDATE socialu.game_presence_sessions SET seen_at = now() - interval '61 seconds'
  WHERE student_id = $1`, [friend.id]);
await db.exec('SET ROLE service_role');
assert.deepEqual((await presence(owner, 'read')).friends, []);
await presence(friend, 'read');
await presence(friend, 'heartbeat', session, 'world-explorer');
assert.equal((await presence(owner, 'read')).friends[0].location, 'world-explorer');
await presence(friend, 'visibility', null, null, false);
assert.deepEqual((await presence(owner, 'read')).friends, []);
console.log('PASS: presence hides strangers, blocked friends and expired sessions, then clears on opt-out');

const result = {
  code: 'JPN', runId: '10000000-0000-4000-8000-000000000001', completed: true,
  coins: 12, stars: 1, elapsedMs: 42000, discoveryFound: false,
};
assert.deepEqual((await passport(owner, 'read')).countries, {});
assert.equal((await passport(owner, 'result', result)).countries.JPN.attempts, 1);
assert.equal((await passport(owner, 'result', result)).countries.JPN.attempts, 1);
assert.deepEqual((await passport(friend, 'read')).countries, {});
assert.equal((await passport(friend, 'result', result)).countries.JPN.attempts, 1);
assert.equal((await passport(owner, 'read')).countries.JPN.bestCoins, 12);
await db.exec('RESET ROLE');
console.log('PASS: passport saves and reloads per account, and same-ID replay is idempotent');

await db.exec('SET ROLE socialu_explorer_access');
assert.equal((await row('SELECT count(*)::integer AS readable FROM socialu.world_explorer_progress')).readable, 0);
await db.exec('RESET ROLE');
await db.exec('SET ROLE socialu_presence_access');
assert.equal((await row('SELECT count(*)::integer AS readable FROM socialu.game_presence_sessions')).readable, 0);
await db.exec('RESET ROLE');
console.log('PASS: restricted roles without helper context cannot see account rows');

await db.exec('BEGIN; SET ROLE service_role');
await presence(owner, 'read');
await passport(owner, 'read');
const context = await row(`SELECT
  nullif(current_setting('socialu.presence_student', true), '') IS NULL AS presence_cleared,
  nullif(current_setting('socialu.explorer_student', true), '') IS NULL AS explorer_cleared`);
assert.deepEqual(context, { presence_cleared: true, explorer_cleared: true });
await db.exec('ROLLBACK');
console.log('PASS: private student context is restored within the calling transaction');

await db.exec('BEGIN; DROP POLICY explorer_runs_insert ON socialu.world_explorer_runs; SET ROLE service_role');
await assert.rejects(
  passport(owner, 'result', { ...result, runId: '10000000-0000-4000-8000-000000000002' }),
  { code: '42501', message: /row-level security policy/ },
);
await db.exec('ROLLBACK');
await db.exec('BEGIN; DROP POLICY presence_sessions_insert ON socialu.game_presence_sessions; SET ROLE service_role');
await presence(owner, 'visibility', null, null, true);
await assert.rejects(presence(owner, 'heartbeat', session, 'game-room'),
  { code: '42501', message: /row-level security policy/ });
await db.exec('ROLLBACK');
console.log('PASS: removing either INSERT policy blocks the existing RPC path in a rolled-back fixture');
await db.close();
