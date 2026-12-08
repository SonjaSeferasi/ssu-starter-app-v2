import { describe, expect, it } from 'vitest';
import * as T from 'three';
import { countries } from '../lib/world-explorer/catalog';
import { authoredDifficulty, levelDefinitionFor } from '../lib/world-explorer/level-manifest';
import { sightAt, sketchStops, sights } from '../lib/world-explorer/sketch-stops';
import { mountSketchViews } from '../components/world-explorer/countries/sketch-landscapes';
import { disposeTree } from '../components/world-explorer/kit/common';

describe('Regional and polar sketch trails', () => {
  it('covers the catalogue and keeps every viewpoint on a safe ledge in normal and Expert', () => {
    const codes = countries.filter(c => c.continent === 'asia' || c.continent === 'oceania').map(c => c.code);
    codes.push('ANTARCTICA');
    expect(Object.keys(sights).sort()).toEqual(codes.sort());
    for (const code of codes) for (const difficulty of [authoredDifficulty(code), 4] as const) {
      const level = levelDefinitionFor(code, difficulty);
      const stops = sketchStops(level);
      expect(stops,code).toHaveLength(2);
      expect(stops[1].x,code).toBeGreaterThan(stops[0].x + 5);
      for (const stop of stops) {
        expect(sightAt(stops, stop.platformId, stop.x)).toEqual(stop);
        expect(sightAt(stops, null, stop.x)).toBeUndefined();
        expect(sightAt(stops, stop.platformId, stop.x + 3)).toBeUndefined();
        expect(level.platforms.find(p => p.id === stop.platformId)?.motion).toBeFalsy();
      }
    }
  });
  it('mounts both subjects in every country and keeps them behind the playable lane', () => {
    for (const code of Object.keys(sights)) {
      const level = levelDefinitionFor(code), scene = new T.Scene();
      const trail = mountSketchViews(scene,level);
      for (const stop of trail.stops) {
        const subject = scene.getObjectByName('sketch-' + stop.shape)!;
        const bounds = new T.Box3().setFromObject(subject);
        expect(bounds.max.z,code).toBeLessThan(-2.2);
        expect(bounds.max.y,code).toBeGreaterThan(stop.y + .1);
        expect(bounds.max.y-bounds.min.y,code).toBeLessThan(25);
      }
      trail.update(1.2,false);
      trail.update(2,true);
      disposeTree(scene);
    }
  });
});
