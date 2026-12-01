import {describe,it,expect} from 'vitest';
import {readFileSync,existsSync} from 'node:fs';
import * as T from 'three';
import {criticalPlatforms} from '../lib/world-explorer/route-graph';
import {playSoutheastAsiaRoute} from '../lib/world-explorer/southeast-asia-playtest';
import {authoredDifficulty,hasExpertChallenge,levelDefinitionFor} from '../lib/world-explorer/level-manifest';
import {irregularBasin,contourBench,organicCave} from '../components/world-explorer/countries/asia-enhancement-kit';

const baseline=JSON.parse(readFileSync('documentation/world-explorer/review/asia/enhancement/baseline-levels.json','utf8'));
describe('Asia enhancement preservation and new art geometry',()=>{
 it('preserves the original platforms and adds a longer normal and distinct Expert crossing in every country',()=>{
  for(const [code,levels] of Object.entries(baseline) as [string,ReturnType<typeof levelDefinitionFor>[]][]){
   expect(hasExpertChallenge(code,authoredDifficulty(code)!),code).toBe(true);
   const normalEnd=levelDefinitionFor(code,authoredDifficulty(code)).platforms.at(-1)!.x;
   for(const difficulty of [1,2,3,4] as const){
    const base=levels[difficulty-1],current=levelDefinitionFor(code,difficulty);
    expect(current.platforms.slice(0,base.platforms.length),code).toEqual(base.platforms);
    expect(current.spawn).toEqual(base.spawn);
    expect(current.stars).toEqual(base.stars);
    expect(current.discovery).toEqual(base.discovery);
    const endpoint=(level:typeof current)=>level.platforms.find(p=>p.id===level.finish.platformId)!.x+level.finish.offset;
    expect(endpoint(current)-endpoint(base),code).toBeGreaterThan(75);
    if(difficulty===4)expect(current.platforms.at(-1)!.x-normalEnd,code).toBeGreaterThan(40);
    if(difficulty!==1&&difficulty!==4)continue;
    const tail=criticalPlatforms(current.routeGraph!).slice(criticalPlatforms(current.routeGraph!).indexOf(base.finish.platformId));
    expect(tail.length,code).toBeGreaterThan(difficulty===4?22:10);
    current.spawn={...base.finish,offset:1};
    const run=playSoutheastAsiaRoute(current,tail,{collect:true});
    expect(run.simulation.state.status,code+'/'+difficulty+' x='+run.simulation.state.x).toBe('completed');
    expect(run.simulation.state.hearts,code+'/'+difficulty).toBe(3);
   }
  }
 },60000);
 it('builds a closed irregular limestone rim around a water footprint rather than a rectangular pool',()=>{
  const root=new T.Group(),b=irregularBasin(root,{name:'test-basin',x:0,y:3,z:0,width:20,depth:10,seed:31,low:false});root.updateMatrixWorld(true);
  const ray=new T.Raycaster(new T.Vector3(0,10,0),new T.Vector3(0,-1,0));expect(ray.intersectObject(b.water).length).toBeGreaterThan(0);expect(ray.intersectObject(b.rim)).toHaveLength(0);
  expect(b.water.geometry.getAttribute('color').count).toBe(b.water.geometry.getAttribute('position').count);
  ray.set(new T.Vector3(10.5,10,5),new T.Vector3(0,-1,0));expect(ray.intersectObject(b.water)).toHaveLength(0);
  expect(b.rim.geometry.getAttribute('position').array.every(Number.isFinite)).toBe(true);expect(b.rim.userData.nonColliding).toBe(true);
 });
 it('keeps a paddy level while its retaining outline follows a curved contour',()=>{
  const root=new T.Group(),t=contourBench(root,{name:'rice',x:0,y:4,z:0,width:30,depth:6,seed:3,low:true,water:true});root.updateMatrixWorld(true);
  const box=new T.Box3().setFromObject(t.field);expect(box.max.y-box.min.y).toBeLessThan(.001);expect(box.max.z-box.min.z).toBeGreaterThan(7);
 });
 it('leaves the player lane clear and gives the limestone cave a real opening',()=>{
  const root=new T.Group(),cave=organicCave(root,12,71,'#9ba591',false);root.updateMatrixWorld(true);
  const box=new T.Box3().setFromObject(cave);expect(box.max.z).toBeLessThan(-2);
  const ray=new T.Raycaster(new T.Vector3(0,2,4),new T.Vector3(0,0,-1));expect(ray.intersectObject(cave)).toHaveLength(0);
  ray.set(new T.Vector3(6.2,2,4),new T.Vector3(0,0,-1));expect(ray.intersectObject(cave).length).toBeGreaterThan(0);
 });
});
