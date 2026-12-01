import type { Difficulty, LevelDefinition, PlatformDefinition, TerrainKind } from './game-types';
import { platformSurfaceY } from './platform-surface';
import { routeGraphFor } from './route-graph';

type Passage = {
  name: string;
  terrain: TerrainKind;
  deck: TerrainKind;
  heights: number[];
  widths: number[];
};

const passages = {
  canopy: ['BRN', 'BTN', 'LBN', 'YEM', 'KGZ'],
  water: ['MDV', 'VNM', 'THA', 'TLS', 'IRQ', 'OMN', 'LAO', 'LKA', 'BGD'],
  ridge: ['CHN', 'PRK', 'MYS', 'IDN', 'KAZ', 'TKM', 'TJK', 'AFG', 'ARM', 'AZE', 'ISR', 'JOR', 'SAU', 'TUR', 'NPL', 'PAK', 'JPN'],
  waterfront: ['SGP', 'ARE', 'KWT', 'QAT', 'BHR', 'KOR'],
};

const trails: Record<keyof typeof passages | 'terrace', Passage> = {
  canopy: { name: 'Canopy traverse', terrain: 'ground', deck: 'canopy', heights: [0, .32, .63, .28, .12], widths: [7, 5, 6, 9, 5] },
  water: { name: 'Water crossing', terrain: 'rock', deck: 'water-raft', heights: [0, -.22, -.35, .12, .34, 0], widths: [8, 5, 5, 8, 6, 7] },
  ridge: { name: 'Ridge traverse', terrain: 'cliff', deck: 'bridge', heights: [0, .37, .72, 1.04, .64, .24], widths: [6, 7, 5, 8, 6, 5] },
  waterfront: { name: 'Harbour crossing', terrain: 'rooftop', deck: 'bridge', heights: [0, .43, .43, .85, .42, 0], widths: [9, 5, 6, 8, 5, 6] },
  terrace: { name: 'Terrace trail', terrain: 'terrace', deck: 'bridge', heights: [0, .28, .56, .56, .28, 0], widths: [7, 6, 8, 5, 7, 6] },
};

// Extend the cloned authored route at its existing finish. Bonus paths still
// rejoin it, and a checkpoint marks the transition into the final crossing.
export function extendAsianExpedition(level: LevelDefinition, difficulty: Difficulty) {
  const code = level.legacyCode;
  const passage = (Object.keys(passages) as (keyof typeof passages)[]).find(key => passages[key].includes(code));
  const trail = trails[passage ?? 'terrace'];
  const seed = Array.from(code).reduce((value, letter) => value * 3 + letter.charCodeAt(0), 0);
  const expert = difficulty === 4;
  const count = (expert ? 23 : 11) + seed % 3;
  const normalTier = level.difficultyTier ?? 2;
  const rank = expert ? Math.max(4, normalTier) : normalTier;
  if (expert) level.difficultyTier = normalTier === 5 ? 5 : 4;

  // Carry the local surface and deck artwork into the second leg. A lookout
  // in the volcanic course should still stand on lava rock, for example.
  const surfaces = level.platforms.filter(p => !p.motion && p.terrain &&
    ['ground', 'cliff', 'cave', 'rock', 'sand', 'dune', 'lava', 'rooftop', 'terrace', 'salt-flat'].includes(p.terrain));
  const decks = level.platforms.filter(p => p.motion && (p.terrain || p.style));
  const jumpRange = 2 * level.physics.runSpeed * level.physics.jumpSpeed / level.physics.gravity;
  const gapByRank = [0, .37, .47, .565, .651, .751];
  const graph = routeGraphFor(level);
  const originalGoal = level.platforms.find(platform => platform.id === level.finish.platformId)!;
  const trailhead = originalGoal.x + originalGoal.width;
  const baseHeight = platformSurfaceY(originalGoal, trailhead);
  let previous = originalGoal;
  let node = graph.nodes.find(candidate => candidate.type === 'FINISH')!;
  node.type = 'CHECKPOINT';
  level.checkpoints.push({ id: 'expedition-trailhead', ...level.finish });

  for (let i = 0; i < count; i++) {
    const id = 'expedition-' + (i + 1);
    const finish = i === count - 1;
    const lookout = expert ? i === 7 || i === 15 : i === Math.floor(count / 2);
    const rest = lookout || finish;
    const moving = !rest && i > 0 && (i + seed) % (expert ? 4 : 6) === 0;
    const y = baseHeight + trail.heights[(seed + i) % trail.heights.length] * .5;
    const climbing = y > previous.y - .05 || moving || !!previous.motion;
    // Paektu and Kinabalu already have master-tier jumps before this crossing.
    // Space their precision jumps out with shorter approaches between them.
    const mountainApproach = (code === 'PRK' || code === 'MYS') && i !== 4;
    const gapFraction = mountainApproach ? .56 : rank === 5 && climbing ? .62 : gapByRank[rank];
    const width = rest ? 9 : trail.widths[(seed + i) % trail.widths.length] * (expert ? .74 : 1);
    const samples = moving ? decks : surfaces;
    const local = samples[(seed + i) % (samples.length || 1)];
    const platform: PlatformDefinition = {
      id, x: previous.x + previous.width + jumpRange * gapFraction, y, width,
      depth: originalGoal.depth, thickness: moving ? .36 : originalGoal.thickness,
      type: moving ? 'wooden-moving' : 'stone', motion: moving ? 'vertical' : null,
      amplitude: moving ? (expert ? .32 : .14) : 0, phase: i * .71, period: expert ? 3.5 : 5.5,
      route: 'main', terrain: local?.terrain ?? (moving ? trail.deck : trail.terrain),
      ...(local?.style ? { style: local.style } : {}),
    };
    if (expert && !rest && !moving && i % 5 === 2) platform.collapse = { delay: 1.25, respawn: 3.5 };

    const next = { id, platformId: id, type: finish ? 'FINISH' : lookout ? 'CHECKPOINT' : moving ? 'MOVING_PLATFORM' : 'JUMP_PLATFORM' } as const;
    graph.nodes.push(next);
    graph.edges.push({ from: node.id, to: id, action: moving ? 'RIDE_PLATFORM' : 'JUMP', mandatory: true });
    level.platforms.push(platform);
    level.mainRoute?.push(id);
    if (lookout) level.checkpoints.push({ id: 'expedition-lookout-' + i, platformId: id, offset: width * .45 });
    if (i % 2 === 0) level.coins.push({ id: 'expedition-coin-' + i, platformId: id, offset: width * .54, height: 1.12 });
    previous = platform;
    node = next;
  }

  level.routeGraph = graph;
  level.finish = { platformId: previous.id, offset: previous.width - 1.7 };
  const section = (['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as const)[level.sections?.length ?? 0];
  if (level.sections && section) level.sections.push({ id: section, label: trail.name, x: trailhead });
  return level;
}
