import {PGlite} from '@electric-sql/pglite';
import {it} from 'vitest';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const root=process.cwd();

// DB-level coverage for GitHub #396 (SRS-307.5, unauthorized post deletion
// prevention). __tests__/api/posts.test.ts already covers the route's
// handling of an RPC error for this case, but that test mocks the RPC
// response -- it proves the route surfaces a 403 correctly, not that
// socialu_delete_post itself actually enforces ownership. This test calls
// the real function (via PGlite, full migration chain) directly, as both
// the non-owner (must be rejected) and the owner (must succeed), and
// confirms the post genuinely still exists after the rejected attempt.
it('socialu_delete_post rejects a non-owner and only the real owner can delete (SRS-307.5)', async () => {
const db=new PGlite();
await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;
CREATE SCHEMA auth;CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz);CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid,created_at timestamptz);`);
await db.exec(readFileSync(root+'/supabase/schema.sql','utf8'));
try {
for(const file of ['20261008000100_link_supabase_accounts.sql','20261008000200_feed_functions.sql','20261008000300_fix_deferred_post_trigger.sql','20261008000400_seed_post_photo_upload_policy.sql','20261012230000_srs_100_105_auth.sql','20261013200000_srs_109_113_profile.sql','20261015120100_delete_post.sql']) await db.exec(readFileSync(root+'/supabase/migrations/'+file,'utf8'));

const uid=(n:number)=>`00000000-0000-0000-0000-00000000000${n}`;
for (let n=1;n<=2;n++) {
  await db.query<any>('INSERT INTO auth.users VALUES($1,$2,now())',[uid(n),`s${n}@salemstate.edu`]);
  await db.query<any>('INSERT INTO socialu.students(full_name,username,university_email,auth_user_id,email_verified_at) VALUES($1,$2,$3,$4,now())',[`Student ${n}`,`student${n}`,`s${n}@salemstate.edu`,uid(n)]);
}

const post=(await db.query<any>("SELECT public.socialu_create_post($1,'Student A''s post',$2) AS p",[uid(1),'public'])).rows[0].p;
const postId=post.post_id;

// Student B (not the author) attempts to delete Student A's post.
await assert.rejects(
  db.query('SELECT public.socialu_delete_post($1,$2)',[uid(2),postId]),
  /Only the post author can delete this post/
);

// Confirm it genuinely still exists -- the rejection wasn't just an
// error message with the delete happening anyway.
const stillThere=(await db.query<any>('SELECT count(*)::int AS n FROM socialu.posts WHERE post_id=$1',[postId])).rows[0].n;
assert.equal(stillThere, 1);

// The real owner (Student A) can delete it.
await db.query('SELECT public.socialu_delete_post($1,$2)',[uid(1),postId]);
const goneNow=(await db.query<any>('SELECT count(*)::int AS n FROM socialu.posts WHERE post_id=$1',[postId])).rows[0].n;
assert.equal(goneNow, 0);

console.log('PASS: socialu_delete_post rejects a non-owner (post survives the rejected attempt) and succeeds for the real owner.');
} finally { await db.close(); }
}, 30000);
