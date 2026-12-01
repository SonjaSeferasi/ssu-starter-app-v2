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

/** Each run owns its pose, material overrides and mixer. Asset buffers stay cached. */
export function createRiggedAvatar(scene: THREE.Scene, {asset, gltf, style}: RiggedAvatarSource) {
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
    notices: [] as string[],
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
