import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

// Small painted dioramas share one material and one draw call per site.
const sites = [
  ['paris',2.294,48.858], ['london',-.125,51.501], ['rome',12.492,41.89],
  ['liberty',-74.045,40.689], ['bridge',-122.478,37.82],
  ['rio',-43.21,-22.952], ['andes',-72.545,-13.163], ['giza',31.134,29.979],
  ['savanna',34.82,-2.33], ['agra',78.042,27.175], ['fuji',138.727,35.361],
  ['sydney',151.215,-33.857], ['ice',166.8,-77.5],
] as const;

export function addLandmarks(world:T.Group, point:(lng:number,lat:number,r:number)=>T.Vector3) {
  const material = new T.MeshStandardMaterial({vertexColors:true,roughness:.85});
  const up = new T.Vector3(0,1,0);
  for(const [site,lng,lat] of sites) {
    const parts:T.BufferGeometry[]=[];
    function shape(geometry:T.BufferGeometry,color:string,x:number,y:number,z:number,sx=1,sy=1,sz=1,angle=0) {
      let g=geometry;
      if(geometry.index){g=geometry.toNonIndexed();geometry.dispose();}
      g.deleteAttribute('uv');
      g.scale(sx,sy,sz);g.rotateZ(angle);g.translate(x,y,z);
      const tint=new T.Color(color), values=new Float32Array(g.getAttribute('position').count*3);
      for(let i=0;i<values.length;i+=3)tint.toArray(values,i);
      g.setAttribute('color',new T.BufferAttribute(values,3));parts.push(g);
    }
    const box=(c:string,x:number,y:number,z:number,w:number,h:number,d:number,angle=0)=>shape(new T.BoxGeometry(w,h,d),c,x,y,z,1,1,1,angle);
    const cone=(c:string,x:number,y:number,z:number,b:number,t:number,h:number,n=8)=>shape(new T.CylinderGeometry(t,b,h,n),c,x,y,z);
    const oval=(c:string,x:number,y:number,z:number,w:number,h:number,d:number)=>shape(new T.SphereGeometry(1,8,5),c,x,y,z,w,h,d);
    const bar=(c:string,a:number[],b:number[],r:number)=>{
      const start=new T.Vector3(...a),end=new T.Vector3(...b),dir=end.clone().sub(start),mid=start.add(end).multiplyScalar(.5);
      const g=new T.CylinderGeometry(r,r,dir.length(),5);
      g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up,dir.normalize()));shape(g,c,mid.x,mid.y,mid.z);
    };
    const stone='#efc793',gold='#ffc84f',white='#fff3d9',copper='#63bdb0',red='#df4e35',leaf='#58893a';
    if(site==='paris'){
      for(const x of [-.32,.32])for(const z of [-.22,.22])bar('#e8a14d',[x,0,z],[x*.28,.64,z*.3],.055);
      box(gold,0,.37,0,.5,.065,.37);box(gold,0,.68,0,.25,.06,.19);cone('#e2a045',0,.89,0,.11,.01,.46,4);
    }else if(site==='london'){
      box('#ad7444',0,.37,0,.27,.72,.25);box(stone,0,.77,0,.34,.22,.29);
      for(const z of [-.151,.151])oval(white,0,.79,z,.09,.09,.012);
      box('#493731',0,.809,.165,.012,.072,.01);box('#493731',.019,.778,.165,.046,.014,.01);
      cone('#49786d',0,.97,0,.245,.04,.24,4);cone(gold,0,1.14,0,.044,0,.17,5);
    }else if(site==='rome'){
      for(let i=0;i<17;i++){
        const a=i/17*Math.PI*2,x=Math.cos(a)*.47,z=Math.sin(a)*.31,h=i<10?.4:.61;
        box(stone,x,h/2,z,.103,h,.098);
        for(const y of [.18,.39,h]){const cap=new T.BoxGeometry(.21,.06,.105);cap.rotateY(-a-Math.PI/2);shape(cap,'#f0bb80',x,y,z);}
      }
    }else if(site==='liberty'||site==='rio'){
      const c=site==='rio'?white:copper;
      cone(stone,0,.1,0,.28,.21,.2,4);cone(c,0,.46,0,.195,.092,.56,7);oval(c,0,.84,0,.095,.115,.09);
      if(site==='rio'){box(c,0,.69,0,1.02,.097,.14);box(c,0,.64,.005,.26,.17,.17);}
      else {bar(c,[.08,.64,0],[.22,1.01,0],.055);oval(gold,.22,1.11,0,.064,.112,.06);
        box('#4a9d8d',-.134,.57,.051,.14,.22,.09,-.25);
        for(let i=0;i<5;i++){const a=(i-2)*.52;bar(c,[0,.9,0],[Math.sin(a)*.16,.9+Math.cos(a)*.18,0],.018);}
      }
    }else if(site==='bridge'){
      box(red,0,.27,0,1.32,.06,.2);
      for(const x of [-.34,.34]){
        for(const z of [-.085,.085])box(red,x,.43,z,.06,.85,.065);
        for(const y of [.46,.67,.81])box(red,x,y,0,.07,.034,.24);
      }
      for(const z of [-.11,.11]){
        const xs=[-.67,-.34,-.17,0,.17,.34,.67],ys=[.28,.82,.59,.51,.59,.82,.28];
        for(let i=1;i<xs.length;i++)bar(red,[xs[i-1],ys[i-1],z],[xs[i],ys[i],z],.016);
        for(const i of [2,3,4])bar(red,[xs[i],.29,z],[xs[i],ys[i],z],.01);
      }
    }else if(site==='andes'){
      for(let i=0;i<5;i++){box(i%2?'#869b46':'#9eaf52',0,i*.09,0,1.1-i*.15,.11,.71-i*.09);}
      for(const x of [-.19,.04,.23]){box(stone,x,.48,.02,.15,.17,.17);cone('#986e43',x,.59,.02,.15,.018,.1,4);}
    }else if(site==='giza'){
      cone('#edb65c',-.17,.31,0,.58,0,.67,4);cone('#ffd87e',.32,.21,-.17,.38,0,.45,4);
      oval(stone,.33,.1,.34,.27,.12,.11);box('#d09954',.54,.22,.34,.15,.19,.17);oval('#f5c77b',.54,.34,.34,.09,.095,.08);
      for(const z of [.27,.4])box(stone,.53,.048,z,.35,.08,.063);
    }else if(site==='savanna'){
      bar('#82512c',[-.28,0,-.13],[-.27,.57,-.13],.057);
      for(const x of [-.51,-.27,-.04]){bar('#82512c',[-.27,.34,-.13],[x,.57,-.13],.032);oval(leaf,x,.6,-.13,.23,.10,.16);}
      oval('#ebba59',.34,.25,-.09,.14,.10,.08);bar('#e3a949',[.41,.27,-.09],[.48,.63,-.09],.044);oval('#ffce70',.51,.67,-.09,.085,.054,.052);
      for(const x of [.25,.42])for(const z of [-.14,-.05])bar('#c59448',[x,0,z],[x,.24,z],.024);
      oval('#8e99a0',-.03,.18,.26,.205,.14,.125);oval('#a1a9aa',.145,.22,.26,.12,.12,.11);oval('#77848a',.085,.25,.35,.095,.098,.026);
      for(const x of [-.14,.08])for(const z of [.19,.32])box('#89949a',x,.068,z,.057,.16,.052);
      bar('#909da4',[.224,.22,.26],[.25,.055,.29],.034);
    }else if(site==='agra'){
      box(white,0,.055,0,.94,.09,.62);box(white,0,.22,0,.49,.27,.38);
      oval(white,0,.42,0,.205,.185,.19);cone(gold,0,.66,0,.039,.002,.14);
      for(const x of [-.40,.40])for(const z of [-.23,.23]){cone(white,x,.29,z,.047,.028,.47);oval(gold,x,.54,z,.05,.064,.05);}
      box('#a9907d',0,.19,.197,.096,.17,.011);
    }else if(site==='fuji'){
      cone('#788ab2',-.12,.25,-.12,.53,0,.55,10);cone('#fff5e8',-.12,.46,-.12,.16,0,.16,10);
      for(const x of [.11,.40])box(red,x,.21,.25,.046,.43,.065);
      box(red,.255,.37,.25,.45,.046,.07);box('#503733',.255,.46,.25,.56,.045,.093);
      bar('#815941',[-.43,0,.22],[-.44,.33,.22],.032);
      for(const x of [-.52,-.40,-.32])oval('#ff97b0',x,.34,.22,.13,.115,.10);
    }else if(site==='sydney'){
      box(stone,0,.055,0,1.09,.105,.46);
      for(let i=0;i<5;i++){
        const sail=new T.SphereGeometry(1,10,6,0,Math.PI*.76,0,Math.PI*.55);
        sail.rotateY(i%2?.25:Math.PI+.25);
        shape(sail,white,-.38+i*.18,.11,i%2?.07:-.07,.205,.27+i*.052,.19,-.48);
      }
    }else {
      cone('#b0e1ff',0,.085,0,.6,.46,.16,7);
      for(const [x,s] of [[-.16,1],[.14,.72]]){
        oval('#243848',x,.19+.17*s,0,.12*s,.21*s,.10*s);oval(white,x,.18+.14*s,.065*s,.088*s,.153*s,.068*s);
        oval('#253545',x,.19+.39*s,.02,.092*s,.094*s,.084*s);oval('#ffc356',x,.19+.39*s,.10*s,.052*s,.031*s,.06*s);
      }
    }
    const geometry=mergeGeometries(parts)!;parts.forEach(part=>part.dispose());
    const mesh=new T.Mesh(geometry,material);mesh.name=site;
    mesh.position.copy(point(lng,lat,2.012));mesh.quaternion.setFromUnitVectors(up,mesh.position.clone().normalize());
    // Align the base to the surface and give the miniatures a slight illustrated tilt.
    const normal=mesh.position.clone().normalize(),east=new T.Vector3(0,1,0).cross(normal).normalize();
    mesh.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(east,normal,east.clone().cross(normal)));
    mesh.rotateX(-.38);
    mesh.scale.setScalar((site==='london'||site==='paris'||site==='rome')?.235:.285);
    world.add(mesh);
  }
}

