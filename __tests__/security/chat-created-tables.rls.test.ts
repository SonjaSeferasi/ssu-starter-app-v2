/**
 * RLS attack tests for the two tables Chat created: socialu.chat_photo_displays and
 * socialu.deleted_messages. Same attack pattern as __tests__/security/messages.rls.test.ts (#1384) and the
 * course's security-starter-rls-v1 suite.
 *
 * The tests run on a real Postgres engine (PGlite) built from the real schema and the real chat migrations,
 * and they attack the tables the way a browser would: as the `anon` role (not signed in) or as the
 * `authenticated` role carrying a signed-in user's id (`auth.uid()`). No production data is touched.
 *
 * They assume the worst case: these tables are reachable from the Data API the way a table in Supabase's
 * `public` schema is, with grants and all. That is not true today -- the socialu schema is not exposed and
 * both tables carry their own REVOKE -- which is exactly why RLS is the lock worth testing here. With the
 * grants handed out below and no RLS, every attack succeeds.
 *
 * Both tables carry RLS with NO policies, so the right answer to anon and authenticated is "nothing at all",
 * while the app itself keeps working because every Chat feature reaches them through SECURITY DEFINER
 * functions, which run as the owner and are exempt from RLS.
 *
 * Each test asserts what SHOULD happen. Without the fix the attacks FAIL and say what leaked. Once
 * supabase/migrations/*_rls_chat_created_tables.sql is in place, they all PASS.
 *
 * Run with:  npm run test:security
 */
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';

const root = process.cwd();
const migrations = root + '/supabase/migrations/';
// schema.sql carries students, conversations, messages, media_assets and the upload policies; the account
// link adds students.auth_user_id and the launch university; the two chat migrations create the tables under
// test (chat_photo_displays in the first, deleted_messages in the second).
const CHAT_MIGRATIONS = [
  '20261008000100_link_supabase_accounts.sql',
  '20261103120000_chat_send_photo.sql',
  '20261104120000_chat_delete_photo.sql',
];
// The fix. Before it exists, neither table has RLS and the attacks below succeed.
const RLS_FIX = existsSync(migrations)
  ? readdirSync(migrations).find((file) => file.endsWith('_rls_chat_created_tables.sql'))
  : undefined;

const uid = (n: number) => `00000000-0000-0000-0000-00000000000${n}`;
const ALICE = uid(1); // sent the photo and deleted it: the rows under attack are hers
const BOB = uid(2); // in the same group: may see Alice's photo in the app, may not touch these tables
const CAROL = uid(3); // a verified student in no conversation at all

const db = new PGlite();
const ids: Record<string, number> = {};
const students: Record<string, number> = {};

type Caller = 'anon' | string;
/** Runs `sql` the way the Data API would for this caller: as `anon`, or as `authenticated` with their auth.uid(). */
async function as<T = any>(caller: Caller, sql: string, params: unknown[] = []) {
  return db.transaction(async (tx) => {
    await tx.exec(caller === 'anon' ? 'SET LOCAL ROLE anon' : 'SET LOCAL ROLE authenticated');
    await tx.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [caller === 'anon' ? '' : caller]);
    return (await tx.query<T>(sql, params)).rows;
  });
}
/** Tries an attack; a refusal from the database counts as "blocked", so the test then checks the real data. */
const attempt = (caller: Caller, sql: string, params: unknown[] = []) => as(caller, sql, params).catch(() => []);
/** What is really in the tables (these run as the database owner, which RLS does not apply to). */
const displays = async () =>
  (await db.query<any>('SELECT * FROM socialu.chat_photo_displays')).rows;
const deletions = async () =>
  (await db.query<any>('SELECT * FROM socialu.deleted_messages')).rows;

beforeAll(async () => {
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, email_confirmed_at timestamptz);
    -- Supabase's auth.uid(): the signed-in user's id from their login token, or null for a visitor.
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
      $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    GRANT USAGE ON SCHEMA auth TO anon, authenticated;`);
  await db.exec(readFileSync(root + '/supabase/schema.sql', 'utf8'));
  for (const file of CHAT_MIGRATIONS) await db.exec(readFileSync(migrations + file, 'utf8'));

  for (const n of [1, 2, 3] as const) {
    const email = `student${n}@salemstate.edu`;
    await db.query('INSERT INTO auth.users VALUES ($1, $2, now())', [uid(n), email]);
    const row = await db.query<any>(
      `INSERT INTO socialu.students (full_name, username, university_email, auth_user_id, email_verified_at)
       VALUES ($1, $2, $3, $4, now()) RETURNING student_id`,
      [`Student ${n}`, `student${n}`, email, uid(n)],
    );
    students[uid(n)] = Number(row.rows[0].student_id);
  }

  // A group conversation Alice owns, with Bob in it. The conversation and its owner membership must land in
  // ONE transaction: check_group_structure is a deferred constraint trigger, so a group that reaches commit
  // without exactly one current owner is refused.
  ids.group = (await db.transaction(async (tx) => {
    const conversation = Number(
      (await tx.query<any>(
        "INSERT INTO socialu.conversations (kind, created_by) VALUES ('group', $1) RETURNING conversation_id",
        [students[ALICE]],
      )).rows[0].conversation_id,
    );
    await tx.query(
      `INSERT INTO socialu.group_memberships (conversation_id, student_id, role, joined_at, left_at) VALUES
         ($1, $2, 'owner', now(), NULL), ($1, $3, 'member', now(), NULL)`,
      [conversation, students[ALICE], students[BOB]],
    );
    return conversation;
  })) as number;

  // Alice's photo: the original she sent, and the smaller copy the conversation shows. The pairing between
  // them is the row chat_photo_displays exists to hold.
  const asset = async (key: string) =>
    Number(
      (await db.query<any>(
        `INSERT INTO socialu.media_assets (owner_id, storage_key, upload_context, mime_type, byte_count)
         VALUES ($1, $2, 'chat_photo', 'image/jpeg', 400000) RETURNING asset_id`,
        [students[ALICE], key],
      )).rows[0].asset_id,
    );
  ids.original = await asset('chat/alice/original.jpg');
  ids.display = await asset('chat/alice/display.jpg');
  // A third photo of Alice's, used only as a target for the repointing attack below. It has to be an asset
  // that is neither side of the real pairing: chat_photo_displays has CHECK (display_asset_id <> asset_id)
  // and a UNIQUE display_asset_id, and an attack those refuse would prove the constraints, not RLS.
  ids.other = await asset('chat/alice/other.jpg');
  await db.query('INSERT INTO socialu.chat_photo_displays (asset_id, display_asset_id) VALUES ($1, $2)', [
    ids.original,
    ids.display,
  ]);

  // Two messages from Alice: the photo she later deleted, and a text message that is still there.
  ids.photo = Number(
    (await db.query<any>(
      `INSERT INTO socialu.messages (conversation_id, sender_id, kind, asset_id, status, created_at, sent_at)
       VALUES ($1, $2, 'photo', $3, 'sent', now(), now()) RETURNING message_id`,
      [ids.group, students[ALICE], ids.original],
    )).rows[0].message_id,
  );
  ids.text = Number(
    (await db.query<any>(
      `INSERT INTO socialu.messages (conversation_id, sender_id, kind, text_content, status, created_at, sent_at)
       VALUES ($1, $2, 'text', 'Still here.', 'sent', now(), now()) RETURNING message_id`,
      [ids.group, students[ALICE]],
    )).rows[0].message_id,
  );
  // Alice deleted the photo. That is the row deleted_messages exists to hold, and the row that makes the
  // app hide the photo everywhere.
  await db.query('INSERT INTO socialu.deleted_messages (message_id, deleted_by) VALUES ($1, $2)', [
    ids.photo,
    students[ALICE],
  ]);

  // The worst case: both tables are reachable from the browser like public-schema tables, grants and all.
  // Without these grants an attacking query would be refused for the wrong reason and prove nothing about RLS.
  await db.exec(`GRANT USAGE ON SCHEMA socialu TO anon, authenticated;
    GRANT SELECT, INSERT, UPDATE, DELETE ON socialu.chat_photo_displays TO anon, authenticated;
    GRANT SELECT, INSERT, UPDATE, DELETE ON socialu.deleted_messages TO anon, authenticated;
    GRANT SELECT ON socialu.media_assets, socialu.messages, socialu.students TO anon, authenticated;`);

  if (RLS_FIX) await db.exec(readFileSync(migrations + RLS_FIX, 'utf8'));
}, 60_000);

describe('RLS is switched on for the two tables Chat created', () => {
  it('both tables have row level security enabled', async () => {
    const { rows } = await db.query<any>(
      `SELECT c.relname AS table_name, c.relrowsecurity AS rls_enabled
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'socialu'
          AND c.relname IN ('chat_photo_displays', 'deleted_messages')
        ORDER BY c.relname`,
    );
    expect(rows.map((r: any) => r.table_name)).toEqual(['chat_photo_displays', 'deleted_messages']);
    for (const row of rows) {
      expect(row.rls_enabled, `RLS is OFF for socialu.${row.table_name}`).toBe(true);
    }
  });

  it('neither table has a policy, so no row is visible to anon or authenticated by any route', async () => {
    const { rows } = await db.query<any>(
      `SELECT tablename, policyname FROM pg_policies
        WHERE schemaname = 'socialu' AND tablename IN ('chat_photo_displays', 'deleted_messages')`,
    );
    expect(rows, `a policy would hand these rows out: ${JSON.stringify(rows)}`).toHaveLength(0);
  });

  it('the seeded rows really are there, so the attacks below are not passing on an empty table', async () => {
    expect(await displays()).toHaveLength(1);
    expect(await deletions()).toHaveLength(1);
  });
});

describe('RLS on "socialu.chat_photo_displays": nobody may reach a photo through its display copy', () => {
  it('an anonymous visitor (not logged in) cannot list the photo pairings', async () => {
    const rows = await attempt('anon', 'SELECT asset_id, display_asset_id FROM socialu.chat_photo_displays');
    expect(rows, `LEAK: someone who isn't logged in read ${rows.length} pairing(s): ${JSON.stringify(rows)}`).toHaveLength(0);
  });

  it('a signed-in student who is in no conversation cannot read the pairings', async () => {
    const rows = await attempt(CAROL, 'SELECT asset_id, display_asset_id FROM socialu.chat_photo_displays');
    expect(rows, `LEAK: Carol read ${rows.length} pairing(s) from conversations she is not in`).toHaveLength(0);
  });

  it('a member of the group cannot read the table directly either: the app shows photos, the table stays shut', async () => {
    const rows = await attempt(BOB, 'SELECT asset_id, display_asset_id FROM socialu.chat_photo_displays');
    expect(rows, `LEAK: Bob read the raw pairing table: ${JSON.stringify(rows)}`).toHaveLength(0);
  });

  it('the student who owns the photo cannot read the raw table, because nothing needs to', async () => {
    const rows = await attempt(ALICE, 'SELECT asset_id, display_asset_id FROM socialu.chat_photo_displays');
    expect(rows, `LEAK: Alice read the raw pairing table: ${JSON.stringify(rows)}`).toHaveLength(0);
  });

  it('nobody can point a photo at a display copy of their own choosing', async () => {
    await attempt(BOB, 'INSERT INTO socialu.chat_photo_displays (asset_id, display_asset_id) VALUES ($1, $2)', [
      ids.display,
      ids.original,
    ]);
    const forged = (await displays()).filter((r: any) => Number(r.asset_id) === Number(ids.display));
    expect(forged, `BREACH: Bob added a pairing of his own: ${JSON.stringify(forged)}`).toHaveLength(0);
  });

  it('nobody can repoint an existing pairing at another photo', async () => {
    // Scoped to Alice's row and aimed at a third asset, so neither the CHECK nor the UNIQUE index can
    // refuse it. If this UPDATE is stopped, RLS is what stopped it.
    await attempt(BOB, 'UPDATE socialu.chat_photo_displays SET display_asset_id = $1 WHERE asset_id = $2', [
      ids.other,
      ids.original,
    ]);
    const row = (await displays()).find((r: any) => Number(r.asset_id) === Number(ids.original));
    expect(row, 'BREACH: Alice’s pairing is gone').toBeDefined();
    expect(row.display_asset_id, 'BREACH: Bob repointed the display copy').toBe(Number(ids.display));
  });

  it('nobody can delete a pairing and leave the conversation showing the full-size original', async () => {
    await attempt('anon', 'DELETE FROM socialu.chat_photo_displays');
    await attempt(BOB, 'DELETE FROM socialu.chat_photo_displays');
    const row = (await displays()).find((r: any) => Number(r.asset_id) === Number(ids.original));
    expect(row, 'BREACH: the pairing was deleted, so the conversation shows the full-size original').toBeDefined();
  });
});

describe('RLS on "socialu.deleted_messages": nobody may un-delete a photo or forge a deletion', () => {
  it('an anonymous visitor cannot list what has been deleted, or by whom', async () => {
    const rows = await attempt('anon', 'SELECT message_id, deleted_by FROM socialu.deleted_messages');
    expect(rows, `LEAK: someone who isn't logged in read ${rows.length} deletion(s): ${JSON.stringify(rows)}`).toHaveLength(0);
  });

  it('a signed-in student cannot read who deleted what', async () => {
    const rows = await attempt(BOB, 'SELECT message_id, deleted_by FROM socialu.deleted_messages');
    expect(rows, `LEAK: Bob read the deletion record: ${JSON.stringify(rows)}`).toHaveLength(0);
  });

  it('a member cannot un-delete Alice’s photo by removing its row', async () => {
    await attempt(BOB, 'DELETE FROM socialu.deleted_messages WHERE message_id = $1', [ids.photo]);
    const row = (await deletions()).find((r: any) => Number(r.message_id) === Number(ids.photo));
    expect(row, 'BREACH: the photo was un-deleted, so it would come back for everyone').toBeDefined();
  });

  it('a member cannot delete someone else’s message by forging a row', async () => {
    // Checked by looking for Bob's own forged row, not by counting: an earlier attack may have removed a
    // row, and a count that happens to come out right would hide this one landing.
    await attempt(BOB, 'INSERT INTO socialu.deleted_messages (message_id, deleted_by) VALUES ($1, $2)', [
      ids.text,
      students[BOB],
    ]);
    const forged = (await deletions()).filter((r: any) => Number(r.message_id) === Number(ids.text));
    expect(forged, `BREACH: Bob hid Alice's text message: ${JSON.stringify(forged)}`).toHaveLength(0);
  });

  it('nobody can rewrite a deletion to blame another student', async () => {
    await attempt(BOB, 'UPDATE socialu.deleted_messages SET deleted_by = $1', [students[BOB]]);
    const row = (await deletions()).find((r: any) => Number(r.message_id) === Number(ids.photo));
    expect(row, 'BREACH: the record of Alice deleting her photo is gone').toBeDefined();
    expect(row.deleted_by, 'BREACH: the deletion now blames Bob').toBe(Number(students[ALICE]));
  });
});

describe('the app itself is unaffected: RLS is not forced, so the owner’s functions still work', () => {
  it('neither table has FORCE ROW LEVEL SECURITY, which is what keeps the SECURITY DEFINER functions working', async () => {
    const { rows } = await db.query<any>(
      `SELECT c.relname AS table_name, c.relforcerowsecurity AS forced
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'socialu'
          AND c.relname IN ('chat_photo_displays', 'deleted_messages')`,
    );
    for (const row of rows) {
      expect(row.forced, `socialu.${row.table_name} forces RLS on its owner: Chat would break`).toBe(false);
    }
  });

  it('the owner still reads and writes both tables, which is how every Chat feature reaches them', async () => {
    // Deliberately not a row count. Run without the fix, the attacks above really do destroy and forge
    // rows, and counting would make this check fail for their reasons rather than report its own. What it
    // asserts is that the owner is not blocked: it can read each table, and a row it writes is there
    // afterwards. That is true before the fix and after it, which is the point of the check.
    await expect(displays()).resolves.toBeInstanceOf(Array);
    await expect(deletions()).resolves.toBeInstanceOf(Array);
    await db.query(
      `INSERT INTO socialu.deleted_messages (message_id, deleted_by) VALUES ($1, $2)
       ON CONFLICT (message_id) DO UPDATE SET deleted_by = EXCLUDED.deleted_by`,
      [ids.text, students[ALICE]],
    );
    const written = (await deletions()).find((r: any) => Number(r.message_id) === Number(ids.text));
    expect(written, 'the owner could not record a deletion with RLS on').toBeDefined();
    await db.query('DELETE FROM socialu.deleted_messages WHERE message_id = $1', [ids.text]);
  });
});
