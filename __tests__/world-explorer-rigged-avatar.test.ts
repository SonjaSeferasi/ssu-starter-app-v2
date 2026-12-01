import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { expect, it } from 'vitest';
import { resolveDormAvatarStyle } from '../components/dormspace-3d/avatar-style';
import { createRiggedAvatar, type RiggedAvatarSource } from '../components/world-explorer/rigged-avatar';

it('clones a skeleton, animates and recolors it without changing the cached asset', () => {
  const source = new THREE.Group();
  const geometry = new THREE.BoxGeometry(.5, 1, .3);
  const vertexCount = geometry.getAttribute('position').count;
  const weights = new Float32Array(vertexCount * 4);
  for (let i = 0; i < weights.length; i += 4) weights[i] = 1;
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(weights.length), 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
  const material = new THREE.MeshStandardMaterial({ color: '#ffffff' });
  material.name = 'Top';
  const mesh = new THREE.SkinnedMesh(geometry, material);
  const root = new THREE.Bone();
  root.name = 'Hips';
  mesh.add(root);
  mesh.bind(new THREE.Skeleton([root]));
  source.add(mesh);
  const clips = { idle: 'Idle', walk: 'Walk', run: 'Run', jump: 'Jump' };
  const gltf = { scene: source, animations: Object.values(clips).map((name, index) =>
    new THREE.AnimationClip(name, 1, [new THREE.NumberKeyframeTrack('Hips.rotation[x]', [0, 1], [0, index / 3])]),
  ) } as unknown as GLTF;
  const style = resolveDormAvatarStyle({ outfitId: '', faceId: null, avatarId: 'campus-v4-female-2-1-natural' }).style;
  const fixture: RiggedAvatarSource = { gltf, style, asset: { url: '', clips, variants: {}, materials: { topColor: ['Top'] } } };
  const scene = new THREE.Scene();
  const player = createRiggedAvatar(scene, fixture)!;
  const second = createRiggedAvatar(scene, fixture)!;
  player.animate('run', .5);
  player.animate('jump', .25);
  expect(player.hero.getObjectByName('Hips')!.rotation.x).toBeGreaterThan(0);
  expect(second.hero.getObjectByName('Hips')!.rotation.x).toBeCloseTo(0);
  expect(root.rotation.x).toBeCloseTo(0);
  let paint = '';
  player.hero.traverse(object => {
    if (object instanceof THREE.SkinnedMesh && object.material instanceof THREE.MeshStandardMaterial) {
      paint = object.material.color.getHexString();
    }
  });
  expect('#' + paint).toBe(style.topColor);
  expect(material.color.getHexString()).toBe('ffffff');
  expect(createRiggedAvatar(scene, { ...fixture, gltf: { ...gltf, animations: [] } })).toBeNull();
  player.dispose();
  second.dispose();
  expect(scene.children).toHaveLength(0);
});
