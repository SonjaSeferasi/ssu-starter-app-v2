import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDormDatabase } from '../helpers/dormspace-db';

const backendRole = 'socialu_avatar_face_access';
const beforeFix = process.env.AVATAR_RLS_BASELINE === '1';

describe(`avatar_photo_faces database permissions (${beforeFix ? 'before fix' : 'with fix'})`, () => {
  let db: Awaited<ReturnType<typeof createDormDatabase>>;

  beforeAll(async () => {
    db = await createDormDatabase(0);
    await db.exec(readFileSync('supabase/migrations/20261117060000_avatar_photo_faces.sql', 'utf8'));
    if (!beforeFix) await db.exec(readFileSync('supabase/rls-avatar-photo-faces.sql', 'utf8'));
  }, 30_000);

  afterAll(async () => {
    await db?.close();
  });

  it('keeps student_id as the required link to the owning student', async () => {
    const { rows } = await db.query(`
      SELECT attribute.attnotnull AS required,
             format_type(attribute.atttypid, attribute.atttypmod) AS type,
             EXISTS (
               SELECT 1 FROM pg_constraint AS constraint_info
               JOIN pg_attribute AS student ON student.attrelid = constraint_info.confrelid
               WHERE constraint_info.conrelid = attribute.attrelid
                 AND constraint_info.contype = 'f'
                 AND constraint_info.confrelid = 'socialu.students'::regclass
                 AND constraint_info.conkey = ARRAY[attribute.attnum]
                 AND constraint_info.confkey = ARRAY[student.attnum]
                 AND student.attname = 'student_id'
             ) AS student_fk
      FROM pg_attribute AS attribute
      WHERE attribute.attrelid = 'socialu.avatar_photo_faces'::regclass
        AND attribute.attname = 'student_id'
    `);
    expect(rows).toEqual([{ required: true, type: 'bigint', student_fk: true }]);
  });

  it('enables RLS and gives the restricted backend role just SELECT and INSERT policies', async () => {
    const { rows: table } = await db.query(`
      SELECT relrowsecurity AS enabled FROM pg_class WHERE oid = 'socialu.avatar_photo_faces'::regclass
    `);
    expect.soft(table[0], 'Row-level security should be enabled on avatar_photo_faces').toEqual({ enabled: true });

    const { rows: policies } = await db.query<{
      cmd: string;
      roles: string[];
      qual: string | null;
      with_check: string | null;
    }>(`
      SELECT cmd, roles, qual, with_check FROM pg_policies
      WHERE schemaname = 'socialu' AND tablename = 'avatar_photo_faces' ORDER BY cmd
    `);
    expect(policies, 'The table should have the owner-scoped SELECT and INSERT policies').toEqual([
      { cmd: 'INSERT', roles: [backendRole], qual: null, with_check: expect.stringContaining('socialu.avatar_face_student') },
      { cmd: 'SELECT', roles: [backendRole], qual: expect.stringContaining('socialu.avatar_face_student'), with_check: null },
    ]);
    expect(policies[0].with_check).toContain('media.owner_id');
    expect(policies[1].qual).toContain('avatar.photo_face_id');
  });

  it('keeps direct table access and the private functions outside browser role grants', async () => {
    const { rows } = await db.query(`
      SELECT rolname,
             has_table_privilege(oid, 'socialu.avatar_photo_faces', 'SELECT, INSERT, UPDATE, DELETE') AS table_grant,
             has_any_column_privilege(oid, 'socialu.avatar_photo_faces', 'SELECT, INSERT, UPDATE') AS column_grant,
             coalesce(has_function_privilege(oid, to_regprocedure('socialu.read_selected_avatar_face(bigint)'), 'EXECUTE'), false) AS read_helper,
             coalesce(has_function_privilege(oid, to_regprocedure('socialu.insert_owned_avatar_face(bigint, bigint, jsonb)'), 'EXECUTE'), false) AS insert_helper,
             has_function_privilege(oid, 'public.socialu_avatar_photo(uuid, text, bigint, jsonb)', 'EXECUTE') AS photo_rpc
      FROM pg_roles WHERE rolname IN ('anon', 'authenticated') ORDER BY rolname
    `);
    const grants = { table_grant: false, column_grant: false, read_helper: false, insert_helper: false, photo_rpc: false };
    expect(rows).toEqual([{ rolname: 'anon', ...grants }, { rolname: 'authenticated', ...grants }]);
  });

  it('runs the private helpers under a role that is subject to RLS', async () => {
    const { rows } = await db.query(`
      SELECT rolcanlogin AS login, rolbypassrls AS bypass, rolsuper AS superuser,
             role.oid = face.relowner AS table_owner,
             role.oid = reader.proowner AND role.oid = writer.proowner AS helper_owner,
             reader.prosecdef AND writer.prosecdef AS helpers_use_owner,
             has_table_privilege(role.oid, face.oid, 'UPDATE, DELETE') AS update_or_delete
      FROM pg_roles AS role
      JOIN pg_class AS face ON face.oid = 'socialu.avatar_photo_faces'::regclass
      LEFT JOIN pg_proc AS reader ON reader.oid = to_regprocedure('socialu.read_selected_avatar_face(bigint)')
      LEFT JOIN pg_proc AS writer ON writer.oid = to_regprocedure('socialu.insert_owned_avatar_face(bigint, bigint, jsonb)')
      WHERE rolname = $1
    `, [backendRole]);
    expect(rows, 'The face helpers should have a dedicated owner role that is subject to RLS').toEqual([{
      login: false, bypass: false, superuser: false, table_owner: false,
      helper_owner: true, helpers_use_owner: true, update_or_delete: false,
    }]);
  });
});

// Optional smoke test. Use a synthetic local student with a saved avatar photo.
// A partial configuration fails so a missing credential cannot silently skip it.
const smoke = {
  supabase: process.env.AVATAR_RLS_LOCAL_SUPABASE_URL,
  app: process.env.AVATAR_RLS_LOCAL_APP_URL,
  anonKey: process.env.AVATAR_RLS_ANON_KEY,
  email: process.env.AVATAR_RLS_FIXTURE_EMAIL,
  password: process.env.AVATAR_RLS_FIXTURE_PASSWORD,
  faceId: process.env.AVATAR_RLS_FIXTURE_FACE_ID,
};

function localOrigin(value: string): string {
  const url = new URL(value);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
      || !['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('Use a local test origin for the Game Room smoke test.');
  }
  return url.origin;
}

function validatePublicKey(key: string): void {
  if (key.startsWith('sb_publishable_')) return;
  let role: unknown;
  try {
    role = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString('utf8')).role;
  } catch {
    throw new Error('Set AVATAR_RLS_ANON_KEY to a public Supabase key.');
  }
  if (role !== 'anon') throw new Error('Set AVATAR_RLS_ANON_KEY to a public Supabase key.');
}

it.skipIf(!Object.values(smoke).some(Boolean))('restores the fixture student’s own saved face using public-key sign-in', async () => {
  const { supabase, app, anonKey, email, password, faceId } = smoke;
  if (!supabase || !app || !anonKey || !email || !password || !faceId) {
    throw new Error('Set all AVATAR_RLS_* variables for the local owner smoke test.');
  }
  const supabaseOrigin = localOrigin(supabase);
  const appOrigin = localOrigin(app);
  validatePublicKey(anonKey);

  const client = createClient(supabaseOrigin, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, init) => fetch(input, { ...init, redirect: 'error' }) },
  });
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error || !data.session) throw new Error('Could not sign in the synthetic avatar fixture.');

  const response = await fetch(`${appOrigin}/api/game-room`, {
    headers: { Authorization: `Bearer ${data.session.access_token}` },
    redirect: 'error',
  });
  expect(response.status).toBe(200);
  const { appearance } = await response.json();
  expect(appearance?.photoFaceId).toBe(faceId);
  expect(typeof appearance?.photoFaceUrl).toBe('string');
}, 20_000);
