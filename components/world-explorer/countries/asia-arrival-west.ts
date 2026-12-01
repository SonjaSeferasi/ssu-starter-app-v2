import type { WestAsiaCode } from '../../../lib/world-explorer/west-asia';
import type { ArrivalStudy } from './asia-arrival';

export const westArrivals:Record<WestAsiaCode,ArrivalStudy>={
  ARM(a) {
    for(let i=0;i<10;i++)for(let row=0;row<2;row++){
      const h=2.3+2.5*Math.sin(i*.38+.21)+row*.65;
      a.drum(-3.35+i*.73+row*.36,-11,-row*.64,.437,.437,h+11,
        ['#747e7c','#8a938c','#929994'][(i+row)%3],6);
    }
  },
  AZE(a) {
    a.shore('#8c8678','#a29b8b');
    for(const [x,z,w,h] of [[-1.7,-.4,2,2.15],[1.8,.4,1.5,1.12]]){
      a.outcrop(x,z,w,w*.65,[[0,1.2],[h*.31,.76],[h*.83,.32],[h,.32]],['#928b7e','#a59d8e','#807a71'],x);
      a.water(x,h+.08,z,w*.29,w*.17,'#767770');
    }
  },
  BHR(a) {
    a.shore('#b19c7e','#c4b091');a.block(0,0,-.2,5.7,2.25,1.38,'#c6af8c');
    a.drum(-2.45,0,.03,1.2,.96,2.9,'#bda585',16);
    for(let i=0;i<6;i++)a.block(-1.6+i*.84,2.25,-.2,.45,.42,1.38,'#d2ba94');
    for(const x of [-2.8,-2.1,.8,1.7])a.block(x,1.21,x<0?.97:.507,.11,.56,.07,'#796b56');
  },
  CYP(a) {
    a.shore('#8c8870','#8c945e');
    for(const [x,z,w,h] of [[-1.2,-.5,3.05,1.85],[1.7,.46,2.3,1.47]]){
      a.block(x,0,z,w,h,1.7,'#b9aa93');a.roof(x,h,z,w+.35,2.1,.77,'#ad6951');
      for(const dx of [-.26,.26])a.block(x+dx*w,.57,z+.86,.43,.61,.055,'#637270');
    }
    a.foliage(-3.5,0,-.68,3.5,'#55704f','conifer');
  },
  GEO(a) {
    a.shore('#7e8270','#85966d');
    a.block(-.32,0,-.25,2.9,1.48,2.1,'#a69a84');a.roof(-.32,1.48,-.25,3.2,2.45,.62,'#766e61');
    for(const [x,z,h] of [[-2.05,.18,4.1],[1.78,-.75,3.28]]){
      a.block(x,0,z,1.24,h,1.22,'#a89c86');a.block(x,h-.79,z,1.42,.64,1.4,'#b3a58c');
      for(const dx of [-.31,.31])a.block(x+dx,h-.64,z+.71,.18,.33,.04,'#565449');
      a.roof(x,h-.12,z,1.6,1.65,.36,'#716b61');
    }
  },
  IRQ(a) {
    a.shore('#878065','#919170');a.water(0,.06,.3,4.3,1.8,'#759b91');
    // Bundled reed arches over a narrow marsh island.
    a.oval(0,.12,-.3,3.6,.32,1.13,'#a49670');
    for(let i=0;i<7;i++){
      const z=-1.03+i*.29;
      for(const sign of [-1,1]){
        a.beam([sign*2.25,.36,z],[sign*1.88,1.55,z],.10,'#b69b66');
        a.beam([sign*1.88,1.55,z],[sign*.91,2.43,z],.10,'#c6af7d');
        a.beam([sign*.91,2.43,z],[0,2.71,z],.10,'#b59b69');
      }
    }
    for(const x of [-3.6,3.2])for(let j=0;j<7;j++)a.beam([x+j*.1,0,-.5],[x+j*.12-.1,.85+j%3*.21,-.4],.034,'#8a985c');
  },
  ISR(a) {
    a.outcrop(0,-.5,4.4,2.5,[[-11,1.45],[.3,1.1],[1.1,.97],[1.6,.9],[1.94,.93],[2.9,.79],[3.13,.78]],
      ['#b29b78','#c9ae88','#b39e80','#d5bc95','#c0ac8c','#dbca9e'],2);
    for(const [x,z,w] of [[-1.7,-.2,1.65],[.1,-.8,1.45],[1.4,-.3,1.03]])a.block(x,3.13,z,w,.39,.27,'#c5b294');
  },
  JOR(a) {
    for(const [x,lean,h] of [[-2.48,.72,4.75],[2.38,-.69,4.05]]){
      a.outcrop(x,-.65,1.9,2,[[-11,1.6],[.42,1],[1.36,.85,lean*.15],[1.68,.91,lean*.25],[2.55,.78,lean*.6],[2.79,.86,lean*.78],[h,.72,lean]],
        ['#a86b57','#c8866d','#d3977b','#aa6d5c','#d49a7f','#b77c69'],x);
    }
  },
  KWT(a) {
    a.block(0,-12,0,7.5,12,2.7,'#b9b8a5');a.block(0,0,0,7.6,.19,2.9,'#d7cfb9');
    // Echo the blue-green tessellation of the tower spheres along the promenade.
    for(const x of [-2.7,.2,2.85]){
      a.drum(x,.19,0,.24,.14,2,'#cac8ba',12);
      for(let band=0;band<5;band++){
        const t=band/5*Math.PI,u=(band+1)/5*Math.PI;
        a.drum(x,2.19+.50*(1-Math.cos(t)),0,Math.max(.01,.5*Math.sin(t)),Math.max(.01,.5*Math.sin(u)),.5*(Math.cos(t)-Math.cos(u)),['#427d8b','#72a2a0','#568c9a','#659895','#498093'][band],16);
      }
    }
    for(let x=-3;x<3;x+=2)a.block(x+.4,.38,.9,1.38,.16,.32,'#8a8170');
  },
  LBN(a) {
    a.shore('#8b8d78','#8b986d');a.foliage(-1.35,0,-.35,5.1,'#496b54','cedar');
    a.foliage(2.55,0,-.85,2.9,'#617a5c','cedar');
    a.outcrop(2,.75,1,.65,[[-.3,1.2],[.33,.98],[.72,.69]],['#b1aa93','#c4bda9']);
  },
  OMN(a) {
    a.shore('#bbad90','#cbbb9e');a.water(0,.09,.2,3,1.5,'#65b1a9');
    for(const [x,z,w,h] of [[-2.95,-.5,1.52,2.8],[2.7,-.8,1.65,2.2],[-.8,-1.85,1.58,1.1]]){
      a.outcrop(x,z,w,1.15,[[0,1.2],[h*.45,.97],[h*.64,1.01],[h,.74]],['#b8ac97','#d7c7a9','#c7b9a1'],x);
    }
  },
  QAT(a) {
    a.shore('#71918e','#679a9a');a.water(0,.07,0,4.55,1.9,'#6da2a2');
    a.oval(0,.42,.2,3,.5,.78,'#855e41');a.oval(0,.74,.2,2.56,.17,.63,'#594936');
    a.beam([-2.1,.6,.2],[-3.17,1.41,.2],.12,'#9a7050');
    a.beam([.45,.75,.2],[.3,4.07,.2],.083,'#8d7551');
    a.beam([-1.95,1.52,.2],[1.55,3.68,.2],.075,'#866d4e');
    // Furled lateen sail, with stays distinct against the modern skyline.
    a.beam([-1.76,1.54,.2],[1.36,3.48,.2],.13,'#decbb0');
    for(const x of [-2.2,2.25])a.beam([.3,4.06,.2],[x,.81,.2],.022,'#7d715e');
  },
  SAU(a) {
    a.outcrop(-1,-.35,2.75,1.65,[[-11,1.4],[.3,1.18],[2.05,.88,.24],[3.3,1,.52],[4.55,.74,.28]],
      ['#b9815f','#c48d65','#a97254','#d39d76'],5);
    // Stepped crown on a rock-cut facade study, clear of the mirror puzzle.
    a.block(-.72,.14,1.18,2.16,2.03,.45,'#bf8a68');a.block(-.72,.15,1.418,.78,1.24,.04,'#705546');
    for(let i=0;i<4;i++)for(const side of [-1,1])
      a.block(-.72+side*(.17+i*.23),2.17,1.21,.25,(i+1)*.16,.4,'#d2a07b');
  },
  SYR(a) {
    a.shore('#af9776','#c1ac88');
    for(const [x,h] of [[-2.8,3.3],[-.82,3.3],[1.18,2.2],[3.1,.84]]){
      a.block(x,0,-.15,.96,.29,.95,'#cfbb96');a.drum(x,.29,-.15,.33,.26,h,'#cfb895',16);
      for(let i=1;i<4;i++)a.drum(x,.29+h*i/4,-.15,.333-i*.017,.333-i*.017,.035,'#b8a282',16);
      if(h>3)a.block(x,h+.29,-.15,.78,.27,.8,'#d9c5a2');
    }
    a.block(-1.81,3.86,-.15,3,.4,.85,'#c5b08d');
  },
  TUR(a) {
    for(const [x,z,h,r] of [[-2.7,-.7,3.3,1.18],[.05,-.63,4.3,1.4],[2.5,.15,2.75,1.02]]){
      a.outcrop(x,z,r,1.1,[[-11,1.65],[.3,1],[h*.72,.46],[h,.31]],['#b6a78e','#ccbea4','#c3b49a'],x);
      a.oval(x,h+.18,z,r*.73,.4,r*.68,'#998a77',x);
      a.oval(x,.82,z+.92,.22,.37,.05,'#827867');
    }
  },
  ARE(a) {
    a.block(0,-12,0,7.4,12,3.4,'#a1a6a3');a.block(0,0,0,7.54,.26,3.52,'#c7c9be');
    a.block(0,.26,.66,6.9,.065,1.35,'#82aaa9');
    for(const [x,h,w] of [[-2.5,1.85,.95],[-.95,3.6,1.22],[.72,2.65,1.16],[2.4,2.02,.98]]){
      a.block(x,.26,-.67,w,h,1,'#7599a4');
      for(let j=1;j<5;j++)a.block(x,.26+h*j/5,-.165,w,.058,.052,'#cad0c9');
      a.block(x+w*.25,.26,-.146,.075,h,.05,'#a9bdc1');
    }
  },
  YEM(a) {
    a.shore('#a6977d','#b6a98a');
    a.foliage(-1.4,0,-.45,4.7,'#567654','umbrella');a.foliage(2.35,0,.25,2.5,'#74885b','umbrella');
    for(const x of [-3,.42,3.1])a.oval(x,.15,.9,.52,.33,.42,'#b8b09a',x);
  },
};
