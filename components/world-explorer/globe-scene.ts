import * as T from 'three';
import {addLandmarks} from './globe-landmarks';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import type {ContinentId, Country} from '../../lib/world-explorer/catalog';

type Destination = Pick<Country, 'code' | 'name' | 'lat' | 'lng' | 'continent' | 'iso2'>;
type Ring = number[][];
type Feature = {
  properties: {continent: string};
  geometry: {type: 'Polygon'; coordinates: Ring[]} | {type: 'MultiPolygon'; coordinates: Ring[][]};
};
export type GlobeController = {
  select: (id: ContinentId) => void;
  mark: (code:string | undefined) => void;
  setProgress: (completed: ReadonlySet<string>, route: readonly Destination[]) => void;
  setReducedMotion: (enabled: boolean) => void;
  destroy: () => void;
};

const regions = {
  'North America': ['north-america', '#73b678', -102, 38],
  'South America': ['south-america', '#3f9b6c', -62, -19],
  Europe: ['europe', '#b3c573', 20, 49],
  Africa: ['africa', '#d8ad63', 20, 9],
  Asia: ['asia', '#96bd72', 94, 32],
  Oceania: ['oceania', '#79bd78', 148, -20],
  Antarctica: ['antarctica', '#d6f0ff', 0, -76],
} as const satisfies Record<string, readonly [ContinentId, string, number, number]>;
const regionList = Object.values(regions);
const radius = 2;

function position(lng: number, lat: number, distance = radius) {
  const x = T.MathUtils.degToRad(lng), y = T.MathUtils.degToRad(lat);
  return new T.Vector3(Math.cos(y) * Math.cos(x), Math.sin(y), -Math.cos(y) * Math.sin(x)).multiplyScalar(distance);
}

function continentHitMap(features:Feature[]) {
  const index=document.createElement('canvas');
  index.width=1024;index.height=512;
  const hit=index.getContext('2d',{willReadFrequently:true})!;
  for(const feature of features){
    const region=regions[feature.properties.continent as keyof typeof regions];
    if(!region)continue;
    const polygons=feature.geometry.type==='Polygon'?[feature.geometry.coordinates]:feature.geometry.coordinates;
    hit.fillStyle='rgb('+((regionList.indexOf(region)+1)*24)+',0,0)';
    for(const polygon of polygons){
      hit.beginPath();
      for(const ring of polygon){
        ring.forEach(([lng,lat],i)=>{
          const x=(lng+180)/360*index.width,y=(90-lat)/180*index.height;
          if(i===0)hit.moveTo(x,y);else hit.lineTo(x,y);
        });
        hit.closePath();
      }
      hit.fill('evenodd');
    }
  }
  return (uv:T.Vector2)=>{
    const value=hit.getImageData(Math.min(index.width-1,Math.floor(uv.x*index.width)), Math.min(index.height-1,Math.floor((1-uv.y)*index.height)),1,1).data[0];
    return regionList[Math.round(value/24)-1]?.[0];
  };
}

/** A spherical Natural Earth atlas. Gameplay uses its own scene and renderer. */
export async function mountGlobe(parent:HTMLElement, destinations:readonly Destination[], signal:AbortSignal,
  onContinent:(id:ContinentId)=>void, onCountry:(destination:Destination)=>void):Promise<GlobeController> {
  const response = await fetch('/world-explorer/atlas-world.json', {signal});
  if (!response.ok) throw new Error('Globe data unavailable');
  const {features} = await response.json() as {features:Feature[]};
  signal.throwIfAborted();
  const loader=new T.TextureLoader();
  const images=await Promise.allSettled(['terrain','clouds'].map(name=>loader.loadAsync('/world-explorer/landing/'+name+'.webp')));
  function disposeTextures(){for(const image of images)if(image.status==='fulfilled')image.value.dispose();}
  const [terrain,weather]=images;
  if(signal.aborted||terrain.status!=='fulfilled'||weather.status!=='fulfilled'){
    disposeTextures();throw new Error('Globe textures are unavailable');
  }
  const map=terrain.value,cloudMap=weather.value;
  const surface=document.createElement('canvas');
  const context=surface.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'low-power'});
  if(!context){disposeTextures();throw new Error('WebGL is unavailable');}
  const renderer=new T.WebGLRenderer({canvas:surface,context,alpha:true});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.setClearColor(0x000000,0);
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute('role','application');
  canvas.setAttribute('aria-label','Interactive globe. Drag or use the arrow keys to rotate. Use the continent buttons to choose a destination.');
  const tooltip = document.createElement('output');
  tooltip.hidden = true;
  tooltip.className = 'globe-tooltip';
  parent.append(canvas,tooltip);

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(37,1,.1,40);
  const distanceForZoom=(zoom:number)=>Math.hypot(radius,radius*1.1/(Math.tan(T.MathUtils.degToRad(37/2))*zoom));
  camera.position.copy(position(94,29,distanceForZoom(1)));
  const controls = new OrbitControls(camera,canvas);
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.dampingFactor = .09;
  controls.minDistance = distanceForZoom(1.6);
  controls.maxDistance = distanceForZoom(.9);
  controls.autoRotateSpeed = 2/3;
  controls.rotateSpeed = .57;
  controls.zoomSpeed = .48;
  const world = new T.Group(), routes = new T.Group();
  scene.add(world, new T.HemisphereLight('#e5f4ff','#8199be',1.7));
  world.add(routes);
  const sun = new T.DirectionalLight('#ffebca',1.65);
  scene.add(sun);
  const hitContinent = continentHitMap(features);
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
  const globe = new T.Mesh(new T.SphereGeometry(radius,96,64),
    new T.MeshStandardMaterial({map, roughness:.72, metalness:.04}));
  world.add(globe);
  const atmosphere = new T.Mesh(new T.SphereGeometry(2.12,64,48), new T.ShaderMaterial({
    transparent:true, depthWrite:false, side:T.BackSide, blending:T.AdditiveBlending,
    vertexShader:'varying vec3 normalV; varying vec3 eye; void main(){vec4 p=modelViewMatrix*vec4(position,1.); eye=normalize(-p.xyz); normalV=normalize(normalMatrix*normal); gl_Position=projectionMatrix*p;}',
    fragmentShader:'varying vec3 normalV; varying vec3 eye;void main(){float edge=pow(max(0.,1.-abs(dot(normalize(normalV),normalize(eye)))),3.);gl_FragColor=vec4(.28,.66,1.,(1.-edge)*.3);}',
  }));
  world.add(atmosphere);

  const clouds=new T.Mesh(new T.SphereGeometry(2.018,64,40),new T.MeshBasicMaterial({map:cloudMap,transparent:true,opacity:.60,depthWrite:false}));
  world.add(clouds);
  const landmarks=new T.Group();world.add(landmarks);addLandmarks(landmarks,position);
  const pinGeo = new T.SphereGeometry(.033,10,7);
  const pins = new T.InstancedMesh(pinGeo,new T.MeshStandardMaterial({color:'#ffffff',roughness:.48}),destinations.length);
  const haloPositions=new Float32Array(destinations.length*3),haloColors=new Float32Array(destinations.length*3);
  const clock={value:0};
  const haloGeometry=new T.BufferGeometry();
  const haloMaterial=new T.ShaderMaterial({
    uniforms:{clock,viewport:{value:700}},transparent:true,depthWrite:false,vertexColors:true,
    vertexShader:'uniform float clock,viewport;varying vec3 tint;void main(){vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=viewport*.034/-p.z*(1.+.12*sin(clock*1.8));tint=color;}',
    fragmentShader:'varying vec3 tint;void main(){float d=length(gl_PointCoord-.5)*2.;float glow=pow(max(0.,1.-d),2.);float ring=1.-smoothstep(.025,.12,abs(d-.55));gl_FragColor=vec4(tint,glow*.75+ring*.55);}',
    blending:T.AdditiveBlending
  });
  const halos=new T.Points(haloGeometry,haloMaterial);world.add(halos);
  const matrix = new T.Matrix4();
  destinations.forEach((destination,i)=>{
    const location = position(destination.lng,destination.lat,2.032);
    location.toArray(haloPositions,i*3);
    pins.setMatrixAt(i,matrix.makeTranslation(location.x,location.y,location.z));
  });
  haloGeometry.setAttribute('position',new T.BufferAttribute(haloPositions,3));
  haloGeometry.setAttribute('color',new T.BufferAttribute(haloColors,3));
  pins.computeBoundingSphere();
  world.add(pins);
  const marker = new T.Mesh(new T.TorusGeometry(.076,.011,8,28),new T.MeshBasicMaterial({color:'#ffffff'}));
  marker.visible=false;world.add(marker);
  const highlight = new T.Vector3(0,0,1);
  let reduced = false, interacting = false, nextIdle = performance.now()+2200, frame = 0, dead = false;
  let selected = 'asia' as ContinentId;
  let turn: {from:T.Vector3; rotation:T.Quaternion; start:number} | null = null;
  let down: {x:number;y:number;pointer:number} | null = null;
  const pointer = new T.Vector2(), ray = new T.Raycaster();
  const pick = (event:PointerEvent) => {
    const bounds=canvas.getBoundingClientRect();
    pointer.set((event.clientX-bounds.left)/bounds.width*2-1,1-(event.clientY-bounds.top)/bounds.height*2);
    ray.setFromCamera(pointer,camera);
    const surface=ray.intersectObject(globe)[0];
    if (!surface?.uv) return {};
    const pin=ray.intersectObject(pins)[0];
    if (pin?.instanceId !== undefined && pin.distance <= surface.distance + .045) return {destination:destinations[pin.instanceId]};
    return {region:hitContinent(surface.uv)};
  };
  const onDown = (event:PointerEvent) => {
    if (!event.isPrimary) {down = null; return;}
    down = {x:event.clientX,y:event.clientY,pointer:event.pointerId};
    tooltip.hidden = true;
  };
  const onUp = (event:PointerEvent) => {
    const start = down;
    down = null;
    if (!start || event.pointerId !== start.pointer || Math.hypot(event.clientX-start.x,event.clientY-start.y)>6) return;
    const hit = pick(event);
    if (hit.destination) onCountry(hit.destination);
    else if (hit.region) onContinent(hit.region);
  };
  const onMove = (event:PointerEvent) => {
    if (down || event.pointerType !== 'mouse') {tooltip.hidden=true;return;}
    const {destination,region}=pick(event);
    const name=destination?.name ?? (region ? Object.keys(regions).find(key=>regions[key as keyof typeof regions][0]===region) : undefined);
    canvas.style.cursor=name?'pointer':'grab';
    tooltip.hidden=!name;
    if(name){
      tooltip.replaceChildren();
      if(destination?.iso2){const flag=document.createElement('img');flag.src='/world-explorer/flags/'+destination.iso2.toLowerCase()+'.svg';flag.width=20;flag.height=14;flag.alt='';tooltip.append(flag);}
      tooltip.append(document.createTextNode(name));
      tooltip.style.left=Math.max(66,Math.min(canvas.clientWidth-66,event.offsetX))+'px';
      tooltip.style.top=Math.max(32,event.offsetY)+'px';
    }
  };
  const onLeave=()=>{tooltip.hidden=true;};
  const onCancel=()=>{down=null;onLeave();};
  const onStart=()=>{interacting=true;turn=null;controls.autoRotate=false;};
  const onEnd=()=>{interacting=false;nextIdle=performance.now()+4000;};
  const keys=(event:KeyboardEvent)=>{
    const move:Record<string,[number,number]>={ArrowLeft:[-.19,0],ArrowRight:[.19,0],ArrowUp:[0,-.16],ArrowDown:[0,.16]};
    const delta=move[event.key];
    if(!delta)return;
    event.preventDefault();
    const spherical=new T.Spherical().setFromVector3(camera.position);
    spherical.theta+=delta[0];spherical.phi+=delta[1];spherical.makeSafe();
    turn=null;nextIdle=performance.now()+4000;
    camera.position.setFromSpherical(spherical);controls.update();
  };
  canvas.addEventListener('pointerdown',onDown);
  canvas.addEventListener('pointerup',onUp);
  canvas.addEventListener('pointermove',onMove);
  canvas.addEventListener('pointerleave',onLeave);
  canvas.addEventListener('pointercancel',onCancel);
  canvas.addEventListener('keydown',keys);
  controls.addEventListener('start',onStart);
  controls.addEventListener('end',onEnd);

  let dirty=true,visible=true;
  const invalidate=()=>{dirty=true;};
  controls.addEventListener('change',invalidate);
  const viewport=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;dirty=true;});
  viewport.observe(parent);
  const resize=()=>{
    dirty=true;
    const width=Math.max(1,parent.clientWidth),height=Math.max(1,parent.clientHeight);
    renderer.setSize(width,height,false);
    haloMaterial.uniforms.viewport.value=height*renderer.getPixelRatio()*3.7;
    camera.aspect=width/height;
    camera.fov=camera.aspect < 1 ? 37 / camera.aspect : 37;
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(parent);resize();
  const ease = new T.Quaternion(), lightOffset = new T.Vector3(3,4,4);
  let previous=performance.now();
  const animate=(time:number)=>{
    if(dead)return;
    frame=requestAnimationFrame(animate);
    if(!visible||document.hidden||(reduced&&!dirty&&!turn))return;
    if(turn) {
      const fraction=Math.min(1,(time-turn.start)/1000);
      ease.identity().slerp(turn.rotation,1-(1-fraction)**3);
      camera.position.copy(turn.from).applyQuaternion(ease);
      if(fraction===1)turn=null;
    }
    controls.autoRotate=!reduced&&!interacting&&!turn&&time>=nextIdle;
    const seconds=Math.max(0,Math.min(.08,(time-previous)/1000));previous=time;
    controls.update(seconds);
    if(!reduced){clock.value+=seconds;clouds.rotation.y+=seconds*.009;}
    sun.position.copy(lightOffset).applyQuaternion(camera.quaternion);
    for(const site of landmarks.children)site.visible=site.position.dot(camera.position)>radius*radius;

    renderer.render(scene,camera);dirty=false;
  };
  frame=requestAnimationFrame(animate);
  function clearRoute() {
    for(const line of [...routes.children] as T.Line[]) {
      routes.remove(line);
      line.geometry.dispose();
      (line.material as T.Material).dispose();
    }
  }
  const globeController:GlobeController = {
    select(id) {
      const region=regionList.find(item=>item[0]===id);
      if(!region)return;
      selected=id;
      const target=position(region[2],region[3],1);

      nextIdle=performance.now()+4000;
      if(reduced){turn=null;camera.position.copy(target.multiplyScalar(camera.position.length()));controls.update();return;}
      const from=camera.position.clone();
      turn={from,rotation:new T.Quaternion().setFromUnitVectors(from.clone().normalize(),target),start:performance.now()};
    },
    mark(code){
      dirty=true;
      const country=destinations.find(d=>d.code===code);marker.visible=!!country;
      if(country){const n=position(country.lng,country.lat,1);marker.position.copy(n).multiplyScalar(2.069);marker.quaternion.setFromUnitVectors(highlight,n);}
    },
    setProgress(completed,route) {
      dirty=true;
      const gold=new T.Color('#ffe483'), finished=new T.Color('#83eba8');
      for(let i=0;i<destinations.length;i++){
        const color=completed.has(destinations[i].code)?finished:gold;
        pins.setColorAt(i,color);color.toArray(haloColors,i*3);
      }
      haloGeometry.attributes.color.needsUpdate=true;
      if(pins.instanceColor) pins.instanceColor.needsUpdate=true;
      clearRoute();
      for(let i=1;i<route.length;i++){
        const previous=route[i-1],next=route[i];
        const a=position(previous.lng,previous.lat,1),b=position(next.lng,next.lat,1);
        const rotate=new T.Quaternion().setFromUnitVectors(a,b);
        const points=Array.from({length:37},(_,index)=>{
          const t=index/36;
          return a.clone().applyQuaternion(new T.Quaternion().slerp(rotate,t)).multiplyScalar(2.037+Math.sin(Math.PI*t)*.13);
        });
        const line=new T.Line(new T.BufferGeometry().setFromPoints(points),new T.LineDashedMaterial({color:'#ffdb68',dashSize:.062,gapSize:.045}));
        line.material.onBeforeCompile=shader=>{
          shader.uniforms.routeClock=clock;
          shader.fragmentShader='uniform float routeClock;\n'+shader.fragmentShader.replace('mod( vLineDistance, totalSize )','mod( vLineDistance - routeClock * 0.04 + 100.0 * totalSize, totalSize )');
        };
        line.computeLineDistances();routes.add(line);
      }
    },
    setReducedMotion(enabled){dirty=true;reduced=enabled;controls.enableDamping=!enabled;if(enabled&&turn)globeController.select(selected);},
    destroy() {
      if(dead)return;
      dead=true;cancelAnimationFrame(frame);observer.disconnect();viewport.disconnect();controls.removeEventListener('change',invalidate);controls.dispose();clearRoute();
      canvas.removeEventListener('pointerdown',onDown);canvas.removeEventListener('pointerup',onUp);
      canvas.removeEventListener('pointermove',onMove);canvas.removeEventListener('pointerleave',onLeave);
      canvas.removeEventListener('pointercancel',onCancel);canvas.removeEventListener('keydown',keys);
      const geometries=new Set<T.BufferGeometry>(),materials=new Set<T.Material>();
      scene.traverse(object=>{if(object instanceof T.Mesh){geometries.add(object.geometry);materials.add(object.material as T.Material);}});
      geometries.forEach(item=>item.dispose());materials.forEach(item=>item.dispose());haloGeometry.dispose();haloMaterial.dispose();disposeTextures();
      renderer.dispose();renderer.forceContextLoss();canvas.remove();tooltip.remove();
    },
  };
  return globeController;
}
