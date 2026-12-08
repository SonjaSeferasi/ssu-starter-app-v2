import {PGlite} from '@electric-sql/pglite';
import {it} from 'vitest';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();
const chat=['20261012120000_chat_send_text_message.sql','20261019120000_chat_conversation_messages.sql','20261019120100_chat_group_structure_check_as_owner.sql','20261019150000_chat_conversation_list.sql','20261019170000_chat_create_group.sql','20261019170100_chat_conversation_role.sql','20261019190000_chat_unread_status.sql','20261019190100_chat_mark_read.sql'];
const sprint3=['20261026120000_chat_group_invite_friends.sql','20261026120100_chat_send_group_invitation.sql','20261026130000_chat_pending_group_invitations.sql','20261026130100_chat_accept_group_invitation.sql','20261026130200_chat_decline_group_invitation.sql','20261026140000_chat_send_emoji.sql','20261026140100_chat_emoji_in_history.sql','20261026150000_chat_sender_names.sql','20261026160000_chat_name_group.sql','20261026160100_chat_group_name_display.sql','20261026170000_chat_group_name_live.sql','20261026180000_chat_message_notifications.sql','20261026180100_chat_group_invitation_live.sql','20261027120000_chat_reaction_set.sql','20261027120100_chat_react_to_message.sql','20261027120200_chat_reactions_in_history.sql','20261028120000_chat_assign_group_admin.sql','20261028120100_chat_revoke_group_admin.sql','20261028120200_chat_remove_group_member.sql','20261028120300_chat_leave_group.sql','20261028120400_chat_transfer_group_ownership.sql'];
const photo=['20261102120000_chat_send_reply.sql','20261102130000_chat_reply_in_history.sql','20261103120000_chat_send_photo.sql','20261103130000_chat_photo_in_history.sql','20261104120000_chat_delete_photo.sql','20261112120000_chat_photo_in_list_and_notifications.sql','20261116120000_chat_delete_photo_error_order.sql','20261116130000_chat_former_member_history.sql','20261117010000_realtime_session_revocation.sql','20261117020000_chat_delete_former_group_conversation.sql','20261117040000_chat_react_to_photo.sql','20261117050000_chat_sender_photo_in_history.sql','20261117160000_chat_private_read_status.sql'];
const migrations=['20261008000100_link_supabase_accounts.sql','20261008000200_feed_functions.sql','20261008000300_fix_deferred_post_trigger.sql','20261012230000_srs_100_105_auth.sql','20261013200000_srs_109_113_profile.sql','20261015180000_profile_social.sql','20261015190000_profile_full_name.sql','20261016000100_like_post.sql','20261016001000_optional_profile_bio.sql','20261016010000_friendships.sql','20261016020000_feed_profile_links.sql','20261016030000_edit_profile_username.sql','20261016040000_friend_accept_mutual_follow.sql','20261017000100_unlike_post.sql','20261018000100_post_comments.sql','20261018010000_integrate_profile_feed.sql',...chat,...sprint3,...photo,'20261204120000_chat_live_read_receipt.sql'];

// SRS-211.10 (#1531): when the recipient reads a private message, its sender is told at once -- a realtime
// "messages_read" event -- instead of finding out by reloading. The harness's realtime.send records into
// realtime.sent, so what the server WOULD broadcast is readable here.
//
// SRS-211.9 is the sharp edge: a group conversation must broadcast nothing at all. The history refuses
// per-recipient group receipts, and a live event that leaked them would be the same disclosure by another
// route, so the absence is asserted rather than assumed.
it('tells the sender of a private message, only about their own, and never in a group', async () => {
const db=new PGlite();
await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;
CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz);CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid,created_at timestamptz);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT nullif(current_setting('test.uid', true), '')::uuid$$;
CREATE SCHEMA realtime;CREATE TABLE realtime.messages(extension text,topic text);CREATE TABLE realtime.sent(topic text,event text,payload jsonb);
CREATE FUNCTION realtime.topic() RETURNS text LANGUAGE sql AS $$SELECT nullif(current_setting('test.topic', true), '')$$;
CREATE FUNCTION realtime.send(payload jsonb,event text,topic text,private boolean) RETURNS void LANGUAGE sql AS 'INSERT INTO realtime.sent VALUES($3,$2,$1)';
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS $jwt$SELECT '{}'::jsonb$jwt$;`);
await db.exec(readFileSync(root+'/supabase/schema.sql','utf8'));
try {
for(const file of migrations) await db.exec(readFileSync(root+'/supabase/migrations/'+file,'utf8'));
const uid=(n:number)=>`00000000-0000-0000-0000-00000000000${n}`;
const sid=(n:number)=>`10000000-0000-0000-0000-00000000000${n}`;
for (let n=1;n<=3;n++) {
 await db.query('INSERT INTO auth.users VALUES($1,$2,now())',[uid(n),`s${n}@salemstate.edu`]);
 await db.query('INSERT INTO auth.sessions VALUES($1,$2,now())',[sid(n),uid(n)]);
 await db.query('INSERT INTO socialu.students(full_name,username,university_email,auth_user_id,email_verified_at) VALUES($1,$2,$3,$4,now())',[`Student ${n}`,`student${n}`,`s${n}@salemstate.edu`,uid(n)]);
}
const friends=async(n:number,action:string,target:string,id:string|null=null)=>(await db.query<any>('SELECT public.socialu_friendships($1,$2,$3,$4) AS r',[uid(n),action,target,id])).rows[0].r;
const befriend=async(a:number,b:number)=>{ await friends(b,'accept',`student${a}`,(await friends(a,'send',`student${b}`)).request_id); };
const call=async(fn:string,n:number,...args:unknown[])=>(await db.query<any>(`SELECT public.${fn}(${['$1',...args.map((_,i)=>'$'+(i+2))].join(',')}) AS r`,[uid(n),...args])).rows[0].r;
const send=(n:number,c:string,text:string)=>call('socialu_send_message',n,c,text,null);
const history=(n:number,c:string)=>call('socialu_conversation_messages',n,c);
const markRead=(n:number,c:string)=>call('socialu_mark_conversation_read',n,c);
const msg=(h:any,id:string)=>h.messages.find((m:any)=>m.id===String(id));

for (const n of [2,3]) await befriend(1,n);
await befriend(2,3);
const sent=async()=>(await db.query<any>("SELECT topic,event,payload FROM realtime.sent WHERE event='messages_read' ORDER BY topic")).rows;
const clear=async()=>{ await db.query("DELETE FROM realtime.sent"); };

// --- a private conversation ---------------------------------------------------------------------------
const dm=(await friends(1,'message','student2')).conversation_id;
const first=await send(1,dm,'did you see this?');
const second=await send(1,dm,'still there?');
const theirs=await send(2,dm,'one of my own');
await clear();

// Student 2 opens it. Two of student 1's messages are marked; student 2's own is not.
assert.equal((await markRead(2,dm)).marked,2);
const events=await sent();
assert.equal(events.length,1,'exactly one sender is told');
// The producer names 'student:<uid>'; socialu.send_to_active_sessions fans that out to the per-session
// topics the browser actually subscribes to. Asserting the student topic would pass against a broadcast
// that reaches nobody -- which is exactly what the first version of this test did.
assert.equal(events[0].topic,'session:'+uid(1)+':'+sid(1),"the sender's own live session, nobody else's");
assert.equal(events[0].payload.conversation_id,String(dm));
assert.deepEqual(events[0].payload.message_ids,[String(first.id),String(second.id)],'their own two messages, in order');
assert.ok(!JSON.stringify(events[0].payload).includes(String(theirs.id)),"a sender is never told about someone else's message");

// It says whether, never when.
assert.equal(JSON.stringify(events[0].payload).includes('read_at'),false);

// The receipt the sender loads now agrees with what they were told.
assert.equal(msg(await history(1,dm),first.id).read,true);

// --- opening it again is silent -------------------------------------------------------------------------
await clear();
assert.equal((await markRead(2,dm)).marked,0);
assert.deepEqual(await sent(),[],'marking nothing broadcasts nothing');

// --- the other direction, so this is not one-sided --------------------------------------------------------
await clear();
assert.equal((await markRead(1,dm)).marked,1);
const back=await sent();
assert.equal(back.length,1);
assert.equal(back[0].topic,'session:'+uid(2)+':'+sid(2));
assert.deepEqual(back[0].payload.message_ids,[String(theirs.id)]);

// --- SRS-211.9: a group tells nobody ------------------------------------------------------------------------
const gid=(await call('socialu_create_group',1)).id;
for (const n of [2,3]) await call('socialu_accept_group_invitation',n,(await call('socialu_send_group_invitation',1,gid,`student${n}`)).invitation.id);
const inGroup=await send(1,gid,'anyone around?');
await clear();
assert.equal((await markRead(2,gid)).marked,1,'the read is still recorded');
assert.equal((await markRead(3,gid)).marked,1);
assert.deepEqual(await sent(),[],'SRS-211.9: a group must broadcast no read at all');
// The rows really were written, so the silence above is the rule and not an empty table.
assert.equal((await db.query<any>('SELECT count(*)::int AS n FROM socialu.message_reads WHERE message_id=$1',[inGroup.id])).rows[0].n,2);
// And the sender still gets nothing in the history either.
assert.ok(!Object.prototype.hasOwnProperty.call(msg(await history(1,gid),inGroup.id),'read'));
} finally { await db.close(); }
});
