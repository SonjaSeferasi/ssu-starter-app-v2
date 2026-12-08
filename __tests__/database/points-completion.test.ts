import { randomUUID } from 'node:crypto';
import { createGroup, createSnipeDatabase, snipeCall, snipeUpload } from '../helpers/snipe-db';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createDormDatabase, testUid, befriend } from '../helpers/dormspace-db';
const migration = () => readFileSync('supabase/migrations/20261208000000_points_history_and_milestones.sql', 'utf8');
async function setup() {
  const db = await createDormDatabase(2);
  await db.exec(readFileSync('supabase/migrations/20261117030000_game_participation_streaks.sql', 'utf8'));
  await db.exec(migration());
  await db.exec("SET TIME ZONE 'UTC'; INSERT INTO socialu.participation_settings(student_id,time_zone) VALUES(1,'UTC'),(2,'UTC');");
  return db;
}
async function streak(db: Awaited<ReturnType<typeof setup>>, offset: number) {
  return (await db.query<{ id: number }>('INSERT INTO socialu.streak_instances(student_id,started_on) VALUES(1,CURRENT_DATE+$1::integer) RETURNING streak_id AS id',[offset])).rows[0].id;
}
async function play(db: Awaited<ReturnType<typeof setup>>, id: number, offset: number) {
  await db.query(`WITH event AS (
    INSERT INTO socialu.participation_events(event_id,student_id,activity_code,occurred_at)
    VALUES(gen_random_uuid(),1,'dormspace',(CURRENT_DATE+$2::integer)::timestamp AT TIME ZONE 'UTC') RETURNING event_id
  ) INSERT INTO socialu.participation_days(student_id,participation_date,state,streak_id,first_event_id)
    SELECT 1,CURRENT_DATE+$2::integer,'played',$1,event_id FROM event`,[id,offset]);
}
const history = async (db: Awaited<ReturnType<typeof setup>>, student=1, before: string | null=null, size=30) =>
  (await db.query<{ result: any }>('SELECT public.socialu_points_history($1,$2,$3) AS result',[testUid(student),before,size])).rows[0].result;

it('awards 50/100/250 at exactly 7/14/30 played days, stops at 30 and survives retry delivery', async () => {
  const db=await setup();
  try {
    const id=await streak(db,-30);
    for(let day=0;day<31;day++) await play(db,id,day-30);
    const awards=await db.query("SELECT milestone_days,points_change FROM socialu.point_transactions WHERE category='streak_milestone' ORDER BY milestone_days");
    expect(awards.rows).toEqual([{milestone_days:7,points_change:50},{milestone_days:14,points_change:100},{milestone_days:30,points_change:250}]);
    // Independent real requests retry the same account/day; the account lock and unique keys apply.
    await Promise.all(Array.from({length:10},()=>db.query('SELECT public.socialu_game_participation($1,$2,$3)',[testUid(1),'dormspace','UTC'])));
    expect((await history(db)).balance).toBe(710);
    const status=(await db.query<{r:any}>('SELECT public.socialu_game_participation($1) AS r',[testUid(1)])).rows[0].r;
    expect(status).toMatchObject({count:31,timeZone:'UTC',dayBoundary:'00:00',milestones:[{days:7,points:50,awarded:true},{days:14,points:100,awarded:true},{days:30,points:250,awarded:true}]});
    await db.exec(migration()); // rerunning cannot issue/backfill or duplicate awards
    expect((await history(db)).balance).toBe(710);
  } finally {await db.close();}
},30000);

it('permits the same milestone in a new streak and counts no forgiven days',async()=>{
 const db=await setup();try{
   const first=await streak(db,-40);for(let d=0;d<7;d++)await play(db,first,d-40);
   await db.query('UPDATE socialu.streak_instances SET reset_on=CURRENT_DATE-30 WHERE streak_id=$1',[first]);
   const second=await streak(db,-8);for(let d=0;d<6;d++)await play(db,second,d-8);
   await db.query("INSERT INTO socialu.participation_days(student_id,participation_date,state,streak_id) VALUES(1,CURRENT_DATE-2,'forgiven',$1)",[second]);
   expect((await db.query("SELECT * FROM socialu.point_transactions WHERE category='streak_milestone'")).rows).toHaveLength(1);
   await play(db,second,0);
   expect((await db.query("SELECT * FROM socialu.point_transactions WHERE category='streak_milestone'")).rows).toHaveLength(2);
 }finally{await db.close();}
},30000);

it('rolls back participation and daily credit when the milestone cannot be credited',async()=>{
 const db=await setup();try{
  const id=await streak(db,-6);for(let d=0;d<6;d++)await play(db,id,d-6);
  await db.exec("UPDATE socialu.reward_rules SET is_current=false WHERE category='streak_milestone' AND milestone_days=7");
  await expect(play(db,id,0)).rejects.toThrow(/Milestone reward configuration/);
  expect((await history(db)).balance).toBe(60);
  expect((await db.query("SELECT * FROM socialu.participation_days WHERE state='played'")).rows).toHaveLength(6);
 }finally{await db.close();}
},30000);

it('pages immutable running balances without leaks, omissions or duplicates over 100 reads',async()=>{
 const db=await setup();try{
  const id=await streak(db,-30);for(let d=0;d<31;d++)await play(db,id,d-30);
  const first=await history(db);expect(first.entries).toHaveLength(30);expect(first.nextCursor).not.toBeNull();
  const second=await history(db,1,first.nextCursor);expect(second.entries).toHaveLength(4);expect(second.nextCursor).toBeNull();
  const rows=[...first.entries,...second.entries];expect(new Set(rows.map(x=>x.id)).size).toBe(34);
  expect(rows[0].balance).toBe(710);expect(rows.at(-1).balance).toBe(10);
  expect(rows.every((x,i)=>i===0||BigInt(rows[i-1].id)>BigInt(x.id))).toBe(true);
  for(let i=0;i<100;i++)expect(await history(db,2,first.nextCursor)).toEqual({balance:0,entries:[],nextCursor:null});
  const serialized=JSON.stringify(first);expect(serialized).not.toMatch(/photoUrl|storage|salemstate|auth_id/);
  await expect(db.exec('UPDATE socialu.point_transactions SET points_change=999')).rejects.toThrow(/immutable/);
  await expect(history(db,1,null,51)).rejects.toThrow(/Invalid history/);
  await db.exec('SET ROLE authenticated');await expect(history(db)).rejects.toThrow(/permission denied/);
 }finally{await db.close();}
},30000);

it('retains removed Snipe history with no media and shows milestone-funded purchases as debits',async()=>{
 const db=await createSnipeDatabase(2);try{
  await befriend(db,1,2);const group=await createGroup(db,1,[2]);const key=randomUUID();
  const created=await snipeCall(db,1,'create',group,null,{submission_key:key,targets:['2'],...snipeUpload(1,key)});
  await snipeCall(db,2,'respond',group,created.snipe.id,{identity:true,sharing:true});
  await snipeCall(db,1,'remove',group,created.snipe.id);
  await db.exec(readFileSync('supabase/migrations/20261117030000_game_participation_streaks.sql','utf8'));
  await db.exec(migration());
  const removed=await history(db);expect(removed.entries[0]).toMatchObject({category:'snipe',change:25,balance:25,source:expect.stringContaining('photo unavailable')});
  expect(JSON.stringify(removed)).not.toContain('storage_path');expect(JSON.stringify(removed)).not.toContain('photo_url');
  await db.exec(readFileSync('supabase/migrations/20261020013144_dormspace_furnishings.sql','utf8'));
  await db.exec(readFileSync('supabase/migrations/20261104050639_dormspace_points_shop.sql','utf8'));
  await db.exec("SET TIME ZONE 'UTC'; INSERT INTO socialu.participation_settings(student_id,time_zone) VALUES(1,'UTC')");
  const id=await streak(db,-13);for(let d=0;d<14;d++)await play(db,id,d-13);
  const item=(await db.query<{id:string}>("SELECT item_id::text AS id FROM socialu.catalog_items WHERE preview_key='dorm-plant'")).rows[0].id;
  await db.query('SELECT public.socialu_dorm_shop($1,$2,$3::jsonb)',[testUid(1),'purchase',JSON.stringify({itemId:item,expectedPrice:150,actionKey:randomUUID()})]);
  const page=await history(db);expect(page.entries[0]).toMatchObject({category:'purchase',change:-150,balance:165});expect(page.balance).toBe(165);
 }finally{await db.close();}
},30000);
