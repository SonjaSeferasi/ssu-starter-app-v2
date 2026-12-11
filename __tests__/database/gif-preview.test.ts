import {PGlite} from '@electric-sql/pglite';
import {it} from 'vitest';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();

// SRS-212.9 (#1639): the Messages list and the bell describe a GIF.
//
// #1217 found photo messages missing from the list, its sort order and the bell, and was fixed for photos
// only. SRS-215.12 did the same for voice and left GIFs recorded as still missing. Both GIF kinds were
// still absent from socialu_conversation_list and socialu_message_notifications, while being present in
// socialu_conversation_messages -- which is why a GIF shows inside a conversation and nowhere else.
const chat=['20261012120000_chat_send_text_message.sql','20261019120000_chat_conversation_messages.sql','20261019120100_chat_group_structure_check_as_owner.sql','20261019150000_chat_conversation_list.sql','20261019170000_chat_create_group.sql','20261019170100_chat_conversation_role.sql','20261019190000_chat_unread_status.sql','20261019190100_chat_mark_read.sql'];
const sprint3=['20261026120000_chat_group_invite_friends.sql','20261026120100_chat_send_group_invitation.sql','20261026130000_chat_pending_group_invitations.sql','20261026130100_chat_accept_group_invitation.sql','20261026130200_chat_decline_group_invitation.sql','20261026140000_chat_send_emoji.sql','20261026140100_chat_emoji_in_history.sql','20261026150000_chat_sender_names.sql','20261026160000_chat_name_group.sql','20261026160100_chat_group_name_display.sql','20261026170000_chat_group_name_live.sql','20261026180000_chat_message_notifications.sql','20261026180100_chat_group_invitation_live.sql','20261027120000_chat_reaction_set.sql','20261027120100_chat_react_to_message.sql','20261027120200_chat_reactions_in_history.sql','20261028120000_chat_assign_group_admin.sql','20261028120100_chat_revoke_group_admin.sql','20261028120200_chat_remove_group_member.sql','20261028120300_chat_leave_group.sql','20261028120400_chat_transfer_group_ownership.sql'];
const photo=['20261102120000_chat_send_reply.sql','20261102130000_chat_reply_in_history.sql','20261103120000_chat_send_photo.sql','20261103130000_chat_photo_in_history.sql','20261104120000_chat_delete_photo.sql','20261112120000_chat_photo_in_list_and_notifications.sql','20261116120000_chat_delete_photo_error_order.sql','20261116130000_chat_former_member_history.sql'];
const since=['20261117010000_realtime_session_revocation.sql','20261117020000_chat_delete_former_group_conversation.sql','20261117050000_chat_sender_photo_in_history.sql','20261117160000_chat_private_read_status.sql','20261124120000_chat_send_gif.sql','20261124130000_chat_gif_in_history.sql','20261126120000_chat_send_gif_library.sql','20261126130000_chat_gif_library_in_history.sql','20261207120000_chat_voice_storage_policy.sql','20261209120000_chat_send_voice.sql','20261209140000_chat_voice_in_history.sql','20261209160000_chat_voice_access.sql','20261210120000_chat_voice_duration.sql','20261210140000_chat_voice_in_previews.sql','20261210160000_chat_delete_voice.sql','20261211120000_chat_voice_waveform.sql'];
const migrations=['20261008000100_link_supabase_accounts.sql','20261008000200_feed_functions.sql','20261008000300_fix_deferred_post_trigger.sql','20261012230000_srs_100_105_auth.sql','20261013200000_srs_109_113_profile.sql','20261015180000_profile_social.sql','20261015190000_profile_full_name.sql','20261016000100_like_post.sql','20261016001000_optional_profile_bio.sql','20261016010000_friendships.sql','20261016020000_feed_profile_links.sql','20261016030000_edit_profile_username.sql','20261016040000_friend_accept_mutual_follow.sql','20261017000100_unlike_post.sql','20261018000100_post_comments.sql','20261018010000_integrate_profile_feed.sql',...chat,...sprint3,...photo,...since];
const THIS_CARD='20261211160000_chat_gif_in_list_and_notifications.sql';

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
  // Both GIF kinds. An upload is a file in our storage (asset_id); a library GIF is a reference to one
  // of this app's own library GIFs (gif_reference), which socialu_send_gif_library requires to match
  // ^/gif-library/<name>.gif -- the one line standing between a request body and an <img src> in a
  // conversation. Neither kind carries text: the messages CHECK forbids it for both.
  const sendGifUpload=(n:number,c:string,key='chat_gif/a/1/g.gif')=>call('socialu_send_gif',n,c,key,'image/gif',240000);
  const sendGifLibrary=(n:number,c:string,ref='/gif-library/heart.gif')=>call('socialu_send_gif_library',n,c,ref);
  const conversations=async(n:number)=>(await call('socialu_conversation_list',n)).conversations ?? [];
  const listed=async(n:number,c:string)=>(await conversations(n)).find((x:any)=>x.id===c);
  const bell=async(n:number)=>await call('socialu_message_notifications',n);
  const applyCardNow=()=>db.exec(readFileSync(root+'/supabase/migrations/'+THIS_CARD,'utf8'));
  return {db,call,befriend,dm,sendGifUpload,sendGifLibrary,conversations,listed,bell,applyCardNow};
}

it('leaves the Messages list blank before this card, and names an uploaded GIF after', async () => {
  const {db,dm,sendGifUpload,listed,applyCardNow}=await freshDb({applyCard:false});
  try {
    const c=await dm(1,2);
    await sendGifUpload(1,c);

    const before=await listed(2,c);
    assert.equal(before.last_message,null,'before the card the list has nothing to show');
    assert.equal(before.unread,true,'while the unread badge is already on -- a badge with nothing to explain it');

    await applyCardNow();

    const after=await listed(2,c);
    assert.ok(after.last_message,'after the card there is a last message');
    assert.equal(after.last_message.kind,'gif_upload','named by its kind, so the page can choose the word');
    assert.equal(after.last_message.text,null,'a GIF carries no text: the CHECK requires text_content IS NULL');
  } finally { await db.close(); }
}, 90000);

it('names a library GIF after the card too, not just an uploaded one', async () => {
  // Two kinds, one filter. A migration that added only gif_upload would pass the test above and fail here.
  const {db,dm,sendGifLibrary,listed,applyCardNow}=await freshDb({applyCard:false});
  try {
    const c=await dm(1,2);
    await sendGifLibrary(1,c);

    assert.equal((await listed(2,c)).last_message,null,'absent before the card');

    await applyCardNow();

    const after=await listed(2,c);
    assert.equal(after.last_message.kind,'gif_library','the library kind is named as well');
    assert.equal(after.last_message.text,null,'and carries no text either');
  } finally { await db.close(); }
}, 90000);

it('lifts a conversation whose newest message is a GIF back to the top of the list', async () => {
  // The symptom a preview assertion cannot see. socialu_conversation_list ends
  //   ORDER BY coalesce(i.last_sent, i.joined_at) DESC
  // and last_sent comes from the kind-filtered subquery. With the GIF filtered out there is no last_sent,
  // so the conversation falls back to when the student joined it.
  //
  // So the older conversation is made FIRST, which gives it the earlier joined_at. Before the card its GIF
  // is invisible and it sinks below the newer conversation; after the card the GIF is the newest message
  // anywhere and it rises above it.
  const {db,dm,call,sendGifUpload,conversations,applyCardNow}=await freshDb({applyCard:false});
  try {
    const older=await dm(3,2);          // created first  -> earlier joined_at
    const newer=await dm(1,2);          // created second -> later joined_at
    await call('socialu_send_message',1,newer,'a text message');
    await sendGifUpload(3,older);       // the newest message in either conversation

    const before=(await conversations(2)).map((x:any)=>x.id);
    assert.deepEqual(before,[newer,older],'before the card the GIF conversation sits below, on its joined_at');

    await applyCardNow();

    const after=(await conversations(2)).map((x:any)=>x.id);
    assert.deepEqual(after,[older,newer],'after it, the conversation with the newest message is first');
  } finally { await db.close(); }
}, 90000);

it('rings the bell for both GIF kinds somebody else sent', async () => {
  const {db,dm,sendGifUpload,sendGifLibrary,bell,applyCardNow}=await freshDb({applyCard:false});
  try {
    const a=await dm(1,2);
    const b=await dm(3,2);
    await sendGifUpload(1,a);
    await sendGifLibrary(3,b);

    assert.equal(((await bell(2)).notifications ?? []).length,0,'silent before the card -- the SRS-212.9 breach');

    await applyCardNow();

    const after=(await bell(2)).notifications ?? [];
    assert.equal(after.length,2,'and rings for both after it');
    const kinds=after.map((x:any)=>x.message_kind).sort();
    assert.deepEqual(kinds,['gif_library','gif_upload'],'each named by its message kind');
    for (const n of after) {
      assert.equal(n.kind,'private','the conversation kind stays what it was: these are DMs');
      assert.equal(n.text,null,'with no text, because a GIF has none');
    }
  } finally { await db.close(); }
}, 90000);

it('does not ring for a GIF the student sent themselves', async () => {
  const {db,dm,sendGifUpload,bell}=await freshDb();
  try {
    const c=await dm(1,2);
    await sendGifUpload(1,c);
    assert.equal(((await bell(1)).notifications ?? []).length,0,'your own message is not news to you');
  } finally { await db.close(); }
}, 90000);

it('describes the latest message, whatever kind it is', async () => {
  // Inclusion is not enough: a GIF sent after a text message must displace it, a library GIF must displace
  // an upload, and a later text message must displace both.
  const {db,dm,call,sendGifUpload,sendGifLibrary,listed}=await freshDb();
  try {
    const c=await dm(1,2);
    await call('socialu_send_message',1,c,'first');
    assert.equal((await listed(2,c)).last_message.kind,'text','a text message is the latest');

    await sendGifUpload(1,c);
    assert.equal((await listed(2,c)).last_message.kind,'gif_upload','the uploaded GIF takes its place');

    await sendGifLibrary(1,c);
    assert.equal((await listed(2,c)).last_message.kind,'gif_library','then the library GIF takes that');

    await call('socialu_send_message',1,c,'after');
    const last=(await listed(2,c)).last_message;
    assert.equal(last.kind,'text','and a later text message takes its place again');
    assert.equal(last.text,'after','with its own words, which a GIF never has');
  } finally { await db.close(); }
}, 90000);

it('shows a GIF to nobody outside the conversation', async () => {
  const {db,dm,sendGifUpload,call,bell}=await freshDb();
  try {
    const c=await dm(1,2);
    await sendGifUpload(1,c);
    const theirs=((await call('socialu_conversation_list',3)).conversations ?? []).find((x:any)=>x.id===c);
    assert.equal(theirs,undefined,'a stranger does not see the conversation at all');
    assert.equal(((await bell(3)).notifications ?? []).length,0,'nor hears about it');
  } finally { await db.close(); }
}, 90000);

it('leaves text, emoji, photo and voice previews exactly as they were', async () => {
  // This card widens a filter that four other kinds already pass through. Widening it wrongly -- replacing
  // the list rather than extending it -- would break them, and nothing else in this file would notice.
  const {db,dm,call,listed,bell}=await freshDb();
  try {
    const c=await dm(1,2);
    await call('socialu_send_message',1,c,'hello');
    assert.equal((await listed(2,c)).last_message.text,'hello','text still previews its own words');

    await call('socialu_send_emoji',1,c,'🙂');
    assert.equal((await listed(2,c)).last_message.kind,'emoji','emoji still previews');

    await call('socialu_send_photo',1,c,'chat_photo/a/1/p.jpg','image/jpeg',1200000,null,null,null);
    assert.equal((await listed(2,c)).last_message.kind,'photo','photo still previews');
    assert.equal(((await bell(2)).notifications ?? [])[0].message_kind,'photo','and still rings');

    await call('socialu_send_voice',1,c,'chat_voice/a/1/v.webm','audio/webm',73000,7000);
    assert.equal((await listed(2,c)).last_message.kind,'voice','voice still previews');
    assert.equal(((await bell(2)).notifications ?? [])[0].message_kind,'voice','and still rings');
  } finally { await db.close(); }
}, 90000);

it('can be applied twice, and refuses either function once it no longer recognises it', async () => {
  const {db}=await freshDb();
  try {
    await db.exec(readFileSync(root+'/supabase/migrations/'+THIS_CARD,'utf8'));

    // The migration raises inside its own BEGIN/COMMIT, which leaves the session in an aborted
    // transaction: without the ROLLBACK the second check fails with "current transaction is aborted"
    // and proves nothing about the second block.
    await db.exec(`CREATE OR REPLACE FUNCTION public.socialu_message_notifications(p_auth_id UUID)
      RETURNS JSONB LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $f$ SELECT '{}'::jsonb $f$;`);
    await assert.rejects(
      db.exec(readFileSync(root+'/supabase/migrations/'+THIS_CARD,'utf8')),
      /socialu_message_notifications no longer filters kinds/,
      'the bell block refuses a body it cannot find its filter in');
    await db.exec('ROLLBACK');

    await db.exec(`CREATE OR REPLACE FUNCTION public.socialu_conversation_list(p_auth_id UUID)
      RETURNS JSONB LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $f$ SELECT '{}'::jsonb $f$;`);
    await assert.rejects(
      db.exec(readFileSync(root+'/supabase/migrations/'+THIS_CARD,'utf8')),
      /socialu_conversation_list no longer picks its last message/,
      'and so does the list block, which runs first and so raises first');
    await db.exec('ROLLBACK');
  } finally { await db.close(); }
}, 90000);
