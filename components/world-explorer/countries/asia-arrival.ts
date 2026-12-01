import * as T from 'three';
import { Builder, pixelTexture, v3, vertexMaterial } from '../kit/common';
import { platformSurfaceY } from '../../../lib/world-explorer/platform-surface';
import type { EnvironmentContext } from './types';

type Point = [number, number, number];

/** Small scenic studies, batched by material beside the starting lane.
 * Positions passed to solid shapes refer to their foot, so layered shapes sit flush. */
export class ArrivalArt {
  readonly geometry = new Builder();
  readonly rock:Builder;

  constructor(texturedRock:boolean) {
    this.rock=texturedRock?new Builder(.52):this.geometry;
  }

  block(x:number, y:number, z:number, width:number, height:number, depth:number, color:string, turn=0) {
    this.geometry.add(new T.BoxGeometry(width,height,depth),color,[x,y+height/2,z],[0,turn,0]);
  }

  drum(x:number, y:number, z:number, bottom:number, top:number, height:number, color:string, sides=14, depth=1) {
    this.geometry.add(new T.CylinderGeometry(top,bottom,height,sides),color,[x,y+height/2,z],[0,0,0],[1,1,depth]);
  }

  oval(x:number,y:number,z:number,rx:number,ry:number,rz:number,color:string,turn=0) {
    this.geometry.add(new T.SphereGeometry(1,12,7),color,[x,y,z],[0,turn,0],[rx,ry,rz]);
  }

  beam(a:Point,b:Point,r:number,color:string) {
    this.geometry.strut(v3(...a),v3(...b),r,color);
  }

  // Offset successive rings but keep adjoining seams coincident. Strata wrap the
  // whole outcrop and the silhouette stays irregular even in a side-on camera.
  outcrop(x:number,z:number,width:number,depth:number,profile:readonly number[][],strata:readonly string[],seed=0) {
    const sides=24;
    const ring=(index:number,i:number):Point=>{
      const [y,radius,drift=0]=profile[index], a=2*Math.PI*i/sides;
      const r=radius*(1+.105*Math.sin(3*a+seed)+.065*Math.cos(5*a+seed)+.024*Math.sin(9*a+seed+y*.32));
      return [x+Math.cos(a)*width*r+drift,y+.10*Math.sin(2*a+seed)*radius,z+Math.sin(a)*depth*r];
    };
    for(let j=1;j<profile.length;j++){
      const vertices:number[]=[];
      for(let i=0;i<sides;i++){
        const a=ring(j-1,i), b=ring(j-1,i+1), c=ring(j,i+1), d=ring(j,i);
        vertices.push(...a,...d,...c,...a,...c,...b);
        if(j===profile.length-1) vertices.push(...d,...[x+(profile[j][2]??0),profile[j][0],z],...c);
      }
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
      g.computeVertexNormals();
      this.rock.add(g,strata[(j-1)%strata.length]);
    }
  }

  shore(color:string,top:string=color) {
    this.outcrop(0,0,5.6,2.8,[[-12,1.3],[-2,1.07],[-.22,1],[0,.92]],[color,color,top],1);
  }

  foliage(x:number,y:number,z:number,height:number,leaf:string,form:'broadleaf'|'conifer'|'cedar'|'umbrella'='broadleaf') {
    const bark='#77664e';
    this.drum(x,y,z,height*.063,height*.038,height*.76,bark,8);
    if(form==='conifer'){
      for(let k=0;k<3;k++) this.drum(x,y+height*(.23+k*.2),z,height*(.27-k*.052),.025,height*.4,leaf,12);
      return;
    }
    const flat=form==='umbrella'||form==='cedar';
    for(let i=0;i<7;i++){
      const angle=i*2.4, reach=height*(flat?.34:.21)*(1-i*.085);
      const bx=x+Math.cos(angle)*reach,bz=z+Math.sin(angle)*reach;
      const by=y+height*(form==='cedar'?.49+i*.072:.78+i*.031);
      this.beam([x,y+height*(flat?.36:.48),z],[bx,by,bz],height*.031,bark);
      this.oval(bx,by,bz,height*(flat?.28:.23),height*(flat?.08:.16),height*.23,leaf,angle);
    }
  }

  roof(x:number,y:number,z:number,w:number,d:number,h:number,color:string) {
    const g=new T.Shape();g.moveTo(-d/2,0);g.lineTo(0,h);g.lineTo(d/2,0);g.closePath();
    const roof=new T.ExtrudeGeometry(g,{depth:w,bevelEnabled:false});
    roof.rotateY(Math.PI/2);this.geometry.add(roof,color,[x-w/2,y,z]);
  }

  water(x:number,y:number,z:number,w:number,d:number,color:string) {
    this.oval(x,y,z,w,.075,d,color);
    for(let i=0;i<3;i++)this.oval(x+w*(i-1)*.37,y+.066,z+d*Math.sin(i*3.7)*.44,w*.16,.016,d*.05,'#b1d9d2');
  }
}

export type ArrivalStudy = (art:ArrivalArt)=>void;

const rockStudies=new Set(['CHN','PRK','MYS','KAZ','TJK','TKM','PAK','ISR','JOR','OMN','SAU','TUR']);
const waterStudies=new Set(['TLS','LAO','PHL','AFG','MDV','LKA','THA','VNM','IRQ','QAT','OMN','IND']);

// Neutral weathering leaves the authored mineral colours visible under every
// country's lighting. The periodic grain tiles around the exposed rock faces.
export function weatheredStone(){
  const grain=pixelTexture(96,(u,v,x,y)=>{
    const a=u*2*Math.PI,b=v*2*Math.PI;
    const seams=Math.cos(b*7+.85*Math.sin(a*2)+.35*Math.sin(a*5+b));
    const speckle=Math.sin(x*139.7+y*271.3)*4347.43;
    const value=235+9*Math.sin(a*3+b*2)+5*(speckle-Math.floor(speckle))-
      26*Math.max(0,seams)**8;
    return [value,value,value];
  });
  return vertexMaterial(.95,{map:grain,bumpMap:grain,bumpScale:.085});
}

export function mountArrival(parent:T.Object3D, context:EnvironmentContext, code:string, draw:ArrivalStudy, options:{drop?:number; texturedRock?:boolean}={}) {
  const { level }=context;
  const spawn=level.platforms.find(p=>p.id===level.spawn.platformId)!;
  const startX=spawn.x+level.spawn.offset;
  const texturedRock=options.texturedRock ?? rockStudies.has(code), art=new ArrivalArt(texturedRock);
  draw(art);
  const group=new T.Group();
  group.name=code.toLowerCase()+'-arrival';
  group.position.set(startX+5.5,platformSurfaceY(spawn,startX)-(options.drop ?? (waterStudies.has(code) ? 0.4 : 1.65)),-9.5);
  if(art.geometry.parts.length)art.geometry.mesh(group,vertexMaterial(.91)).castShadow=false;
  if(texturedRock&&art.rock.parts.length)art.rock.mesh(group,weatheredStone()).castShadow=false;
  parent.add(group);
  return group;
}
