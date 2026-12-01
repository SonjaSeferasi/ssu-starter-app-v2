import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { completeAvatars } from '../lib/avatar-collection';
import { resolveDormAvatarStyle } from '../components/dormspace-3d/avatar-style';
import manifest from '../components/world-explorer/rigged-avatar-assets.json';

it('contains the rig, clips, and selectable Blender parts for all 126 Game Room looks', () => {
  const bytes = readFileSync('public' + manifest.shared.url);
  const glb = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
  expect(bytes.length).toBeLessThan(3_000_000);
  expect(glb.skins).toHaveLength(1);
  expect(glb.animations.map((entry: { name: string }) => entry.name).sort()).toEqual(Object.values(manifest.shared.clips).sort());
  expect(glb.extensionsRequired).toContain('KHR_draco_mesh_compression');
  const counts = new Map<string, number>();
  for (const node of glb.nodes) {
    if (node.mesh === undefined) continue;
    expect(node.skin).toBe(0);
    counts.set(node.name, glb.meshes[node.mesh].primitives.reduce((sum: number, primitive: { indices: number }) =>
      sum + glb.accessors[primitive.indices].count / 3, 0));
  }
  expect(completeAvatars).toHaveLength(126);
  for (const {id} of completeAvatars) {
    const style = resolveDormAvatarStyle({avatarId: id, outfitId: '', faceId: null}).style;
    let triangles = counts.get('Shared_body')!;
    for (const key of ['top', 'hair', 'bottom', 'glasses'] as const) {
      const variants: Record<string, string[]> = manifest.shared.variants[key];
      expect(variants[style[key]], id + ' ' + key).toBeDefined();
      for (const name of variants[style[key]]) {
        expect(counts.has(name), id + ' ' + name).toBe(true);
        triangles += counts.get(name)!;
      }
    }
    expect(triangles, id).toBeLessThan(20_000);
  }
});
