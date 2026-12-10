import {PGlite} from '@electric-sql/pglite';
import {it} from 'vitest';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();

// SRS-215.13 (#1560), the half that has to be stored: a recording's duration travels with the message
// so the page can label it before anyone downloads the audio. The former SRS-215.14.
//
// Why it cannot be read from the file instead: MediaRecorder writes WebM with no duration in the header,
// so a browser reports Infinity until the whole recording has been fetched and scanned -- which is the
// download that showing the duration beforehand exists to avoid.
const chat=['20261012120000_chat_send_text_message.sql','20261019120000_chat_conversation_messages.sql','20261019120100_chat_group_structure_check_as_owner.sql','20261019150000_chat_conversation_list.sql','20261019170000_chat_create_group.sql','20261019170100_chat_conversation_role.sql','20261019190000_chat_unread_status.sql','20261019190100_chat_mark_read.sql'];
const sprint3=['20261026120000_chat_group_invite_friends.sql','20261026120100_chat_send_group_invitation.sql','20261026130000_chat_pending_group_invitations.sql','20261026130100_chat_accept_group_invitation.sql','20261026130200_chat_decline_group_invitation.sql','20261026140000_chat_send_emoji.sql','20261026140100_chat_emoji_in_history.sql','20261026150000_chat_sender_names.sql','20261026160000_chat_name_group.sql','20261026160100_chat_group_name_display.sql','20261026170000_chat_group_name_live.sql','20261026180000_chat_message_notifications.sql','20261026180100_chat_group_invitation_live.sql','20261027120000_chat_reaction_set.sql','20261027120100_chat_react_to_message.sql','20261027120200_chat_reactions_in_history.sql','20261028120000_chat_assign_group_admin.sql','20261028120100_chat_revoke_group_admin.sql','20261028120200_chat_remove_group_member.sql','20261028120300_chat_leave_group.sql','20261028120400_chat_transfer_group_ownership.sql'];
const photo=['20261102120000_chat_send_reply.sql','20261102130000_chat_reply_in_history.sql','20261103120000_chat_send_photo.sql','20261103130000_chat_photo_in_history.sql','20261104120000_chat_delete_photo.sql','20261112120000_chat_photo_in_list_and_notifications.sql','20261116120000_chat_delete_photo_error_order.sql','20261116130000_chat_former_member_history.sql'];
const since=['20261117010000_realtime_session_revocation.sql','20261117020000_chat_delete_former_group_conversation.sql','20261117050000_chat_sender_photo_in_history.sql','20261117160000_chat_private_read_status.sql','20261124120000_chat_send_gif.sql','20261124130000_chat_gif_in_history.sql','20261126120000_chat_send_gif_library.sql','20261126130000_chat_gif_library_in_history.sql','20261207120000_chat_voice_storage_policy.sql','20261209120000_chat_send_voice.sql','20261209140000_chat_voice_in_history.sql','20261209160000_chat_voice_access.sql'];
const migrations=['20261008000100_link_supabase_accounts.sql','20261008000200_feed_functions.sql','20261008000300_fix_deferred_post_trigger.sql','20261012230000_srs_100_105_auth.sql','20261013200000_srs_109_113_profile.sql','20261015180000_profile_social.sql','20261015190000_profile_full_name.sql','20261016000100_like_post.sql','20261016001000_optional_profile_bio.sql','20261016010000_friendships.sql','20261016020000_feed_profile_links.sql','20261016030000_edit_profile_username.sql','20261016040000_friend_accept_mutual_follow.sql','20261017000100_unlike_post.sql','20261018000100_post_comments.sql','20261018010000_integrate_profile_feed.sql',...chat,...sprint3,...photo,...since];
const THIS_CARD='20261210120000_chat_voice_duration.sql';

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
  const sendVoice=(n:number,c:string,key:string,ms:number|null=7000)=>call('socialu_send_voice',n,c,key,'audio/webm',73000,ms);
  const seen=async(n:number,c:string)=>{ const r=await call('socialu_conversation_messages',n,c); return { messages: r.messages ?? [], photos: r.photos ?? {} }; };
  const applyCardNow=()=>db.exec(readFileSync(root+'/supabase/migrations/'+THIS_CARD,'utf8'));
  return {db,uid,call,befriend,dm,sendVoice,seen,applyCardNow};
}

it('stores the duration the sender claims, and returns it with the message', async () => {
  const {db,dm,sendVoice,seen}=await freshDb();
  try {
    const c=await dm(1,2);
    const sent=await sendVoice(1,c,'chat_voice/a/1/v.webm',7000);

    // On the broadcast, so the sender's own page can label the message without waiting for a reload.
    assert.equal(Number(sent.duration_ms),7000,'the send answers with the duration');

    const stored=(await db.query<any>('SELECT duration_ms FROM socialu.media_assets WHERE asset_id=$1',[sent.asset_id])).rows[0];
    assert.equal(Number(stored.duration_ms),7000,'and it is kept on the asset it describes');

    const got=await seen(1,c);
    assert.equal(Number(got.photos[sent.id].duration_ms),7000,'and comes back with the history');
  } finally { await db.close(); }
}, 90000);

it('keeps working for a recording sent before this card existed', async () => {
  // The reason the column is nullable. Every recording already sent has no duration, and refusing to
  // return those messages -- or inventing a zero for them -- would be worse than saying nothing.
  const {db,dm,sendVoice,seen,applyCardNow}=await freshDb({applyCard:false});
  try {
    const c=await dm(1,2);
    const old=await (async()=>{
      const r=await db.query<any>(`SELECT public.socialu_send_voice($1,$2,'chat_voice/a/1/old.webm','audio/webm',73000) AS r`,['00000000-0000-0000-0000-000000000001',c]);
      return r.rows[0].r;
    })();

    await applyCardNow();

    const got=await seen(1,c);
    assert.ok(got.messages.find((m:any)=>m.id===old.id),'the old message still comes back');
    assert.equal(got.photos[old.id].duration_ms,null,'with no duration, rather than a made-up one');

    // And a new one alongside it still gets its own.
    const now=await sendVoice(1,c,'chat_voice/a/1/new.webm',12000);
    const after=await seen(1,c);
    assert.equal(Number(after.photos[now.id].duration_ms),12000);
  } finally { await db.close(); }
}, 90000);

it('drops a nonsense duration rather than refusing the recording', async () => {
  // A label is not a limit. The byte ceiling (#1548) and the recorder stopping itself (#1549) are what
  // actually bound a recording; losing the message over a bad label would be the wrong trade.
  const {db,dm,sendVoice,seen}=await freshDb();
  try {
    const c=await dm(1,2);
    for (const [key,ms] of [['zero.webm',0],['negative.webm',-5000],['absent.webm',null]] as const) {
      const sent=await sendVoice(1,c,`chat_voice/a/1/${key}`,ms);
      assert.equal(sent.kind,'voice',`${key} is still sent`);
      assert.equal(sent.duration_ms,undefined,`${key} carries no duration on the broadcast`);
      const got=await seen(1,c);
      assert.equal(got.photos[sent.id].duration_ms,null,`${key} stores none`);
    }
  } finally { await db.close(); }
}, 90000);

it('refuses a duration of zero at the column, whatever writes it', async () => {
  // The function filters, but the column is what guarantees it: a second writer added later cannot put
  // a 0 in and have the page print "0:00" beside a message somebody can hear.
  const {db,dm,sendVoice}=await freshDb();
  try {
    const c=await dm(1,2);
    const sent=await sendVoice(1,c,'chat_voice/a/1/v.webm',7000);
    await assert.rejects(
      db.query('UPDATE socialu.media_assets SET duration_ms = 0 WHERE asset_id=$1',[sent.asset_id]),
      /violates check constraint/);
    await assert.rejects(
      db.query('UPDATE socialu.media_assets SET duration_ms = -1 WHERE asset_id=$1',[sent.asset_id]),
      /violates check constraint/);
  } finally { await db.close(); }
}, 90000);

it('leaves photos and GIFs exactly as they were', async () => {
  // media_assets is shared. A column added for audio must be invisible to everything else that writes
  // to the table, and the entries they get back must not change shape.
  const {db,dm,call,seen}=await freshDb();
  try {
    const c=await dm(1,2);
    const photo=await call('socialu_send_photo',1,c,'chat_photo/a/1/p.jpg','image/jpeg',1200000,null,null,null);
    const gif=await call('socialu_send_gif',1,c,'chat_gif/a/1/g.gif','image/gif',500000);

    const got=await seen(1,c);
    assert.equal(got.photos[photo.id].storage_key,'chat_photo/a/1/p.jpg');
    assert.equal(got.photos[photo.id].duration_ms,null,'a photograph has no duration and claims none');
    assert.equal(got.photos[gif.id].storage_key,'chat_gif/a/1/g.gif');
    assert.equal(got.photos[gif.id].duration_ms,null);
  } finally { await db.close(); }
}, 90000);

it('leaves exactly one send_voice behind', async () => {
  // The old five-argument version has to go, or PostgREST has two candidates and picks by the arguments
  // it is given -- a send that omitted the duration would silently take the old path forever.
  const {db}=await freshDb();
  try {
    const rows=(await db.query<any>(`SELECT pg_get_function_identity_arguments(p.oid) AS args
      FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname='public' AND p.proname='socialu_send_voice'`)).rows;
    assert.equal(rows.length,1,'one signature only');
    assert.match(rows[0].args,/p_duration_ms bigint/);
  } finally { await db.close(); }
}, 90000);

it('can be applied twice, and refuses a history it no longer recognises', async () => {
  const {db}=await freshDb();
  try {
    await db.exec(readFileSync(root+'/supabase/migrations/'+THIS_CARD,'utf8'));

    await db.exec(`CREATE OR REPLACE FUNCTION public.socialu_conversation_messages(p_auth_id UUID, p_conversation_id BIGINT)
      RETURNS JSONB LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $f$ SELECT '{}'::jsonb $f$;`);
    await assert.rejects(
      db.exec(readFileSync(root+'/supabase/migrations/'+THIS_CARD,'utf8')),
      /no longer builds its media entry/);
  } finally { await db.close(); }
}, 90000);
