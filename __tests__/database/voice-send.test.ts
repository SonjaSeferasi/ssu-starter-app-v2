import {PGlite} from '@electric-sql/pglite';
import {it} from 'vitest';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();

// SRS-215.10 (#1557): a recorded voice message is sent to the conversation as a message of its own kind.
//
// Everything UR-215 built before this worked beside the schema. This card changes the table, and the risk
// of changing `messages` is not that voice fails -- it is that something else quietly stops working. Six
// kinds share those two constraints, and a dropped CHECK recreated slightly wrong would take photos, GIFs
// or group invitations down with it and not say so. So the widening is tested from both sides: voice now
// works, and every kind that worked before still does.
//
// The migration list is the one chat-photo-bugs.test.ts uses, plus the three this card needs: session
// revocation (socialu_send_voice broadcasts through it), the storage policy from #1548, and this card's.
const chat=['20261012120000_chat_send_text_message.sql','20261019120000_chat_conversation_messages.sql','20261019120100_chat_group_structure_check_as_owner.sql','20261019150000_chat_conversation_list.sql','20261019170000_chat_create_group.sql','20261019170100_chat_conversation_role.sql','20261019190000_chat_unread_status.sql','20261019190100_chat_mark_read.sql'];
const sprint3=['20261026120000_chat_group_invite_friends.sql','20261026120100_chat_send_group_invitation.sql','20261026130000_chat_pending_group_invitations.sql','20261026130100_chat_accept_group_invitation.sql','20261026130200_chat_decline_group_invitation.sql','20261026140000_chat_send_emoji.sql','20261026140100_chat_emoji_in_history.sql','20261026150000_chat_sender_names.sql','20261026160000_chat_name_group.sql','20261026160100_chat_group_name_display.sql','20261026170000_chat_group_name_live.sql','20261026180000_chat_message_notifications.sql','20261026180100_chat_group_invitation_live.sql','20261027120000_chat_reaction_set.sql','20261027120100_chat_react_to_message.sql','20261027120200_chat_reactions_in_history.sql','20261028120000_chat_assign_group_admin.sql','20261028120100_chat_revoke_group_admin.sql','20261028120200_chat_remove_group_member.sql','20261028120300_chat_leave_group.sql','20261028120400_chat_transfer_group_ownership.sql'];
const photo=['20261102120000_chat_send_reply.sql','20261102130000_chat_reply_in_history.sql','20261103120000_chat_send_photo.sql','20261103130000_chat_photo_in_history.sql','20261104120000_chat_delete_photo.sql','20261112120000_chat_photo_in_list_and_notifications.sql','20261116120000_chat_delete_photo_error_order.sql','20261116130000_chat_former_member_history.sql'];
const voice=['20261117010000_realtime_session_revocation.sql','20261207120000_chat_voice_storage_policy.sql'];
const migrations=['20261008000100_link_supabase_accounts.sql','20261008000200_feed_functions.sql','20261008000300_fix_deferred_post_trigger.sql','20261012230000_srs_100_105_auth.sql','20261013200000_srs_109_113_profile.sql','20261015180000_profile_social.sql','20261015190000_profile_full_name.sql','20261016000100_like_post.sql','20261016001000_optional_profile_bio.sql','20261016010000_friendships.sql','20261016020000_feed_profile_links.sql','20261016030000_edit_profile_username.sql','20261016040000_friend_accept_mutual_follow.sql','20261017000100_unlike_post.sql','20261018000100_post_comments.sql','20261018010000_integrate_profile_feed.sql',...chat,...sprint3,...photo,...voice];
const THIS_CARD='20261209120000_chat_send_voice.sql';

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
  const sendVoice=(n:number,c:string,key:string,type='audio/webm',bytes=73000)=>call('socialu_send_voice',n,c,key,type,bytes);
  const studentId=async(n:number)=>(await db.query<any>('SELECT student_id FROM socialu.students WHERE username=$1',[`student${n}`])).rows[0].student_id;
  return {db,uid,friends,befriend,call,dm,sendVoice,studentId};
}

it('refuses a voice message before this card, and accepts one after', async () => {
  const {db,dm}=await freshDb({applyCard:false});
  try {
    const c=await dm(1,2);
    const me=(await db.query<any>("SELECT student_id FROM socialu.students WHERE username='student1'")).rows[0].student_id;
    await db.query("INSERT INTO socialu.upload_policies VALUES('chat_voice','audio/webm',10000000) ON CONFLICT DO NOTHING");
    const asset=(await db.query<any>("INSERT INTO socialu.media_assets(owner_id,storage_key,upload_context,mime_type,byte_count) VALUES($1,'chat_voice/a/1/v.webm','chat_voice','audio/webm',73000) RETURNING asset_id",[me])).rows[0].asset_id;

    // The baseline this card exists to change. Without it the kind is simply not one messages accepts.
    await assert.rejects(
      db.query("INSERT INTO socialu.messages(conversation_id,sender_id,kind,asset_id,status,sent_at) VALUES($1,$2,'voice',$3,'sent',now())",[c,me,asset]),
      /violates check constraint/, 'before the card, a voice message must be impossible');

    await db.exec(readFileSync(root+'/supabase/migrations/'+THIS_CARD,'utf8'));

    const written=await db.query<any>("INSERT INTO socialu.messages(conversation_id,sender_id,kind,asset_id,status,sent_at) VALUES($1,$2,'voice',$3,'sent',now()) RETURNING kind,asset_id,text_content",[c,me,asset]);
    assert.equal(written.rows[0].kind,'voice');
    assert.equal(written.rows[0].text_content,null,'a voice message carries no text');
  } finally { await db.close(); }
}, 60000);

it('still accepts every kind that worked before the widening', async () => {
  // The real risk of this card. Each of these is a constraint arm that existed before and must survive.
  const {db,dm,call,studentId}=await freshDb();
  try {
    const c=await dm(1,2);
    const me=await studentId(1);
    const text=await call('socialu_send_message',1,c,'hello');
    assert.ok(text.id,'text still sends');
    const emoji=await call('socialu_send_emoji',1,c,'🙂');
    assert.ok(emoji.id,'emoji still sends');
    const photo=await call('socialu_send_photo',1,c,'chat_photo/a/1/p.jpg','image/jpeg',1200000,null,null,null);
    assert.ok(photo.id,'photo still sends');

    // gif_library writes no asset and only a reference: the arm this card did not touch.
    const gifAsset=(await db.query<any>("INSERT INTO socialu.media_assets(owner_id,storage_key,upload_context,mime_type,byte_count) VALUES($1,'chat_gif/a/1/g.gif','chat_gif','image/gif',500000) RETURNING asset_id",[me])).rows[0].asset_id;
    await db.query("INSERT INTO socialu.messages(conversation_id,sender_id,kind,asset_id,status,sent_at) VALUES($1,$2,'gif_upload',$3,'sent',now())",[c,me,gifAsset]);
    await db.query("INSERT INTO socialu.messages(conversation_id,sender_id,kind,gif_reference,status,sent_at) VALUES($1,$2,'gif_library','/gif-library/heart.gif','sent',now())",[c,me]);

    const kinds=(await db.query<any>('SELECT DISTINCT kind FROM socialu.messages ORDER BY 1')).rows.map((r:any)=>r.kind);
    assert.deepEqual(kinds,['emoji','gif_library','gif_upload','photo','text'],'every pre-existing kind survives');
  } finally { await db.close(); }
}, 60000);

it('keeps a voice message to exactly one kind of content', async () => {
  const {db,dm,studentId}=await freshDb();
  try {
    const c=await dm(1,2);
    const me=await studentId(1);
    const asset=(await db.query<any>("INSERT INTO socialu.media_assets(owner_id,storage_key,upload_context,mime_type,byte_count) VALUES($1,'chat_voice/a/1/v.webm','chat_voice','audio/webm',73000) RETURNING asset_id",[me])).rows[0].asset_id;

    // A recording and a caption are two messages, exactly as a photo and a caption are. SRS-215.10's
    // composer leans on this: it sends the recording and leaves what was typed in the box.
    await assert.rejects(
      db.query("INSERT INTO socialu.messages(conversation_id,sender_id,kind,asset_id,text_content,status,sent_at) VALUES($1,$2,'voice',$3,'listen to this','sent',now())",[c,me,asset]),
      /violates check constraint/, 'voice plus a caption must be refused');

    // Caught by validate_message rather than by the CHECK: the BEFORE INSERT trigger runs first and
    // require_media(NULL,...) finds no asset. Either guard is a refusal; what matters is that a voice
    // message without a recording cannot be written.
    await assert.rejects(
      db.query("INSERT INTO socialu.messages(conversation_id,sender_id,kind,status,sent_at) VALUES($1,$2,'voice','sent',now())",[c,me]),
      /violates check constraint|Media owner or workflow does not match/,
      'a voice message with no recording must be refused');

    await assert.rejects(
      db.query("INSERT INTO socialu.messages(conversation_id,sender_id,kind,asset_id,gif_reference,status,sent_at) VALUES($1,$2,'voice',$3,'/gif-library/heart.gif','sent',now())",[c,me,asset]),
      /violates check constraint/, 'voice plus a GIF reference must be refused');
  } finally { await db.close(); }
}, 60000);

it('refuses a recording that is not this sender own chat_voice upload', async () => {
  const {db,dm,studentId}=await freshDb();
  try {
    const c=await dm(1,2);
    const me=await studentId(1);
    const them=await studentId(2);

    const theirs=(await db.query<any>("INSERT INTO socialu.media_assets(owner_id,storage_key,upload_context,mime_type,byte_count) VALUES($1,'chat_voice/b/1/v.webm','chat_voice','audio/webm',73000) RETURNING asset_id",[them])).rows[0].asset_id;
    await assert.rejects(
      db.query("INSERT INTO socialu.messages(conversation_id,sender_id,kind,asset_id,status,sent_at) VALUES($1,$2,'voice',$3,'sent',now())",[c,me,theirs]),
      /Media owner or workflow does not match/, 'someone else recording must not become my message');

    // Right owner, wrong workflow: a profile photo cannot be passed off as a recording.
    const mine=(await db.query<any>("INSERT INTO socialu.media_assets(owner_id,storage_key,upload_context,mime_type,byte_count) VALUES($1,'chat_photo/a/1/p.jpg','chat_photo','image/jpeg',900000) RETURNING asset_id",[me])).rows[0].asset_id;
    await assert.rejects(
      db.query("INSERT INTO socialu.messages(conversation_id,sender_id,kind,asset_id,status,sent_at) VALUES($1,$2,'voice',$3,'sent',now())",[c,me,mine]),
      /Media owner or workflow does not match/, 'a chat_photo asset must not become a voice message');
  } finally { await db.close(); }
}, 60000);

it('sends a recording and broadcasts it only to signed-in sessions', async () => {
  const {db,uid,dm,sendVoice}=await freshDb();
  try {
    const c=await dm(1,2);
    // Student 1 is signed in on two devices; student 2 on one; nobody else has a session. This is what
    // makes the broadcast assertion mean something: realtime.send would push to a topic per STUDENT, so a
    // participant with no session would still be counted. send_to_active_sessions pushes per SESSION.
    const sessions=[['11111111-0000-0000-0000-000000000001',uid(1)],['11111111-0000-0000-0000-000000000002',uid(1)],['22222222-0000-0000-0000-000000000001',uid(2)]];
    for (const [id,user] of sessions) await db.query('INSERT INTO auth.sessions VALUES($1,$2,now())',[id,user]);

    const sent=await sendVoice(1,c,'chat_voice/a/1/v.webm');
    assert.equal(sent.kind,'voice');
    assert.equal(sent.text,'','a voice message carries no text, and the page reads one message shape');
    assert.ok(sent.asset_id,'the message points at the stored recording');

    const asset=(await db.query<any>('SELECT * FROM socialu.media_assets WHERE asset_id=$1',[sent.asset_id])).rows[0];
    assert.equal(asset.upload_context,'chat_voice');
    assert.equal(asset.mime_type,'audio/webm');

    // The storage key is deliberately absent: a key is only useful with a signed URL, which only the
    // server can make.
    assert.equal(sent.storage_key,undefined);

    const broadcasts=(await db.query<any>("SELECT topic FROM realtime.sent WHERE event='message_created' ORDER BY topic")).rows.map((r:any)=>r.topic);
    assert.equal(broadcasts.length,3,'one broadcast per signed-in session, not per student');
    for (const topic of broadcasts) assert.match(topic,/^session:[0-9a-f-]+:[0-9a-f-]+$/,'session-scoped topic');
    assert.equal(broadcasts.filter((t:string)=>t.includes(uid(1))).length,2,"both of the sender's devices");
    assert.equal(broadcasts.filter((t:string)=>t.includes(uid(2))).length,1,'the recipient');
    assert.equal(broadcasts.filter((t:string)=>t.includes(uid(3))).length,0,'nobody outside the conversation');
  } finally { await db.close(); }
}, 60000);

it('refuses a recording the policy will not take, and stores nothing when it does', async () => {
  const {db,dm,sendVoice}=await freshDb();
  try {
    const c=await dm(1,2);
    const assets=async()=>Number((await db.query<any>('SELECT count(*)::int AS n FROM socialu.media_assets')).rows[0].n);
    assert.equal(await assets(),0);

    // Over the seeded 10 MB ceiling.
    await assert.rejects(sendVoice(1,c,'chat_voice/a/1/big.webm','audio/webm',10000001),/cannot be sent/);
    assert.equal(await assets(),0,'a refused recording must leave no asset row behind');

    // A format #1548 did not seed.
    await assert.rejects(sendVoice(1,c,'chat_voice/a/1/v.wav','audio/wav',1000),/cannot be sent/);
    assert.equal(await assets(),0);

    // The codecs parameter, which upload_policies does not hold. The route strips it; if it ever stops,
    // this is where that shows up rather than in a student's failed send.
    await assert.rejects(sendVoice(1,c,'chat_voice/a/1/v.webm','audio/webm;codecs=opus',1000),/cannot be sent/);
    assert.equal(await assets(),0);

    // Exactly the ceiling is what the policy permits.
    const ok=await sendVoice(1,c,'chat_voice/a/1/exact.webm','audio/webm',10000000);
    assert.equal(ok.kind,'voice');
    assert.equal(await assets(),1);
  } finally { await db.close(); }
}, 60000);

it('refuses to send into a conversation the sender is not in', async () => {
  const {db,dm,sendVoice}=await freshDb();
  try {
    const c=await dm(1,2);
    // Student 3 is a stranger to this conversation; missing and forbidden look the same (SRS-213.1).
    await assert.rejects(sendVoice(3,c,'chat_voice/c/1/v.webm'),/Conversation not available/);
    assert.equal(Number((await db.query<any>('SELECT count(*)::int AS n FROM socialu.media_assets')).rows[0].n),0);
  } finally { await db.close(); }
}, 60000);

it('refuses a send that names no stored object', async () => {
  const {db,dm,sendVoice}=await freshDb();
  try {
    const c=await dm(1,2);
    await assert.rejects(sendVoice(1,c,''),/was not stored/);
    await assert.rejects(sendVoice(1,c,'   '),/was not stored/);
    assert.equal(Number((await db.query<any>('SELECT count(*)::int AS n FROM socialu.media_assets')).rows[0].n),0);
  } finally { await db.close(); }
}, 60000);

it('keeps a constraint that has drifted from schema.sql, and still lets voice in', async () => {
  // The reason this migration adds to the rules instead of rewriting them. On 2026-12-09 the first version
  // was applied to the real project, found a `messages` rule it did not recognise, refused, and rolled the
  // whole transaction back -- so socialu_send_voice was never created and every send answered 503.
  //
  // Here the drift is deliberate and specific: a rule nothing in this repository writes, forbidding a
  // message from replying to itself across kinds. If the migration replaced the constraint with its own
  // text, this rule would vanish silently, which is the failure worth preventing -- a dropped rule is
  // invisible until something illegal gets written months later.
  const {db,dm,studentId}=await freshDb({applyCard:false});
  try {
    const c=await dm(1,2);
    const me=await studentId(1);
    const content=(await db.query<any>("SELECT conname FROM pg_constraint WHERE conrelid='socialu.messages'::regclass AND contype='c' AND pg_get_constraintdef(oid) LIKE '%asset_id%' AND pg_get_constraintdef(oid) LIKE '%gif_library%'")).rows[0].conname;
    await db.query(`ALTER TABLE socialu.messages DROP CONSTRAINT ${content}`);
    await db.exec(`ALTER TABLE socialu.messages ADD CONSTRAINT ${content} CHECK (
       ((kind IN ('text','emoji') AND text_content IS NOT NULL AND btrim(text_content) <> '' AND asset_id IS NULL AND gif_reference IS NULL AND accepted_request_id IS NULL)
     OR (kind IN ('photo','gif_upload') AND asset_id IS NOT NULL AND text_content IS NULL AND gif_reference IS NULL AND accepted_request_id IS NULL)
     OR (kind = 'gif_library' AND gif_reference IS NOT NULL AND btrim(gif_reference) <> '' AND asset_id IS NULL AND text_content IS NULL AND accepted_request_id IS NULL)
     OR (kind = 'request' AND accepted_request_id IS NOT NULL AND text_content IS NULL AND asset_id IS NULL AND gif_reference IS NULL))
     AND (kind <> 'emoji' OR reply_to_id IS NULL))`);

    // The migration must apply against this, not refuse it.
    await db.exec(readFileSync(root+'/supabase/migrations/'+THIS_CARD,'utf8'));

    const asset=(await db.query<any>("INSERT INTO socialu.media_assets(owner_id,storage_key,upload_context,mime_type,byte_count) VALUES($1,'chat_voice/a/1/v.webm','chat_voice','audio/webm',73000) RETURNING asset_id",[me])).rows[0].asset_id;
    const written=await db.query<any>("INSERT INTO socialu.messages(conversation_id,sender_id,kind,asset_id,status,sent_at) VALUES($1,$2,'voice',$3,'sent',now()) RETURNING kind",[c,me,asset]);
    assert.equal(written.rows[0].kind,'voice','voice must be admitted through the drifted rule');

    // And the drift is still enforced: this is the rule that would have disappeared.
    const text=(await db.query<any>("INSERT INTO socialu.messages(conversation_id,sender_id,kind,text_content,status,sent_at) VALUES($1,$2,'text','hello','sent',now()) RETURNING message_id",[c,me])).rows[0].message_id;
    await assert.rejects(
      db.query("INSERT INTO socialu.messages(conversation_id,sender_id,kind,text_content,reply_to_id,status,sent_at) VALUES($1,$2,'emoji','🙂',$3,'sent',now())",[c,me,text]),
      /violates check constraint/, 'the rule this repository never wrote must survive the widening');
  } finally { await db.close(); }
}, 60000);

it('can be applied twice', async () => {
  const {db}=await freshDb();
  try {
    // Re-running must be safe: the constraints are already widened and the DO block has to skip them
    // rather than drop a rule it would then rebuild from a definition that no longer matches.
    await db.exec(readFileSync(root+'/supabase/migrations/'+THIS_CARD,'utf8'));
    const voiceConstraints=(await db.query<any>("SELECT count(*)::int AS n FROM pg_constraint WHERE conrelid='socialu.messages'::regclass AND contype='c' AND pg_get_constraintdef(oid) LIKE '%voice%'")).rows[0].n;
    assert.equal(Number(voiceConstraints),2,'both constraints mention voice, exactly once each');
  } finally { await db.close(); }
}, 60000);
