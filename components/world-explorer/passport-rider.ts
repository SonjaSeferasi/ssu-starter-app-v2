import * as T from 'three';
import {createRiggedAvatar, type RiggedAvatarSource} from './rigged-avatar';

export function mountPassportRider(parent:HTMLElement, source:RiggedAvatarSource, reducedMotion:boolean, onLost:()=>void) {
  const scene=new T.Scene();
  const character=createRiggedAvatar(scene,source);
  if(!character)return null;
  let renderer:T.WebGLRenderer;
  try {renderer=new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power'});}
  catch {character.dispose();return null;}
  renderer.setPixelRatio(Math.min(1.35,window.devicePixelRatio));
  renderer.outputColorSpace=T.SRGBColorSpace;
  renderer.setClearColor(0,0);
  const canvas=renderer.domElement;
  canvas.style.cssText='width:100%;height:100%;display:block';
  canvas.setAttribute('aria-hidden','true');
  parent.append(canvas);
  const camera=new T.OrthographicCamera(-1,1,1,-1,.1,20);
  camera.position.set(2.35,1.82,5);
  camera.lookAt(.22,.78,0);
  scene.add(new T.HemisphereLight('#f2eaff','#99a5c4',2.65));
  const sun=new T.DirectionalLight('#fff1cc',2.2),rim=new T.DirectionalLight('#a5d8ff',1.4);
  sun.position.set(-3,5,5);rim.position.set(1,2,-3);scene.add(sun,rim);
  const bone=(name:string)=>character.hero.getObjectByName(name);
  const rotate=(name:string,x:number,z=0)=>{const joint=bone(name);joint?.rotateX(x);joint?.rotateZ(z);};
  rotate('ThighL',-1.22);rotate('ThighR',-1.12);
  rotate('ShinL',.86);rotate('ShinR',.98);
  rotate('ArmL',-.52,-.23);rotate('ForearmL',-.32);
  rotate('ArmR',-1.24,-.47);rotate('ForearmR',-.045);
  rotate('Spine',.12);
  character.hero.scale.setScalar(1.54/character.height);
  character.body.rotation.y=.77;
  character.hero.position.y=-.25;
  const head=bone('Head');
  const headBase=head?.rotation.y ?? 0;
  let frame=0,last=-Infinity,dead=false;
  const resize=()=>{
    const width=Math.max(1,parent.clientWidth),height=Math.max(1,parent.clientHeight),half=.85*width/height;
    camera.left=-half;camera.right=half;camera.top=.85;camera.bottom=-.85;
    camera.updateProjectionMatrix();renderer.setSize(width,height,false);renderer.render(scene,camera);
  };
  const observer=new ResizeObserver(resize);observer.observe(parent);resize();
  const loop=(time:number)=>{
    if(dead)return;
    if(time-last>=33){
      last=time;character.body.position.y=Math.sin(time*.0019)*.012;
      if(head)head.rotation.y=headBase+Math.sin(time*.0012)*.12;
      renderer.render(scene,camera);
    }
    frame=requestAnimationFrame(loop);
  };
  if(!reducedMotion)frame=requestAnimationFrame(loop);
  const lost=(event:Event)=>{event.preventDefault();onLost();};
  canvas.addEventListener('webglcontextlost',lost);
  return ()=>{
    dead=true;cancelAnimationFrame(frame);observer.disconnect();
    canvas.removeEventListener('webglcontextlost',lost);
    character.dispose();renderer.dispose();renderer.forceContextLoss();canvas.remove();
  };
}
