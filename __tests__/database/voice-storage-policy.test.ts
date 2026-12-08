import {PGlite} from '@electric-sql/pglite';
import {it} from 'vitest';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();

// SRS-215.1 (#1548): a conversation may carry a voice recording. media_assets has a foreign key into
// upload_policies, so audio cannot be recorded as a media asset until that table accepts it -- and
// upload_policies carried CHECK (mime_type LIKE 'image/%') plus a fixed list of contexts.
//
// The migration widens both. Widening is additive, so what has to be proved is not only that audio now
// works but that nothing which worked before stopped: five other contexts share this table, and a dropped
// constraint recreated slightly wrong would take avatars or posts down with it.
it('accepts a voice asset without disturbing any existing upload context', async () => {
const db=new PGlite();
await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;
CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz);CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid,created_at timestamptz);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT nullif(current_setting('test.uid', true), '')::uuid$$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS $jwt$SELECT '{}'::jsonb$jwt$;
CREATE SCHEMA realtime;CREATE TABLE realtime.messages(extension text,topic text);CREATE TABLE realtime.sent(topic text,event text,payload jsonb);
CREATE FUNCTION realtime.topic() RETURNS text LANGUAGE sql AS $$SELECT nullif(current_setting('test.topic', true), '')$$;
CREATE FUNCTION realtime.send(payload jsonb,event text,topic text,private boolean) RETURNS void LANGUAGE sql AS 'INSERT INTO realtime.sent VALUES($3,$2,$1)';`);
await db.exec(readFileSync(root+'/supabase/schema.sql','utf8'));
try {

const contexts=async()=>(await db.query<any>("SELECT DISTINCT upload_context AS c FROM socialu.upload_policies ORDER BY 1")).rows.map((r:any)=>r.c);
const before=await contexts();
assert.deepEqual(before,['avatar_face','chat_gif','chat_photo','profile'],'the baseline contexts');

// Audio is refused before the migration: this is the constraint the card exists to deal with.
await assert.rejects(
  db.query("INSERT INTO socialu.upload_policies VALUES('chat_photo','audio/webm',10000000)"),
  /violates check constraint/, 'the baseline must be image-only, or this card is solving nothing');

await db.exec(readFileSync(root+'/supabase/migrations/20261207120000_chat_voice_storage_policy.sql','utf8'));

// --- what the migration had to add --------------------------------------------------------------------
const after=await contexts();
assert.deepEqual(after,['avatar_face','chat_gif','chat_photo','chat_voice','profile'],'chat_voice joins them');
for (const c of before) assert.ok(after.includes(c), `${c} must survive the widening`);

const voice=(await db.query<any>("SELECT mime_type,max_bytes FROM socialu.upload_policies WHERE upload_context='chat_voice' ORDER BY 1")).rows;
assert.deepEqual(voice.map((r:any)=>r.mime_type),['audio/mp4','audio/ogg','audio/webm']);
assert.ok(voice.every((r:any)=>Number(r.max_bytes)===10000000));

// --- a voice recording can now be a media asset -------------------------------------------------------
// students.email_domain is a generated column with a foreign key into university_domains, so the domain
// has to exist before a student can. The baseline schema only; auth_user_id arrives in a later migration.
await db.query("INSERT INTO socialu.university(name) VALUES('Salem State University') ON CONFLICT DO NOTHING");
await db.query("INSERT INTO socialu.university_domains(domain,university_id) SELECT 'salemstate.edu', university_id FROM socialu.university LIMIT 1");
await db.query("INSERT INTO socialu.students(full_name,username,university_email,password_digest) VALUES('Student 1','student1','s1@salemstate.edu','x')");
const me=(await db.query<any>('SELECT student_id FROM socialu.students LIMIT 1')).rows[0].student_id;
const asset=async(ctx:string,mime:string,bytes:number,key:string)=>
  db.query('INSERT INTO socialu.media_assets(owner_id,storage_key,upload_context,mime_type,byte_count) VALUES($1,$2,$3,$4,$5)',[me,key,ctx,mime,bytes]);

await asset('chat_voice','audio/webm',240000,'voice/a.webm');
assert.equal((await db.query<any>("SELECT count(*)::int AS n FROM socialu.media_assets WHERE upload_context='chat_voice'")).rows[0].n,1);

// validate_media still governs it: the limit is enforced by the same trigger as every photo.
await assert.rejects(asset('chat_voice','audio/webm',10000001,'voice/too-big.webm'),
  /Unsupported media or upload limit exceeded/, 'the shared trigger must still apply');
// A format nobody seeded is refused, not quietly stored. The BEFORE trigger reaches it first -- it looks
// up max_bytes, finds no policy row and raises -- so this is validate_media talking, not the foreign key.
await assert.rejects(asset('chat_voice','audio/flac',1000,'voice/x.flac'), /Unsupported media/);

// --- and the contexts that were already there still work ----------------------------------------------
await asset('chat_photo','image/jpeg',900000,'photo/a.jpg');
await asset('avatar_face','image/png',900000,'face/a.png');
await asset('chat_gif','image/gif',900000,'gif/a.gif');
assert.equal((await db.query<any>("SELECT count(*)::int AS n FROM socialu.media_assets")).rows[0].n,4);
// The photo limit is untouched: 15 MB still passes, 15 MB + 1 still fails.
await asset('chat_photo','image/png',15000000,'photo/big.png');
await assert.rejects(asset('chat_photo','image/png',15000001,'photo/toobig.png'), /Unsupported media/);
// And an image type nobody seeded is still refused, so the MIME rule did not become a free-for-all.
await assert.rejects(asset('chat_photo','image/tiff',1000,'photo/x.tiff'), /Unsupported media/);
// Nor did widening let a nonsense context in.
await assert.rejects(db.query("INSERT INTO socialu.upload_policies VALUES('not_a_context','audio/webm',1000)"),
  /violates check constraint/);
// Nor a type that is neither image nor audio.
await assert.rejects(db.query("INSERT INTO socialu.upload_policies VALUES('chat_voice','video/mp4',1000)"),
  /violates check constraint/);

// --- running it twice changes nothing -----------------------------------------------------------------
await db.exec(readFileSync(root+'/supabase/migrations/20261207120000_chat_voice_storage_policy.sql','utf8'));
assert.deepEqual(await contexts(),after,'the migration is re-runnable');

} finally { await db.close(); }
});

// The migration drops and recreates constraints on a table five other features share. If someone has
// changed one since this was written, dropping it would silently discard their rule. It is supposed to
// stop instead -- so that refusal is worth a test of its own, not just a comment.
it('refuses to replace a constraint it does not recognise', async () => {
const db=new PGlite();
await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;
CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz);CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid,created_at timestamptz);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT nullif(current_setting('test.uid', true), '')::uuid$$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS $jwt$SELECT '{}'::jsonb$jwt$;
CREATE SCHEMA realtime;CREATE TABLE realtime.messages(extension text,topic text);CREATE TABLE realtime.sent(topic text,event text,payload jsonb);
CREATE FUNCTION realtime.topic() RETURNS text LANGUAGE sql AS $$SELECT nullif(current_setting('test.topic', true), '')$$;
CREATE FUNCTION realtime.send(payload jsonb,event text,topic text,private boolean) RETURNS void LANGUAGE sql AS 'INSERT INTO realtime.sent VALUES($3,$2,$1)';`);
await db.exec(readFileSync(root+'/supabase/schema.sql','utf8'));
try {

// Somebody has replaced the MIME rule with something of their own. It mentions mime_type, so the
// migration will find it; it is not the image-only rule it was written against.
await db.exec(`ALTER TABLE socialu.upload_policies DROP CONSTRAINT upload_policies_mime_type_check;
ALTER TABLE socialu.upload_policies ADD CONSTRAINT upload_policies_mime_type_check CHECK (length(mime_type) > 3);`);

await assert.rejects(
  db.exec(readFileSync(root+'/supabase/migrations/20261207120000_chat_voice_storage_policy.sql','utf8')),
  /refusing to replace it/, 'it must stop rather than discard a rule it did not write');

// The migration runs inside BEGIN/COMMIT, so raising leaves the transaction aborted and nothing is
// committed. Ending it here is what the SQL editor does for you on the hosted project.
await db.exec('ROLLBACK');

// And having stopped, it changed nothing: no half-applied state for the next person to puzzle over.
const left=(await db.query<any>("SELECT count(*)::int AS n FROM socialu.upload_policies WHERE upload_context='chat_voice'")).rows[0].n;
assert.equal(left,0,'a refused migration must leave no rows behind');
const def=(await db.query<any>("SELECT pg_catalog.pg_get_constraintdef(oid) AS d FROM pg_catalog.pg_constraint WHERE conname='upload_policies_mime_type_check'")).rows[0].d;
assert.ok(def.includes('length'),'their constraint must still be there, untouched');

} finally { await db.close(); }
});
