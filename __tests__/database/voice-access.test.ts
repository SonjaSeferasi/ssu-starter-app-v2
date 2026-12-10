import {PGlite} from '@electric-sql/pglite';
import {it} from 'vitest';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();

// SRS-215.4 (#1551): a recording is withheld from anyone who may not read the message carrying it.
//
// The refusal is not new and is not voice's -- socialu_conversation_messages returns only messages this
// student may read. What this card adds is the other half: a recording that IS readable gets a storage key
// in the 'photos' map, so lib/chat-photo-urls.ts can sign it. Key in the map, link; no key, no link; and a
// message that was never returned has no entry at all.
//
// So the thing worth testing is not "is a stranger refused" on its own -- #1558 settled that -- but that
// the link follows the same rule the message does, all the way to the edge cases. The former-member test
// is the one that would catch a second access path being opened by accident.
const chat=['20261012120000_chat_send_text_message.sql','20261019120000_chat_conversation_messages.sql','20261019120100_chat_group_structure_check_as_owner.sql','20261019150000_chat_conversation_list.sql','20261019170000_chat_create_group.sql','20261019170100_chat_conversation_role.sql','20261019190000_chat_unread_status.sql','20261019190100_chat_mark_read.sql'];
const sprint3=['20261026120000_chat_group_invite_friends.sql','20261026120100_chat_send_group_invitation.sql','20261026130000_chat_pending_group_invitations.sql','20261026130100_chat_accept_group_invitation.sql','20261026130200_chat_decline_group_invitation.sql','20261026140000_chat_send_emoji.sql','20261026140100_chat_emoji_in_history.sql','20261026150000_chat_sender_names.sql','20261026160000_chat_name_group.sql','20261026160100_chat_group_name_display.sql','20261026170000_chat_group_name_live.sql','20261026180000_chat_message_notifications.sql','20261026180100_chat_group_invitation_live.sql','20261027120000_chat_reaction_set.sql','20261027120100_chat_react_to_message.sql','20261027120200_chat_reactions_in_history.sql','20261028120000_chat_assign_group_admin.sql','20261028120100_chat_revoke_group_admin.sql','20261028120200_chat_remove_group_member.sql','20261028120300_chat_leave_group.sql','20261028120400_chat_transfer_group_ownership.sql'];
const photo=['20261102120000_chat_send_reply.sql','20261102130000_chat_reply_in_history.sql','20261103120000_chat_send_photo.sql','20261103130000_chat_photo_in_history.sql','20261104120000_chat_delete_photo.sql','20261112120000_chat_photo_in_list_and_notifications.sql','20261116120000_chat_delete_photo_error_order.sql','20261116130000_chat_former_member_history.sql'];
const since=['20261117010000_realtime_session_revocation.sql','20261117020000_chat_delete_former_group_conversation.sql','20261117050000_chat_sender_photo_in_history.sql','20261117160000_chat_private_read_status.sql','20261124120000_chat_send_gif.sql','20261124130000_chat_gif_in_history.sql','20261126120000_chat_send_gif_library.sql','20261126130000_chat_gif_library_in_history.sql','20261207120000_chat_voice_storage_policy.sql','20261209120000_chat_send_voice.sql','20261209140000_chat_voice_in_history.sql'];
const migrations=['20261008000100_link_supabase_accounts.sql','20261008000200_feed_functions.sql','20261008000300_fix_deferred_post_trigger.sql','20261012230000_srs_100_105_auth.sql','20261013200000_srs_109_113_profile.sql','20261015180000_profile_social.sql','20261015190000_profile_full_name.sql','20261016000100_like_post.sql','20261016001000_optional_profile_bio.sql','20261016010000_friendships.sql','20261016020000_feed_profile_links.sql','20261016030000_edit_profile_username.sql','20261016040000_friend_accept_mutual_follow.sql','20261017000100_unlike_post.sql','20261018000100_post_comments.sql','20261018010000_integrate_profile_feed.sql',...chat,...sprint3,...photo,...since];
const THIS_CARD='20261209160000_chat_voice_access.sql';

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
  const seen=async(n:number,c:string)=>{ const r=await call('socialu_conversation_messages',n,c); return { messages: r.messages ?? [], photos: r.photos ?? {} }; };
  const applyCardNow=()=>db.exec(readFileSync(root+'/supabase/migrations/'+THIS_CARD,'utf8'));
  return {db,uid,friends,befriend,call,dm,sendVoice,seen,applyCardNow};
}

it('hands out no key for a recording before this card, and the right one after', async () => {
  const {db,dm,sendVoice,seen,applyCardNow}=await freshDb({applyCard:false});
  try {
    const c=await dm(1,2);
    const sent=await sendVoice(1,c,'chat_voice/a/1/v.webm');

    // The gap: #1558 returns the message, but nothing a browser could fetch.
    const before=await seen(1,c);
    assert.ok(before.messages.find((m:any)=>m.kind==='voice'),'the message is returned');
    assert.equal(before.photos[sent.id],undefined,'and carries no key to sign');

    await applyCardNow();

    const after=await seen(1,c);
    const entry=after.photos[sent.id];
    assert.ok(entry,'after the card the recording has a key the signer can use');
    assert.equal(entry.storage_key,'chat_voice/a/1/v.webm');
    assert.equal(entry.mime_type,'audio/webm');
    // No re-encoded copy exists for audio, so photoKeyToShow must fall back to the original.
    assert.equal(entry.display_storage_key,undefined,'a recording has no display copy');
  } finally { await db.close(); }
}, 90000);

it('still hands out the keys it did before', async () => {
  const {db,dm,call,sendVoice,seen}=await freshDb();
  try {
    const c=await dm(1,2);
    const photo=await call('socialu_send_photo',1,c,'chat_photo/a/1/p.jpg','image/jpeg',1200000,null,null,null);
    const gif=await call('socialu_send_gif',1,c,'chat_gif/a/1/g.gif','image/gif',500000);
    const voice=await sendVoice(1,c,'chat_voice/a/1/v.webm');

    const got=await seen(1,c);
    assert.equal(got.photos[photo.id].storage_key,'chat_photo/a/1/p.jpg','a photo still reaches the signer');
    assert.equal(got.photos[gif.id].storage_key,'chat_gif/a/1/g.gif','an uploaded GIF still does');
    assert.equal(got.photos[voice.id].storage_key,'chat_voice/a/1/v.webm','and now a recording does');
  } finally { await db.close(); }
}, 90000);

it('gives a text or library-GIF message no key at all', async () => {
  // The map is for objects in private storage. A library GIF ships with the app and a text message has
  // nothing to fetch, so neither should ever be handed to the signer.
  const {db,dm,call,seen}=await freshDb();
  try {
    const c=await dm(1,2);
    const text=await call('socialu_send_message',1,c,'hello');
    const library=await call('socialu_send_gif_library',1,c,'/gif-library/heart.gif');
    const got=await seen(1,c);
    assert.equal(got.photos[text.id],undefined);
    assert.equal(got.photos[library.id],undefined);
  } finally { await db.close(); }
}, 90000);

it('keeps handing out no key for a photo its sender deleted', async () => {
  // The clause this replacement carries along with it. The map is filtered by `NOT pm.is_deleted`, and a
  // widening that dropped it would start signing links to photographs their sender had taken back --
  // which no test above would notice, because they are all about voice.
  const {db,dm,call,seen}=await freshDb();
  try {
    const c=await dm(1,2);
    const photo=await call('socialu_send_photo',1,c,'chat_photo/a/1/p.jpg','image/jpeg',1200000,null,null,null);
    assert.ok((await seen(1,c)).photos[photo.id],'signed while it is there');

    await call('socialu_delete_photo',1,photo.id);
    assert.equal((await seen(1,c)).photos[photo.id],undefined,'and not once it is taken back');
  } finally { await db.close(); }
}, 90000);

it('withholds the recording from a former member for anything said after they left', async () => {
  // The test this card exists for. A key in the map becomes a signed link, so the map is where a second
  // access path would show up: if voice were delivered any way other than through this function, a
  // departed member would get a link to a recording made after they left and nothing here would notice.
  const {db,call,befriend,sendVoice,seen}=await freshDb();
  try {
    await befriend(1,2); await befriend(1,3);
    const gid=(await call('socialu_create_group',1)).id;
    for (const n of [2,3]) await call('socialu_accept_group_invitation',n,(await call('socialu_send_group_invitation',1,gid,`student${n}`)).invitation.id);

    const before=await sendVoice(1,gid,'chat_voice/a/1/before.webm');
    await call('socialu_leave_group',3,gid);
    const after=await sendVoice(1,gid,'chat_voice/a/1/after.webm');

    const theirs=await seen(3,gid);
    assert.ok(theirs.photos[before.id],'they keep the recording they could already hear');
    assert.equal(theirs.photos[after.id],undefined,'and get no key for the one made after they left');
    assert.equal(Object.keys(theirs.photos).length,1,'and nothing else besides');

    const mine=await seen(1,gid);
    assert.ok(mine.photos[before.id] && mine.photos[after.id],'a current member gets both');
  } finally { await db.close(); }
}, 90000);

it('gives a stranger neither the message nor a key', async () => {
  const {db,dm,sendVoice,call}=await freshDb();
  try {
    const c=await dm(1,2);
    await sendVoice(1,c,'chat_voice/a/1/v.webm');
    // Missing and forbidden look the same (SRS-213.1): there is no history to take a key out of.
    await assert.rejects(call('socialu_conversation_messages',3,c),/not available|Conversation/i);
  } finally { await db.close(); }
}, 90000);

it('can be applied twice, and refuses a function it no longer recognises', async () => {
  const {db}=await freshDb();
  try {
    await db.exec(readFileSync(root+'/supabase/migrations/'+THIS_CARD,'utf8'));

    await db.exec(`CREATE OR REPLACE FUNCTION public.socialu_conversation_messages(p_auth_id UUID, p_conversation_id BIGINT)
      RETURNS JSONB LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $f$ SELECT '{}'::jsonb $f$;`);
    await assert.rejects(
      db.exec(readFileSync(root+'/supabase/migrations/'+THIS_CARD,'utf8')),
      /no longer builds its media map/, 'a changed function must stop the migration, not be ignored');
  } finally { await db.close(); }
}, 90000);
