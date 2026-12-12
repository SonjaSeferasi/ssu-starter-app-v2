import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';

// SRS-216.5 (#1660, task #1678): a student's own picture as a conversation's background.
//
// Run against the real schema in memory; nothing hosted is touched. The chain is explicit and ends with
// this card's two migrations, so what is proved here is what they do to the schema as it is.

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
  // The migration that added a seventh upload context, chat_voice. It is in this chain because the
  // live database has it and the first version of this card's migration did not know that: it restated
  // the baseline's six and would have dropped voice notes. A chain that stops at the baseline cannot
  // catch that, so this one does not stop there.
  '20261207120000_chat_voice_storage_policy.sql',
  '20261212010000_chat_backgrounds.sql',
  // this card
  '20261212020000_chat_background_uploads.sql',
];

it('takes a student\'s own picture, refuses anyone else\'s, and lets go of the one it replaces', async () => {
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
  for (const n of [1, 2]) {
    await db.query('INSERT INTO auth.users(id,email,email_confirmed_at) VALUES ($1,$2,now())',
      [uid(n), `student${n}@salemstate.edu`]);
    await db.query(
      `INSERT INTO socialu.students(full_name,username,university_email,auth_user_id,email_verified_at)
       VALUES ($1,$2,$3,$4,now())`,
      [`Student ${n}`, `student${n}`, `student${n}@salemstate.edu`, uid(n)]);
  }
  const me = 1;
  const other = 2;

  const asset = async (owner: number, key: string, context = 'chat_background') => {
    const row = await db.query<{ asset_id: number }>(
      `INSERT INTO socialu.media_assets(owner_id,storage_key,upload_context,mime_type,byte_count)
       VALUES ($1,$2,$3,'image/jpeg',120000) RETURNING asset_id`, [owner, key, context]);
    return row.rows[0].asset_id;
  };

  // The upload context exists and carries the chat photo's own limit -- one answer to "how large may a
  // picture be", not two (SRS-NFR-28).
  const policy = await db.query<{ mime_type: string; max_bytes: string }>(
    `SELECT mime_type, max_bytes::text FROM socialu.upload_policies
      WHERE upload_context = 'chat_background' ORDER BY mime_type`);
  assert.deepEqual(policy.rows.map((r) => r.mime_type), ['image/jpeg', 'image/png', 'image/webp']);
  assert.equal(policy.rows.every((r) => r.max_bytes === '15000000'), true, 'a background may not outgrow a photo');

  // Nothing that was allowed before this migration stopped being allowed by it. chat_voice is the one
  // that proves it: it was added after the baseline, and the first version of this migration restated a
  // list of six that did not include it, which would have dropped voice notes on the way past.
  const voice = await db.query<{ ok: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM socialu.upload_policies WHERE upload_context = 'chat_voice') AS ok`);
  assert.equal(voice.rows[0].ok, true, 'the chat_voice policy rows survived');
  await db.query(
    `INSERT INTO socialu.upload_policies(upload_context,mime_type,max_bytes)
     VALUES ('chat_voice','audio/mp4',15000000) ON CONFLICT DO NOTHING`);

  // The baseline's limit is still the database's, not just the route's: an oversized asset is refused as
  // the row is written, by the validate_media trigger every picture in the application passes.
  await assert.rejects(db.query(
    `INSERT INTO socialu.media_assets(owner_id,storage_key,upload_context,mime_type,byte_count)
     VALUES ($1,'chat-backgrounds/too-big.jpg','chat_background','image/jpeg',15000001)`, [me]),
    /Unsupported media or upload limit exceeded/);
  await db.exec('ROLLBACK');

  const mine = await asset(me, 'chat-backgrounds/1/mine.jpg');
  const theirs = await asset(other, 'chat-backgrounds/2/theirs.jpg');

  // Mine, for every conversation.
  const set = await db.query<{ socialu_set_chat_background: Record<string, unknown> }>(
    `SELECT public.socialu_set_chat_background($1, NULL, 'upload', $2)`, [uid(me), mine]);
  const after = set.rows[0].socialu_set_chat_background as {
    all: { background: string; storageKey: string }; removed: string | null };
  assert.equal(after.all.background, 'upload');
  assert.equal(after.all.storageKey, 'chat-backgrounds/1/mine.jpg', 'the key the route has to sign');
  assert.equal(after.removed, null, 'nothing was displaced by the first choice');

  // Somebody else's picture is not a background of mine. require_media is the same check every other
  // picture in the application passes.
  await assert.rejects(
    db.query(`SELECT public.socialu_set_chat_background($1, NULL, 'upload', $2)`, [uid(me), theirs]),
    /Media owner or workflow does not match/);
  await db.exec('ROLLBACK');

  // Nor is a picture that was uploaded for something else.
  const wrongContext = await asset(me, 'chat-photos/1/sent.jpg', 'chat_photo');
  await assert.rejects(
    db.query(`SELECT public.socialu_set_chat_background($1, NULL, 'upload', $2)`, [uid(me), wrongContext]),
    /Media owner or workflow does not match/);
  await db.exec('ROLLBACK');

  // An upload with no picture, and a preset carrying one, are both refused rather than stored unusable.
  await assert.rejects(
    db.query(`SELECT public.socialu_set_chat_background($1, NULL, 'upload', NULL)`, [uid(me)]),
    /An uploaded background needs its picture/);
  await db.exec('ROLLBACK');
  await assert.rejects(
    db.query(`SELECT public.socialu_set_chat_background($1, NULL, 'leaves', $2)`, [uid(me), mine]),
    /Only an uploaded background carries a picture/);
  await db.exec('ROLLBACK');

  // Replacing an upload hands back the object to delete, and takes the asset row with it: a replaced
  // picture is nobody's any more, and the bucket should not keep it.
  const second = await asset(me, 'chat-backgrounds/1/second.jpg');
  const replaced = await db.query<{ socialu_set_chat_background: { removed: string | null } }>(
    `SELECT public.socialu_set_chat_background($1, NULL, 'upload', $2)`, [uid(me), second]);
  assert.equal(replaced.rows[0].socialu_set_chat_background.removed, 'chat-backgrounds/1/mine.jpg',
    'the displaced object is handed to the route to delete');
  const gone = await db.query('SELECT 1 FROM socialu.media_assets WHERE asset_id = $1', [mine]);
  assert.equal(gone.rows.length, 0, 'the displaced asset row is gone too');

  // Going back to a preset releases the picture as well.
  const toPreset = await db.query<{ socialu_set_chat_background: { removed: string | null } }>(
    `SELECT public.socialu_set_chat_background($1, NULL, 'leaves', NULL)`, [uid(me)]);
  assert.equal(toPreset.rows[0].socialu_set_chat_background.removed, 'chat-backgrounds/1/second.jpg');

  // And a picture two conversations share is not deleted while one of them still shows it.
  const conversation = await db.query<{ conversation_id: string }>(
    `INSERT INTO socialu.conversations(kind,created_by,private_student_low,private_student_high)
     VALUES ('private',$1,$1,$2) RETURNING conversation_id::text AS conversation_id`, [me, other]);
  const conversationId = conversation.rows[0].conversation_id;
  const shared = await asset(me, 'chat-backgrounds/1/shared.jpg');
  await db.query(`SELECT public.socialu_set_chat_background($1, NULL, 'upload', $2)`, [uid(me), shared]);
  await db.query(`SELECT public.socialu_set_chat_background($1, $2::bigint, 'upload', $3)`,
    [uid(me), conversationId, shared]);
  const stillThere = await db.query(
    `SELECT 1 FROM socialu.media_assets WHERE asset_id = $1`, [shared]);
  assert.equal(stillThere.rows.length, 1, 'the picture is still shown by the other scope');

  // Registering an upload is the route's only way into media_assets, and it trusts the caller for
  // nothing: the owner comes from the token, the context is fixed, and the trigger still judges the size.
  const registered = await db.query<{ socialu_add_chat_background_upload: number }>(
    `SELECT public.socialu_add_chat_background_upload($1, 'chat-backgrounds/1/new.png', 'image/png', 900)`,
    [uid(me)]);
  const newAsset = registered.rows[0].socialu_add_chat_background_upload;
  const owned = await db.query<{ owner_id: number; upload_context: string }>(
    `SELECT owner_id, upload_context FROM socialu.media_assets WHERE asset_id = $1`, [newAsset]);
  assert.equal(owned.rows[0].owner_id, me, 'the owner comes from the token, not from the request');
  assert.equal(owned.rows[0].upload_context, 'chat_background');

  await assert.rejects(db.query(
    `SELECT public.socialu_add_chat_background_upload($1, 'chat-backgrounds/1/huge.png', 'image/png', 15000001)`,
    [uid(me)]), /Unsupported media or upload limit exceeded/);
  await db.exec('ROLLBACK');

  await assert.rejects(db.query(
    `SELECT public.socialu_add_chat_background_upload($1, 'chat-backgrounds/1/doc.gif', 'image/gif', 900)`,
    [uid(me)]), /Unsupported media or upload limit exceeded|violates foreign key/);
  await db.exec('ROLLBACK');

  // The two locks the table carries do not weaken when a column is added to it.
  const rls = await db.query<{ relrowsecurity: boolean }>(
    `SELECT relrowsecurity FROM pg_class WHERE oid = 'socialu.chat_backgrounds'::regclass`);
  assert.equal(rls.rows[0].relrowsecurity, true);
  const grants = await db.query(
    `SELECT grantee FROM information_schema.routine_privileges
      WHERE routine_name IN ('socialu_get_chat_backgrounds','socialu_set_chat_background')
        AND grantee IN ('anon','authenticated','PUBLIC')`);
  assert.equal(grants.rows.length, 0, 'a chat background RPC is reachable by anon or authenticated');
}, 60000);
