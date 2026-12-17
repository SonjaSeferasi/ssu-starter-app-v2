import {readFileSync} from 'node:fs';
import {it,expect} from 'vitest';
import {createDormDatabase,testUid} from '../helpers/dormspace-db';

it('preserves saved photos and legacy calls while enforcing Auth ownership on the public table',async()=>{
 const db=await createDormDatabase(2);
 try {
  await db.exec(`CREATE FUNCTION auth.uid() RETURNS UUID LANGUAGE sql STABLE AS $$ SELECT
   COALESCE(NULLIF(current_setting('request.jwt.claim.sub',true),''),
    NULLIF(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid $$;
   GRANT USAGE ON SCHEMA auth TO anon,authenticated; GRANT EXECUTE ON FUNCTION auth.uid() TO PUBLIC;`);
  for(const path of ['supabase/migrations/20261117060000_avatar_photo_faces.sql','supabase/rls-avatar-photo-faces.sql','supabase/migrations/20261203010000_avatar_photo_transparency.sql'])await db.exec(readFileSync(path,'utf8'));
  const call=async(student:number,key:string|null=null)=>(await db.query<{result:any}>(
   'SELECT public.socialu_avatar_photo($1,$2,$3,$4) result',[testUid(student),key,key?500:null,JSON.stringify({x:0,y:0,width:1,height:1})])).rows[0].result;
  for(const student of [1,2])await db.query('SELECT public.socialu_game_room($1,$2)',['read',testUid(student)]);
  const key=`avatar-face/${testUid(1)}/11111111-1111-4111-8111-111111111111.png`;
  const before=await call(1,key);
  const migration=readFileSync('supabase/rls-avatar-photo-faces-public-review.sql','utf8');
  await db.exec(migration);await db.exec(migration);
  expect(await call(1)).toEqual(before);expect(await call(2)).toBe(null);
  expect((await db.query('SELECT face_id FROM socialu.avatar_photo_faces')).rows).toHaveLength(1);
  expect((await db.query(`SELECT reloptions FROM pg_class WHERE oid='socialu.avatar_photo_faces'::regclass`)).rows[0]).toEqual({reloptions:['security_invoker=true']});
  const saved=await call(1,key.replace('11111111','22222222'));expect(saved.id).not.toBe(before.id);
  expect((await db.query(`SELECT current_setting('request.jwt.claim.sub',true) subject`)).rows[0]).toEqual({subject:''});
  const selectedFaces=async(student:number|null)=>{
   await db.exec('RESET ROLE');
   await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)",[student?testUid(student):'']);
   await db.exec('SET ROLE socialu_avatar_face_access');
   return (await db.query('SELECT face_id FROM public.avatar_photo_faces')).rows;
  };
  expect(await selectedFaces(1)).toEqual([{face_id:Number(saved.id)}]);
  expect(await selectedFaces(2)).toEqual([]);
  expect(await selectedFaces(null)).toEqual([]);
  await db.exec('RESET ROLE');
  const publicGrants=await db.query(`SELECT role,has_any_column_privilege(role,'public.avatar_photo_faces','SELECT,INSERT,UPDATE') AS column_grant,
    has_table_privilege(role,'public.avatar_photo_faces','DELETE') AS delete_grant
    FROM (VALUES ('anon'::name),('authenticated'::name),('service_role'::name)) roles(role)`);
  expect(publicGrants.rows).toEqual(['anon','authenticated','service_role'].map(role=>({role,column_grant:false,delete_grant:false})));
  await db.exec('RESET ROLE');expect(await call(1)).toEqual(saved);
 }finally{await db.close();}
},60000);
