import {readFileSync} from 'node:fs';
import {it, expect} from 'vitest';
import {createDormDatabase, testUid} from '../helpers/dormspace-db';

it('commits a prepared PNG with signed-user claims and restores it on a fresh database request', async () => {
  const db = await createDormDatabase(2);
  try {
    // Model PostgREST's trusted request context in PostgreSQL. The app never sets it.
    await db.exec(`CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$
      SELECT nullif(current_setting('request.jwt.claims',true),'')::jsonb
    $$;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT (auth.jwt()->>'sub')::uuid
    $$;`);
    for (const path of [
      'supabase/migrations/20261029100000_login_history.sql',
      'supabase/migrations/20261103111000_selected_session_logout.sql',
      'supabase/migrations/20261117060000_avatar_photo_faces.sql',
      'supabase/rls-avatar-photo-faces.sql',
      'supabase/migrations/20261203010000_avatar_photo_transparency.sql',
    ]) await db.exec(readFileSync(path, 'utf8'));
    await db.query('SELECT public.socialu_game_room($1,$2)', ['read', testUid(1)]);
    const crop = JSON.stringify({x:0,y:0,width:1,height:1});
    const oldKey = `avatar-face/${testUid(1)}/11111111-1111-4111-8111-111111111111.png`;
    const legacy = async () => (await db.query('SELECT public.socialu_avatar_photo($1) AS photo',[testUid(1)])).rows;
    const previouslySaved = await db.query('SELECT public.socialu_avatar_photo($1,$2,500,$3) AS photo',[testUid(1),oldKey,crop]);
    const sql = readFileSync('supabase/rls-avatar-photo-faces-signed-session.sql','utf8');
    await db.exec(sql);
    await db.exec(sql);
    expect(await legacy()).toEqual(previouslySaved.rows);

    const session = '11111111-1111-4111-8111-222222222222';
    const claims = JSON.stringify({sub:testUid(1),role:'authenticated',session_id:session,iat:Math.floor(Date.now()/1000)});
    const asStudent = async (ticket: string | null = null) => {
      await db.exec('BEGIN');
      try {
        await db.query("SELECT set_config('request.jwt.claims',$1,true)",[claims]);
        await db.exec('SET LOCAL ROLE authenticated');
        const result = await db.query<{photo:{id:string;key:string}|null}>(
          'SELECT public.socialu_avatar_photo_session($1) AS photo',[ticket]);
        await db.exec('COMMIT');
        return result.rows[0].photo;
      } catch(error) {
        await db.exec('ROLLBACK');
        throw error;
      }
    };
    expect(await asStudent()).toEqual((previouslySaved.rows[0] as {photo: unknown}).photo);

    const newKey = oldKey.replace('11111111','22222222');
    await db.exec('SET ROLE service_role');
    const staged = await db.query<{ticket:string}>(
      'SELECT public.socialu_stage_avatar_photo($1,$2,500,$3) AS ticket',[testUid(1),newKey,crop]);
    await db.exec('RESET ROLE');
    const ticket = staged.rows[0].ticket;
    const saved = await asStudent(ticket);
    expect(saved?.key).toBe(newKey);
    expect(await asStudent()).toEqual(saved);
    const state = await db.query(
      `SELECT (SELECT count(*) FROM socialu.avatar_photo_pending_saves) AS pending,
              (SELECT mime_type FROM socialu.media_assets WHERE storage_key=$1) AS mime,
              has_function_privilege('anon','public.socialu_avatar_photo_session(uuid)','EXECUTE') AS public_execute,
              has_function_privilege('authenticated','public.socialu_stage_avatar_photo(uuid,text,bigint,jsonb)','EXECUTE') AS user_staging`,[newKey]);
    expect(state.rows).toEqual([{pending:0,mime:'image/png',public_execute:false,user_staging:false}]);
  } finally {
    await db.close();
  }
},60_000);
