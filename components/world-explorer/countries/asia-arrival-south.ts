import * as T from 'three';
import type { SouthAsiaCode } from '../../../lib/world-explorer/south-asia';
import type { SoutheastAsiaCode } from '../../../lib/world-explorer/southeast-asia';
import type { ArrivalArt, ArrivalStudy } from './asia-arrival';

function mangrove(a:ArrivalArt,x:number,z:number,h:number) {
  for(let i=0;i<7;i++){
    const t=i*.90;
    a.beam([x,1.05,z],[x+.46*Math.cos(t),.8,z+.46*Math.sin(t)],.095,'#715f47');
    a.beam([x+.46*Math.cos(t),.8,z+.46*Math.sin(t)],[x+1.12*Math.cos(t),-.1,z+1.12*Math.sin(t)],.075,'#776346');
  }
  a.foliage(x,.8,z,h,'#567850');
}

function sailboat(a:ArrivalArt,x:number,z:number,sail:boolean) {
  // Two tapered ends and a recessed gunwale make the hull readable in side view.
  a.oval(x,.34,z,2.65,.39,.64,'#83573d');
  a.oval(x,.59,z,2.37,.17,.52,'#503e31');
  for(const sign of [-1,1])a.beam([x+sign*1.85,.46,z],[x+sign*2.75,.95,z],.12,'#925d3a');
  if(sail){
    a.beam([x-.32,.49,z],[x-.32,3.95,z],.075,'#735b40');
    const shape=[[-.23,1.17],[-.23,3.72],[.53,3.39],[1.18,2.46],[1.42,1.29]];
    const sailShape=new T.Shape(shape.map(([sx,sy])=>new T.Vector2(sx,sy)));
    a.geometry.add(new T.ExtrudeGeometry(sailShape,{depth:.055,bevelEnabled:false}),'#b67846',[x,0,z]);
    for(let i=0;i<4;i++)a.beam([x-.22,1.42+i*.48,z+.07],[x+1.31-i*.25,1.53+i*.48,z+.07],.026,'#684b39');
  } else {
    a.block(x-.6,.48,z,2,.56,.8,'#a67447');a.roof(x-.6,1.04,z,2.35,1,.27,'#477d82');
    a.beam([x+1.6,.73,z],[x+3.38,-.02,z],.052,'#514d46');
  }
}

export const southeastArrivals:Record<SoutheastAsiaCode,ArrivalStudy>={
  BRN(a) {
    a.shore('#6f7153','#758d5a');a.foliage(-3,0,-.55,4.1,'#55764c');
    for(const x of [-.8,1.2])for(const z of [-.8,.8])a.beam([x,0,z],[x,4.3,z],.095,'#8d7759');
    for(let h=0;h<4;h+=1.34){
      a.beam([-.8,h,.8],[1.2,h+1.33,.8],.062,'#ab9873');
      a.beam([1.2,h,.8],[-.8,h+1.33,.8],.062,'#ab9873');
    }
    a.block(.2,3.4,0,3,.2,2.15,'#957956');
    for(const z of [-.8,.8])a.beam([-.8,4.3,z],[1.2,4.3,z],.056,'#c0aa7d');
  },
  KHM(a) {
    a.shore('#7c8069','#928f72');
    for(let i=0;i<4;i++) {
      const x=-2.7+i*1.8;
      a.block(x,0,0,.8,.28,1.02,'#a69c80');a.block(x,.28,0,.62,1.83,.85,'#928b72');
      a.block(x,2.11,0,.83,.3,1,'#b1a383');
    }
    for(let i=0;i<4;i++)a.block(0,2.4+i*.21,0,6.35-i*.29,.22,1.58-i*.25,i%2?'#a0977a':'#807f68');
    a.foliage(-3.9,0,-1.2,3.7,'#526f4e');
  },
  IDN(a) {
    // An eroded cone in the Bromo sand sea, with an open crater lip.
    a.shore('#847d73','#a29a8b');
    for(let i=0;i<13;i++){
      const t=i*2*Math.PI/13,x=Math.cos(t)*1.65,z=Math.sin(t)*1.05,h=2.2+.3*Math.sin(t*3);
      a.outcrop(x,z,1.38,.85,[[0,1.42],[h*.56,.72],[h,.35]],['#847c70','#988b78'],i);
    }
  },
  LAO(a) {
    a.shore('#828a6c','#94a47c');
    for(let i=0;i<3;i++){
      const y=i*.66,z=.95-i*1.15,w=2.9-i*.29;
      const x=(i-1)*.45;
      a.outcrop(x,z,w,w*.48,[[-.7,1.07],[y-.09,1],[y+.13,1.02],[y+.19,.98]],
        ['#acaa88','#b9b797','#d3caae'],i+3);
      a.water(x,y+.23,z,w*.95,w*.43,'#59a99e');
      // A lip and a thin falling curtain connect consecutive mineral pools.
      const lip=z+w*.44;
      for(let j=0;j<13;j++){
        const u=j/12,dx=(u-.5)*1.65,bend=.12*Math.cos(u*Math.PI*2);
        a.beam([x+dx,y+.25,lip-.24+bend],[x+dx,y+.16,lip+bend],.078,'#a7dcd1');
        a.beam([x+dx,y+.16,lip+bend],[x+dx+.04,y-.36,lip+.12+bend],.071,j%4?'#99d4c9':'#d3e7db');
      }
    }
    a.foliage(-3.3,0,-1,3.25,'#50794d');
  },
  MYS(a) {
    for(const [x,z,h,r] of [[-2,-.8,2.4,1.75],[.1,-1.2,5,1.25],[1.7,0,3.6,1.4]]){
      a.outcrop(x,z,r,1.4,[[-11,1.4],[.5,1],[h*.76,.55,.3],[h,.13,.61]],['#717d73','#858e91','#acb0aa'],h);
    }
    a.foliage(-2.6,1.1,0,1.65,'#64784d');
  },
  MMR(a) {
    a.shore('#967357','#ae8a66');
    for(const [x,z,s] of [[-1.7,-.3,1.08],[1.8,.2,.69]]){
      for(let i=0;i<3;i++)a.block(x,i*.32*s,z,(3-i*.41)*s,.34*s,(2.4-i*.32)*s,i%2?'#a65f48':'#be7753');
      a.drum(x,.96*s,z,1.04*s,.52*s,1.15*s,'#b96c4d',12);
      for(let i=0;i<4;i++)a.drum(x,(2.11+i*.19)*s,z,(.65-i*.12)*s,(.54-i*.12)*s,.2*s,'#c78a5c',12);
      a.drum(x,2.87*s,z,.18*s,.01,.84*s,'#ab784f',10);
    }
  },
  PHL(a) {
    for(let i=0;i<5;i++){
      const y=i*.48,z=1.1-i*.8,x=-.4+Math.sin(i*.85)*.85,w=4.5-i*.43;
      a.outcrop(x,z,w,1.5,[[-10,1.09],[y-.16,1],[y,.985]],['#817856','#7f9c51'],1);
      a.water(x,y+.065,z,w*.73,.69,'#94b593');
      for(let j=-4;j<=4;j++)a.drum(x+j*w*.17,y+.09,z+.39,.035,.006,.18,'#638041',4);
    }
  },
  SGP(a) {
    a.block(0,-12,0,6.9,12,3.1,'#9daaa0');
    for(const [x,z,h] of [[-1.8,-.5,4.55],[1.6,.1,3.5]]){
      a.drum(x,0,z,.47,.29,h*.72,'#596f61',12);
      for(let i=0;i<12;i++){
        const t=i*Math.PI/6,dx=Math.cos(t),dz=Math.sin(t);
        a.beam([x+dx*.31,h*.35,z+dz*.31],[x+dx*.54,h*.71,z+dz*.54],.047,'#9c738a');
        a.beam([x+dx*.54,h*.71,z+dz*.54],[x+dx*1.62,h,z+dz*1.62],.062,'#a97693');
        a.beam([x+dx*1.62,h,z+dz*1.62],[x+Math.cos(t+Math.PI/6)*1.62,h,z+Math.sin(t+Math.PI/6)*1.62],.046,'#9b6d89');
      }
    }
  },
  THA(a) {
    a.shore('#718c78','#699793');a.water(.4,.06,.1,4.5,2.2,'#579c9d');
    sailboat(a,.65,.7,false);mangrove(a,-3,-1.1,2.8);
  },
  TLS(a) {
    a.shore('#c9b795','#dec9a1');a.water(-.45,.07,.45,3.85,1.6,'#68b6bc');
    for(let i=0;i<5;i++){
      const x=-2.6+i*1.05,z=-.1+Math.sin(i*2)*.45,c=i%2?'#b48772':'#b49b78';
      for(const dx of [-.35,.1,.38]){a.beam([x,0,z],[x+dx,.39+Math.abs(dx),z+.13],.07,c);a.beam([x+dx*.52,.31,z+.05],[x+dx*1.36,.55,z-.1],.045,c);}
    }
  },
  VNM(a) {
    a.shore('#547b79','#63979a');a.water(.2,.075,0,4.45,1.95,'#548f94');sailboat(a,0,.45,true);
    a.outcrop(-3,-1.2,1.1,.82,[[0,1.3],[.6,.86],[2.45,.7],[2.9,.37]],['#839280','#8f9a86','#657d5e'],3);
  },
};

export const southArrivals:Record<SouthAsiaCode,ArrivalStudy>={
  AFG(a) {
    a.shore('#a99980','#bfaf91');
    for(const [z,y,w] of [[-.9,1.45,3.2],[.05,.73,3.65],[1.1,.12,3.95]]){
      a.drum(0,-.4,z,w,w+.09,y+.4,'#d2bf9b',24,.35);
      a.water(0,y+.055,z,w*.94,w*.3,'#386d92');
    }
  },
  BGD(a) {
    a.shore('#776a56','#837660');a.water(.2,.09,.5,4.4,1.65,'#71958b');
    mangrove(a,-2.65,-.5,3.35);mangrove(a,1.7,-.45,2.9);
  },
  BTN(a) {
    a.shore('#777e68','#8c9476');a.block(.45,0,0,3.7,2.6,2.1,'#e1d7bd');
    for(const y of [.45,1.84,2.47])a.block(.45,y,0,3.81,.19,2.17,'#804c39');
    for(const x of [-.65,.45,1.55]){a.block(x,1,1.07,.65,.72,.07,'#764531');a.block(x,1.13,1.12,.34,.45,.06,'#4a4d45');}
    a.roof(.45,2.65,0,4.55,2.95,.94,'#995c43');a.foliage(-2.7,0,-.7,3.3,'#496a53','conifer');
  },
  IND(a) {
    a.block(0,-12,0,8.2,12,3.8,'#b7735a');
    a.block(0,0,0,7.9,.19,2.8,'#d39b77');a.block(0,.191,0,5.9,.07,1.18,'#75a8a2');
    for(const x of [-3.35,3.35])a.foliage(x,.18,0,2.9,'#486c4e','conifer');
    for(const x of [-1.8,0,1.8]){a.drum(x,.26,0,.19,.15,.17,'#e4d8bd');a.oval(x,.71,0,.065,.33,.065,'#cbe1d7');}
  },
  IRN(a) {
    a.block(0,-12,0,6,12,3.2,'#b69777');a.block(.75,0,0,3.7,1.4,2.5,'#c6a27d');
    a.oval(1.15,1.38,-.1,1.16,.7,1,'#d1b08a');
    a.block(-1.55,0,0,1.55,4,1.46,'#c6a280');
    for(const x of [-1.99,-1.55,-1.11])a.block(x,2.62,.74,.20,1.08,.06,'#675f51');
    for(const y of [2.4,3.89,4.12])a.block(-1.55,y,0,1.85,.14,1.7,'#dec5a1');
  },
  MDV(a) {
    a.shore('#a7c5b6','#78b8b7');a.water(0,.065,0,4.6,2.15,'#78c3c1');
    a.oval(.65,.13,-.25,2.9,.32,1.15,'#ebd9b2');
    a.beam([1.5,.27,-.42],[1.98,2.75,-.42],.13,'#9d8762');
    for(let i=0;i<8;i++){const t=i*Math.PI/4,dx=Math.cos(t),dz=Math.sin(t);
      a.beam([1.98,2.75,-.42],[1.98+dx*.71,3.01,-.42+dz*.71],.10,'#819455');
      a.oval(1.98+dx*.9,2.8,-.42+dz*.9,.77,.13,.24,'#6c8e59',-t);
    }
  },
  NPL(a) {
    // A trail footbridge spanning two rock shoulders behind the playable lane.
    for(const x of [-3.4,3.4]){
      a.outcrop(x,0,1.35,1.5,[[-11,1.4],[.55,1],[1.1,.8]],['#7d8381','#a5aaa2'],x);
      for(const z of [-.65,.65])a.beam([x,1,z],[x,2.55,z],.085,'#766e5a');
    }
    for(let i=0;i<17;i++){
      const t=i/16,x=(t-.5)*6.6,y=.65+.46*(2*t-1)**2;
      a.block(x,y,0,.37,.13,1.35,'#9d8464');
      if(i<16)for(const z of [-.65,.65]){
        a.beam([x,y+1.19,z],[x+.4125,1.84+.46*(2*(i+1)/16-1)**2,z],.047,'#74766a');
        if(i%2===0)a.beam([x,y+.13,z],[x,y+1.19,z],.026,'#7e8276');
      }
    }
  },
  PAK(a) {
    for(const [x,z,h,tilt] of [[-2.7,-.7,3.5,.46],[-1.15,-1,5.4,.67],[.65,-.3,4.2,-.35],[2.35,-1.15,4.85,.25]]){
      a.outcrop(x,z,1.25,1.4,[[-11,1.7],[.5,1.1],[h*.6,.62,tilt*.4],[h,.04,tilt]],['#8b8c83','#9a998c','#b0afa3'],x);
    }
  },
  LKA(a) {
    a.shore('#917d64','#90955f');
    for(const x of [-2.02,2.02]){a.block(x,0,-.1,3.35,.36,3.05,'#ab8267');a.block(x,.36,-.1,2.93,.055,2.6,'#78a39a');}
    a.block(0,.05,.04,.73,.41,3.76,'#c09473');
    for(const x of [-3.64,3.64])a.foliage(x,.1,-1.3,2.5,'#527348');
  },
};
