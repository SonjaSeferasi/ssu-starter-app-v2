import {PGlite} from '@electric-sql/pglite';
import {it} from 'vitest';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();

// SRS-215.18 (#1565): delete a voice message you sent, on the same terms as a photo.
//
// socialu_delete_voice is a deliberate parallel of socialu_delete_photo rather than a widening of it, so
// the policy -- the lock, the participant check, the sender rule, the second delete -- now exists twice.
// The last test in this file is what keeps the two honest: it drives BOTH through the same refusals and
// asserts they answer alike, so a fix made to one and not the other fails here.
const chat=['20261012120000_chat_send_text_message.sql','20261019120000_chat_conversation_messages.sql','20261019120100_chat_group_structure_check_as_owner.sql','20261019150000_chat_conversation_list.sql','20261019170000_chat_create_group.sql','20261019170100_chat_conversation_role.sql','20261019190000_chat_unread_status.sql','20261019190100_chat_mark_read.sql'];
const sprint3=['20261026120000_chat_group_invite_friends.sql','20261026120100_chat_send_group_invitation.sql','20261026130000_chat_pending_group_invitations.sql','20261026130100_chat_accept_group_invitation.sql','20261026130200_chat_decline_group_invitation.sql','20261026140000_chat_send_emoji.sql','20261026140100_chat_emoji_in_history.sql','20261026150000_chat_sender_names.sql','20261026160000_chat_name_group.sql','20261026160100_chat_group_name_display.sql','20261026170000_chat_group_name_live.sql','20261026180000_chat_message_notifications.sql','20261026180100_chat_group_invitation_live.sql','20261027120000_chat_reaction_set.sql','20261027120100_chat_react_to_message.sql','20261027120200_chat_reactions_in_history.sql','20261028120000_chat_assign_group_admin.sql','20261028120100_chat_revoke_group_admin.sql','20261028120200_chat_remove_group_member.sql','20261028120300_chat_leave_group.sql','20261028120400_chat_transfer_group_ownership.sql'];
const photo=['20261102120000_chat_send_reply.sql','20261102130000_chat_reply_in_history.sql','20261103120000_chat_send_photo.sql','20261103130000_chat_photo_in_history.sql','20261104120000_chat_delete_photo.sql','20261112120000_chat_photo_in_list_and_notifications.sql','20261116120000_chat_delete_photo_error_order.sql','20261116130000_chat_former_member_history.sql'];
const since=['20261117010000_realtime_session_revocation.sql','20261117020000_chat_delete_former_group_conversation.sql','20261117050000_chat_sender_photo_in_history.sql','20261117160000_chat_private_read_status.sql','20261124120000_chat_send_gif.sql','20261124130000_chat_gif_in_history.sql','20261126120000_chat_send_gif_library.sql','20261126130000_chat_gif_library_in_history.sql','20261207120000_chat_voice_storage_policy.sql','20261209120000_chat_send_voice.sql','20261209140000_chat_voice_in_history.sql','20261209160000_chat_voice_access.sql','20261210120000_chat_voice_duration.sql','20261210160000_chat_delete_voice.sql'];
const migrations=['20261008000100_link_supabase_accounts.sql','20261008000200_feed_functions.sql','20261008000300_fix_deferred_post_trigger.sql','20261012230000_srs_100_105_auth.sql','20261013200000_srs_109_113_profile.sql','20261015180000_profile_social.sql','20261015190000_profile_full_name.sql','20261016000100_like_post.sql','20261016001000_optional_profile_bio.sql','20261016010000_friendships.sql','20261016020000_feed_profile_links.sql','20261016030000_edit_profile_username.sql','20261016040000_friend_accept_mutual_follow.sql','20261017000100_unlike_post.sql','20261018000100_post_comments.sql','20261018010000_integrate_profile_feed.sql',...chat,...sprint3,...photo,...since];

const code=(expected:string)=>(error:any)=>error.code===expected;

async function freshDb() {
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
  const uid=(n:number)=>`00000000-0000-0000-0000-00000000000${n}`;
  for (let n=1;n<=4;n++) {
    await db.query('INSERT INTO auth.users VALUES($1,$2,now())',[uid(n),`s${n}@salemstate.edu`]);
    await db.query('INSERT INTO socialu.students(full_name,username,university_email,auth_user_id,email_verified_at) VALUES($1,$2,$3,$4,now())',[`Student ${n}`,`student${n}`,`s${n}@salemstate.edu`,uid(n)]);
  }
  const call=async(who:number|string,fn:string,...args:unknown[])=>(await db.query<any>(
    `SELECT public.${fn}(${['$1',...args.map((_,i)=>'$'+(i+2))].join(',')}) AS r`,
    [typeof who==='number'?uid(who):who,...args])).rows[0].r;
  const friends=async(n:number,action:string,target:string,id:string|null=null)=>
    (await db.query<any>('SELECT public.socialu_friendships($1,$2,$3,$4) AS r',[uid(n),action,target,id])).rows[0].r;
  const dm=async(a:number,b:number)=>{
    await friends(b,'accept',`student${a}`,(await friends(a,'send',`student${b}`)).request_id);
    return (await friends(a,'message',`student${b}`)).conversation_id;
  };
  const sendVoice=(n:number,c:string,key:string)=>call(n,'socialu_send_voice',c,key,'audio/webm',73000,7000);
  const sendPhoto=(n:number,c:string,key:string)=>call(n,'socialu_send_photo',c,key,'image/jpeg',1200000,null,null,null);
  const delVoice=(who:number|string,id:string)=>call(who,'socialu_delete_voice',id);
  const delPhoto=(who:number|string,id:string)=>call(who,'socialu_delete_photo',id);
  const history=async(n:number,c:string)=>(await call(n,'socialu_conversation_messages',c)).messages ?? [];
  return {db,call,dm,sendVoice,sendPhoto,delVoice,delPhoto,history};
}

it('lets the sender delete their recording, and leaves the message in its place', async () => {
  const {db,dm,sendVoice,delVoice,history}=await freshDb();
  try {
    const c=await dm(1,2);
    const sent=await sendVoice(1,c,'chat_voice/a/1/v.webm');

    const before=(await history(2,c)).find((m:any)=>m.id===sent.id);
    assert.equal(before.deleted,undefined,'not deleted to begin with');

    const result=await delVoice(1,sent.id);
    assert.equal(result.already_deleted,false);
    assert.deepEqual(result.storage_keys,['chat_voice/a/1/v.webm'],'names the object for the API to remove');

    const after=(await history(2,c)).find((m:any)=>m.id===sent.id);
    assert.ok(after,'the message keeps its place so the conversation still reads in order');
    assert.equal(after.deleted,true);
    assert.equal(after.storage_key,undefined,'and the recipient is given nothing to fetch it with');
  } finally { await db.close(); }
}, 90000);

it('refuses everyone who is not the sender', async () => {
  const {db,dm,sendVoice,delVoice}=await freshDb();
  try {
    const c=await dm(1,2);
    const sent=await sendVoice(1,c,'chat_voice/a/1/v.webm');

    await assert.rejects(delVoice(2,sent.id),code('SCD03'),'the recipient may not delete it');
    await assert.rejects(delVoice(3,sent.id),code('SC404'),'an outsider is told only that it is unavailable');
    await assert.rejects(delVoice('10000000-0000-0000-0000-000000000009',sent.id),code('42501'),'nor may an unknown account');
    await assert.rejects(delVoice(1,'999999'),code('SC404'),'a message id that does not exist answers as an outsider would');
  } finally { await db.close(); }
}, 90000);

it('deletes recordings and nothing else, in both directions', async () => {
  // Each endpoint stays narrow so a mistyped URL cannot delete the wrong kind of thing.
  const {db,dm,call,sendVoice,sendPhoto,delVoice,delPhoto}=await freshDb();
  try {
    const c=await dm(1,2);
    const voice=await sendVoice(1,c,'chat_voice/a/1/v.webm');
    const photo=await sendPhoto(1,c,'chat_photo/a/1/p.jpg');
    const words=await call(1,'socialu_send_message',c,'hello');

    await assert.rejects(delVoice(1,photo.id),code('SCD04'),'the voice endpoint refuses a photo');
    await assert.rejects(delVoice(1,words.id),code('SCD04'),'and a text message');
    await assert.rejects(delPhoto(1,voice.id),code('SCD02'),'the photo endpoint refuses a recording');
  } finally { await db.close(); }
}, 90000);

it('treats a second delete as success, so a retry is harmless', async () => {
  const {db,dm,sendVoice,delVoice}=await freshDb();
  try {
    const c=await dm(1,2);
    const sent=await sendVoice(1,c,'chat_voice/a/1/v.webm');

    await delVoice(1,sent.id);
    const again=await delVoice(1,sent.id);
    assert.equal(again.already_deleted,true);
    assert.deepEqual(again.storage_keys,[],'and names no objects, because the first call had them removed');
  } finally { await db.close(); }
}, 90000);

it('tells every current participant at once', async () => {
  const {db,dm,sendVoice,delVoice}=await freshDb();
  try {
    const c=await dm(1,2);
    const sent=await sendVoice(1,c,'chat_voice/a/1/v.webm');
    await db.query('DELETE FROM realtime.sent');

    await delVoice(1,sent.id);

    const events=(await db.query<any>(`SELECT topic,event,payload FROM realtime.sent WHERE event='message_deleted'`)).rows;
    assert.equal(events.length,2,'the sender and the recipient both hear about it');
    assert.deepEqual(events.map((e:any)=>e.topic).sort(),
      ['student:00000000-0000-0000-0000-000000000001','student:00000000-0000-0000-0000-000000000002']);
    assert.equal(events[0].payload.id,sent.id);
    assert.equal(JSON.stringify(events[0].payload).includes('chat_voice'),false,
      'and the broadcast carries no storage key: it leaves the page, it does not hand out the recording');
  } finally { await db.close(); }
}, 90000);

it('keeps the two delete functions enforcing the same rules', async () => {
  // The drift guard. socialu_delete_voice is a copy of socialu_delete_photo's policy, so every refusal
  // either function makes, the other must make in the same circumstance -- with only the code differing,
  // because the wording a student sees should name what they pointed at.
  const {db,dm,sendVoice,sendPhoto,delVoice,delPhoto}=await freshDb();
  try {
    const c=await dm(1,2);
    const voice=await sendVoice(1,c,'chat_voice/a/1/v.webm');
    const photo=await sendPhoto(1,c,'chat_photo/a/1/p.jpg');

    const refusal=async (fn:(who:number|string,id:string)=>Promise<unknown>,who:number|string,id:string)=>{
      try { await fn(who,id); return 'allowed'; } catch (e:any) { return e.code; }
    };
    const pairs:[string,number|string,string,string][]=[
      ['the recipient',          2, 'SCD01/03', 'sender rule'],
      ['an outsider',            3, 'SC404',    'participant rule'],
      ['an unknown account', '10000000-0000-0000-0000-000000000009', '42501', 'account rule'],
    ];
    for (const [who,id,,what] of pairs) {
      const v=await refusal(delVoice,id,voice.id);
      const p=await refusal(delPhoto,id,photo.id);
      // SCD01 and SCD03 are the same rule said about different things; everything else must match exactly.
      const same=v===p || (v==='SCD03' && p==='SCD01');
      assert.ok(same,`${what}: voice answered ${v} and photo answered ${p} for ${who}`);
      assert.notEqual(v,'allowed',`${what}: the voice function allowed ${who}`);
    }

    // And the same again for a message id nobody can see.
    assert.equal(await refusal(delVoice,1,'999999'), await refusal(delPhoto,1,'999999'));
  } finally { await db.close(); }
}, 90000);
