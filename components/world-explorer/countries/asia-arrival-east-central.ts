import type { NewEastAsiaCode } from '../../../lib/world-explorer/east-asia';
import type { CentralAsiaCode } from '../../../lib/world-explorer/central-asia';
import type { ArrivalStudy } from './asia-arrival';

export const eastArrivals:Record<NewEastAsiaCode|'JPN',ArrivalStudy>={
  CHN(a) {
    for(const [x,z,h,w] of [[-2,-1,7,1.3],[.2,-2,4.5,.85],[1.9,0,5.7,1.05]]){
      a.outcrop(x,z,w,w*.85,[[-11,1.6],[.6,1],[h*.43,.8],[h*.55,.93],[h-.5,.68],[h,.65]],
        ['#837e6a','#aaa589','#88816e','#b4aa90','#627952'],x);
      a.foliage(x,h,z,.95,'#527152');
    }
  },
  JPN(a) {
    // A low stone basin below the existing cherry grove leaves the bridge
    // and the waterfall visible through the gap in the starting island.
    a.oval(.45,.28,0,.87,.46,.72,'#82887b');
    a.water(.45,.706,0,.59,.46,'#739b91');
    a.beam([-.82,0,-.22],[-.82,1.32,-.22],.105,'#858a57');
    a.beam([-.94,1.24,-.22],[.13,1.07,-.04],.093,'#ada76e');
    a.beam([.12,1.04,-.04],[.15,.72,-.04],.025,'#b3d2cb');
    for(const [x,z,size] of [[-.45,.54,.31],[1.32,.18,.34],[.98,-.55,.28],[-1.06,.37,.24]]){
      a.oval(x,size*.32,z,size,size*.55,size*.77,'#909083',x);
    }
  },
  MNG(a) {
    a.shore('#8c9160','#9fa767');
    a.drum(-.6,0,0,2,1.98,1.35,'#e1d7ba',28);
    a.drum(-.6,1.35,0,2.04,.48,1.05,'#eee3c9',28);
    a.drum(-.6,2.4,0,.48,.39,.12,'#796750',16);
    for(const y of [.31,1.1])a.drum(-.6,y,0,2.01,2.01,.065,'#8b7762',28);
    a.block(-.6,0,1.96,.87,1.27,.16,'#a94d36');
    a.block(-.6,.1,2.06,.58,1,.055,'#d5914f');
    for(const x of [-.76,-.44])a.block(x,.26,2.1,.17,.68,.035,'#ab633c');
  },
  PRK(a) {
    const layers=['#53616e','#6c7d85','#47565f','#91a0a4'];
    // Broken lava beds expose dark and light strata around a shallow inlet.
    a.shore('#576575','#596a73');a.water(0,.1,.8,2.9,1.18,'#438498');
    for(const [x,z,h] of [[-3.1,-.8,2.8],[-1.8,-1.8,3.5],[.1,-2,2.5],[2.4,-1.2,2.1]]){
      a.outcrop(x,z,1.35,1.05,[[-1,1.1],[h*.43,1],[h*.59,.9],[h*.76,.96],[h,.74]],layers,h);
    }
  },
  KOR(a) {
    a.block(0,-12,0,7.4,12,3.6,'#596772');a.block(0,0,0,7.7,.19,3.8,'#afb9b7');
    // Terraced city roofs with illuminated window strips below the Namsan skyline.
    for(const [x,h,w,z] of [[-2.5,2.6,1.45,-.3],[-.8,3.7,1.3,-.7],[1.1,2.2,1.8,0],[2.6,1.5,.95,-.4]]){
      a.block(x,.19,z,w,h,1.4,'#66798b');a.block(x,h+.19,z,w+.14,.14,1.55,'#9ba6ac');
      for(let y=.56;y<h;y+=.48)a.block(x,y,z+.708,w*.76,.14,.045,'#edc99b');
    }
  },
};

export const centralArrivals:Record<CentralAsiaCode,ArrivalStudy>={
  KAZ(a) {
    for(const [x,z,h,w] of [[-3,-.5,3.6,1.65],[-.8,-1.4,5.1,1.4],[2.2,-.5,2.7,2]]){
      a.outcrop(x,z,w,1.65,[[-11,1.5],[.45,1.16],[h*.48,.87],[h*.66,.96],[h-.36,.58],[h,.62]],
        ['#964e38','#bf7049','#9e543a','#cc8355','#ac6545'],h);
    }
  },
  KGZ(a) {
    a.shore('#687769','#809361');a.water(.4,.08,.75,3.5,.8,'#6ba8a8');
    for(const [x,z,h] of [[-3,-.6,3.7],[-1.65,-1.2,2.8],[1.7,-.6,2.1],[2.8,-1.1,3.2]])
      a.foliage(x,0,z,h,'#496a51','conifer');
  },
  TJK(a) {
    // Talus below an angular, sparsely vegetated Pamir shoulder.
    a.outcrop(-.6,-.7,4,2.2,[[-11,1.5],[.5,1],[2.2,.78,.5],[4.5,.32,1],[5,.12,1.45]],
      ['#827d76','#9f9687','#958d81','#b7aea0'],4);
    for(let i=0;i<13;i++)a.oval(-3.5+i*.53,.15+(i%3)*.12,1.15+.42*Math.sin(i),.33+i%3*.09,.27,.32,'#9e988e',i);
  },
  TKM(a) {
    for(const [x,z,h] of [[-2.4,-1,4.1],[1.4,.1,2.75]]){
      a.outcrop(x,z,2.7,1.6,[[-11,1.4],[.1,1],[h*.25,.95],[h*.43,.88],[h*.55,.83],[h*.74,.77],[h*.85,.75],[h,.7]],
        ['#b77656','#e0ad7e','#ad6658','#e8cba5','#d18c72','#f3ddbb','#cfaa8e'],x);
    }
  },
  UZB(a) {
    // Tiled portal fragment with a recessed pointed arch and diamond mosaics.
    a.block(0,-12,0,7,12,2.8,'#b59a72');
    for(const x of [-1.85,1.85]){
      a.block(x,0,0,1,3.9,1.25,'#d1ac7a');a.block(x,.15,.64,.69,3.6,.12,'#387787');
      for(let i=0;i<5;i++)a.drum(x,.40+i*.64,.73,.25,.25,.23,i%2?'#85c1b4':'#d4b26e',4,.6);
    }
    a.block(0,3.85,0,4.7,.62,1.35,'#368798');
    for(const side of [-1,1])a.beam([side*1.39,2.05,.3],[0,3.79,.3],.19,'#609d9c');
    a.block(0,4.47,0,4.9,.18,1.4,'#dfc48d');
  },
};
