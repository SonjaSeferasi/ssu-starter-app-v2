import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';

// SRS-210.1 (SRS-216.6): a GIF and a voice message can be reacted to, exactly as a text, emoji or photo
// message can. Reported from the running app: picking a reaction on a GIF answered "This message is no
// longer available." about a GIF sitting in plain view.
//
// Run against the real schema in memory; nothing hosted is touched. The chain is explicit and ends with
// this card's migration, so what is proved here is what that migration does to the schema as it is.

const root = process.cwd();
const base = [
  '20261008000100_link_supabase_accounts.sql', '20261008000200_feed_functions.sql',
  '20261008000300_fix_deferred_post_trigger.sql', '20261012230000_srs_100_105_auth.sql',
  '20261013200000_srs_109_113_profile.sql', '20261015180000_profile_social.sql',
  '20261015190000_profile_full_name.sql', '20261016000100_like_post.sql',
  '20261016001000_optional_profile_bio.sql', '20261016010000_friendships.sql',
  '20261016020000_feed_profile_links.sql', '20261016030000_edit_profile_username.sql',
  '20261016040000_friend_accept_mutual_follow.sql', '20261017000100_unlike_post.sql',
  '20261018000100_post_comments.sql', '20261018010000_integrate_profile_feed.sql',
  '20261022020000_open_private_conversation.sql',
];
const chat = [
  '20261012120000_chat_send_text_message.sql', '20261019120000_chat_conversation_messages.sql',
  '20261019120100_chat_group_structure_check_as_owner.sql', '20261019150000_chat_conversation_list.sql',
  '20261019170000_chat_create_group.sql', '20261019170100_chat_conversation_role.sql',
  '20261019190000_chat_unread_status.sql', '20261019190100_chat_mark_read.sql',
  '20261026140000_chat_send_emoji.sql', '20261026140100_chat_emoji_in_history.sql',
  '20261026150000_chat_sender_names.sql', '20261026180000_chat_message_notifications.sql',
  '20261027120000_chat_reaction_set.sql', '20261027120100_chat_react_to_message.sql',
  '20261027120200_chat_reactions_in_history.sql',
  '20261102120000_chat_send_reply.sql', '20261102130000_chat_reply_in_history.sql',
  '20261103120000_chat_send_photo.sql', '20261103130000_chat_photo_in_history.sql',
  '20261104120000_chat_delete_photo.sql', '20261112120000_chat_photo_in_list_and_notifications.sql',
  '20261116120000_chat_delete_photo_error_order.sql', '20261116130000_chat_former_member_history.sql',
  '20261117040000_chat_react_to_photo.sql', '20261117050000_chat_sender_photo_in_history.sql',
  '20261124120000_chat_send_gif.sql', '20261124130000_chat_gif_in_history.sql',
  '20261126120000_chat_send_gif_library.sql', '20261126130000_chat_gif_library_in_history.sql',
  '20261207120000_chat_voice_storage_policy.sql', '20261209120000_chat_send_voice.sql',
  '20261209140000_chat_voice_in_history.sql', '20261210120000_chat_voice_duration.sql',
  '20261210140000_chat_voice_in_previews.sql', '20261210160000_chat_delete_voice.sql',
  '20261211120000_chat_voice_waveform.sql', '20261211160000_chat_gif_in_list_and_notifications.sql',
];
// The fix under test. Left out of `chat` so the same chain can be built without it.
const fix = '20261216120000_chat_react_to_gif_and_voice.sql';

const uid = (n: number) => `00000000-0000-0000-0000-00000000000${n}`;

async function freshDb(withFix: boolean) {
  const db = new PGlite();
  await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;
CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz);CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid,created_at timestamptz);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT nullif(current_setting('test.uid', true), '')::uuid$$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS $jwt$SELECT '{}'::jsonb$jwt$;
CREATE SCHEMA realtime;CREATE TABLE realtime.messages(extension text,topic text);CREATE TABLE realtime.sent(topic text,event text,payload jsonb);
CREATE FUNCTION realtime.topic() RETURNS text LANGUAGE sql AS $$SELECT nullif(current_setting('test.topic', true), '')$$;
CREATE FUNCTION realtime.send(payload jsonb,event text,topic text,private boolean) RETURNS void LANGUAGE sql AS 'INSERT INTO realtime.sent VALUES($3,$2,$1)';`);
  await db.exec(readFileSync(`${root}/supabase/schema.sql`, 'utf8'));
  for (const file of [...base, ...chat]) await db.exec(readFileSync(`${root}/supabase/migrations/${file}`, 'utf8'));
  if (withFix) await db.exec(readFileSync(`${root}/supabase/migrations/${fix}`, 'utf8'));
  return db;
}

// Two friends with a private conversation, and one message of every kind the conversation shows.
async function seed(db: PGlite) {
  for (const n of [1, 2]) {
    await db.query('INSERT INTO auth.users VALUES($1,$2,now())', [uid(n), `s${n}@salemstate.edu`]);
    await db.query(
      'INSERT INTO socialu.students(full_name,username,university_email,auth_user_id,email_verified_at) VALUES($1,$2,$3,$4,now())',
      [`Student ${n}`, `student${n}`, `s${n}@salemstate.edu`, uid(n)]);
  }
  const friends = async (n: number, action: string, target: string, id: string | null = null) =>
    (await db.query<{ r: Record<string, string> }>('SELECT public.socialu_friendships($1,$2,$3,$4) AS r',
      [uid(n), action, target, id])).rows[0].r;
  const sent = await friends(1, 'send', 'student2');
  await friends(2, 'accept', 'student1', sent.request_id);
  const conv = Number((await friends(1, 'message', 'student2')).conversation_id);
  const friend = (await db.query<{ student_id: number }>(
    'SELECT student_id FROM socialu.students WHERE username = $1', ['student2'])).rows[0].student_id;

  // One asset per uploaded kind, against the policy rows this schema actually carries for it.
  const assetFor = async (context: string) => {
    const policy = await db.query<{ mime_type: string }>(
      'SELECT mime_type FROM socialu.upload_policies WHERE upload_context = $1 LIMIT 1', [context]);
    assert.ok(policy.rows[0], `no upload policy for ${context}; the chain is missing a migration`);
    const row = await db.query<{ asset_id: number }>(
      `INSERT INTO socialu.media_assets(owner_id,storage_key,upload_context,mime_type,byte_count)
       VALUES($1,$2,$3,$4,1024) RETURNING asset_id`,
      [friend, `${context}/${Math.random()}`, context, policy.rows[0].mime_type]);
    return row.rows[0].asset_id;
  };

  // The friend sends them, so each is a message that arrived rather than one this student wrote.
  const send = async (kind: string, column: string, value: unknown) => {
    const row = await db.query<{ message_id: number }>(
      `INSERT INTO socialu.messages(conversation_id,sender_id,kind,status,sent_at,${column})
       VALUES($1,$2,$3,'sent',now(),$4) RETURNING message_id`, [conv, friend, kind, value]);
    return row.rows[0].message_id;
  };

  return {
    conv, friend,
    text: await send('text', 'text_content', 'hello'),
    photo: await send('photo', 'asset_id', await assetFor('chat_photo')),
    gifUpload: await send('gif_upload', 'asset_id', await assetFor('chat_gif')),
    gifLibrary: await send('gif_library', 'gif_reference', 'library/dog-car'),
    voice: await send('voice', 'asset_id', await assetFor('chat_voice')),
  };
}

const react = (db: PGlite, who: string, conv: number, message: number) =>
  db.query(`SELECT public.socialu_react_to_message($1,$2,$3,$4)`, [who, conv, message, '👍']);

it('lets a student react to a GIF, a library GIF and a voice message, not only to text and photos', async () => {
  const db = await freshDb(true);
  const s = await seed(db);

  for (const [name, id] of [['GIF upload', s.gifUpload], ['library GIF', s.gifLibrary], ['voice', s.voice],
    ['text', s.text], ['photo', s.photo]] as const) {
    const result = await react(db, uid(1), s.conv, id);
    const payload = (result.rows[0] as { socialu_react_to_message: { reactions: unknown } }).socialu_react_to_message;
    assert.deepEqual(payload.reactions, [{ emoji: '👍', count: 1, mine: true }],
      `reacting to a ${name} message should have been accepted`);
  }
});

it('still refuses a GIF reaction without the fix, so the test above can fail', async () => {
  const db = await freshDb(false);
  const s = await seed(db);
  await assert.rejects(() => react(db, uid(1), s.conv, s.gifUpload), /Message not available/,
    'without 20261216120000 the GIF should still be refused -- if this passes, the chain no longer proves anything');
});

it('lets the reaction be taken back off a GIF and a voice message', async () => {
  const db = await freshDb(true);
  const s = await seed(db);
  for (const id of [s.gifUpload, s.gifLibrary, s.voice]) {
    await react(db, uid(1), s.conv, id);
    const result = await db.query(`SELECT public.socialu_remove_reaction($1,$2,$3)`, [uid(1), s.conv, id]);
    const payload = (result.rows[0] as { socialu_remove_reaction: { reactions: unknown[] } }).socialu_remove_reaction;
    assert.deepEqual(payload.reactions, [], 'the reaction should have been removed');
  }
});

it('still refuses a reaction on a voice message the sender has removed', async () => {
  const db = await freshDb(true);
  const s = await seed(db);
  await db.query(`INSERT INTO socialu.deleted_messages(message_id,deleted_by) VALUES($1,$2)`, [s.voice, s.friend]);
  await assert.rejects(() => react(db, uid(1), s.conv, s.voice), /Message not available/,
    'a removed recording is a tombstone; there is nothing there to react to');
});

it('does not widen the filter to message requests, which are out of scope', async () => {
  const db = await freshDb(true);
  const definition = await db.query<{ d: string }>(
    `SELECT pg_get_functiondef('public.socialu_react_to_message(uuid,bigint,bigint,text)'::regprocedure) AS d`);
  assert.ok(!/'request'/.test(definition.rows[0].d), 'UR-200 keeps message requests out of Chat');
  assert.match(definition.rows[0].d, /'gif_upload'/);
  assert.match(definition.rows[0].d, /'gif_library'/);
  assert.match(definition.rows[0].d, /'voice'/);
});
