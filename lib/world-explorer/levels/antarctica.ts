import { composeLevel, type Beat } from './compose';

export const polarEnvironmentId = 'antarctic-research-coast';
const coast: Beat[] = [
  { kind: 'run', width: 11, terrain: 'ice-shelf', style: 'snow-bank' },
  { kind: 'water', count: 3, terrain: 'ice-shelf', style: 'pack-ice' },
  { kind: 'mover', span: 3, terrain: 'ice-shelf', landingTerrain: 'ice-shelf', style: 'drifting-floe', water: true },
  { kind: 'run', width: 10, terrain: 'rock', style: 'coastal-outcrop', hard: true },
  { kind: 'ice', count: 2, style: 'blue-ice', landingTerrain: 'ice-shelf' },
  { kind: 'stairs', width: 8, rise: .8, terrain: 'ice-shelf', style: 'snow-steps' },
];
const ridge: Beat[] = [
  { kind: 'wind', count: 2, terrain: 'ice-shelf', landingTerrain: 'rock', style: 'wind-scoured-ridge' },
  { kind: 'run', width: 11, terrain: 'ice-shelf', hard: true },
  { kind: 'drop', width: 9, fall: .9, terrain: 'rock', style: 'station-approach' },
];
const expertTraverse: Beat[] = [
  { kind: 'collapse', count: 3, terrain: 'ice-shelf', landingTerrain: 'rock', style: 'fractured-floe', water: true },
  { kind: 'ice', count: 3, style: 'glacier-traverse', landingTerrain: 'ice-shelf' },
  { kind: 'mover', span: 3.3, terrain: 'ice-shelf', landingTerrain: 'rock', style: 'drifting-floe', water: true },
];

function expedition(expert: boolean) {
  const level = composeLevel({
    code: 'ANTARCTICA', iso2: 'ANTARCTICA', title: 'Polar Research Trail', environmentId: polarEnvironmentId,
    tier: expert ? 4 : 2, seed: 194, archetype: 'polar-coastal-traverse', signatureMechanic: 'ice',
    start: { width: 12, terrain: 'rock', style: 'landing-camp' },
    beats: [...coast, ...(expert ? expertTraverse : []), ...ridge],
    finish: { width: 14, terrain: 'rock', style: 'research-station' },
    bonusAfter: 2, bonusTerrain: 'ice-shelf', verticality: 'medium',
    environment: { biome: 'alpine', locationReference: 'Antarctic research coast', terrainMaterial: 'blue-ice',
      vegetationPack: 'none', architecturePack: 'polar-field-station', landmarkAssets: ['penguin-rookery','weather-mast'],
      lightingPreset: 'polar-daylight', skyPreset: 'austral-summer' },
  });
  level.id = 'antarctica-expedition';
  level.discovery.factId = 'antarctic-science';
  return level;
}
export const antarcticExpedition = expedition(false);
export const antarcticExpertExpedition = expedition(true);
