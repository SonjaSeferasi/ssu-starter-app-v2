import * as T from 'three';
import { createHeightfield, ridgedRange } from '../kit/landform';
import { dressLandmass, type LandmassPalette } from '../kit/landmass';
import { createBannerPost, createDiscoveryCrate } from '../kit/markers';
import { createWaterSurface } from '../kit/water';
import { fbm, random, vertexMaterial } from '../kit/common';
import { ArrivalArt } from './asia-arrival';
import { mountShell, roundCreature } from './south-america/shell';
import type { CountryEnvironment } from './types';

const id = 'antarctic-research-coast';
const snow = '#eaf6fa';
const ice: LandmassPalette = { top: snow, topAlt: '#dcecf5', edge: '#b7e6ef', face: '#76bccd',
  faceDark: '#39778c', band: '#a3d5e2', strata: .55 };
const moraine: LandmassPalette = { ...ice, face: '#737579', faceDark: '#4d5862', band: '#9c9c97' };

function researchStation(a: ArrivalArt) {
  a.outcrop(0,0,7.1,3.4,[[-11,1.16],[-3,1.04],[-.35,.98],[0,.92]],['#687681','#9fa9af',snow]);
  for (const [x,z,w,c] of [[-2.5,-.1,3.6,'#ba553d'],[1.65,-.55,3.45,'#db8650']] as const) {
    for (const dx of [-w*.34,w*.34]) for(const dz of [-.63,.63]) a.block(x+dx,0,z+dz,.14,.7,.14,'#586772');
    a.block(x,.68,z,w,1.68,1.9,c);
    a.roof(x,2.36,z,w+.32,2.14,.39,'#e1eaeb');
    for(let i=0;i<4;i++)a.block(x-w*.34+i*w*.225,1.33,z+.964,.42,.55,.045,'#3b6477');
    a.block(x,.65,z+1.12,w+.2,.13,.42,'#868d90');
  }
  // Steps and a guarded walkway connect the two raised modules.
  for(let j=0;j<4;j++)a.block(-3.4,.15*j,1.86-j*.21,.94,.16,.23,'#8c989e');
  a.block(-.4,.64,-.28,1.12,.12,1.1,'#7e9299');
  a.block(2.68,.8,.423,.48,1.13,.06,'#783e30');
  a.drum(-2.8,2.5,-.45,.10,.10,.77,'#717e86');
  a.beam([4.33,0,-.75],[4.33,4.8,-.75],.073,'#697985');
  for(const x of [3.3,5.37])a.beam([4.33,3.75,-.75],[x,.13,-.15],.025,'#677985');
  a.block(4.33,4.3,-.75,1.31,.065,.08,'#5b707e');
}

export const environment: CountryEnvironment = {
  id,
  info: {title:'Polar Research Trail',license:'Original procedural models and scenery created for World Explorer.',
    representation:'A fictional Antarctic coastal traverse linking pack ice, a wildlife lookout and a research station.',
    landmarkSource:'https://www.dfat.gov.au/international-relations/antarctic-treaty-system',
    assets:['pack-ice','tabular-icebergs','snow-ridges','coastal-research-station','survey-flags']},
  lighting:{background:'#c4e0ec',exposure:1,sun:'#fff4dc',sunIntensity:2.05,sky:'#dfedf6',ground:'#7299ac',hemisphere:1.35,rim:'#e8fcff',rimIntensity:.44},
  mount(context){
    const {finish,low}=context;
    const shell=mountShell(context,{id,name:'polar-research-coast',background:'#c4e0ec',fog:['#cadfe9',42,160],
      sky:{zenith:'#648eaf',horizon:'#d6e8ee',glow:'#fff1d0',sun:[-.65,.39,-.72]},layers:['Southern Ocean','shelf ice','glaciated mountains']});
    const sea=createWaterSurface(shell.features,{name:'open-leads',x:finish/2,y:-3.5,z:-29,width:finish+240,depth:140,segments:low?24:48,shallow:'#80b9c8',deep:'#305a74',flow:[.009,.003]});
    shell.animate({update:t=>sea.update(context.reducedMotion?0:t)});
    createHeightfield(shell.features,{name:'polar-coastal-range',x:finish/2,y:-3.7,z:-57,width:finish+195,depth:64,
      segments:[low?72:128,low?14:26],height:ridgedRange(194,{peaks:12,height:27,sharpness:1.6}),
      color:(height,slope,u,v)=>{
        const grain=fbm(u*36,v*17,194,3);
        const exposed=T.MathUtils.clamp((slope+grain*.34-.28)*3.1,0,1);
        return new T.Color(height>8?'#eaf2f7':'#c4dbe5').lerp(new T.Color('#637a89'),exposed*.84);
      }});
    const rng=random(194);
    for(let x=-13;x<finish+25;x+=11+rng()*9){
      const a=new ArrivalArt(false),w=2+rng()*5,h=.55+rng()*2.35;
      a.outcrop(0,0,w,w*.6,[[-2,1.13],[0,1],[h*.65,.91],[h*.91,.94],[h,.86]],['#659eae','#8fc7d2','#b1dae3',snow],rng()*8);
      const floe=a.geometry.mesh(shell.staticRoot,vertexMaterial(.85));
      floe.position.set(x,-3.39,-11-rng()*20);
    }
    // Blue seams break up the sheer shelf edge behind the crossing.
    const shelf=new ArrivalArt(false);
    const shelfX=finish*.53;
    shelf.outcrop(0,0,23,5.2,[[-4,1.08],[.45,1.02],[.67,1],[2.3,.97],[2.47,.96],[3.3,.95],[3.44,.94]],['#72b4c6','#b8dae1','#99c9d6','#79b8cb','#cce3e9',snow],2);
    for(let i=0;i<13;i++){
      const x=-16+i*2.7,y=2.95-rng()*.7,z=4.68*Math.sqrt(Math.max(.1,1-(x/23)**2));
      shelf.beam([x,y,z],[x+.23,y-.44,z+.08],.036,'#75afc0');
    }
    shelf.geometry.mesh(shell.staticRoot,vertexMaterial(.9),'banded-ice-shelf').position.set(shelfX,-2.9,-21);
    const landing=new ArrivalArt(false);
    landing.outcrop(0,0,4.8,2.55,[[-7,1.15],[-.45,1],[0,.94]],['#80949b',snow],4);
    for(const z of [-.53,.53]){
      landing.beam([-2.15,.17,z],[1.78,.17,z],.069,'#4b6374');
      landing.beam([1.78,.17,z],[2.26,.47,z],.065,'#4b6374');
    }
    landing.block(0,.29,0,3.44,.19,1.23,'#8b6748');
    for(const x of [-1,.27,1.05]){
      landing.block(x,.48,0,.71,.59,.82,'#d17a39');
      for(const dz of [-.28,.28])landing.block(x,1.08,dz,.72,.04,.068,'#44525b');
    }
    landing.beam([-2.7,0,-.6],[-2.7,2.72,-.6],.054,'#617482');
    landing.block(-2.26,2.33,-.6,.85,.34,.045,'#df693b');
    landing.geometry.mesh(shell.features,vertexMaterial(.87),'survey-sledge-and-field-cases').position.set(6,-.25,-7);
    const station=new ArrivalArt(false);
    researchStation(station);
    station.geometry.mesh(shell.features,vertexMaterial(.85),'polar-field-station').position.set(finish-3.2,context.level.platforms.find(p=>p.id===context.level.finish.platformId)!.y-.33,-9.6);
    return shell.finish();
  },
  dressPlatform(root,p,{low}){
    const rock=p.terrain==='rock';
    const details=dressLandmass(root,p,rock?moraine:ice,{low,kind:p.steps?'stairs':rock?'cliff':'ice',profile:p.motion||p.collapse?'island':'shelf',visualDepth:Math.min(4,p.thickness)});
    if(p.width>7&&!p.motion&&!p.collapse){
      const pole=new ArrivalArt(false), x=-p.width*.36;
      pole.beam([x,0,-1],[x,1.32,-1],.034,'#5c6670');
      pole.block(x+.14,1.01,-1,.28,.24,.031,'#db673c');
      pole.geometry.mesh(details,vertexMaterial(.84));
    }
  },
  createEnemy:parent=>roundCreature(parent,{name:'survey-rover',height:.72,shell:'#db754b',belly:'#687c87',foot:'#52636c',crest:()=>{}}),
  createDiscoveryBlock:(parent,w,h)=>createDiscoveryCrate(parent,w,h,{body:'wood',color:'#9c7758',trim:'#e69357',glyph:'#fff4d9'}),
  decorateCheckpoint(marker){createBannerPost(marker,{pole:'#546c7d',cloth:'#de603c',accent:'#fff1c7',height:1.8});},
  decorateFinish(gate){createBannerPost(gate,{pole:'#546c7d',cloth:'#e39a42',accent:'#fff1c7',height:2.4}).position.x=1.3;},
};
