import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {environment} from '../components/world-explorer/countries/antarctica';
import {cardStatus} from '../lib/world-explorer/design-manifest';
import {validateLevelDesign} from '../lib/world-explorer/level-validator';
import {countries} from '../lib/world-explorer/catalog';
import {hasExpertChallenge,levelDefinitionFor,levelAvailability} from '../lib/world-explorer/level-manifest';
import {criticalPlatforms,optionalPath} from '../lib/world-explorer/route-graph';
import {playRoute} from '../lib/world-explorer/level-analysis';
import {sketchStops} from '../lib/world-explorer/sketch-stops';
import {discoveryIdFor} from '../lib/world-explorer-progress';

describe('Polar Research Trail',()=>{
  it('keeps its expedition identity and offers a distinct Expert crossing',()=>{
    expect(countries.some(c=>c.code==='ANTARCTICA')).toBe(false);
    expect(levelAvailability('ANTARCTICA')).toMatchObject({levelId:'antarctica-expedition',stage:'prototype'});
    expect(cardStatus('ANTARCTICA',new Set())).toBe('playable');
    expect(cardStatus('ANTARCTICA',new Set(['ANTARCTICA']))).toBe('completed');
    expect(hasExpertChallenge('ANTARCTICA',1)).toBe(true);
    const normal=levelDefinitionFor('ANTARCTICA',1),expert=levelDefinitionFor('ANTARCTICA',4);
    expect(normal.discovery.factId).toBe(discoveryIdFor('ANTARCTICA'));
    expect(expert.platforms.length).toBeGreaterThan(normal.platforms.length+5);
    expect(expert.platforms.some(p=>p.collapse)).toBe(true);
  });
  it.each([false,true])('mounts the coastal station and landing camp in low quality %s', low=>{
    const level=levelDefinitionFor('ANTARCTICA'),scene=new T.Scene();
    const last=level.platforms.find(p=>p.id===level.finish.platformId)!;
    const coast=environment.mount({scene,level,finish:last.x+level.finish.offset,low,reducedMotion:true});
    expect(coast.root.getObjectByName('polar-field-station')).toBeDefined();
    expect(coast.root.getObjectByName('survey-sledge-and-field-cases')).toBeDefined();
    coast.dispose();
    expect(scene.children).not.toContain(coast.root);
  });
  it.each([1,4] as const)('reaches the station and both lookouts at difficulty %i',difficulty=>{
    const level=levelDefinitionFor('ANTARCTICA',difficulty);
    expect(validateLevelDesign(level,{physics:false}).checks.filter(c=>!c.ok)).toEqual([]);
    const graph=level.routeGraph!;
    const visited=new Set<string>();
    for(const path of [criticalPlatforms(graph),optionalPath(graph)]){
      const run=playRoute(level,path,{collectCoins:true,collectStars:true});
      expect(run.simulation.state.status).toBe('completed');
      expect(run.simulation.state.hearts).toBe(3);
      for(const id of run.visited)visited.add(id);
    }
    for(const stop of sketchStops(level))expect(visited.has(stop.platformId),stop.name).toBe(true);
  });
});
