import { PGlite } from '@electric-sql/pglite';
import { it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

const root = process.cwd();

const TABLES = [
  'post_mentions', 'comment_mentions', 'whisper_confessions', 'whisper_comments',
  'whisper_participants', 'whisper_reactions', 'whisper_confession_reports',
  'whisper_comment_reports', 'whisper_comment_mentions', 'whisper_comment_reactions',
  'comment_reactions',
];

it('RLS on all 11 Merieme-created tables: enabled, zero-policy default-deny, app functionality unaffected', async () => {
  const db = new PGlite();

  await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;
CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz);CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid,created_at timestamptz);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT nullif(current_setting('test.uid', true), '')::uuid$$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS $$SELECT nullif(current_setting('request.jwt.claims', true), '')::jsonb$$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$SELECT nullif(current_setting('request.jwt.claim.role', true), '')$$;
CREATE SCHEMA realtime;CREATE TABLE realtime.messages(extension text,topic text);CREATE TABLE realtime.sent(topic text,event text,payload jsonb);
CREATE FUNCTION realtime.topic() RETURNS text LANGUAGE sql AS $$SELECT nullif(current_setting('test.topic', true), '')$$;
CREATE FUNCTION realtime.send(payload jsonb,event text,topic text,private boolean) RETURNS void LANGUAGE sql AS 'INSERT INTO realtime.sent VALUES($3,$2,$1)';`);

  // 20261116054535_dormspace_voice_managed_cleanup.sql needs the pg_cron
  // extension, which PGlite doesn't bundle -- real Supabase has it. Unrelated
  // to anything under test here, so it's excluded from this harness only.
  const migrations = execSync('git ls-files --cached --others --exclude-standard -- supabase/migrations', { cwd: root, encoding: 'utf8' })
    .trim().split('\n').map((p) => p.replace('supabase/migrations/', '')).sort()
    .filter((f) => f !== '20261116054535_dormspace_voice_managed_cleanup.sql');

  for (const file of migrations) {
    await db.exec(readFileSync(root + '/supabase/migrations/' + file, 'utf8'));
  }

  // --- Part 1: RLS is enabled on all 11 tables, with zero policies ---
  const rls = await db.query<any>(
    `select relname, relrowsecurity from pg_class
     where relnamespace = 'socialu'::regnamespace and relname = ANY($1)`,
    [TABLES],
  );
  expect(rls.rows).toHaveLength(11);
  for (const row of rls.rows) {
    expect(row.relrowsecurity, `${row.relname} should have RLS enabled`).toBe(true);
  }

  const policies = await db.query<any>(
    `select tablename from pg_policies where schemaname = 'socialu' and tablename = ANY($1)`,
    [TABLES],
  );
  expect(policies.rows, 'zero policies expected -- default-deny is the design').toHaveLength(0);

  // --- Part 2: direct access as anon/authenticated is blocked (no grants, RLS, or both) ---
  const uid = (n: number) => `00000000-0000-0000-0000-00000000000${n}`;
  await db.query('INSERT INTO auth.users VALUES($1,$2,now())', [uid(1), 's1@salemstate.edu']);
  await db.query(
    "INSERT INTO socialu.students(full_name,username,university_email,auth_user_id,email_verified_at) VALUES($1,$2,$3,$4,now())",
    ['Student One', 'student1', 's1@salemstate.edu', uid(1)],
  );

  for (const table of TABLES) {
    await db.exec(`SET ROLE authenticated;`);
    try {
      await expect(db.query(`SELECT * FROM socialu.${table}`)).rejects.toThrow(/permission denied/i);
    } finally {
      await db.exec('RESET ROLE');
    }
  }

  // --- Part 3: existing app functionality (via SECURITY DEFINER RPCs) is unaffected ---
  await db.query('INSERT INTO auth.users VALUES($1,$2,now())', [uid(2), 's2@salemstate.edu']);
  await db.query(
    "INSERT INTO socialu.students(full_name,username,university_email,auth_user_id,email_verified_at) VALUES($1,$2,$3,$4,now())",
    ['Student Two', 'student2', 's2@salemstate.edu', uid(2)],
  );

  // A post with a verified @mention still gets a post_mentions row.
  const post = await db.query<any>(
    "SELECT public.socialu_create_post($1,$2,$3) AS p",
    [uid(1), '@student2 check this out', 'public'],
  );
  expect(post.rows[0].p).toBeTruthy();
  const mentionRow = await db.query<any>('SELECT * FROM socialu.post_mentions');
  expect(mentionRow.rows.length, 'mention sync should still run via the SECURITY DEFINER trigger').toBe(1);

  // A whisper confession, reaction, and comment still work end-to-end.
  const confession = await db.query<any>(
    "SELECT public.socialu_whisper_create($1,$2,$3) AS c",
    [uid(1), 'advice', 'Does RLS on this table break anything? Let us find out.'],
  );
  expect(confession.rows[0].c).toBeTruthy();
  const confessionId = confession.rows[0].c.confession_id;

  const reaction = await db.query<any>(
    "SELECT public.socialu_whisper_react($1,$2,$3) AS r",
    [uid(2), confessionId, 'love'],
  );
  expect(reaction.rows[0].r).toBeTruthy();

  const comment = await db.query<any>(
    "SELECT public.socialu_whisper_create_comment($1,$2,$3,$4) AS cm",
    [uid(2), confessionId, 'Totally agree!', null],
  );
  expect(comment.rows[0].cm).toBeTruthy();
  // The commenter's identity stays hidden -- the function returns an alias, not author_id.
  expect(comment.rows[0].cm.author_id).toBeUndefined();
});
