import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { expect, it, vi } from 'vitest';
import { completeAvatars } from '../lib/avatar-collection';
import { gameRoomSamples } from '../lib/game-room';
import { createExplorerCharacter } from '../components/world-explorer/explorer-character';
import { explorerAvatarModels, readExplorerModel } from '../components/world-explorer/explorer-model';

it('maps every saved avatar to the cached asset and builds a bounded, skinned character', async () => {
  const bytes = await readFile('public/world-explorer/avatars/student-base.glb');
  expect(bytes.byteLength).toBeLessThan(1024 * 1024);
  const asset = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(Uint8Array.from(bytes).buffer, '');
  const load = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockRejectedValueOnce(new Error('Unavailable')).mockResolvedValue(asset);
  try {
    const firstLook = { ...gameRoomSamples, appearance: { outfitId: '', faceId: null, avatarId: completeAvatars[0].id } };
    expect(await readExplorerModel(firstLook)).toBeNull();
    expect(explorerAvatarModels.size).toBe(completeAvatars.length);
    const scene = new THREE.Scene();
    for (const avatar of completeAvatars) {
      expect(explorerAvatarModels.get(avatar.id)?.style.presentation).toBe(avatar.group);
      const saved = { ...firstLook, appearance: { ...firstLook.appearance, avatarId: avatar.id } };
      const model = await readExplorerModel(saved);
      expect(model, avatar.id).not.toBeNull();
      const character = createExplorerCharacter(scene, saved, undefined, model!.geometry);
      let triangles = 0;
      const limbs: THREE.SkinnedMesh[] = [];
      character.hero.traverse(object => {
        if (object instanceof THREE.Mesh) triangles += (object.geometry.index?.count ?? object.geometry.getAttribute('position').count) / 3;
        if (object instanceof THREE.SkinnedMesh) limbs.push(object);
      });
      expect(triangles, avatar.id).toBeLessThan(15_000);
      expect(limbs, avatar.id).toHaveLength(4);
      if (avatar === completeAvatars[0]) {
        const leg = limbs[1];
        const vertex = leg.geometry.getAttribute('position').count - 20;
        const before = leg.getVertexPosition(vertex, new THREE.Vector3());
        character.knees![0].rotation.x += .7;
        character.hero.updateMatrixWorld(true);
        const after = leg.getVertexPosition(vertex, new THREE.Vector3());
        expect(after.distanceTo(before)).toBeGreaterThan(.01);
      }
      character.dispose?.();
    }
    expect(load).toHaveBeenCalledTimes(2);
    expect(scene.children).toHaveLength(0);
  } finally {
    load.mockRestore();
  }
});
