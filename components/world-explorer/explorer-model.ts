import { Mesh } from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { completeAvatars } from '../../lib/avatar-collection';
import type { GameRoomData } from '../../lib/game-room';
import { resolveDormAvatarStyle } from '../dormspace-3d/avatar-style';
import type { ExplorerAvatarGeometry } from '../dormspace-3d/avatar-model';

const asset = '/world-explorer/avatars/student-base.glb';
export const explorerAvatarModels = new Map(completeAvatars.map(avatar => [
  avatar.id,
  { asset, fit: 'player-height', style: resolveDormAvatarStyle({avatarId: avatar.id, outfitId: '', faceId: null}).style },
] as const));
const parts = ['oval', 'limb', 'torso', 'hair'] as const;
const assets = new Map<string, Promise<ExplorerAvatarGeometry>>();

function loadGeometry(url: string) {
  const cached = assets.get(url);
  if (cached) return cached;
  const request = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url).then(({scene}) => {
    const geometries = {} as ExplorerAvatarGeometry;
    for (const part of parts) {
      const mesh = scene.getObjectByName(part);
      if (!(mesh instanceof Mesh)) throw new Error('Avatar asset is missing a required part.');
      mesh.geometry.userData.shared = true;
      geometries[part] = mesh.geometry;
    }
    return geometries;
  });
  assets.set(url, request);
  void request.catch(() => assets.delete(url));
  return request;
}

function bounded<T>(promise: Promise<T>, fallback: T, milliseconds: number): Promise<T> {
  return new Promise(resolve => {
    const timer = setTimeout(() => resolve(fallback), milliseconds);
    const finish = (value: T) => { clearTimeout(timer); resolve(value); };
    void promise.then(finish, () => finish(fallback));
  });
}

async function readPhoto(url?: string) {
  if (!url) return undefined;
  const photo = new Image();
  photo.crossOrigin = 'anonymous';
  photo.src = url;
  return bounded(photo.decode().then(() => photo), undefined, 2500);
}

export async function readExplorerModel(saved: GameRoomData | null) {
  if (!saved) return null;
  const id = saved.appearance?.avatarId;
  const entry = id ? explorerAvatarModels.get(id) : undefined;
  if (id && !entry) return null;
  const [geometry, photo] = await Promise.all([
    bounded(loadGeometry(entry?.asset ?? asset), null, 4500),
    readPhoto(saved.appearance?.photoFaceUrl),
  ]);
  // The animated rig can use the photo even if the fallback geometry timed out.
  return geometry || photo ? { geometry: geometry ?? undefined, photo } : null;
}
