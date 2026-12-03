import * as T from 'three';
import {Builder,random,seedOf,v3,vertexMaterial} from '../kit/common';
import type {NorthAmericaCode} from '../../../lib/world-explorer/north-america';
import type {RemainingNorthAmericaCode} from '../../../lib/world-explorer/north-america-remaining';

type Code=NorthAmericaCode|RemainingNorthAmericaCode;
type Motif='moraine'|'quay'|'limestone'|'forest'|'cascade'|'reef'|'ash'|'rampart'|'mangrove';
type Study={name:string;motif:Motif;stone:string;accent:string;foliage:string};
/** Small landscape studies around the existing hero landmarks, not extra replicas.
 * All coordinates stay behind the route; this module never changes collision or saves. */
export const northAmericaScenery:Record<Code,Study>={
 CAN:{name:'glacial-moraine-and-snow-shelves',motif:'moraine',stone:'#82959b',accent:'#edf5f5',foliage:'#4f7969'},
 USA:{name:'harbor-moorings-and-pier-piles',motif:'quay',stone:'#777a75',accent:'#c7ae83',foliage:'#637b72'},
 MEX:{name:'cenote-limestone-and-hanging-roots',motif:'limestone',stone:'#c7c5a3',accent:'#ece2ba',foliage:'#69956c'},
 GTM:{name:'peten-buttress-roots-and-ferns',motif:'forest',stone:'#879580',accent:'#b1bb8c',foliage:'#4f8061'},
 CRI:{name:'cloud-forest-epiphyte-gardens',motif:'forest',stone:'#72917d',accent:'#d3a576',foliage:'#619d84'},
 JAM:{name:'cascade-limestone-and-reed-banks',motif:'cascade',stone:'#b3b99a',accent:'#eff5d8',foliage:'#71956c'},
 ATG:{name:'dockyard-capstans-and-mooring-posts',motif:'quay',stone:'#a3a08b',accent:'#d4ab6b',foliage:'#6c8d72'},
 BHS:{name:'exuma-pale-limestone-and-seagrass',motif:'reef',stone:'#e0d7b5',accent:'#f3eacb',foliage:'#5b9e8c'},
 BRB:{name:'garrison-brick-waterfront-terraces',motif:'rampart',stone:'#ad7563',accent:'#e0c6a0',foliage:'#6c8964'},
 BLZ:{name:'reef-lagoon-root-islets',motif:'mangrove',stone:'#a0b49a',accent:'#d4c5a0',foliage:'#478b70'},
 CUB:{name:'havana-quayside-paving-and-bollards',motif:'quay',stone:'#b3b7a6',accent:'#e5bc93',foliage:'#609477'},
 DMA:{name:'sulphur-valley-mineral-shelves',motif:'ash',stone:'#8e9486',accent:'#c9c18a',foliage:'#638d67'},
 DOM:{name:'ozama-riverfront-stone-terraces',motif:'rampart',stone:'#c3b38d',accent:'#e4cf9f',foliage:'#7c946e'},
 SLV:{name:'ceren-layered-ash-banks',motif:'ash',stone:'#b2aa97',accent:'#d4c9ad',foliage:'#7e9a65'},
 GRD:{name:'carenage-mooring-stairs',motif:'quay',stone:'#b7997d',accent:'#d87858',foliage:'#69936c'},
 HTI:{name:'citadelle-mountain-stone-buttresses',motif:'rampart',stone:'#8e9c90',accent:'#c6c6ae',foliage:'#608266'},
 HND:{name:'copan-mossy-limestone-terraces',motif:'limestone',stone:'#9eac8b',accent:'#c4c7a5',foliage:'#568466'},
 NIC:{name:'ometepe-lakeshore-lava-shelves',motif:'ash',stone:'#718078',accent:'#a3b29a',foliage:'#66976c'},
 PAN:{name:'canal-service-quays-and-fenders',motif:'quay',stone:'#9ca59d',accent:'#dbb758',foliage:'#60876c'},
 KNA:{name:'brimstone-hill-bastion-terraces',motif:'rampart',stone:'#7e8174',accent:'#b9b591',foliage:'#719166'},
 LCA:{name:'soufriere-bay-rock-gardens',motif:'cascade',stone:'#7f9786',accent:'#bbcba7',foliage:'#4b8a68'},
 VCT:{name:'soufriere-eroded-volcanic-banks',motif:'ash',stone:'#8c8e83',accent:'#c3be9f',foliage:'#6a8f68'},
 TTO:{name:'caroni-interwoven-mangrove-roots',motif:'mangrove',stone:'#7b9787',accent:'#b2ae86',foliage:'#43866f'},
};

export function addNorthAmericaScenery(parent:T.Object3D,code:Code,finish:number,low:boolean){
 const study=northAmericaScenery[code],root=new T.Group();root.name=code.toLowerCase()+'-'+study.name;
 root.userData={decorative:true,country:code};parent.add(root);
 const r=random(seedOf(code+'-landscape-detail')),b=new Builder(),segments=low?6:10;
 const box=(x:number,y:number,z:number,w:number,h:number,d:number,color=study.stone)=>b.add(new T.BoxGeometry(w,h,d),color,[x,y,z]);
 const rock=(x:number,y:number,z:number,s:number,color=study.stone)=>b.add(new T.IcosahedronGeometry(1,0),color,[x,y,z],[r()*.3,r()*3,.1],[s,s*.45,s*.7]);
 const stem=(x:number,y:number,z:number,h:number)=>b.add(new T.CylinderGeometry(.17,.3,h,segments),study.stone,[x,y+h/2,z]);
 const leaf=(x:number,y:number,z:number,size:number)=>b.add(new T.SphereGeometry(1,segments,4),study.foliage,[x,y,z],[0,r()*3,.3],[size,.17,size*.48]);
 // Leave the centre skyline open so the original monument remains the focal point.
 const positions=low?[.15,.85]:[.08,.25,.72,.92];
 positions.forEach((fraction,index)=>{
  const x=finish*fraction,z=-15-index%2*5,y=code==='MEX'?-3.4:-5.8;
  if(study.motif==='quay'){
   box(x,y,z,10,.7,4);box(x,y+.42,z,10,.14,4.2,study.accent);
   for(let i=0;i<5;i++){const px=x-4+i*2;stem(px,y-3,z+1.5,3);box(px,y+.8,z+1.2,.35,.65,.35,study.accent);}
   for(let i=0;i<3;i++)box(x+4.6+i*.55,y-.3-i*.3,z,1.1,.35,3,study.accent);
  }else if(study.motif==='rampart'){
   for(let row=0;row<3;row++){
    box(x,y+row*.65,z-row*.65,10-row*1.5,.65,4);
    for(let i=0;i<5-row;i++)box(x-4+i*1.8+row*.4,y+row*.65+.25,z+2-row*.65,1.65,.12,.13,study.accent);
   }
   for(const side of [-1,1])box(x+side*4,y+1,z-1,1,2,2,study.accent);
  }else if(study.motif==='forest'||study.motif==='mangrove'){
   rock(x,y-1,z,4);stem(x,y,z,study.motif==='forest'?7:4);
   for(let i=0;i<(low?4:7);i++){
    const a=i*Math.PI*2/7,dx=Math.cos(a)*2.8,dz=Math.sin(a)*2;
    b.strut(v3(x,y+2,z),v3(x+dx,y-1,z+dz),.16,study.stone,segments);
    leaf(x+dx*.5,y+3.6,z+dz,1.7);
    if(study.motif==='forest')leaf(x+dx,y+.6,z+dz,1.2);
   }
  }else if(study.motif==='limestone'){
   for(let i=0;i<5;i++){rock(x-4+i*2,y,z-i%2,2.2);box(x-4+i*2,y-.7,z,1.7,.18,2.3,study.accent);}
   for(let i=0;i<5;i++){const px=x-3+i*1.5;leaf(px,y+1,z,1.1);b.strut(v3(px,y+1,z),v3(px+.5,y-2,z+.5),.045,study.foliage,4);}
  }else if(study.motif==='reef'){
   for(let i=0;i<7;i++)rock(x-5+i*1.6,y-.6,z+(i%2)*1.5,1.5,i%2?study.stone:study.accent);
   for(let i=0;i<8;i++)leaf(x-4+i,y-.15,z+1.8,.75);
  }else{
   for(let i=0;i<5;i++){
    const px=x-4+i*2,h=.6+(i%3)*.45;
    rock(px,y+h*.2,z,h+1.5);
    box(px,y+h*.7,z,1.9,.12,1.8,study.accent);
    if(study.motif==='moraine')rock(px,y+h,z,1.1,study.accent);
    if(study.motif==='cascade')for(let j=0;j<3;j++)b.strut(v3(px+j*.25,y,z+1),v3(px+j*.3,y+1.4,z+1.1),.035,study.foliage,4);
   }
  }
 });
 b.mesh(root,vertexMaterial(.92),'batched-landscape-details');
 return root;
}
