import type { LevelDefinition } from './game-types';
import { platformSurfaceY } from './platform-surface';

export const sights = {
  ANTARCTICA: [['Adélie penguin colony', 'penguins'], ['Coastal weather instruments', 'weatherMast']],
  CHN: [["Sandstone needle forest", 'pillars'], ["Wind-bent pines", 'pine']],
  JPN: [["Cherry trees by the mountain path", 'blossom'], ["Vermilion torii", 'torii']],
  MNG: [["Gers on the steppe", 'ger'], ["Orkhon grasslands", 'grass']],
  PRK: [["Paektu crater rim", 'crater'], ["Lake inside the caldera", 'lake']],
  KOR: [["Han River bridge span", 'span'], ["Seoul riverside towers", 'skyline']],
  BRN: [["Layered rainforest crowns", 'canopy'], ["Canopy walkway", 'rope']],
  KHM: [["Angkor tower profiles", 'temple'], ["Moat embankment", 'basin']],
  IDN: [["Bromo ash cone", 'crater'], ["Sea of Sand ridges", 'dunes']],
  LAO: [["Travertine pool rims", 'basin'], ["Kuang Si cascades", 'falls']],
  MYS: [["Kinabalu granite slabs", 'granite'], ["Montane forest edge", 'canopy']],
  MMR: [["Bagan brick stupas", 'stupa'], ["Pagoda spires on the plain", 'temple']],
  PHL: [["Flooded rice steps", 'paddy'], ["Stone terrace walls", 'terrace']],
  SGP: [["Branching Supertrees", 'supertree'], ["Marina Bay skyline", 'skyline']],
  THA: [["Phang Nga limestone stacks", 'karst'], ["Mangrove roots at the inlet", 'mangrove']],
  TLS: [["Atauro reef fans", 'coral'], ["Outrigger in the shallows", 'canoe']],
  VNM: [["Ha Long limestone islet", 'karst'], ["Sails in the sheltered bay", 'junk']],
  AFG: [["Band-e Amir mineral dam", 'basin'], ["Blue lake beneath the cliffs", 'lake']],
  BGD: [["Sundarbans breathing roots", 'mangrove'], ["Reed-lined tidal channel", 'reed']],
  BTN: [["Paro Valley pines", 'pine'], ["Cliffside monastery roofs", 'monastery']],
  IND: [["Garden reflecting channel", 'reflect'], ["Marble dome and minarets", 'dome']],
  IRN: [["Yazd windcatchers", 'windtower'], ["Earthen courtyard arcade", 'arcade']],
  MDV: [["Baa Atoll coral garden", 'coral'], ["Sand cay in the lagoon", 'cay']],
  NPL: [["Khumbu ice peaks", 'glacier'], ["Suspension footbridge", 'rope']],
  PAK: [["Passu rock spires", 'needles'], ["Hunza river terraces", 'terrace']],
  LKA: [["Sigiriya water gardens", 'reflect'], ["Sigiriya rock summit", 'mesa']],
  KAZ: [["Charyn canyon ramparts", 'mesa'], ["Banded canyon spires", 'pillars']],
  KGZ: [["Ala-Archa spruce grove", 'pine'], ["Glacial valley headwall", 'glacier']],
  TJK: [["Eastern Pamir scree fans", 'scree'], ["High plateau ridges", 'granite']],
  TKM: [["Yangykala striped bluffs", 'strata'], ["Pale desert gullies", 'scree']],
  UZB: [["Registan tiled portal", 'portal'], ["Turquoise ribbed dome", 'dome']],
  ARM: [["Garni basalt columns", 'basalt'], ["Gorge talus fan", 'scree']],
  AZE: [["Gobustan mud cones", 'mud'], ["Mineral-streaked flats", 'strata']],
  BHR: [["Coastal fort bastion", 'fort'], ["Bahrain harbour sail", 'dhow']],
  CYP: [["Troodos forest canopy", 'pine'], ["Mountain stream cascade", 'falls']],
  GEO: [["Svan defensive towers", 'svan'], ["Caucasus ice peaks", 'glacier']],
  IRQ: [["Marsh reed beds", 'reed'], ["Woven reed guesthouse", 'reedhouse']],
  ISR: [["Masada plateau top", 'mesa'], ["Judean desert escarpment", 'strata']],
  JOR: [["Siq winding walls", 'siq'], ["Petra sandstone bands", 'strata']],
  KWT: [["Kuwait waterfront towers", 'kuwait'], ["Dhow offshore", 'dhow']],
  LBN: [["Qadisha limestone walls", 'siq'], ["Layered cedar boughs", 'cedar']],
  OMN: [["Wadi Shab pools", 'basin'], ["Wadi palm grove", 'palm']],
  QAT: [["Corniche dhow harbour", 'dhow'], ["West Bay tower silhouettes", 'skyline']],
  SAU: [["AlUla sandstone outcrops", 'pillars'], ["Oasis date palms", 'palm']],
  SYR: [["Palmyra colonnade", 'columns'], ["Desert valley skyline", 'dunes']],
  TUR: [["Cappadocia fairy chimneys", 'chimney'], ["Valley balloon", 'balloon']],
  ARE: [["Creek-side trading dhow", 'dhow'], ["Stepped Dubai skyscraper", 'spire']],
  YEM: [["Socotra dragon's blood trees", 'dragon'], ["Rocky highland ledges", 'granite']],
  AUS: [["Branching staghorn thicket", 'coral'], ["Manta above the sand cay", 'manta']],
  FJI: [["Levuka waterfront shops", 'shops'], ["Harbour loading wharf", 'wharf']],
  KIR: [["Seabirds above the sand cay", 'birds'], ["Phoenix Islands reef shelf", 'coral']],
  MHL: [["Quiet Bikini lagoon shore", 'cay'], ["Coconut-fringed islet", 'palm']],
  FSM: [["Nan Madol basalt log walls", 'basaltwall'], ["Tidal stone-lined channel", 'channel']],
  NRU: [["Buada freshwater pool", 'lake'], ["Pandanus stilt roots", 'pandanus']],
  NZL: [["Glacier-carved valley", 'glacier'], ["Southern beech forest", 'canopy']],
  PLW: [["Limestone mushroom islets", 'mushroom'], ["Rock Islands coral fringe", 'coral']],
  PNG: [["Kuk drainage channels", 'channel'], ["Raised garden beds", 'garden']],
  WSM: [["To Sua vine-lined rim", 'sinkhole'], ["Pool access ladder", 'ladder']],
  SLB: [["Lake Tegano limestone shores", 'karst'], ["Forest over the lake", 'canopy']],
  TON: [["Upright coral-limestone slabs", 'megalith'], ["Ha'amonga stone lintel", 'trilithon']],
  TUV: [["Funafuti lagoon sandbar", 'cay'], ["Reef-flat seabirds", 'birds']],
  VUT: [["Three island silhouettes", 'islands'], ["Outrigger on the channel", 'canoe']],
} as const;

export type SightShape = (typeof sights)[keyof typeof sights][number][1];
export type SketchStop = { name: string; shape: SightShape; platformId: string; x: number; y: number };

export function sketchStops(level: LevelDefinition): SketchStop[] {
  const pair = sights[level.legacyCode as keyof typeof sights];
  if (!pair) return [];
  const finish = level.platforms.find(p => p.id === level.finish.platformId)!;
  const start = level.platforms.find(p => p.id === level.spawn.platformId)!;
  const startX = start.x + level.spawn.offset;
  const distance = finish.x + level.finish.offset - startX;
  // A lookout must give the player time to stop and look, even on Expert.
  const ledges = level.platforms.filter(p => !p.motion && !p.collapse && !p.raise && !p.bounce && !p.current &&
    p.width >= 3 && !level.enemies?.some(e => e.platformId === p.id) &&
    !level.hazards.some(h => h.x >= p.x && h.x <= p.x + p.width));
  const stops: SketchStop[] = [];
  for (const [index, [name, shape]] of pair.entries()) {
    const target = startX + distance * (index === 0 ? .26 : .77);
    const candidates = ledges.filter(p => !stops.some(s => Math.abs(s.x - (p.x + p.width / 2)) < distance * .18));
    const center = (p: typeof start) => p.x + p.width / 2;
    const platform = candidates.reduce<typeof start | undefined>((best, p) =>
      !best || Math.abs(center(p) - target) < Math.abs(center(best) - target) ? p : best, undefined);
    if (platform) {
      const x = center(platform);
      stops.push({ name, shape, platformId: platform.id, x, y: platformSurfaceY(platform, x) });
    }
  }
  return stops;
}

export function sightAt(stops: SketchStop[], standing: string | null, x: number) {
  return stops.find(s => s.platformId === standing && Math.abs(s.x - x) <= 2.5);
}
