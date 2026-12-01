import * as T from 'three';
import { vertexMaterial } from '../kit/common';
import type { LevelDefinition } from '../../../lib/world-explorer/game-types';
import { sketchStops, type SketchStop, type SightShape } from '../../../lib/world-explorer/sketch-stops';
import { ArrivalArt, weatheredStone } from './asia-arrival';
type Study = (a: ArrivalArt, moving: ArrivalArt, code: string) => void;
const stone = '#ae9b79',
  shadow = '#776d61',
  grass = '#749956',
  sand = '#dfc98a',
  snow = '#e6f3f5';
const water = '#4eb7b6',
  leaves = '#377350',
  wood = '#855c40',
  bark = '#705746';
const ground = (a: ArrivalArt, top: string, face = shadow) => a.outcrop(0, 0, 4.7, 2.25, [[-9, 1.05], [-.5, 1], [0, .94]], [face, top], 3);
const lagoon = (a: ArrivalArt) => {
  ground(a, sand, '#80978c');
  a.water(0, .04, 0, 4.3, 2.06, water);
};
const crest = (a: ArrivalArt, x: number, z: number, h: number, w: number, colors: string[], cap = .14) => a.outcrop(x, z, w, w * .7, [[0, 1], [h * .2, .87], [h * .24, .82], [h * .48, .76, -.06], [h * .52, .7], [h * .77, .56, .12], [h * .81, .52, .14], [h * .97, cap + .06, .18], [h, cap, .18]], [colors[0], colors[0], colors[1], colors[0], colors[1], colors[0], colors[1], colors[2]], x + z);
function grove(a: ArrivalArt, form: 'broadleaf' | 'conifer' | 'cedar' | 'umbrella', leaf = leaves) {
  ground(a, grass);
  for (const [x, z, h] of [[-2.4, 0, 3.3], [-.65, -.7, 4.5], [1.25, .1, 3.7], [2.6, -.8, 2.7]]) a.foliage(x, 0, z, h, leaf, form);
}
function fronds(a: ArrivalArt, x: number, y: number, z: number, h: number) {
  a.beam([x, y, z], [x + .32, y + h, z], .14, bark);
  for (let i = 0; i < 9; i++) {
    const dx = Math.cos(i * 2.4),
      dz = Math.sin(i * 2.4);
    a.beam([x + .32, y + h, z], [x + .32 + dx, y + h + .22, z + dz], .06, leaves);
    a.oval(x + .32 + 1.13 * dx, y + h + .09, z + 1.13 * dz, 1.06, .11, .28, i % 2 ? grass : leaves, -i * 2.4);
  }
}
function peaks(a: ArrivalArt, palette: string[], cap: number, width: number) {
  ground(a, palette[0]);
  for (const [x, z, h] of [[-2.6, -.3, 2.9], [-1.05, -.8, 4.5], [.55, -.4, 3.5], [2.35, -.65, 4.1]]) crest(a, x, z, h, width, palette, cap);
}
function bands(a: ArrivalArt, split: boolean) {
  ground(a, '#d59b77');
  for (const x of [-2.45, 2.45]) {
    const w = split ? 1.45 : 2.15;
    a.outcrop(x, -.35, w, 1.65, [[0, 1.1], [.75, .97], [1.3, 1], [1.55, .93], [2.2, .91], [2.85, .8], [3.12, .76]], ['#ac6957', '#e1aa84', '#f2d4a7', '#bf7d6b', '#e9bd94', '#f3cfa1'], x);
  }
}
function roofs(a: ArrivalArt, x: number, y: number, h: number, roof: string) {
  a.block(x, y, 0, 2.45, h, 1.6, '#e6d7b1');
  for (const dx of [-.76, 0, .76]) a.block(x + dx, y + .31, .82, .33, .68, .045, '#594b44');
  a.roof(x, y + h, -.02, 2.9, 2.03, .69, roof);
}
function wall(a: ArrivalArt, x: number, w: number, h: number, color: string) {
  a.block(x, 0, 0, w, h, 1.2, color);
  for (let i = 0; i < Math.ceil(w / .7); i++) a.block(x - w / 2 + .24 + i * .68, h, 0, .4, .34, 1.2, color);
}
function portal(a: ArrivalArt, x: number, y: number, w: number, h: number, color: string) {
  const bars = 9,
    r = w * .36,
    spring = h - r;
  for (const sign of [-1, 1]) a.block(x + sign * (r + .15), y, 0, .31, spring, .9, color);
  for (let i = 0; i < bars; i++) {
    const aa = i * Math.PI / bars,
      bb = (i + 1) * Math.PI / bars;
    a.beam([x + Math.cos(aa) * r, y + spring + Math.sin(aa) * r, 0], [x + Math.cos(bb) * r, y + spring + Math.sin(bb) * r, 0], .2, color);
  }
}
function boat(a: ArrivalArt, rig: 'junk' | 'dhow' | 'canoe') {
  a.outcrop(0, .1, 2.55, .69, [[.13, .48], [.47, .9], [.69, 1]], ['#694834', '#af8052']);
  a.oval(0, .7, .1, 2.24, .045, .48, '#e1b77c');
  if (rig === 'canoe') {
    for (const x of [-1.15, 1.15]) a.beam([x, .68, .1], [x, .37, 1.45], .07, wood);
    a.oval(0, .38, 1.45, 2.07, .12, .11, wood);
    a.beam([-.75, .73, .2], [.55, 1.46, -.34], .065, '#cba470');
    return;
  }
  for (const x of rig === 'junk' ? [-.92, .82] : [.32]) {
    const h = x < 0 ? 2.7 : 3.28;
    a.beam([x, .62, .08], [x, h, .08], .055, wood);
    const start = rig === 'junk' ? x - .38 : x - 1.95;
    const shape = new T.Shape();
    shape.moveTo(start, 1.06);
    shape.lineTo(x + .58, 1.27);
    shape.lineTo(x + .15, h - .05);
    if (rig === 'junk') shape.lineTo(start - .54, h - .42);
    shape.closePath();
    a.geometry.add(new T.ExtrudeGeometry(shape, {
      depth: .045,
      bevelEnabled: false
    }), rig === 'junk' ? '#b6623d' : '#f0d69e', [0, 0, .12]);
    if (rig === 'junk') for (let i = 0; i < 4; i++) a.beam([start - .1 - i * .06, 1.32 + i * .29, .18], [x + .48 - i * .07, 1.42 + i * .29, .18], .029, wood);
  }
}
function strips(a: ArrivalArt, wet: boolean) {
  ground(a, grass, stone);
  for (let i = 0; i < 5; i++) {
    const x = (i - 2) * 1.19,
      h = .24 + i * .29;
    a.block(x, 0, -.25, 1.24, h, 3, wet ? '#8a8455' : '#a08862');
    a.block(x, h, -.25, 1.19, .09, 2.7, wet ? '#86bcb0' : '#87a853');
    for (let j = 0; j < 4; j++) a.drum(x - .34 + j * .22, h + .08, 1.06, .035, .018, .23, leaves, 5);
  }
}
function spires(a: ArrivalArt, pagoda: boolean) {
  ground(a, '#a6a16b');
  for (const [x, h] of [[-2.1, 2.5], [0, 4], [2.25, 2.75]]) {
    a.drum(x, 0, -.3, 1.08, 1.06, .3, '#b9956c', pagoda ? 8 : 4);
    for (let i = 0; i < 5; i++) a.drum(x, .28 + i * h * .13, -.3, 1 - i * .14, .88 - i * .14, h * .14, pagoda ? '#b46d4e' : '#9b805a', pagoda ? 16 : 4);
    a.drum(x, .28 + h * .65, -.3, .38, .025, h * .34, pagoda ? '#d9a75c' : '#907955', 10);
  }
}
function highrise(a: ArrivalArt, tapered: boolean) {
  lagoon(a);
  for (const [x, h] of [[-2.65, 1.9], [-1.5, 2.7], [-.15, 4.3], [1.13, 3], [2.5, 2.36]]) {
    a.block(x, .14, 0, .9, h, .92, '#6095a4');
    for (let j = 1; j < h / .36; j++) a.block(x, .14 + j * .36, .47, .85, .04, .035, '#c1d8cc');
    if (tapered) {
      a.block(x + .1, h + .12, 0, .54, h * .3, .55, '#82bac6');
      a.drum(x + .1, h * 1.3 + .08, 0, .13, .018, .7, '#cbd6d6', 8);
    }
  }
}
export const studies: Record<SightShape, Study> = {
  penguins(a) {
    a.outcrop(0,0,4.6,2.18,[[-8,1.1],[-.38,1],[0,.93]],['#74828c','#afb9bd'],2);
    a.oval(-1.35,.05,-.8,2.34,.14,.82,'#e7f3f5');
    // Nest pebbles, pale eye rings and a dark bill distinguish the Adélies.
    for (const [x,z,size,face] of [[-2.6,-.23,.88,1],[-1.2,.45,1.08,1],[.34,-.54,.83,-1],[1.43,.31,1,-1],[2.7,-.6,.77,1]]) {
      const front=x+face*.075, black='#253640';
      for(let i=0;i<9;i++){const t=i*2*Math.PI/9;a.oval(x+Math.cos(t)*size*.58,.064,z+Math.sin(t)*size*.38,.12,.068,.1,i%2?'#898b87':'#a19d91');}
      for(const dx of [-.14,.14])a.oval(x+dx*size,.115,z+.15*size,.14*size,.078*size,.22*size,'#bb9279');
      a.oval(x,.81*size,z,.42*size,.70*size,.36*size,black);
      a.oval(front,.78*size,z+.18*size,.33*size,.59*size,.22*size,'#eff4ed');
      a.oval(front,1.49*size,z+.04*size,.31*size,.34*size,.30*size,black);
      a.oval(front+face*.235*size,1.52*size,z+.20*size,.072*size,.073*size,.042*size,'#e6ece7');
      a.oval(front+face*.244*size,1.525*size,z+.228*size,.040*size,.041*size,.029*size,'#1d2931');
      a.beam([front+face*.17*size,1.43*size,z+.18*size],[front+face*.41*size,1.4*size,z+.25*size],.064*size,black);
      for(const side of [-1,1])a.beam([x+side*.32*size,1.1*size,z],[x+side*.48*size,.44*size,z-.06*size],.104*size,black);
    }
  },
  weatherMast(a, rotor) {
    a.outcrop(0,0,4.62,2.12,[[-8,1.12],[-.32,1],[0,.94]],['#789aaa','#e2f0f3']);
    const steel='#596e79',gold='#e48d43';
    a.beam([0,0,0],[0,3.82,0],.073,steel);
    for(let i=0;i<3;i++){
      const t=i*Math.PI*2/3, x=1.37*Math.cos(t),z=1.14*Math.sin(t);
      a.beam([0,2.47,0],[x,.07,z],.031,steel);
      a.block(x,.04,z,.27,.14,.25,gold);
      const dx=.58*Math.cos(t),dz=.58*Math.sin(t);
      rotor.beam([0,3.81,0],[dx,3.81,dz],.035,steel);
      rotor.oval(dx,3.81,dz,.16,.12,.13,gold,t);
    }
    for(const x of [-2.55,-1.68])for(const z of [-.34,.34])a.block(x,0,z,.10,.97,.1,steel);
    a.block(-2.12,.92,0,1.18,.96,.83,'#d5e1df');
    for(let i=0;i<6;i++)a.block(-2.12,1.02+i*.13,.43,1.24,.068,.09,'#f3f3e7');
    a.roof(-2.12,1.89,0,1.5,1.1,.21,'#e0e8e7');
    a.block(1.9,.15,-.25,.77,.59,.67,gold);
  },
  pillars(a, _, code) {
    if (code !== 'CHN') {
      ground(a, '#c28d65', '#a96951');
      for (const [x,h,w] of [[-2.25,2.9,1.12],[.3,3.85,1.5],[2.55,1.65,.95]]) {
        a.outcrop(x,-.35,w,1.08,[[0,1.09],[.32*h,1],[.36*h,.86],[.63*h,.69],[.66*h,.8],[h,.61]],
          ['#ad7959','#cc9065','#c48760','#dfab79','#d5a075'],x);
      }
      return;
    }
    peaks(a, ['#b19871', '#99866b', '#879164'], .61, .92);
    for (const [x, h] of [[-2.6, 2.9], [-1.05, 4.5], [.55, 3.5], [2.35, 4.1]]) a.foliage(x + .1, h, -.43, .77, '#617849', 'umbrella');
  },
  needles(a) {
    peaks(a, ['#82766f', '#958980', '#b3a69a'], .04, 1.07);
  },
  granite(a) {
    peaks(a, ['#6d7079', '#8b8e92', '#b5b4b1'], .52, 1.48);
  },
  glacier(a, _, code) {
    ground(a, '#a0a8a4', '#6d777c');
    const ridge = code === 'NZL' ? [[-2.6,2.9],[.25,4.3],[2.55,3.4]] : [[-2.55,3.1],[-.55,4.8],[1.26,3.6],[2.87,2.5]];
    for (const [x,h] of ridge) {
      const r = h*.41, y = h*.62;
      // The broken snow line follows the individual granite faces.
      for(let face=0;face<6;face++){
        const t=face*Math.PI/3, u=t+Math.PI/3;
        const foot=[x+r*Math.cos(t),0,-.6+r*.8*Math.sin(t)];
        const next=[x+r*Math.cos(u),0,-.6+r*.8*Math.sin(u)];
        const ridgeY = y + (face%2 ? -.33 : .17);
        const edge=[x+r*.43*Math.cos(t),ridgeY,-.6+r*.38*Math.sin(t)];
        const other=[x+r*.43*Math.cos(u),y+(face%2?.17:-.33),-.6+r*.38*Math.sin(u)];
        const rock=new T.BufferGeometry();
        rock.setAttribute('position',new T.Float32BufferAttribute([...foot,...edge,...next,...edge,...other,...next],3));
        rock.computeVertexNormals(); a.rock.add(rock,face%2?'#738695':'#92a5ae');
        const cap=new T.BufferGeometry();
        cap.setAttribute('position',new T.Float32BufferAttribute([...edge,x+.16,h,-.74,...other],3));
        cap.computeVertexNormals(); a.geometry.add(cap,face%2?'#e0ebec':'#c3d7df');
      }
    }
    if(code==='NZL'){
      a.oval(.12,.36,.83,2.65,.38,.72,'#afcdd7',-.12);
      for(let i=-2;i<=2;i++)a.beam([i*.62,.68,.58],[i*.62+.28,.65,.98],.037,'#688e9f');
    }
  },
  mesa(a, _, code) {
    if (code === 'LKA') {
      ground(a, grass);
      a.outcrop(0, -.26, 2.7, 1.58, [[0,1.2],[.7,1],[1.25,.86],[2.9,.73],[3.45,.62],[3.51,.58]], ['#957e63','#ac7e5d','#a17457','#ad8061','#789351'],2);
      for(const x of [-.8,.15,.84]) a.block(x,3.5,-.2,.65,.23,.59,'#a4775b');
    } else if (code === 'ISR') {
      ground(a, sand);
      a.outcrop(0,-.3,3.6,1.8,[[0,1.12],[.66,.94],[1.52,.72],[1.64,.75],[2.72,.63],[2.8,.61]],
        ['#b2906d','#c9a885','#b59879','#d1b18a','#cdbd97'],4);
      a.block(.44,2.8,0,1.68,.25,.56,'#cdb890');
    } else peaks(a,['#a16e50','#c89364','#daa978'],.87,1.5);
  },
  karst(a) {
    lagoon(a);
    for (const [x, h] of [[-2, 2.75], [.6, 4.2], [2.65, 1.7]]) {
      crest(a, x, -.35, h, 1.25, ['#84887c', '#9a9e8a', '#668353'], .45);
      a.oval(x + .16, h, -.36, .63, .25, .55, leaves);
    }
  },
  strata(a) {
    bands(a, false);
  },
  siq(a, _, code) {
    if (code==='LBN') {
      peaks(a,['#999782','#b9b4a1','#a6a38c'],.74,1.55);
      a.foliage(1.73,.03,.87,1.32,'#537750','cedar');
      return;
    }
    bands(a, true);
  },
  scree(a) {
    peaks(a, ['#90847a', '#a89988', '#b8b1a3'], .24, 1.4);
    for (let i = 0; i < 14; i++) a.oval((i % 7 - 3) * .71, .19, .55 + Math.sin(i) * .45, .32, .21, .3, stone, i);
  },
  dunes(a) {
    ground(a, sand);
    for (let i = 0; i < 5; i++) a.oval((i - 2) * 1.2, .17, Math.cos(i) * .45, 1.65, .44 + i * .13, 1.22, i % 2 ? '#e1b97d' : '#eac690', i * .4);
  },
  crater(a) {
    ground(a, '#93897c');
    a.outcrop(0, 0, 3.7, 1.7, [[0, 1], [.6, .68], [1.85, .41], [1.89, .33], [1.25, .19]], ['#7e7069', '#998377', '#bca499', '#665e61']);
  },
  mud(a) {
    ground(a, '#b4a797');
    for (const [x, h] of [[-2, 1.1], [0, 2], [2.1, .85]]) a.outcrop(x, 0, 1.48, 1, [[0, 1], [.4 * h, .65], [h, .28], [h - .14, .18]], ['#b4a69a', '#9f938a', '#6b6965']);
  },
  chimney(a) {
    ground(a, '#d2b494');
    for (const [x, h] of [[-2, 2.4], [0, 3.6], [2, 2.8]]) {
      crest(a, x, 0, h, .9, ['#c8a98a', '#dbc2a1', '#dfc8a5'], .3);
      a.drum(x + .16, h, 0, .55, .12, .46, '#92775e', 9);
    }
  },
  pine(a) {
    grove(a, 'conifer');
  },
  cedar(a) {
    grove(a, 'cedar', '#496e58');
  },
  canopy(a) {
    grove(a, 'broadleaf');
  },
  blossom(a) {
    grove(a, 'broadleaf', '#e7a5b3');
  },
  dragon(a) {
    grove(a, 'umbrella', '#628253');
  },
  palm(a) {
    ground(a, sand);
    fronds(a, -1.4, 0, 0, 3.4);
    fronds(a, 1.5, 0, -.5, 2.8);
  },
  grass(a) {
    ground(a, '#a4aa6f');
    for (let i = 0; i < 34; i++) {
      const x = Math.sin(i * 26) * 3.65,
        z = Math.cos(i * 15) * 1.35;
      a.beam([x, 0, z], [x + .22, .4 + i % 4 * .14, z], .042, i % 2 ? grass : '#b6a46c');
    }
  },
  ger(a) {
    ground(a, grass);
    for (const [x, s] of [[-1.5, 1], [1.7, .78]]) {
      a.drum(x, 0, 0, 1.25 * s, 1.26 * s, 1.06 * s, '#e8dfc9', 20);
      a.drum(x, 1.06 * s, 0, 1.37 * s, .27 * s, .63 * s, '#e2d1b3', 20);
      a.drum(x, .75 * s, 0, 1.27 * s, 1.27 * s, .07, '#805b46', 20);
      a.block(x, 0, 1.19 * s, .5 * s, .83 * s, .12, '#ad653d');
    }
  },
  lake(a, _, code) {
    if(code==='PRK'){
      ground(a,'#8a8984');
      a.outcrop(0,-.4,3.48,1.69,[[0,1],[1.39,.93],[1.47,.79],[.54,.57]],['#929087','#c6c5b6','#777e7e'],1);
      a.water(0,.68,-.4,2.12,1.01,'#5294a6');return;
    }
    if(code==='NRU'){ground(a,grass);a.water(0,.09,0,3.83,1.72,'#79a182');fronds(a,-2.4,0,-.8,2.78);return;}
    ground(a, stone);
    a.water(0, .09, 0, 3.87, 1.77, '#47a5b7');
    crest(a, -2.8, -.9, 1.3, 1.12, [stone, '#bcad90', grass]);
  },
  basin(a) {
    ground(a, '#a7af7c');
    for (let i = 0; i < 3; i++) {
      const x = (i - 1) * 1.7,
        y = .25 + i * .32;
      a.drum(x, 0, -.12, 1.35, 1.48, y, '#c8b992', 18, .78);
      a.water(x, y + .045, -.12, 1.31, .98, '#79caca');
    }
  },
  falls(a) {
    ground(a, grass);
    for (let i = 0; i < 3; i++) {
      const y = (3 - i) * .6,
        z = -.85 + i * .61;
      a.block(0, 0, z, 4.2, y, 1.36, '#968d74');
      a.block(0, y, z, 3.6, .055, 1.25, '#83c4c3');
      for (let j = 0; j < 8; j++) a.block(-1.6 + j * .43, y - .58, z + .69, .17, .58, .09, j % 2 ? '#b5e0dc' : '#e2efea');
    }
    a.water(0, .12, 1.21, 2.45, .73, water);
  },
  paddy(a) {
    strips(a, true);
  },
  terrace(a) {
    strips(a, false);
  },
  garden(a) {
    ground(a, '#7d815a');
    for (let i = 0; i < 5; i++) {
      const x = (i - 2) * 1.35;
      a.oval(x, .12, 0, .5, .29, 1.6, '#896c50');
      for (let j = 0; j < 4; j++) a.oval(x, .49, (j - 1.5) * .62, .27, .24, .34, leaves, j);
    }
  },
  channel(a, _, code) {
    const basalt = code === 'FSM';
    ground(a, basalt ? '#879890' : '#73895e');
    for (let i = 0; i < 3; i++) {
      const x = (i - 1) * 2;
      a.block(x, .05, 0, .84, .16, 3.6, '#72abaa');
      for (const side of [-1, 1]) {
        if (basalt) for (let j = 0; j < 6; j++) a.block(x + side * .59, .08, (j - 2.5) * .57, .34, .53 + j % 2 * .12, .54, j % 2 ? '#636e64' : '#7e887a');else a.oval(x + side * .64, .21, -.06, .28, .39, 1.71, '#85784f');
      }
    }
  },
  reflect(a) {
    ground(a, grass);
    a.block(0, .02, 0, 6.6, .18, 1.48, '#d6c8ac');
    a.block(0, .205, 0, 6.3, .04, 1.19, '#70adb2');
    for (let i = 0; i < 5; i++) a.drum((i - 2) * 1.16, 0, -1.1, .29, .09, 1.46, leaves, 12);
  },
  temple(a) {
    spires(a, false);
  },
  stupa(a) {
    spires(a, true);
  },
  monastery(a) {
    crest(a, 0, -.35, 2.2, 2.5, [shadow, stone, stone], .83);
    roofs(a, 0, 2.18, 1.02, '#834d42');
    a.roof(0, 3.85, 0, 1.7, 1.2, .43, '#885346');
  },
  torii(a) {
    ground(a, grass);
    for (const x of [-1.4, 1.4]) a.drum(x, 0, 0, .2, .17, 3.64, '#bd4c34');
    a.block(0, 2.73, 0, 3.8, .25, .29, '#b84f36');
    a.block(0, 3.6, 0, 4.48, .3, .52, '#a54230');
    a.block(0, 3.9, 0, 4.65, .15, .61, '#484b47');
  },
  windtower(a) {
    ground(a, '#c6ab8b');
    for (const [x, h] of [[-1.6, 2.7], [1.3, 3.9]]) {
      a.block(x, 0, 0, 1.25, h, 1.17, '#cdad87');
      for (let j = 0; j < 4; j++) a.block(x - .43 + j * .29, h - 1.1, .6, .17, .91, .04, '#615849');
      a.block(x, h, 0, 1.43, .14, 1.29, '#e0c398');
    }
  },
  arcade(a) {
    ground(a, '#cfaf88');
    for (let i = -1; i <= 1; i++) portal(a, i * 2, 0, 2.55, 1.97, '#cdac82');
  },
  dome(a, _, code) {
    ground(a, '#b7b497');
    const blue = code === 'UZB' ? {
      wall: '#bca572',
      cap: '#3b9aab'
    } : {
      wall: '#e8dfc6',
      cap: '#efeadc'
    };
    a.block(0, 0, 0, 2.5, 1.5, 1.55, blue.wall);
    a.oval(0, 1.56, 0, 1.12, 1.02, .84, blue.cap);
    a.drum(0, 2.49, 0, .12, .016, .45, stone, 9);
    for (const x of [-2, 2]) {
      a.drum(x, 0, 0, .2, .15, 2.28, blue.wall);
      a.drum(x, 2.26, 0, .26, .025, .39, blue.cap);
    }
  },
  portal(a) {
    ground(a, stone);
    for (const x of [-1.39, 1.39]) a.block(x, 0, 0, .78, 3.7, .92, '#4e9499');
    portal(a, 0, 0, 2.9, 3.25, '#4e9baf');
    a.block(0, 3.24, 0, 3.53, .45, .9, '#428694');
    for (let i = 0; i < 12; i++) a.block(-1.57 + i * .285, 3.36, .48, .13, .13, .035, i % 2 ? '#ecd394' : '#97cfd0', .13);
  },
  columns(a) {
    ground(a, '#c5ad84');
    for (let i = 0; i < 6; i++) {
      const x = (i - 2.5) * .9,
        h = i === 4 ? 1.45 : 2.8;
      a.drum(x, 0, 0, .34, .31, .24, stone);
      a.drum(x, .24, 0, .23, .21, h, '#d4bc97');
      a.block(x, h + .23, 0, .55, .22, .57, '#c8b08d');
    }
    a.block(-1.35, 3.23, 0, 2.3, .28, .6, stone);
  },
  fort(a) {
    ground(a, sand);
    wall(a, 0, 5.8, 1.65, '#cbaf84');
    for (const x of [-2.5, 2.5]) a.drum(x, 0, .24, .73, .67, 2.4, '#c4a580', 16);
  },
  svan(a) {
    ground(a, grass);
    for (const [x, h] of [[-1.5, 3.1], [1, 4]]) {
      a.drum(x, 0, 0, .89, .7, h, '#ab9f88', 4);
      a.block(x, h, 0, 1.25, .44, 1.2, '#9d907a');
      a.roof(x, h + .44, 0, 1.53, 1.5, .49, '#756e60');
      for (let j = 0; j < 3; j++) a.block(x, .65 + j * .83, .52, .13, .22, .17, '#544f46');
    }
  },
  skyline(a) {
    highrise(a, false);
  },
  spire(a) {
    highrise(a, true);
  },
  kuwait(a) {
    lagoon(a);
    for (const [x, h] of [[-1.3, 3.5], [.35, 2.8], [1.55, 2.55]]) {
      a.drum(x, .06, 0, .16, .04, h, '#dadaca');
      if (x < 1) {
        a.oval(x, h * .6, 0, .5, .49, .49, '#529495');
        if (x < 0) a.oval(x, h * .85, 0, .31, .31, .3, '#7ca9a8');
      }
    }
  },
  canoe(a, m) {
    lagoon(a);
    boat(m, 'canoe');
  },
  junk(a, m) {
    lagoon(a);
    boat(m, 'junk');
  },
  dhow(a, m) {
    lagoon(a);
    boat(m, 'dhow');
  },
  wharf(a) {
    lagoon(a);
    for (let i = -3; i <= 3; i++) a.block(i * .65, 1.1, 0, .61, .14, 1.85, '#bc946b');
    for (const x of [-2.1, 0, 2.1]) for (const z of [-.7, .7]) a.drum(x, 0, z, .1, .1, 1.22, wood);
    a.block(.88, 1.24, 0, .81, .67, .7, '#b38a58');
  },
  shops(a) {
    ground(a, '#abbd81');
    for (let i = -1; i <= 1; i++) {
      roofs(a, i * 2.19, 0, 1.5, ['#956053', '#719497', '#a46c57'][i + 1]);
      a.block(i * 2.19, 1.12, 1.08, 2.1, .12, .71, '#f0dcad');
      for (const dx of [-.92, .92]) a.drum(i * 2.19 + dx, 0, 1.3, .045, .045, 1.13, '#e2cdaa');
    }
  },
  span(a) {
    lagoon(a);
    a.block(0, 1.48, 0, 7, .17, .88, shadow);
    for (const x of [-1.91, 1.91]) {
      a.block(x, 0, 0, .31, 3.1, .72, '#bcb8a4');
      for (const dx of [-1.48, -.78, .78, 1.48]) a.beam([x, 3, 0], [x + dx, 1.61, 0], .037, '#dcd6bb');
    }
  },
  rope(a) {
    ground(a, grass);
    for (const x of [-2.9, 2.9]) a.beam([x, 0, 0], [x, 2.1, 0], .12, bark);
    for (let j = 0; j < 10; j++) {
      const x = -2.7 + j * .6,
        y = .92 + .053 * x * x;
      a.block(x, y, 0, .52, .1, .74, wood);
      for (const z of [-.37, .37]) a.beam([x, y + .72, z], [x + .6, .92 + .053 * (x + .6) ** 2 + .72, z], .038, '#cfba87');
    }
  },
  mangrove(a) {
    lagoon(a);
    for (const x of [-1.8, 1.3]) {
      for (let i = 0; i < 7; i++) {
        const ang = i * 2.4;
        a.beam([x, 1.13, 0], [x + Math.cos(ang) * .91, .12, Math.sin(ang) * .8], .085, bark);
      }
      a.foliage(x, .82, 0, 2.5, leaves);
    }
  },
  reed(a) {
    lagoon(a);
    for (let i = 0; i < 34; i++) {
      const x = Math.sin(i * 33) * 3.6,
        z = Math.cos(i * 21) * 1.3,
        h = 1 + i % 5 * .23;
      a.beam([x, .1, z], [x + .17, h, z], .035, '#8a9b53');
      a.oval(x + .17, h, z, .065, .19, .063, '#896746');
    }
  },
  reedhouse(a) {
    lagoon(a);
    for (let j = 0; j < 8; j++) {
      const x = (j - 3.5) * .45;
      for (let i = 0; i < 8; i++) {
        const aa = i * Math.PI / 8,
          bb = (i + 1) * Math.PI / 8;
        a.beam([x, Math.sin(aa) * 1.92 + .1, Math.cos(aa)], [x, Math.sin(bb) * 1.92 + .1, Math.cos(bb)], .19, '#c6aa65');
      }
    }
  },
  supertree(a) {
    ground(a, grass);
    for (const [x, h] of [[-1.65, 3.15], [1.6, 4.22]]) {
      a.drum(x, 0, 0, .39, .29, h * .65, '#736679', 10);
      for (let i = 0; i < 14; i++) {
        const t = i * Math.PI / 7;
        a.beam([x, h * .5, 0], [x + Math.cos(t) * 1.4, h, Math.sin(t) * 1.02], .06, i % 2 ? '#92647c' : '#8a8695');
      }
      a.oval(x, h - .03, 0, 1.43, .14, 1.06, '#8c9b69');
    }
  },
  coral(a) {
    lagoon(a);
    for (let j = 0; j < 8; j++) {
      const x = (j % 4 - 1.5) * 1.39,
        z = Math.floor(j / 4) - .4,
        h = .68 + j % 3 * .32,
        color = ['#e88f70', '#be769a', '#e7b067'][j % 3];
      a.beam([x, .08, z], [x, h, z], .13, color);
      for (let i = 0; i < 5; i++) {
        const t = i * 2.4;
        const tipX = x + .52 * Math.cos(t),
          tipZ = z + .44 * Math.sin(t);
        a.beam([x, h * .48, z], [tipX, h + .24, tipZ], .088, color);
        a.beam([tipX, h + .24, tipZ], [tipX + .07, h + .46, tipZ], .052, color);
        a.beam([(x + tipX) * .5, h * .78, (z + tipZ) * .5], [tipX - .12, h + .32, tipZ + .14], .046, color);
      }
    }
  },
  manta(shore, a) {
    lagoon(shore);
    const outline = new T.Shape();
    outline.moveTo(0, 1.65);
    outline.quadraticCurveTo(1.1, 1.65, 2.74, .83);
    outline.quadraticCurveTo(1.36, .96, .45, .6);
    outline.quadraticCurveTo(0, .38, -.45, .6);
    outline.quadraticCurveTo(-1.36, .96, -2.74, .83);
    outline.quadraticCurveTo(-1.1, 1.65, 0, 1.65);
    a.geometry.add(new T.ExtrudeGeometry(outline, {
      depth: .36,
      bevelEnabled: false
    }), '#405f6d', [0, 0, .16]);
    a.beam([0, .83, .14], [.28, .49, -1.55], .055, '#4d6873');
  },
  cay(a) {
    lagoon(a);
    a.oval(.1, .18, 0, 2.57, .48, 1.03, '#f1dda4');
    fronds(a, -.9, .47, 0, 2.23);
  },
  birds(land, a) {
    lagoon(land);
    land.oval(-.88, .1, .2, 2.25, .35, .96, sand);
    for (const [x, y, z] of [[-1.7, 2.4, 0], [.15, 3.1, -.52], [2.1, 1.9, .35]]) {
      a.oval(x, y, z, .27, .13, .41, '#eee9da');
      for (const sign of [-1, 1]) {
        a.beam([x, y, z], [x + sign * .44, y + .22, z], .079, snow);
        a.beam([x + sign * .44, y + .22, z], [x + sign * .86, y + .12, z - .08], .046, '#555b59');
      }
    }
  },
  basalt(a) {
    ground(a, stone);
    for (let i = 0; i < 19; i++) {
      const x = (i % 7 - 3) * .7,
        z = -Math.floor(i / 7) * .54,
        h = 1.4 + .33 * (i % 6);
      a.drum(x, 0, z, .415, .415, h, i % 2 ? '#7b807b' : '#616b67', 6);
    }
  },
  basaltwall(a) {
    lagoon(a);
    for (let j = 0; j < 6; j++) {
      const y = .14 + j * .3;
      if (j % 2) for (let i = 0; i < 6; i++) a.beam([(i - 2.5) * .86, y, -.9], [(i - 2.5) * .86, y, .76], .18, '#616962');else for (const z of [-.65, 0, .65]) a.beam([-2.6, y, z], [2.6, y, z], .19, '#74796e');
    }
  },
  pandanus(a) {
    ground(a, grass);
    for (let j = 0; j < 2; j++) {
      const x = j * 3 - 1.35;
      for (let i = 0; i < 5; i++) a.beam([x, 1.1, 0], [x + .59 * Math.cos(i * 1.25), 0, .59 * Math.sin(i * 1.25)], .084, bark);
      fronds(a, x, 1, 0, 1.43);
    }
  },
  mushroom(a) {
    lagoon(a);
    for (const [x, s] of [[-1.8, 1.13], [1.55, .89]]) {
      a.outcrop(x, 0, 1.57 * s, 1.04 * s, [[0, .47], [.74 * s, .5], [1.12 * s, .94], [1.7 * s, 1], [2.06 * s, .69]], [shadow, stone, stone, grass]);
      a.oval(x, 2.02 * s, 0, 1.24 * s, .58 * s, .89 * s, leaves);
    }
  },
  sinkhole(a) {
    ground(a, grass);
    a.outcrop(0, 0, 3.2, 1.73, [[0, 1], [1.41, .96], [1.5, .83], [.33, .66]], [shadow, grass, '#797e68']);
    a.water(0, .44, 0, 2.11, 1.1, water);
  },
  ladder(a) {
    lagoon(a);
    crest(a, -1.45, -.55, 2.84, 1.75, [shadow, stone, grass], .65);
    for (const x of [-.55, .18]) a.beam([x + .62, .18, 1], [x, 2.75, 0], .08, wood);
    for (let i = 0; i < 9; i++) {
      const t = i / 9;
      a.beam([.07 - .62 * t, .24 + 2.51 * t, 1 - t], [.8 - .62 * t, .24 + 2.51 * t, 1 - t], .05, wood);
    }
  },
  megalith(a) {
    ground(a, grass);
    for (const x of [-1.55, 1.55]) crest(a, x, 0, 2.97, 1.01, ['#958b70', '#b6a787', '#bfb087'], .72);
  },
  trilithon(a, m, code) {
    studies.megalith(a, m, code);
    a.block(.14, 2.95, 0, 4.61, .66, 1.32, '#bcae8b');
  },
  islands(a) {
    lagoon(a);
    for (const [x, h] of [[-2.65, 1.35], [-.36, 2.14], [2.02, 1.61]]) crest(a, x, -.5, h, 1.24, ['#7c8965', '#718d55', '#779358'], .18);
  },
  balloon(land, a) {
    ground(land, '#bb9671');
    a.oval(0, 3.19, 0, 1.04, 1.25, .91, '#d98a4f');
    a.oval(0, 3.19, .11, .69, 1.24, .89, '#efd69a');
    a.block(0, .99, 0, .41, .32, .4, wood);
    for (const x of [-.18, .18]) a.beam([x, 1.31, 0], [x * 2.7, 2.27, 0], .023, wood);
  }
};
export function mountSketchViews(scene: T.Scene, level: LevelDefinition) {
  const stops = sketchStops(level);
  const lowSubjects = new Set<SightShape>(['grass','basin','lake','channel','garden','reflect','paddy','terrace','coral','cay','mud','dunes','crater','wharf','sinkhole','canoe','manta','birds']);
  const rise = (stop: SketchStop) => lowSubjects.has(stop.shape) ? .62 : -.24;
  const animated: {
    root: T.Group;
    airborne: boolean; rotor: boolean;
  }[] = [];
  for (const stop of stops) {
    const root = new T.Group();
    root.name = 'sketch-' + stop.shape;
    root.position.set(stop.x + .8, stop.y + rise(stop), -6.6);
    const fixed = new ArrivalArt(true),
      moving = new ArrivalArt(false);
    studies[stop.shape](fixed, moving, level.legacyCode);
    if (fixed.geometry.parts.length) fixed.geometry.mesh(root, vertexMaterial(.9));
    if (fixed.rock.parts.length) fixed.rock.mesh(root, weatheredStone());
    if (moving.geometry.parts.length) {
      const subject = new T.Group();
      moving.geometry.mesh(subject, vertexMaterial(.8));
      root.add(subject);
      animated.push({
        root: subject,
        rotor: stop.shape === 'weatherMast',
        airborne: stop.shape === 'birds' || stop.shape === 'balloon' || stop.shape === 'manta'
      });
    }
    scene.add(root);

    // A little open sketchbook on a wooden stand identifies the playable ledge.
    const trail = new ArrivalArt(false);
    trail.block(0, 0, 0, .13, 1.02, .16, '#805734');
    trail.block(0, .97, 0, .92, .6, .13, '#234b50');
    for (const side of [-1, 1]) {
      trail.block(side * .185, 1.07, .085, .34, .38, .04, '#ffdf9a', side * .1);
      trail.block(side * .18, 1.17, .114, .23, .028, .01, '#8f7857');
    }
    const marker = new T.Group();
    const ledge = level.platforms.find(p => p.id === stop.platformId)!;
    marker.position.set(stop.x, stop.y, -ledge.depth / 2 + .1);
    trail.geometry.mesh(marker, vertexMaterial(.9));
    scene.add(marker);
  }
  return {
    stops,
    illustrate(renderer: T.WebGLRenderer, gameplayCamera: T.Camera, stop: SketchStop) {
      const paper = document.createElement('canvas');
      paper.width = 240;
      paper.height = 148;
      const ctx = paper.getContext('2d', {
        willReadFrequently: true
      });
      if (!ctx) return undefined;
      const view = new T.PerspectiveCamera(59, paper.width / paper.height, .1, 120);
      view.position.set(stop.x + .8, stop.y + 2.35, -1.85);
      view.lookAt(stop.x + .8, stop.y + rise(stop) + 1.62, -6.6);
      try {
        renderer.render(scene, view);
        ctx.drawImage(renderer.domElement, 0, 0, paper.width, paper.height);
        const ink = ctx.getImageData(0, 0, paper.width, paper.height);
        const pixels = ink.data;
        const tone = new Float32Array(pixels.length / 4);
        for (let i = 0; i < tone.length; i++) tone[i] = pixels[i * 4] * .299 + pixels[i * 4 + 1] * .587 + pixels[i * 4 + 2] * .114;
        for (let i = 0; i < tone.length; i++) {
          const x = i % paper.width,
            y = Math.floor(i / paper.width);
          const edge = Math.abs(tone[i] - tone[x ? i - 1 : i]) + Math.abs(tone[i] - tone[y ? i - paper.width : i]);
          const graphite = Math.min(184, edge * 2.35 + (255 - tone[i]) * .34 + ((x + y) % 6 === 0 ? (255 - tone[i]) * .075 : 0));
          pixels[i * 4] = 251 - graphite;
          pixels[i * 4 + 1] = 241 - graphite;
          pixels[i * 4 + 2] = 213 - graphite;
        }
        ctx.putImageData(ink, 0, 0);
        return paper.toDataURL('image/png');
      } finally {
        renderer.render(scene, gameplayCamera);
      }
    },
    update(time: number, reducedMotion: boolean) {
      for (const {
        root,
        airborne, rotor
      } of animated) {
        const phase = reducedMotion ? 0 : time;
        if (rotor) { root.rotation.y = phase * 1.7; continue; }
        root.position.x = airborne ? .45 * Math.sin(phase * .67) : 0;
        root.position.y = (airborne ? .18 : .063) * Math.sin(phase * 1.4);
        root.rotation.z = .022 * Math.sin(phase * .92);
      }
    }
  };
}
