import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { GameRoomData } from '../../lib/game-room';
import { resolveDormAvatarStyle, type DormAvatarStyle } from '../dormspace-3d/avatar-style';
import manifest from './rigged-avatar-assets.json';

type Motion = 'idle' | 'walk' | 'run' | 'jump';
const motions: Motion[] = ['idle', 'walk', 'run', 'jump'];
type ColorSlot = 'skin' | 'hairColor' | 'hijabColor' | 'topColor' | 'bottomColor';
type VariantSlot = 'hair' | 'top' | 'bottom' | 'glasses' | 'bodyShape';
const variantSlots: VariantSlot[] = ['hair', 'top', 'bottom', 'glasses', 'bodyShape'];
export type RiggedAvatarAsset = {
  url: string;
  avatarIds?: string[];
  clips: Record<Motion, string>;
  variants: Partial<Record<VariantSlot, Record<string, string[]>>>;
  materials: Partial<Record<ColorSlot, string[]>>;
};
const assets: Partial<Record<DormAvatarStyle['presentation'] | 'shared', RiggedAvatarAsset>> = manifest;
const cache = new Map<string, Promise<GLTF>>();

export type RiggedAvatarSource = { asset: RiggedAvatarAsset; gltf: GLTF; style: DormAvatarStyle };

export async function readRiggedAvatar(saved: GameRoomData | null): Promise<RiggedAvatarSource | null> {
  if (!saved) return null;
  const { style } = resolveDormAvatarStyle(saved);
  const asset = assets[style.presentation] ?? assets.shared;
  if (!asset || (asset.avatarIds && !asset.avatarIds.includes(saved.appearance?.avatarId ?? ''))) return null;
  let gltf = cache.get(asset.url);
  if (!gltf) {
    const draco = new DRACOLoader().setDecoderPath('/world-explorer/draco/');
    gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setDRACOLoader(draco)
      .loadAsync(asset.url).finally(() => draco.dispose());
    cache.set(asset.url, gltf);
    gltf.catch(() => cache.delete(asset.url));
  }
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const loaded = await Promise.race([
      gltf,
      new Promise<null>(resolve => { timeout = setTimeout(() => resolve(null), 4000); }),
    ]);
    return loaded && { asset, gltf: loaded, style };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

// The Campus rig's Head bone pivots at the neck. Fit the saved crop to the
// curved front of its face, behind the glasses, in the bone's local units.
function attachPhoto(head: THREE.Bone, image: HTMLImageElement) {
  const width = .083, height = .104;
  const geometry = new THREE.RingGeometry(0, 1, 48, 10);
  const { position, uv } = geometry.attributes;
  const aspect = (width / height) / (image.naturalWidth / image.naturalHeight);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i);
    const z = .012 + .089 * Math.sqrt(Math.max(0, 1 - .91 * (x * x + y * y)));
    position.setXYZ(i, x * width, y * height, z);
    uv.setXY(i, .5 + .5 * x * Math.min(1, aspect), .5 + .5 * y * Math.min(1, 1 / aspect));
  }
  geometry.computeVertexNormals();
  const texture = new THREE.Texture(image);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  const material = new THREE.MeshBasicMaterial({ map: texture, toneMapped: false, transparent: true, alphaTest: .02 });
  const face = new THREE.Mesh(geometry, material);
  face.name = 'saved-game-room-photo-face';
  face.position.y = .127;
  head.add(face);
  return () => {
    face.removeFromParent();
    geometry.dispose();
    material.dispose();
    texture.dispose();
  };
}

/** Each run owns its pose, material overrides and mixer. Asset buffers stay cached. */
export function createRiggedAvatar(scene: THREE.Scene, {asset, gltf, style}: RiggedAvatarSource, photo?: HTMLImageElement | null) {
  const character = clone(gltf.scene);
  const clips = motions.map(motion => gltf.animations.find(clip => clip.name === asset.clips[motion]));
  if (clips.some(clip => !clip || !clip.tracks.length)) return null;

  for (const slot of variantSlots) {
    const variants = asset.variants[slot];
    if (!variants) continue;
    const selected = variants[String(style[slot])];
    if (!selected) return null;
    const selectedNames = new Set(selected);
    for (const name of new Set(Object.values(variants).flat())) {
      const part = character.getObjectByName(name);
      if (!part) return null;
      part.visible = selectedNames.has(name);
    }
  }

  const tint = new Map<string, string>();
  for (const [slot, names] of Object.entries(asset.materials)) {
    const color = style[slot as ColorSlot];
    if (color) for (const name of names) tint.set(name, color);
  }
  const localMaterials = new Map<THREE.Material, THREE.Material>();
  let hasSkin = false;
  character.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    hasSkin ||= object instanceof THREE.SkinnedMesh;
    object.castShadow = object.receiveShadow = true;
    const paint = (material: THREE.Material) => {
      const color = tint.get(material.name);
      if (!color || !(material instanceof THREE.MeshStandardMaterial)) return material;
      const existing = localMaterials.get(material);
      if (existing) return existing;
      const replacement = material.clone();
      replacement.color.set(color);
      localMaterials.set(material, replacement);
      return replacement;
    };
    object.material = Array.isArray(object.material) ? object.material.map(paint) : paint(object.material);
  });
  const visibleBounds = new THREE.Box3();
  character.updateMatrixWorld(true);
  character.traverseVisible(object => {
    if (object instanceof THREE.Mesh) visibleBounds.union(new THREE.Box3().setFromObject(object, true));
  });
  const height = visibleBounds.max.y - visibleBounds.min.y;
  if (!hasSkin || !Number.isFinite(height) || height <= 0) {
    localMaterials.forEach(material => material.dispose());
    return null;
  }
  character.position.y -= visibleBounds.min.y;
  const head = character.getObjectByName('Head');
  const removePhoto = photo?.naturalWidth && photo.naturalHeight && head instanceof THREE.Bone
    ? attachPhoto(head, photo) : undefined;
  character.scale.x *= style.bodyWidth * (style.presentation === 'male' ? 1.1 : 1);
  const hero = new THREE.Group();
  const body = new THREE.Group();
  hero.name = 'rigged-game-room-explorer';
  hero.add(body);
  body.add(character);
  scene.add(hero);

  const mixer = new THREE.AnimationMixer(character);
  const actions = new Map(motions.map((motion, index) => {
    const action = mixer.clipAction(clips[index]!);
    if (motion === 'jump') {
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
    }
    return [motion, action];
  }));
  let active = actions.get('idle')!.play();
  return {
    hero, body, height,
    notices: photo !== undefined && !removePhoto
      ? ['Your saved photo could not be shown. The modeled face is being used.'] : [],
    animate(motion: Motion, seconds: number) {
      const next = actions.get(motion)!;
      if (active !== next) {
        active.fadeOut(.16);
        next.reset().setEffectiveWeight(1).fadeIn(.16).play();
        active = next;
      }
      mixer.update(seconds);
    },
    dispose() {
      removePhoto?.();
      hero.removeFromParent();
      mixer.stopAllAction();
      mixer.uncacheRoot(character);
      const skeletons = new Set<THREE.Skeleton>();
      character.traverse(object => {
        if (object instanceof THREE.SkinnedMesh) skeletons.add(object.skeleton);
      });
      skeletons.forEach(skeleton => skeleton.dispose());
      localMaterials.forEach(material => material.dispose());
    },
  };
}
