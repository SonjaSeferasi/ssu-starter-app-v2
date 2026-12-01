import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { loadCountryEnvironment } from '../components/world-explorer/countries/registry';
import { asiaRegions } from '../lib/world-explorer/asia-regions';
import { countriesForContinent } from '../lib/world-explorer/catalog';
import { guideDestination } from '../lib/world-explorer/guide-destination';
import { isAuthoredLevel, levelDefinitionFor } from '../lib/world-explorer/level-manifest';

describe('Country level settings', () => {
  it.each([['europe', 43], ['africa', 54], ['asia', 47], ['north-america', 23], ['south-america', 12]] as const)(
    'gives all %s countries a distinct place and landscape cues',
    (continent, count) => {
      const countries = countriesForContinent(continent);
      expect(countries).toHaveLength(count);
      const environments = new Set<string>();
      const places = countries.map(({ code }) => {
        expect(isAuthoredLevel(code), code).toBe(true);
        environments.add(levelDefinitionFor(code).environmentId);
        const setting = guideDestination(code);
        expect(setting?.place, code).toBeTruthy();
        if (continent === 'asia') expect(setting?.fromLevel, code).toBe(true);
        expect(setting?.landscape[0], code).toBeTruthy();
        expect(setting?.sourceUrl, code).toMatch(/^https:\/\//);
        return setting?.place;
      });
      expect(new Set(places).size).toBe(count);
      expect(environments.size).toBe(count);
    },
  );

  it.each([
    ...asiaRegions.flatMap(region => region.codes.map(code => [code, code.toLowerCase() + '-arrival'])),
    ...(['north-america','south-america'] as const).flatMap(id => countriesForContinent(id).map(({code}) => [code, code.toLowerCase() + '-arrival'])),
    ['EST', 'tallinn-limestone-entry'],
    ['FIN', 'suomenlinna-opening-bastion'],
    ['MAR', 'chefchaouen-blue-lane'],
    ['SEN', 'lac-rose-opening-harvest'],
  ])('places %s opening scenery close to the start and behind the route', async (code, feature) => {
    const level = levelDefinitionFor(code);
    const environment = await loadCountryEnvironment(level.environmentId);
    const scene = new THREE.Scene();
    const finish = level.platforms.find(platform => platform.id === level.finish.platformId)!;
    const spawn = level.platforms.find(platform => platform.id === level.spawn.platformId)!;
    const mounted = environment!.mount({
      scene, level, finish: finish.x + level.finish.offset, low: true, reducedMotion: true,
    });
    try {
      const landmark = mounted.root.getObjectByName(feature);
      expect(landmark).toBeDefined();
      const bounds = new THREE.Box3().setFromObject(landmark!);
      expect(bounds.isEmpty()).toBe(false);
      expect(Math.abs(bounds.getCenter(new THREE.Vector3()).x - (spawn.x + level.spawn.offset))).toBeLessThan(10);
      expect(bounds.max.z).toBeLessThan(-2);
      if (feature.endsWith('-arrival')) {
        let meshes = 0, triangles = 0;
        landmark!.traverse(object => {
          if (!(object instanceof THREE.Mesh)) return;
          meshes++;
          triangles += (object.geometry.index?.count ?? object.geometry.getAttribute('position').count) / 3;
        });
        expect(meshes).toBeGreaterThan(0);
        expect(meshes).toBeLessThanOrEqual(2);
        expect(triangles).toBeGreaterThan(0);
        expect(triangles).toBeLessThan(10000);
      }
    } finally {
      mounted.dispose();
    }
  });
});
