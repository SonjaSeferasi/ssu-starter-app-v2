// Screenshot 2 for #1596: proves RLS is on for the two tables Chat created, and that neither has a policy.
// Same two checks as the course slides' Step 3 and as scripts/verify-messages-rls.mjs (#1384), run against
// the PGlite database the attack tests use, so the output can be reproduced on any laptop. Run the identical
// queries in the Supabase SQL Editor once the migration has been applied to the hosted project.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const root = process.cwd();
const migrations = root + '/supabase/migrations/';
const db = new PGlite();

await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, email_confirmed_at timestamptz);
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
    $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  GRANT USAGE ON SCHEMA auth TO anon, authenticated;`);
await db.exec(readFileSync(root + '/supabase/schema.sql', 'utf8'));
for (const file of [
  '20261008000100_link_supabase_accounts.sql',
  '20261103120000_chat_send_photo.sql',
  '20261104120000_chat_delete_photo.sql',
  '20261208140000_rls_chat_created_tables.sql',
]) await db.exec(readFileSync(migrations + file, 'utf8'));

const pad = (value, width) => String(value).padEnd(width);

console.log('-- 1. Is row level security switched on for the tables I created?');
console.log('SELECT n.nspname AS schema, c.relname AS table, c.relrowsecurity AS rls_enabled,');
console.log('       c.relforcerowsecurity AS rls_forced');
console.log('  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace');
console.log(" WHERE n.nspname = 'socialu'");
console.log("   AND c.relname IN ('chat_photo_displays', 'deleted_messages');");
console.log('');
const { rows: tables } = await db.query(
  `SELECT n.nspname AS schema, c.relname AS "table", c.relrowsecurity AS rls_enabled,
          c.relforcerowsecurity AS rls_forced
     FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'socialu'
      AND c.relname IN ('chat_photo_displays', 'deleted_messages')
    ORDER BY c.relname`);
console.log(' schema   | table                | rls_enabled | rls_forced');
console.log('----------+----------------------+-------------+-----------');
for (const r of tables) {
  console.log(` ${pad(r.schema, 8)} | ${pad(r.table, 20)} | ${pad(r.rls_enabled, 11)} | ${r.rls_forced}`);
}
console.log(`(${tables.length} rows)`);
console.log('');

console.log('-- 2. Which policies exist on them?');
console.log('SELECT policyname, cmd, roles FROM pg_policies');
console.log("  WHERE schemaname = 'socialu'");
console.log("    AND tablename IN ('chat_photo_displays', 'deleted_messages');");
console.log('');
const { rows: policies } = await db.query(
  `SELECT policyname, cmd, roles::text AS roles FROM pg_policies
    WHERE schemaname = 'socialu'
      AND tablename IN ('chat_photo_displays', 'deleted_messages')
    ORDER BY tablename, cmd`);
console.log(' policyname | cmd | roles');
console.log('------------+-----+-------');
for (const r of policies) console.log(` ${pad(r.policyname, 10)} | ${pad(r.cmd, 3)} | ${r.roles}`);
console.log(`(${policies.length} rows)`);
console.log('');
console.log('rls_enabled is true for both tables, rls_forced is false, and there are no policies at all.');
console.log('No policy means no row reaches anon or authenticated. rls_forced = false means the schema');
console.log("owner keeps its exemption, so Chat's SECURITY DEFINER functions are unaffected.");

await db.close();
