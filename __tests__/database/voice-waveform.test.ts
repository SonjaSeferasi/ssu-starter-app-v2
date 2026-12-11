import {PGlite} from '@electric-sql/pglite';
import {it} from 'vitest';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();

// SRS-215.15 (#1562): the shape of the recording is stored with it, so nothing has to be downloaded and
// decoded to draw one. The bargain this file pins: a shape that is wrong, too long, or out of range is
// dropped and the recording is still sent. Losing a message over a picture would be the wrong trade.
const chat=['20261012120000_chat_send_text_message.sql','20261019120000_chat_conversation_messages.sql','20261019120100_chat_group_structure_check_as_owner.sql','20261019150000_chat_conversation_list.sql','20261019170000_chat_create_group.sql','20261019170100_chat_conversation_role.sql','20261019190000_chat_unread_status.sql','20261019190100_chat_mark_read.sql'];
const sprint3=['20261026120000_chat_group_invite_friends.sql','20261026120100_chat_send_group_invitation.sql','20261026130000_chat_pending_group_invitations.sql','20261026130100_chat_accept_group_invitation.sql','20261026130200_chat_decline_group_invitation.sql','20261026140000_chat_send_emoji.sql','20261026140100_chat_emoji_in_history.sql','20261026150000_chat_sender_names.sql','20261026160000_chat_name_group.sql','20261026160100_chat_group_name_display.sql','20261026170000_chat_group_name_live.sql','20261026180000_chat_message_notifications.sql','20261026180100_chat_group_invitation_live.sql','20261027120000_chat_reaction_set.sql','20261027120100_chat_react_to_message.sql','20261027120200_chat_reactions_in_history.sql','20261028120000_chat_assign_group_admin.sql','20261028120100_chat_revoke_group_admin.sql','20261028120200_chat_remove_group_member.sql','20261028120300_chat_leave_group.sql','20261028120400_chat_transfer_group_ownership.sql'];
const photo=['20261102120000_chat_send_reply.sql','20261102130000_chat_reply_in_history.sql','20261103120000_chat_send_photo.sql','20261103130000_chat_photo_in_history.sql','20261104120000_chat_delete_photo.sql','20261112120000_chat_photo_in_list_and_notifications.sql','20261116120000_chat_delete_photo_error_order.sql','20261116130000_chat_former_member_history.sql'];
const since=['20261117010000_realtime_session_revocation.sql','20261117020000_chat_delete_former_group_conversation.sql','20261117050000_chat_sender_photo_in_history.sql','20261117160000_chat_private_read_status.sql','20261124120000_chat_send_gif.sql','20261124130000_chat_gif_in_history.sql','20261126120000_chat_send_gif_library.sql','20261126130000_chat_gif_library_in_history.sql','20261207120000_chat_voice_storage_policy.sql','20261209120000_chat_send_voice.sql','20261209140000_chat_voice_in_history.sql','20261209160000_chat_voice_access.sql','20261210120000_chat_voice_duration.sql'];
const migrations=['20261008000100_link_supabase_accounts.sql','20261008000200_feed_functions.sql','20261008000300_fix_deferred_post_trigger.sql','20261012230000_srs_100_105_auth.sql','20261013200000_srs_109_113_profile.sql','20261015180000_profile_social.sql','20261015190000_profile_full_name.sql','20261016000100_like_post.sql','20261016001000_optional_profile_bio.sql','20261016010000_friendships.sql','20261016020000_feed_profile_links.sql','20261016030000_edit_profile_username.sql','20261016040000_friend_accept_mutual_follow.sql','20261017000100_unlike_post.sql','20261018000100_post_comments.sql','20261018010000_integrate_profile_feed.sql',...chat,...sprint3,...photo,...since];
const THIS_CARD='20261211120000_chat_voice_waveform.sql';

async function freshDb({applyCard=true}={}) {
  const db=new PGlite();
  await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;
CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz);CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid,created_at timestamptz);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT nullif(current_setting('test.uid', true), '')::uuid$$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS $jwt$SELECT '{}'::jsonb$jwt$;
CREATE SCHEMA realtime;CREATE TABLE realtime.messages(extension text,topic text);CREATE TABLE realtime.sent(topic text,event text,payload jsonb);
CREATE FUNCTION realtime.topic() RETURNS text LANGUAGE sql AS $$SELECT nullif(current_setting('test.topic', true), '')$$;
CREATE FUNCTION realtime.send(payload jsonb,event text,topic text,private boolean) RETURNS void LANGUAGE sql AS 'INSERT INTO realtime.sent VALUES($3,$2,$1)';`);
  await db.exec(readFileSync(root+'/supabase/schema.sql','utf8'));
  for(const file of migrations) await db.exec(readFileSync(root+'/supabase/migrations/'+file,'utf8'));
  if (applyCard) await db.exec(readFileSync(root+'/supabase/migrations/'+THIS_CARD,'utf8'));
  const uid=(n:number)=>`00000000-0000-0000-0000-00000000000${n}`;
  for (let n=1;n<=2;n++) {
    await db.query('INSERT INTO auth.users VALUES($1,$2,now())',[uid(n),`s${n}@salemstate.edu`]);
    await db.query('INSERT INTO socialu.students(full_name,username,university_email,auth_user_id,email_verified_at) VALUES($1,$2,$3,$4,now())',[`Student ${n}`,`student${n}`,`s${n}@salemstate.edu`,uid(n)]);
  }
  const friends=async(n:number,action:string,target:string,id:string|null=null)=>(await db.query<any>('SELECT public.socialu_friendships($1,$2,$3,$4) AS r',[uid(n),action,target,id])).rows[0].r;
  const dm=async(a:number,b:number)=>{
    await friends(b,'accept',`student${a}`,(await friends(a,'send',`student${b}`)).request_id);
    return (await friends(a,'message',`student${b}`)).conversation_id;
  };
  const sendVoice=async(n:number,c:string,key:string,peaks:number[]|null)=>
    (await db.query<any>('SELECT public.socialu_send_voice($1,$2,$3,$4,$5,$6,$7::smallint[]) AS r',
      [uid(n),c,key,'audio/webm',73000,7000,peaks])).rows[0].r;
  // The history keeps media in a map beside the messages, keyed by message id -- the message itself
  // carries no storage key, because a key is only useful once it has been signed (SRS-215.4).
  const history=async(n:number,c:string)=>{
    const r=(await db.query<any>('SELECT public.socialu_conversation_messages($1,$2) AS r',[uid(n),c])).rows[0].r;
    return { messages: r.messages ?? [], media: r.photos ?? {} };
  };
  const stored=async(key:string)=>(await db.query<any>('SELECT peaks FROM socialu.media_assets WHERE storage_key=$1',[key])).rows[0]?.peaks;
  const applyCardNow=()=>db.exec(readFileSync(root+'/supabase/migrations/'+THIS_CARD,'utf8'));
  return {db,dm,sendVoice,history,stored,applyCardNow};
}

it('stores the shape and returns it with the message', async () => {
  const {db,dm,sendVoice,history,stored}=await freshDb();
  try {
    const c=await dm(1,2);
    const peaks=[0,25,50,100,7];
    const sent=await sendVoice(1,c,'chat_voice/a/1/v.webm',peaks);

    assert.deepEqual(sent.peaks,peaks,'it rides along, so the sender can draw what they just sent');
    assert.deepEqual(await stored('chat_voice/a/1/v.webm'),peaks,'and it is stored beside the asset');

    const theirs=(await history(2,c)).media[sent.id];
    assert.deepEqual(theirs.peaks,peaks,'the recipient gets it from the history, not by decoding audio');
  } finally { await db.close(); }
}, 90000);

it('sends the recording anyway when the shape is unusable', async () => {
  // The whole bargain of this card. These numbers come from the sender's device and nothing verifies
  // them; a wrong picture is a far smaller harm than a lost recording.
  const {db,dm,sendVoice,stored}=await freshDb();
  try {
    const c=await dm(1,2);
    const bad: [string, number[] | null][] = [
      ['out of range high', [0, 50, 101]],
      ['negative',          [0, -1, 50]],
      ['too many bars',     Array.from({length: 65}, () => 1)],
      ['empty',             []],
      ['absent',            null],
    ];
    let n=0;
    for (const [what, peaks] of bad) {
      n += 1;
      const key=`chat_voice/a/1/bad${n}.webm`;
      const sent=await sendVoice(1,c,key,peaks);
      assert.ok(sent.id,`${what}: the recording is still sent`);
      assert.equal(sent.peaks,undefined,`${what}: and carries no shape`);
      assert.equal(await stored(key),null,`${what}: nothing is stored`);
    }
  } finally { await db.close(); }
}, 90000);

it('accepts the longest shape the column allows, and one bar', async () => {
  const {db,dm,sendVoice,stored}=await freshDb();
  try {
    const c=await dm(1,2);
    const sixtyFour=Array.from({length:64},(_,i)=>i%101);
    await sendVoice(1,c,'chat_voice/a/1/full.webm',sixtyFour);
    assert.deepEqual(await stored('chat_voice/a/1/full.webm'),sixtyFour,'64 is the limit, not 63');

    await sendVoice(1,c,'chat_voice/a/1/one.webm',[42]);
    assert.deepEqual(await stored('chat_voice/a/1/one.webm'),[42],'and one bar is a shape');
  } finally { await db.close(); }
}, 90000);

it('refuses a shape written straight into the table outside those bounds', async () => {
  // The function drops a bad shape; the column is what stops one arriving another way.
  const {db}=await freshDb();
  try {
    await assert.rejects(
      db.query(`INSERT INTO socialu.media_assets (owner_id, storage_key, upload_context, mime_type, byte_count, peaks)
                VALUES (1, 'chat_voice/x/1/a.webm', 'chat_voice', 'audio/webm', 100, $1::smallint[])`,
        [Array.from({length:65},()=>1)]),
      /media_assets_peaks_check/);
  } finally { await db.close(); }
}, 90000);

it('leaves recordings sent before this card alone', async () => {
  const {db,dm,sendVoice,history,applyCardNow}=await freshDb({applyCard:false});
  try {
    const c=await dm(1,2);
    // Sent through the old signature, which had no shape to give.
    const before=(await db.query<any>('SELECT public.socialu_send_voice($1,$2,$3,$4,$5,$6) AS r',
      ['00000000-0000-0000-0000-000000000001',c,'chat_voice/a/1/old.webm','audio/webm',73000,7000])).rows[0].r;

    await applyCardNow();

    const seen=await history(2,c);
    assert.ok(seen.messages.some((m:any)=>m.id===before.id),'the old recording is still there');
    assert.equal(seen.media[before.id].peaks,null,'with no shape, which the player draws as a plain bar');
    assert.equal(Number(seen.media[before.id].duration_ms),7000,'and its duration untouched');

    // And the new signature works on the same conversation afterwards.
    const now=await sendVoice(1,c,'chat_voice/a/1/new.webm',[1,2,3]);
    assert.deepEqual(now.peaks,[1,2,3]);
  } finally { await db.close(); }
}, 90000);

it('leaves exactly one send signature, so no send can take the old path', async () => {
  const {db}=await freshDb();
  try {
    const rows=(await db.query<any>(`SELECT pg_get_function_identity_arguments(p.oid) AS args
      FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname='public' AND p.proname='socialu_send_voice'`)).rows;
    assert.equal(rows.length,1,'two live signatures would let a send silently keep the old one');
    assert.match(rows[0].args,/smallint\[\]/,'and the one that remains takes the shape');
  } finally { await db.close(); }
}, 90000);

it('can be applied twice', async () => {
  const {db}=await freshDb();
  try {
    await db.exec(readFileSync(root+'/supabase/migrations/'+THIS_CARD,'utf8'));
  } finally { await db.close(); }
}, 90000);
