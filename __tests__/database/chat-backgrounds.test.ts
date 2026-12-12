import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';

// SRS-216.5 (#1660, task #1678): the background belongs to the student, not to the browser.
//
// Run against the real schema in memory; nothing hosted is touched. The chain is explicit and ends with
// this card's migration, so what is proved here is what this migration does to the schema as it is.

const root = process.cwd();
const migrations = [
  '20261008000100_link_supabase_accounts.sql',
  '20261008000200_feed_functions.sql',
  '20261008000300_fix_deferred_post_trigger.sql',
  '20261012230000_srs_100_105_auth.sql',
  '20261013200000_srs_109_113_profile.sql',
  '20261015180000_profile_social.sql',
  '20261015190000_profile_full_name.sql',
  '20261016000100_like_post.sql',
  '20261016001000_optional_profile_bio.sql',
  '20261016010000_friendships.sql',
  '20261016020000_feed_profile_links.sql',
  '20261016030000_edit_profile_username.sql',
  '20261016040000_friend_accept_mutual_follow.sql',
  '20261017000100_unlike_post.sql',
  '20261018000100_post_comments.sql',
  '20261018010000_integrate_profile_feed.sql',
  // this card
  '20261212010000_chat_backgrounds.sql',
];

it('keeps one background per student, per conversation, and nobody else can read it', async () => {
  const db = new PGlite();
  await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;
CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz);CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid,created_at timestamptz);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT nullif(current_setting('test.uid', true), '')::uuid$$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS $jwt$SELECT '{}'::jsonb$jwt$;
CREATE SCHEMA realtime;CREATE TABLE realtime.messages(extension text,topic text);CREATE TABLE realtime.sent(topic text,event text,payload jsonb);
CREATE FUNCTION realtime.topic() RETURNS text LANGUAGE sql AS $$SELECT nullif(current_setting('test.topic', true), '')$$;
CREATE FUNCTION realtime.send(payload jsonb,event text,topic text,private boolean) RETURNS void LANGUAGE sql AS 'INSERT INTO realtime.sent VALUES($3,$2,$1)';`);
  await db.exec(readFileSync(`${root}/supabase/schema.sql`, 'utf8'));
  for (const file of migrations) await db.exec(readFileSync(`${root}/supabase/migrations/${file}`, 'utf8'));

  const uid = (n: number) => `00000000-0000-0000-0000-00000000000${n}`;
  for (let n = 1; n <= 3; n += 1) {
    await db.query('INSERT INTO auth.users VALUES($1,$2,now())', [uid(n), `s${n}@salemstate.edu`]);
    await db.query(
      'INSERT INTO socialu.students(full_name,username,university_email,auth_user_id,email_verified_at) VALUES($1,$2,$3,$4,now())',
      [`Student ${n}`, `student${n}`, `s${n}@salemstate.edu`, uid(n)],
    );
  }
  const friends = async (n: number, action: string, target: string, id: string | null = null) =>
    (await db.query<{ r: Record<string, string> }>('SELECT public.socialu_friendships($1,$2,$3,$4) AS r',
      [uid(n), action, target, id])).rows[0].r;
  const call = async <T>(fn: string, n: number, ...args: unknown[]): Promise<T> =>
    (await db.query<{ r: T }>(`SELECT public.${fn}(${['$1', ...args.map((_, i) => '$' + (i + 2))].join(',')}) AS r`,
      [uid(n), ...args] as never[])).rows[0].r;

  // A private conversation between 1 and 2, so there is something to decorate.
  const sent = await friends(1, 'send', 'student2');
  await friends(2, 'accept', 'student1', sent.request_id);
  const id = Number((await friends(1, 'message', 'student2')).conversation_id);
  // Nothing chosen yet: following the screen is the absence of a row, not a row saying so.
  assert.deepEqual(await call('socialu_get_chat_backgrounds', 1), { all: null, byConversation: {} });

  // One conversation.
  await call('socialu_set_chat_background', 1, id, 'leaves');
  assert.deepEqual(await call('socialu_get_chat_backgrounds', 1),
    { all: null, byConversation: { [String(id)]: 'leaves' } });

  // All of them, which must not disturb the one already set.
  await call('socialu_set_chat_background', 1, null, 'night_mode');
  assert.deepEqual(await call('socialu_get_chat_backgrounds', 1),
    { all: 'night_mode', byConversation: { [String(id)]: 'leaves' } });

  // Choosing again replaces rather than duplicates: the partial unique indexes are what make that true.
  await call('socialu_set_chat_background', 1, id, 'sky_clouds');
  const rows = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM socialu.chat_backgrounds WHERE student_id = 1`);
  assert.equal(rows.rows[0].n, 2, 'one row for all, one for the conversation');

  // Back to following the screen.
  await call('socialu_set_chat_background', 1, id, null);
  assert.deepEqual(await call('socialu_get_chat_backgrounds', 1), { all: 'night_mode', byConversation: {} });

  // The other participant sees their own nothing, not student 1's choice.
  assert.deepEqual(await call('socialu_get_chat_backgrounds', 2), { all: null, byConversation: {} });

  // A student who is not in the conversation cannot decorate it.
  await assert.rejects(
    call('socialu_set_chat_background', 3, id, 'leaves'),
    (error: { code?: string }) => error.code === 'SCB01',
    'an outsider set a background on a conversation they cannot open',
  );
  await db.exec('ROLLBACK');

  // Only what the CHECK allows.
  await assert.rejects(call('socialu_set_chat_background', 1, id, 'not_a_theme'));
  await db.exec('ROLLBACK');

  // And the functions are the service role's alone, as every other chat RPC is.
  const grants = await db.query<{ grantee: string }>(
    `SELECT grantee FROM information_schema.routine_privileges
      WHERE routine_name IN ('socialu_get_chat_backgrounds','socialu_set_chat_background')
        AND grantee IN ('anon','authenticated','PUBLIC')`);
  assert.equal(grants.rows.length, 0, 'a chat background RPC is reachable by anon or authenticated');

  // And the table carries the same two locks every other table in this area does, for the reasons
  // 20261208140000_rls_chat_created_tables.sql writes out: RLS on, no policy, nothing granted to anon or
  // authenticated -- the lock that still holds if the socialu schema is ever exposed.
  const rls = await db.query<{ relrowsecurity: boolean; relforcerowsecurity: boolean }>(
    `SELECT relrowsecurity, relforcerowsecurity FROM pg_class
      WHERE oid = 'socialu.chat_backgrounds'::regclass`);
  assert.equal(rls.rows[0].relrowsecurity, true, 'chat_backgrounds has row level security off');
  // Not FORCE: the SECURITY DEFINER functions reach the table as its owner and must keep doing so.
  assert.equal(rls.rows[0].relforcerowsecurity, false, 'FORCE would lock the functions out of their own table');

  const policies = await db.query(
    `SELECT policyname FROM pg_policies WHERE schemaname = 'socialu' AND tablename = 'chat_backgrounds'`);
  assert.equal(policies.rows.length, 0, 'a policy here would be a second copy of a rule the functions own');

  const tableGrants = await db.query(
    `SELECT privilege_type FROM information_schema.table_privileges
      WHERE table_schema = 'socialu' AND table_name = 'chat_backgrounds'
        AND grantee IN ('anon','authenticated','PUBLIC')`);
  assert.equal(tableGrants.rows.length, 0, 'the chat_backgrounds table is reachable by anon or authenticated');
}, 60000);
