/**
 * Row Level Security (RLS) attack tests for socialu.post_likes (Sprint 6,
 * issue #1380). Same 5-attack pattern as the course's security starter
 * (rls-suite.ts), adapted for post_likes' student_id ownership model and
 * run against a real Postgres engine (PGlite) with the actual schema and
 * migrations, matching the pattern already used and merged for the events
 * table (PR #1383).
 *
 * Attacks run AS anon and AS authenticated (a real other student's
 * auth.uid()), assuming the worst case where the table is reachable from
 * the browser -- exactly the scenario the fix migration
 * (20261208130000_post_likes_rls.sql) defends against.
 */
import { it, expect, beforeAll } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

const root = process.cwd();
const uid = (n: number) => `00000000-0000-0000-0000-00000000000${n}`;

async function buildDb(opts: { includeFix: boolean }) {
  const db = new PGlite();
  await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;
CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz);CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid,created_at timestamptz);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT nullif(current_setting('test.uid', true), '')::uuid$$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS $$SELECT nullif(current_setting('request.jwt.claims', true), '')::jsonb$$;
CREATE SCHEMA realtime;CREATE TABLE realtime.messages(extension text,topic text);CREATE TABLE realtime.sent(topic text,event text,payload jsonb);
CREATE FUNCTION realtime.topic() RETURNS text LANGUAGE sql AS $$SELECT nullif(current_setting('test.topic', true), '')$$;
CREATE FUNCTION realtime.send(payload jsonb,event text,topic text,private boolean) RETURNS void LANGUAGE sql AS 'INSERT INTO realtime.sent VALUES($3,$2,$1)';`);

  let migrations = execSync('git ls-files --cached --others --exclude-standard -- supabase/migrations', { cwd: root, encoding: 'utf8' })
    .trim().split('\n').map((p) => p.replace('supabase/migrations/', '')).sort()
    .filter((f) => f !== '20261116054535_dormspace_voice_managed_cleanup.sql'); // pg_cron, unavailable in PGlite, unrelated here

  if (!opts.includeFix) {
    migrations = migrations.filter((f) => f !== '20261208130000_post_likes_rls.sql');
  }

  for (const file of migrations) {
    await db.exec(readFileSync(root + '/supabase/migrations/' + file, 'utf8'));
  }
  return db;
}

// For the Data API to reach post_likes at all, it needs a GRANT -- in real
// production this table has none (socialu isn't exposed to the Data API),
// so this GRANT simulates the worst case the rubric asks to defend against:
// what if the table WERE reachable? The fix migration must hold even then.
async function grantDirectAccess(db: PGlite) {
  await db.exec('GRANT USAGE ON SCHEMA socialu TO anon, authenticated;');
  await db.exec('GRANT SELECT, INSERT, UPDATE, DELETE ON socialu.post_likes TO anon, authenticated;');
  await db.exec('GRANT SELECT ON socialu.students, socialu.posts TO anon, authenticated;');
}

async function seed(db: PGlite) {
  const alice = uid(1), bob = uid(2), carol = uid(3);
  for (const [id, email] of [[alice, 'alice@salemstate.edu'], [bob, 'bob@salemstate.edu'], [carol, 'carol@salemstate.edu']] as const) {
    await db.query('INSERT INTO auth.users VALUES($1,$2,now())', [id, email]);
  }
  const ids: Record<string, number> = {};
  for (const [id, name] of [[alice, 'alice'], [bob, 'bob'], [carol, 'carol']] as const) {
    const r = await db.query<any>(
      "INSERT INTO socialu.students(full_name,username,university_email,auth_user_id,email_verified_at) VALUES($1,$2,$3,$4,now()) RETURNING student_id",
      [name, name, `${name}@salemstate.edu`, id],
    );
    ids[name] = r.rows[0].student_id;
  }
  const post = await db.query<any>(
    "SELECT public.socialu_create_post($1,$2,$3) AS p", [alice, "Alice's post", 'public'],
  );
  const alicePostId = post.rows[0].p.post_id;
  await db.query('INSERT INTO socialu.post_likes(post_id, student_id) VALUES($1,$2)', [alicePostId, ids.alice]);
  return { alice, bob, carol, aliceStudentId: ids.alice, bobStudentId: ids.bob, carolStudentId: ids.carol, alicePostId };
}

async function asAnon(db: PGlite) { await db.exec('SET ROLE anon;'); }
async function asAuthenticated(db: PGlite, authUid: string) {
  await db.exec('SET ROLE authenticated;');
  await db.exec(`SET "request.jwt.claims" = '{"sub":"${authUid}"}';`);
  await db.query(`SELECT set_config('test.uid', $1, false)`, [authUid]);
}
async function asAdmin(db: PGlite) { await db.exec('RESET ROLE;'); }

it('BEFORE the fix: post_likes is vulnerable once exposed -- all 5 attacks succeed', async () => {
  const db = await buildDb({ includeFix: false });
  await grantDirectAccess(db);
  const { bob, aliceStudentId, carolStudentId, alicePostId } = await seed(db);

  await asAnon(db);
  const anonRead = await db.query<any>('SELECT * FROM socialu.post_likes');
  expect(anonRead.rows.length, 'LEAK (expected pre-fix): anon can read all post_likes rows').toBeGreaterThan(0);
  await asAdmin(db);

  await asAuthenticated(db, bob);
  const bobReadsAlice = await db.query<any>('SELECT * FROM socialu.post_likes WHERE student_id = $1', [aliceStudentId]);
  expect(bobReadsAlice.rows.length, "LEAK (expected pre-fix): Bob can read Alice's like row").toBeGreaterThan(0);

  await db.query('UPDATE socialu.post_likes SET liked_at = $1 WHERE post_id = $2 AND student_id = $3', ['2000-01-01', alicePostId, aliceStudentId]);
  await asAdmin(db);
  const tampered = await db.query<any>('SELECT liked_at FROM socialu.post_likes WHERE post_id = $1 AND student_id = $2', [alicePostId, aliceStudentId]);
  expect(tampered.rows[0].liked_at.toISOString().slice(0, 4), 'TAMPERING (expected pre-fix): Bob changed liked_at').toBe('2000');

  await asAuthenticated(db, bob);
  await db.query('INSERT INTO socialu.post_likes(post_id, student_id) VALUES($1,$2)', [alicePostId, carolStudentId]);
  await asAdmin(db);
  const carolLike = await db.query<any>('SELECT * FROM socialu.post_likes WHERE student_id = $1', [carolStudentId]);
  expect(carolLike.rows.length, 'IMPERSONATION (expected pre-fix): Bob created a like using Carol\'s id').toBeGreaterThan(0);

  await asAuthenticated(db, bob);
  await db.query('DELETE FROM socialu.post_likes WHERE post_id = $1 AND student_id = $2', [alicePostId, aliceStudentId]);
  await asAdmin(db);
  const deleted = await db.query<any>('SELECT * FROM socialu.post_likes WHERE post_id = $1 AND student_id = $2', [alicePostId, aliceStudentId]);
  expect(deleted.rows.length, "DESTRUCTION (expected pre-fix): Bob deleted Alice's like").toBe(0);
});

it('AFTER the fix: all 5 attacks are blocked, legitimate use still works', async () => {
  const db = await buildDb({ includeFix: true });
  await grantDirectAccess(db);
  const { bob, aliceStudentId, bobStudentId, carolStudentId, alicePostId } = await seed(db);

  // Attack 1: anonymous visitor lists all post_likes
  await asAnon(db);
  const anonRead = await db.query<any>('SELECT * FROM socialu.post_likes');
  expect(anonRead.rows, 'LEAK: anon read post_likes rows').toHaveLength(0);
  await asAdmin(db);

  // Attack 2: Bob reads Alice's like row
  await asAuthenticated(db, bob);
  const bobReadsAlice = await db.query<any>('SELECT * FROM socialu.post_likes WHERE student_id = $1', [aliceStudentId]);
  expect(bobReadsAlice.rows, "LEAK: Bob read Alice's like row").toHaveLength(0);
  await asAdmin(db);

  // Attack 3: Bob tampers with Alice's like row
  await asAuthenticated(db, bob);
  await db.query('UPDATE socialu.post_likes SET liked_at = $1 WHERE post_id = $2 AND student_id = $3', ['2000-01-01', alicePostId, aliceStudentId]).catch(() => {});
  await asAdmin(db);
  const aliceLikeAfter = await db.query<any>('SELECT liked_at FROM socialu.post_likes WHERE post_id = $1 AND student_id = $2', [alicePostId, aliceStudentId]);
  expect(aliceLikeAfter.rows[0].liked_at.toISOString().slice(0, 4), "TAMPERING: Bob changed Alice's liked_at").not.toBe('2000');

  // Attack 4: Bob inserts a like using Carol's student_id (impersonation)
  await asAuthenticated(db, bob);
  await expect(
    db.query('INSERT INTO socialu.post_likes(post_id, student_id) VALUES($1,$2)', [alicePostId, carolStudentId]),
  ).rejects.toThrow(/row-level security/i);
  await asAdmin(db);
  const carolLike = await db.query<any>('SELECT * FROM socialu.post_likes WHERE student_id = $1', [carolStudentId]);
  expect(carolLike.rows, "IMPERSONATION: Bob created a like using Carol's student_id").toHaveLength(0);

  // Attack 5: Bob deletes Alice's like
  await asAuthenticated(db, bob);
  await db.query('DELETE FROM socialu.post_likes WHERE post_id = $1 AND student_id = $2', [alicePostId, aliceStudentId]);
  await asAdmin(db);
  const aliceLikeStillThere = await db.query<any>('SELECT * FROM socialu.post_likes WHERE post_id = $1 AND student_id = $2', [alicePostId, aliceStudentId]);
  expect(aliceLikeStillThere.rows, "DESTRUCTION: Bob deleted Alice's like").toHaveLength(1);

  // Positive test: Bob can like his own choice of post as himself, and unlike it.
  await asAuthenticated(db, bob);
  await db.query('INSERT INTO socialu.post_likes(post_id, student_id) VALUES($1,$2)', [alicePostId, bobStudentId]);
  await asAdmin(db);
  const bobLike = await db.query<any>('SELECT * FROM socialu.post_likes WHERE post_id = $1 AND student_id = $2', [alicePostId, bobStudentId]);
  expect(bobLike.rows, 'a legitimate like as yourself should succeed').toHaveLength(1);

  await asAuthenticated(db, bob);
  await db.query('DELETE FROM socialu.post_likes WHERE post_id = $1 AND student_id = $2', [alicePostId, bobStudentId]);
  await asAdmin(db);
  const bobLikeGone = await db.query<any>('SELECT * FROM socialu.post_likes WHERE post_id = $1 AND student_id = $2', [alicePostId, bobStudentId]);
  expect(bobLikeGone.rows, 'a legitimate unlike of your own row should succeed').toHaveLength(0);

  // Positive test: Bob can read his own like rows.
  await db.query('INSERT INTO socialu.post_likes(post_id, student_id) VALUES($1,$2)', [alicePostId, bobStudentId]);
  await asAuthenticated(db, bob);
  const bobReadsOwn = await db.query<any>('SELECT * FROM socialu.post_likes WHERE student_id = $1', [bobStudentId]);
  expect(bobReadsOwn.rows, 'Bob should be able to see his own like row(s)').not.toHaveLength(0);
});

it('RLS is enabled with exactly the 3 expected policies', async () => {
  const db = await buildDb({ includeFix: true });
  const rls = await db.query<any>(
    `select relrowsecurity from pg_class where relnamespace='socialu'::regnamespace and relname='post_likes'`,
  );
  expect(rls.rows[0].relrowsecurity).toBe(true);
  const policies = await db.query<any>(
    `select policyname, cmd from pg_policies where schemaname='socialu' and tablename='post_likes' order by cmd`,
  );
  expect(policies.rows.map((r: any) => r.cmd)).toEqual(['DELETE', 'INSERT', 'SELECT']);
});
