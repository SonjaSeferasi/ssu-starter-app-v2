import * as T from 'three';
import { ArrivalArt, mountArrival, type ArrivalStudy } from './asia-arrival';
import type { CountryEnvironment } from './types';
import type { NorthAmericaCode } from '../../../lib/world-explorer/north-america';
import type { RemainingNorthAmericaCode } from '../../../lib/world-explorer/north-america-remaining';

// Scenic elements sit behind the collision lane. Each study is assembled once,
// shares its country's lighting, and is disposed with the environment root.
function arch(a:ArrivalArt,x:number,z:number,w:number,h:number,color:string) {
  const r=w*.33,spring=h-r-.18;
  const shape=new T.Shape();
  shape.moveTo(-w/2,0);shape.lineTo(-r,0);shape.lineTo(-r,spring);
  shape.absarc(0,spring,r,Math.PI,0,true);
  shape.lineTo(r,0);shape.lineTo(w/2,0);shape.lineTo(w/2,h);shape.lineTo(-w/2,h);shape.closePath();
  a.geometry.add(new T.ExtrudeGeometry(shape,{depth:.65,bevelEnabled:false,curveSegments:10}),color,[x,0,z]);
}
function palm(a:ArrivalArt,x:number,z:number,h:number){
  a.beam([x,0,z],[x+.22,h,z],h*.045,'#94866c');
  for(let i=0;i<9;i++){
    const angle=i*2.4,dx=Math.cos(angle),dz=Math.sin(angle);
    a.beam([x+.22,h,z],[x+.22+dx*.65,h+.27,z+dz*.65],.063,'#6a864d');
    a.oval(x+.22+dx*.99,h+.12,z+dz*.99,.86,.12,.23,i%2?'#597e4c':'#749358',-angle);
  }
}
function pier(a:ArrivalArt,w=6){
  for(const x of [-w*.43,0,w*.43])for(const z of [-.58,.58])a.drum(x,-8,z,.14,.14,8.35,'#796347',9);
  for(let i=0;i<15;i++)a.block((i-7)*w/15,0,0,w/15-.035,.19,1.66,'#a28864');
}
function hill(a:ArrivalArt,x:number,z:number,w:number,h:number,colors:string[],seed=0){
  a.outcrop(x,z,w,w*.72,[[-7,1.25],[0,1],[h*.4,.72],[h*.76,.39,.15],[h,.085,.23]],colors,seed);
}
function house(a:ArrivalArt,x:number,z:number,w:number,h:number,wall:string,roof:string){
  a.block(x,0,z,w,h,1.6,wall);a.roof(x,h,z,w+.34,1.98,.73,roof);
  for(const dx of [-.27,.27]){a.block(x+w*dx,.58,z+.811,.43,.69,.06,'#46615c');a.block(x+w*dx,.52,z+.85,.52,.09,.09,'#dfccb0');}
}
function mangrove(a:ArrivalArt,x:number,z:number,h:number){
  a.foliage(x,.8,z,h,'#51724b');
  for(let i=0;i<7;i++){
    const dx=Math.cos(i*.9),dz=Math.sin(i*.9);
    a.beam([x,1.45,z],[x+dx*.54,.96,z+dz*.54],.10,'#866b4f');
    a.beam([x+dx*.54,.96,z+dz*.54],[x+dx*1.15,-.22,z+dz*1.15],.077,'#776245');
  }
}
function falls(a:ArrivalArt,x:number,y:number,z:number,w:number,h:number){
  for(let i=0;i<15;i++){
    const dx=(i/14-.5)*w;
    a.beam([x+dx,y,z],[x+dx,y-.15,z+.18],w/26,'#c4e5de');
    a.beam([x+dx,y-.15,z+.18],[x+dx*1.06,y-h,z+.29],w/26,i%4?'#89c5bf':'#d0ebe3');
  }
}
function masonry(a:ArrivalArt,x:number,y:number,z:number,w:number,h:number,c:string){
  a.block(x,y,z,w,h,1,c);
  for(let row=1;row<4;row++){
    a.block(x,y+row*h/4,z+.505,w,.035,.018,'#8f8877');
    for(let j=1;j<=4;j++)a.block(x+w*((j-.5*(row%2))/5-.5),y+(row-1)*h/4,z+.505,.03,h/4,.02,'#958977');
  }
}
export const northArrivals:Record<NorthAmericaCode|RemainingNorthAmericaCode,ArrivalStudy>={
  CAN(a){a.shore('#87958c','#a9b8a8');a.water(0,.12,.35,3.4,1.27,'#62aaa7');for(const [x,h] of [[-3.3,3.8],[-2.4,2.7],[2.5,3.4]])a.foliage(x,0,-.8,h,'#3d665b','conifer');},
  USA(a){pier(a);for(const [x,h,c] of [[-1.8,1.17,'#965e4a'],[.34,1.17,'#617e89'],[.34,2.35,'#b89159'] ] as const){
    a.block(x,h-1,0,2,1,.98,c);for(let j=0;j<8;j++)a.block(x-.84+j*.24,h-.97,.5,.045,.94,.06,c);
  }a.beam([2.4,0,-.58],[2.4,3.8,-.58],.13,'#666e71');a.beam([2.4,3.8,-.58],[.6,3.8,-.58],.12,'#ac9064');},
  MEX(a){a.shore('#ad9e81','#baa98a');a.water(-.3,.10,.3,2.6,1.35,'#529d9b');for(const [x,z,h] of [[-3,-.8,1.8],[-1.8,-1.9,1.45],[1,-1.8,1],[2.8,-.6,1.27]])a.outcrop(x,z,1.3,1,[[0,1.2],[h*.7,.91],[h,.81]],['#b8ab90','#cebea1'],x);},
  GTM(a){a.shore('#777b57','#839661');for(let j=0;j<5;j++)a.block(-.3,j*.45,-.5,4.7-j*.68,.46,2.9-j*.42,'#a69c7e');a.block(-.3,2.25,-.5,1.45,1.17,1,'#bcad8c');a.block(-.3,2.25,.015,.48,.8,.045,'#665e4d');a.foliage(2.7,0,-1.3,3.6,'#597748');},
  CRI(a){for(const x of [-2.8,2.8]){a.foliage(x,-1,-.7,4.7,'#4c745b');for(const z of [-.55,.55])a.beam([x,-7,z],[x,2.1,z],.13,'#80735b');}
    for(let i=0;i<15;i++){const x=(i-7)*.39,y=.49+.38*(x/2.8)**2;a.block(x,y,0,.37,.13,1.13,'#a08e69');for(const z of [-.55,.55]){a.beam([x,y+1,z],[x+.39,.49+.38*((x+.39)/2.8)**2+1,z],.041,'#95896e');if(i%2===0)a.beam([x,y,z],[x,y+1,z],.026,'#a5987d');}} },
  JAM(a){a.shore('#9d967c','#bab397');for(let i=0;i<3;i++){const x=i*.27,z=.86-i*.94,h=i*.55,w=3.2-i*.33;a.outcrop(x,z,w,1.25,[[-2,1.1],[h-.1,1],[h+.15,.95]],['#b1a88b','#cfc6a7'],i);a.water(x,h+.21,z,w*.9,1,'#79b9ac');falls(a,x,h+.22,z+.94,1.5,.55);}},
  ATG(a){pier(a);for(const x of [-1.45,1.45]){a.beam([x,-.2,-.5],[x,4.25,-.5],.085,'#a38964');a.beam([x-1.16,.34,-.48],[x,4.08,-.48],.023,'#9d947d');a.beam([x,3.25,-.5],[x+.95,.32,-.5],.027,'#998c78');}a.oval(0,.51,.2,2.75,.41,.59,'#71533c');a.oval(0,.75,.2,2.41,.13,.49,'#443f35');},
  BHS(a){a.shore('#88b5ab','#73b9bd');a.water(0,.08,0,4.6,1.9,'#67b7b8');a.oval(-.37,.12,.1,3.45,.29,1.12,'#efe2bb',-.19);arch(a,1.35,-.3,2,1.52,'#c6bba3');},
  BRB(a){a.shore('#ab957f','#b8a388');masonry(a,0,0,0,3.4,2.2,'#b57760');a.block(0,2.2,0,1.35,1.47,1.1,'#d0b494');a.oval(0,3.02,.57,.39,.39,.06,'#f0dec0');a.beam([0,3.02,.65],[0,3.29,.65],.03,'#514f48');a.beam([0,3.02,.65],[.17,2.93,.65],.03,'#514f48');a.roof(0,3.66,0,1.64,1.45,.65,'#6c7973');},
  BLZ(a){a.shore('#879a77','#88b7a5');a.water(0,.09,0,4.5,1.95,'#66afac');mangrove(a,-2,-.48,2.6);for(let i=0;i<8;i++){const x=.3+i*.33,z=.55*Math.sin(i);for(const dx of [-.18,.23])a.beam([x,.08,z],[x+dx,.38+i%3*.13,z+.12],.068,i%2?'#ba957d':'#a39473');}},
  CUB(a){a.shore('#adad94','#bdb79d');for(const [i,c] of ['#be8977','#86aca1','#d6b577'].entries()){const x=(i-1)*1.83;arch(a,x,-.55,1.83,1.72,c);a.block(x,1.72,-.15,1.84,1.37,1.52,c);a.block(x,2.04,.63,.54,.89,.06,'#516c68');a.block(x,1.9,.83,1.48,.12,.55,'#dacdb6');for(let j=0;j<6;j++)a.block(x-.6+j*.24,2.02,1.07,.045,.42,.04,'#596868');a.block(x,2.44,1.07,1.36,.05,.055,'#596868');}},
  DMA(a){a.shore('#7c806e','#93937c');for(let i=0;i<7;i++){const ang=i*.87;a.oval(Math.cos(ang)*2.38,.41,Math.sin(ang)*1.24,1.18,.71,.75,'#a09980',ang);}a.water(0,.54,0,2.05,1.14,'#949e90');for(let i=0;i<5;i++)a.oval(Math.sin(i*2.3),.64,i*.19-.35,.19,.05,.15,'#d6d2ba');},
  DOM(a){a.shore('#9b927e','#ab9f87');masonry(a,0,0,-.35,5,1.6,'#bba98c');masonry(a,1.3,1.6,-.35,1.68,1.24,'#bcae92');for(const x of [.65,1.3,1.95])a.block(x,2.84,-.35,.29,.32,1,'#cabb9e');arch(a,-1.72,.28,1.9,1.73,'#d0bfa3');},
  SLV(a){a.shore('#928374','#ac9b84');for(const x of [-1.7,1.7])for(const z of [-.73,.73])a.beam([x,0,z],[x,2.12,z],.095,'#7f7159');a.roof(0,2.15,0,4.2,2.35,.68,'#a48b64');for(const x of [-1,1])a.block(x,0,0,.37,.87,1.42,'#b59b80');a.block(0,0,-.53,2.35,1,.37,'#bca084');},
  GRD(a){a.shore('#a28d72','#bdab88');for(const [x,z,w,h,c] of [[-2,-.4,1.78,1.6,'#dab491'],[0,-.8,2.02,2.03,'#b0bba5'],[2,.2,1.7,1.48,'#d7a782']] as const)house(a,x,z,w,h,c,'#ad6250');},
  HTI(a){a.outcrop(0,0,3.6,2,[[-8,1.5],[0,1.13],[1.1,.93]],['#777d69','#9a9c80']);masonry(a,-.65,1.1,0,3.4,2,'#989585');a.block(1.4,1.1,-.53,1.75,2.48,1.35,'#878674',-.58);for(const x of [-1.5,-.72,.06])a.block(x,2.21,.52,.15,.48,.045,'#54564c');},
  HND(a){a.shore('#847c66','#909974');for(let i=0;i<3;i++)a.block(-.15,i*.25,0,3-i*.42,.26,1.9-i*.31,'#aaa184');masonry(a,-.15,.75,0,.93,2.25,'#a69c82');for(let i=0;i<5;i++)for(const x of [-.36,.07])a.drum(x,1+i*.33,.55,.109,.13,.14,'#bcaf8d',5,.6);},
  NIC(a){a.shore('#789486','#74a69c');a.water(0,.08,0,4.25,1.82,'#649e9c');hill(a,-1.75,-.53,1.9,3.7,['#788761','#758054','#877e68']);hill(a,1.53,-.72,1.7,2.32,['#779360','#648452','#778363'],3);},
  PAN(a){for(const x of [-2,2])a.block(x,-7,0,.49,9.23,3.3,'#a6aaa0');for(const side of [-1,1]){const x=side*.92;a.block(x,-5,.24,2.1,6.62,.25,'#687f78',side*.27);for(let i=0;i<4;i++)a.block(x,.18+i*.33,.40,1.74,.06,.09,'#93a19a',side*.27);}a.block(0,-.17,-.65,3.55,.14,1.9,'#75a4a0');},
  KNA(a){a.outcrop(0,0,3,2,[[-8,1.6],[0,1.17],[1.15,.93]],['#798466','#869169']);for(const side of [-1,1])a.block(side*.98,1.14,0,2.35,1.18,.72,'#939582',side*.5);for(const x of [-1,1])a.drum(x,1.13,-.68,.37,.33,.58,'#635f51');},
  LCA(a){hill(a,-1.7,-.6,1.78,4.23,['#74935e','#587c53','#677e59'],2);hill(a,1.25,-1.3,1.52,3.3,['#71935d','#547953','#64855d'],4);},
  VCT(a){for(let i=0;i<9;i++){const t=i*.698,x=2.45*Math.cos(t),z=1.28*Math.sin(t);a.outcrop(x,z,1.13,.92,[[-7,1.4],[.4,1],[1.5+.55*Math.cos(t),.45]],['#847e71','#a69583'],i);}a.water(0,.52,0,1.8,.8,'#819587');},
  TTO(a){a.shore('#89856b','#86967b');a.water(0,.11,0,4,1.6,'#789c8f');mangrove(a,-1.9,-.45,3.15);for(let i=0;i<3;i++){const x=.54+i*.86,y=.92+.24*i;a.oval(x,y,0,.28,.14,.12,'#cf614e');a.beam([x+.18,y,0],[x+.25,y+.23,0],.058,'#ce614e');a.beam([x+.25,y+.23,0],[x+.43,y+.14,0],.03,'#504d41');for(const dx of [-.09,.09])a.beam([x+dx,y-.08,0],[x+dx,.12,0],.021,'#85685c');}},
};

export const southArrivals={
  BRA(a){a.shore('#6e785c','#79966e');a.water(-.3,.09,.65,3.5,1.15,'#759587');a.foliage(-1.4,0,-.5,4.8,'#4d7851');for(let i=0;i<7;i++){const t=i*.9;a.beam([-1.4,1.42,-.5],[-1.4+Math.cos(t)*1.32,.04,-.5+Math.sin(t)*1.32],.19,'#82775a');}palm(a,2,-1,3.15);},
  BOL(a){a.shore('#dad9c9','#eae8d7');a.water(.4,.08,.63,3.5,1.03,'#bad3d1');for(const [x,h] of [[-2.7,2.79],[-1.6,1.63],[2.91,2.05]]){a.drum(x,0,-.55,.21,.19,h,'#628364',12);a.oval(x,h,-.55,.19,.16,.19,'#6e916a');for(const sign of [-1,1]){a.beam([x,h*.46,-.55],[x+sign*.36,h*.57,-.55],.095,'#678564');a.drum(x+sign*.36,h*.57,-.55,.1,.092,h*.2,'#73916e',10);}}},
  URY(a){a.shore('#a09c88','#bdbaa5');house(a,-1.15,-.48,2.8,1.6,'#c3b496','#95735d');for(const [x,z] of [[1.4,.23],[2.64,-.61]])arch(a,x,z,1.4,2.05,'#ad9e86');for(let i=0;i<21;i++)a.oval((i%7-3)*.62,.075,1+Math.floor(i/7)*.23,.29,.083,.14,i%2?'#9b9c8e':'#aba99b');},
  PER(a){for(let i=0;i<4;i++){const y=i*.55,x=-.18*i,z=.85-i*.74;a.outcrop(x,z,3.75-i*.39,1.2,[[-6,1.2],[y-.12,1],[y+.13,.99]],['#98947d','#879659'],i*.24);for(let j=0;j<8-i;j++)a.block(x+(j-(7-i)/2)*.65,y-.15,z+.94,.61,.23,.32,'#aaa48b');}house(a,.1,-1.7,1.7,2.15,'#9b9781','#a18f67');},
  ARG(a){for(let i=0;i<8;i++){const x=(i-3.5)*.8,h=1.9+.67*Math.sin(i*1.8),z=.32*Math.sin(i*2.2);a.outcrop(x,z,.65,1.26,[[-6,1.32],[.35,1.11],[h-.31,.86],[h,.61,.1]],['#83b4c2','#a1cfda','#daece9'],i);}a.water(0,.03,1.15,3.6,.67,'#81aeb8');},
  CHL(a){a.shore('#b99b78','#cbb897');for(const [x,z,s] of [[-1.9,.13,1.22],[1.52,-.55,.83]]){a.drum(x,0,z,s*1.6,s*1.12,s*.48,'#c5b28e',20,.7);a.water(x,s*.52,z,s*.9,s*.55,'#79a6a0');for(let i=0;i<6;i++){const dx=.14*Math.sin(i*1.7);a.beam([x+dx,s*.54,z],[x+dx*2,s*(1.3+.26*(i%3)),z+.08*Math.cos(i)],.054,'#bedbd4');}}},
  COL(a){a.shore('#819064','#94a26f');for(const [x,z,h] of [[-2.45,-.35,5.75],[-.68,-1.05,4.63],[1.73,-.63,5.10],[3.04,.2,2.94]])palm(a,x,z,h);},
  ECU(a){a.shore('#515952','#62675a');a.water(.75,.1,.5,1.95,.92,'#648e88');for(let row=0;row<9;row++)for(let i=0;i<8;i++){const x=-3.25+i*.52,z=-.95+row*.19+.2*Math.sin(i*.8+row*.23);a.beam([x,.26,z],[x+.54,.24,z+.2*Math.cos(i*.8+row*.23)],.119,row%3?'#505754':'#656c62');}},
  GUY(a){a.shore('#938673','#90966b');for(const [x,z,s] of [[-2.5,-.4,1.05],[.25,.4,1.38],[2.6,-.68,.91]]){a.water(x,.29,z,.34*s,.27*s,'#778e74');for(let i=0;i<14;i++){
      const t=i*2.4,inner=i%3===0,h=s*(inner?1.28:1.48);
      const leaf=new T.Shape([new T.Vector2(-.07,0),new T.Vector2(-.19,h*.39),new T.Vector2(0,h),new T.Vector2(.19,h*.39),new T.Vector2(.07,0)]);
      const g=new T.ExtrudeGeometry(leaf,{depth:.04,bevelEnabled:false});
      g.rotateX(inner?.27:.76);g.rotateY(t);
      a.geometry.add(g,inner?'#a3a569':i%2?'#7d9654':'#8b9e62',[x+.1*Math.sin(t),.11,z+.1*Math.cos(t)]);
    }}},
  PRY(a){a.shore('#ac785b','#b18c66');for(const x of [-1.6,.02,1.64])arch(a,x,-.65,1.63,2.64,'#bd8769');for(const x of [-2.4,-.8,.83,2.44])a.block(x,0,-.1,.4,.34,.92,'#c59878');a.foliage(-3.4,0,-1.15,3.32,'#b77e95');},
  SUR(a){pier(a,6.7);for(const [x,w,h] of [[-1.61,2.43,2.25],[1.25,2.63,1.9]]){house(a,x,-.48,w,h,'#d8d7c6','#925b50');for(let i=1;i<9;i++)a.block(x,i*h/9,.33,w,.025,.025,'#b5b7a8');for(const dx of [-.27,.27])a.block(x+w*dx,.58,.375,.46,.69,.05,'#537565');}},
  VEN(a){a.outcrop(-.45,-.75,3.55,1.55,[[-7,1.2],[1.35,1],[2.75,.87],[3.68,.95],[3.87,.92]],['#876c60','#a38371','#8c7064','#7e9069'],.3);falls(a,-.38,3.85,.65,.33,3.63);a.foliage(2.78,-.23,.34,1.9,'#52764e');},
} satisfies Record<string,ArrivalStudy>;

export type AmericanCode = keyof typeof northArrivals | keyof typeof southArrivals;
const arrivals={...northArrivals,...southArrivals};
const waterline=new Set<AmericanCode>(['CAN','MEX','JAM','BHS','BLZ','DMA','NIC','PAN','TTO','BRA','BOL','CHL','ECU']);
const exposedStone=new Set<AmericanCode>(['MEX','JAM','DMA','HTI','NIC','KNA','LCA','VCT','PER','VEN']);
export function withAmericanArrival(environment:CountryEnvironment,code:AmericanCode):CountryEnvironment {
  return {...environment,mount(context){
    const mounted=environment.mount(context);
    mountArrival(mounted.root,context,code,arrivals[code],{
      drop:waterline.has(code) ? 0.27 : 0.95,
      texturedRock:exposedStone.has(code),
    });
    return mounted;
  }};
}
