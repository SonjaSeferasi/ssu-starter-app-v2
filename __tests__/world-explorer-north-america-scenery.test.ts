import {describe,it,expect} from 'vitest';
import * as T from 'three';
import {addNorthAmericaScenery,northAmericaScenery} from '../components/world-explorer/countries/north-america-scenery';
import {disposeTree} from '../components/world-explorer/kit/common';
import {northAmericaPlaces} from '../lib/world-explorer/north-america';
import {remainingNorthAmericaPlaces} from '../lib/world-explorer/north-america-remaining';

describe('North America landscape additions',()=>{
 it('covers every authored destination',()=>{
  expect(Object.keys(northAmericaScenery).sort()).toEqual(Object.keys({...northAmericaPlaces,...remainingNorthAmericaPlaces}).sort());
 });
 for(const code of Object.keys(northAmericaScenery) as (keyof typeof northAmericaScenery)[])it(code+' stays behind gameplay, scales quality and disposes',()=>{
  const counts:number[]=[];
  for(const low of [true,false]){
   const scene=new T.Scene(),root=addNorthAmericaScenery(scene,code,140,low);
   root.updateMatrixWorld(true);
   const bounds=new T.Box3().setFromObject(root);
   expect(bounds.max.z).toBeLessThan(-8);
   let meshes=0,vertices=0,disposals=0;
   root.traverse(o=>{if(o instanceof T.Mesh){meshes++;vertices+=o.geometry.attributes.position.count;o.geometry.addEventListener('dispose',()=>disposals++);expect(Array.from(o.geometry.attributes.position.array).every(Number.isFinite)).toBe(true);}});
   expect(meshes).toBe(1);counts.push(vertices);
   disposeTree(root);expect(scene.children).toHaveLength(0);expect(disposals).toBe(meshes);
  }
  expect(counts[0]).toBeLessThan(counts[1]);
 });
});
