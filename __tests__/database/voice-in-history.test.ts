import {PGlite} from '@electric-sql/pglite';
import {it} from 'vitest';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();

// SRS-215.11 (#1558): voice messages come back in the conversation history.
//
// #1557 writes a message of kind 'voice' and broadcasts it, and then the history drops it on the floor --
// socialu_conversation_messages filters the kinds it returns. So a sent recording was visible to its
// sender until the next reload and then gone.
//
// The card's reasoning was that a separate history path for audio would be a second place to get the
// former-member window and the participant checks right. These tests hold it to that: voice is not merely
// returned, it is returned under the rules the one path already enforces -- which is why the
// former-member case below matters more than the happy one.
const chat=['20261012120000_chat_send_text_message.sql','20261019120000_chat_conversation_messages.sql','20261019120100_chat_group_structure_check_as_owner.sql','20261019150000_chat_conversation_list.sql','20261019170000_chat_create_group.sql','20261019170100_chat_conversation_role.sql','20261019190000_chat_unread_status.sql','20261019190100_chat_mark_read.sql'];
const sprint3=['20261026120000_chat_group_invite_friends.sql','20261026120100_chat_send_group_invitation.sql','20261026130000_chat_pending_group_invitations.sql','20261026130100_chat_accept_group_invitation.sql','20261026130200_chat_decline_group_invitation.sql','20261026140000_chat_send_emoji.sql','20261026140100_chat_emoji_in_history.sql','20261026150000_chat_sender_names.sql','20261026160000_chat_name_group.sql','20261026160100_chat_group_name_display.sql','20261026170000_chat_group_name_live.sql','20261026180000_chat_message_notifications.sql','20261026180100_chat_group_invitation_live.sql','20261027120000_chat_reaction_set.sql','20261027120100_chat_react_to_message.sql','20261027120200_chat_reactions_in_history.sql','20261028120000_chat_assign_group_admin.sql','20261028120100_chat_revoke_group_admin.sql','20261028120200_chat_remove_group_member.sql','20261028120300_chat_leave_group.sql','20261028120400_chat_transfer_group_ownership.sql'];
const photo=['20261102120000_chat_send_reply.sql','20261102130000_chat_reply_in_history.sql','20261103120000_chat_send_photo.sql','20261103130000_chat_photo_in_history.sql','20261104120000_chat_delete_photo.sql','20261112120000_chat_photo_in_list_and_notifications.sql','20261116120000_chat_delete_photo_error_order.sql','20261116130000_chat_former_member_history.sql'];
// Everything that shaped socialu_conversation_messages after the photo work, then the GIF kinds this card
// follows, then #1548 and #1557. The function must be at its real current shape or the patch is untested.
const since=['20261117010000_realtime_session_revocation.sql','20261117020000_chat_delete_former_group_conversation.sql','20261117050000_chat_sender_photo_in_history.sql','20261117160000_chat_private_read_status.sql','20261124120000_chat_send_gif.sql','20261124130000_chat_gif_in_history.sql','20261126120000_chat_send_gif_library.sql','20261126130000_chat_gif_library_in_history.sql','20261207120000_chat_voice_storage_policy.sql','20261209120000_chat_send_voice.sql'];
const migrations=['20261008000100_link_supabase_accounts.sql','20261008000200_feed_functions.sql','20261008000300_fix_deferred_post_trigger.sql','20261012230000_srs_100_105_auth.sql','20261013200000_srs_109_113_profile.sql','20261015180000_profile_social.sql','20261015190000_profile_full_name.sql','20261016000100_like_post.sql','20261016001000_optional_profile_bio.sql','20261016010000_friendships.sql','20261016020000_feed_profile_links.sql','20261016030000_edit_profile_username.sql','20261016040000_friend_accept_mutual_follow.sql','20261017000100_unlike_post.sql','20261018000100_post_comments.sql','20261018010000_integrate_profile_feed.sql',...chat,...sprint3,...photo,...since];
const THIS_CARD='20261209140000_chat_voice_in_history.sql';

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
  for (let n=1;n<=3;n++) {
    await db.query('INSERT INTO auth.users VALUES($1,$2,now())',[uid(n),`s${n}@salemstate.edu`]);
    await db.query('INSERT INTO socialu.students(full_name,username,university_email,auth_user_id,email_verified_at) VALUES($1,$2,$3,$4,now())',[`Student ${n}`,`student${n}`,`s${n}@salemstate.edu`,uid(n)]);
  }
  const friends=async(n:number,action:string,target:string,id:string|null=null)=>(await db.query<any>('SELECT public.socialu_friendships($1,$2,$3,$4) AS r',[uid(n),action,target,id])).rows[0].r;
  const befriend=async(a:number,b:number)=>{ await friends(b,'accept',`student${a}`,(await friends(a,'send',`student${b}`)).request_id); };
  const call=async(fn:string,n:number,...args:unknown[])=>(await db.query<any>(`SELECT public.${fn}(${['$1',...args.map((_,i)=>'$'+(i+2))].join(',')}) AS r`,[uid(n),...args])).rows[0].r;
  const dm=async(a:number,b:number)=>{ await befriend(a,b); return (await friends(a,'message',`student${b}`)).conversation_id; };
  const sendVoice=(n:number,c:string,key:string)=>call('socialu_send_voice',n,c,key,'audio/webm',73000);
  const history=async(n:number,c:string)=>(await call('socialu_conversation_messages',n,c)).messages ?? [];
  const applyCardNow=()=>db.exec(readFileSync(root+'/supabase/migrations/'+THIS_CARD,'utf8'));
  return {db,uid,friends,befriend,call,dm,sendVoice,history,applyCardNow};
}

it('drops a voice message from the history before this card, and returns it after', async () => {
  const {db,dm,sendVoice,history,applyCardNow}=await freshDb({applyCard:false});
  try {
    const c=await dm(1,2);
    await sendVoice(1,c,'chat_voice/a/1/v.webm');

    // The gap this card exists to close: the message is written and broadcast, and the history ignores it.
    const before=await history(1,c);
    assert.equal(before.filter((m:any)=>m.kind==='voice').length,0,'before the card the history must drop it');

    await applyCardNow();

    const after=await history(1,c);
    const voice=after.filter((m:any)=>m.kind==='voice');
    assert.equal(voice.length,1,'after the card the history must return it');
    assert.ok(voice[0].asset_id,'and it must carry the recording it points at');
    assert.equal(voice[0].text,'','a voice message has no text of its own');
  } finally { await db.close(); }
}, 90000);

it('returns voice in sent order, beside every other kind', async () => {
  const {db,dm,call,sendVoice,history}=await freshDb();
  try {
    const c=await dm(1,2);
    await call('socialu_send_message',1,c,'first');
    await sendVoice(1,c,'chat_voice/a/1/v.webm');
    await call('socialu_send_message',1,c,'third');
    await call('socialu_send_photo',1,c,'chat_photo/a/1/p.jpg','image/jpeg',1200000,null,null,null);
    await call('socialu_send_emoji',1,c,'🙂');

    const got=await history(1,c);
    // Order is the clause's own word, and a kind appended to a filter is exactly the kind of change that
    // can leave it sorted by something else without anyone noticing.
    assert.deepEqual(got.map((m:any)=>m.kind ?? 'text'),['text','voice','text','photo','emoji']);
  } finally { await db.close(); }
}, 90000);

it('still returns every kind that came back before', async () => {
  // The risk of appending to a kinds filter is not that voice fails; it is that the replacement lands
  // slightly wrong and something else stops coming back.
  const {db,dm,call,sendVoice,history}=await freshDb();
  try {
    const c=await dm(1,2);
    await call('socialu_send_message',1,c,'hello');
    await call('socialu_send_emoji',1,c,'🙂');
    await call('socialu_send_photo',1,c,'chat_photo/a/1/p.jpg','image/jpeg',1200000,null,null,null);
    await call('socialu_send_gif',1,c,'chat_gif/a/1/g.gif','image/gif',500000);
    await call('socialu_send_gif_library',1,c,'/gif-library/heart.gif');
    await sendVoice(1,c,'chat_voice/a/1/v.webm');

    const kinds=(await history(1,c)).map((m:any)=>m.kind ?? 'text').sort();
    assert.deepEqual(kinds,['emoji','gif_library','gif_upload','photo','text','voice']);
  } finally { await db.close(); }
}, 90000);

it('keeps a voice message inside the former-member window, on both sides of it', async () => {
  // The card's whole argument for one history path rather than two. A member who leaves keeps what they
  // could already hear and gains nothing recorded after they left (SRS-213.6, #1222). That window lives
  // inside socialu_conversation_messages, so voice obeys it by construction -- but "by construction" is
  // the claim, and this is the test of it.
  const {db,call,befriend,sendVoice,history}=await freshDb();
  try {
    await befriend(1,2); await befriend(1,3);
    const gid=(await call('socialu_create_group',1)).id;
    for (const n of [2,3]) await call('socialu_accept_group_invitation',n,(await call('socialu_send_group_invitation',1,gid,`student${n}`)).invitation.id);

    await sendVoice(1,gid,'chat_voice/a/1/before.webm');
    await call('socialu_leave_group',3,gid);
    await sendVoice(1,gid,'chat_voice/a/1/after.webm');

    const theirs=await history(3,gid);
    const theirVoice=theirs.filter((m:any)=>m.kind==='voice');
    assert.equal(theirVoice.length,1,'a former member keeps the recording made while they were there, and only that one');

    // And the people still in the group see both.
    const mine=(await history(1,gid)).filter((m:any)=>m.kind==='voice');
    assert.equal(mine.length,2,'a current member sees both recordings');
  } finally { await db.close(); }
}, 90000);

it('does not return a voice message to someone who was never in the conversation', async () => {
  const {db,dm,sendVoice,call}=await freshDb();
  try {
    const c=await dm(1,2);
    await sendVoice(1,c,'chat_voice/a/1/v.webm');
    // Missing and forbidden look the same (SRS-213.1), so this is a refusal rather than an empty history.
    await assert.rejects(call('socialu_conversation_messages',3,c),/not available|Conversation/i);
  } finally { await db.close(); }
}, 90000);

it('signs no audio link, because that is not this card', async () => {
  // SRS-215.13 plays a recording and SRS-215.4 withholds one; both want saying properly rather than
  // falling out of a line changed here. If voice ever joins the photos map it should be because a card
  // decided to, and this is what will notice.
  const {db,dm,sendVoice,call}=await freshDb();
  try {
    const c=await dm(1,2);
    await sendVoice(1,c,'chat_voice/a/1/v.webm');
    const result=await call('socialu_conversation_messages',1,c);
    const voice=(result.messages??[]).find((m:any)=>m.kind==='voice');
    assert.ok(voice,'the message comes back');
    assert.equal(result.photos?.[voice.id],undefined,'but its storage key is not handed out for signing');
  } finally { await db.close(); }
}, 90000);

it('can be applied twice, and refuses a function it no longer recognises', async () => {
  const {db}=await freshDb();
  try {
    // Already applied: a no-op, not a failure.
    await db.exec(readFileSync(root+'/supabase/migrations/'+THIS_CARD,'utf8'));

    // And if the phrase it patches ever changes, it must say so rather than silently doing nothing and
    // leaving voice messages invisible.
    await db.exec(`CREATE OR REPLACE FUNCTION public.socialu_conversation_messages(p_auth_id UUID, p_conversation_id BIGINT)
      RETURNS JSONB LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $f$ SELECT '{}'::jsonb $f$;`);
    await assert.rejects(
      db.exec(readFileSync(root+'/supabase/migrations/'+THIS_CARD,'utf8')),
      /no longer filters kinds/, 'a changed function must stop the migration, not be ignored');
  } finally { await db.close(); }
}, 90000);
