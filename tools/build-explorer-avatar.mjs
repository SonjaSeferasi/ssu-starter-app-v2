import {mkdir, writeFile} from 'node:fs/promises';
import {Group, LatheGeometry, Mesh, MeshStandardMaterial, SphereGeometry, SplineCurve, Vector2} from 'three';
import {MeshoptEncoder} from 'meshoptimizer';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';

globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend?.();
  }
};
const model = new Group();
const material = new MeshStandardMaterial();
const profile = (points, length) => {
  const curve = new SplineCurve(points.map(([x,y]) => new Vector2(x,y)));
  return new LatheGeometry(curve.getPoints(length).map(p => p.setX(Math.max(0,p.x))), 12);
};
const parts = {
  oval: new SphereGeometry(.5, 14, 9),
  limb: profile([[0,-.5],[.29,-.49],[.42,-.39],[.46,-.13],[.49,.14],[.48,.34],[.37,.45],[0,.5]], 12),
  torso: profile([[0,-.5],[.34,-.5],[.42,-.44],[.43,-.28],[.46,-.07],[.5,.23],[.46,.37],[.34,.46],[.18,.5],[0,.5]], 16),
  hair: profile([[0,-.5],[.19,-.45],[.33,-.29],[.44,-.05],[.5,.23],[.35,.44],[0,.5]], 10),
};
for (const [name, geometry] of Object.entries(parts)) {
  const mesh = new Mesh(geometry, material);
  mesh.name = name;
  model.add(mesh);
}
const target = new URL('../public/world-explorer/avatars/', import.meta.url);
await mkdir(target, {recursive:true});
const raw = Buffer.from(await new GLTFExporter().parseAsync(model, {binary:true}));
const jsonLength = raw.readUInt32LE(12);
const json = JSON.parse(raw.subarray(20, 20 + jsonLength).toString());
const original = raw.subarray(28 + jsonLength);
await MeshoptEncoder.ready;

const extension = 'EXT_meshopt_compression';
const chunks = [];
let offset = 0;
for (const [index, view] of json.bufferViews.entries()) {
  const accessor = json.accessors.find(candidate => candidate.bufferView === index);
  const count = accessor.count;
  const stride = view.byteLength / count;
  const source = original.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
  const mode = view.target === 34963 ? 'TRIANGLES' : 'ATTRIBUTES';
  const packed = Buffer.from(MeshoptEncoder.encodeGltfBuffer(source, count, stride, mode));
  view.buffer = 1;
  view.extensions = {[extension]: {buffer: 0, byteOffset: offset, byteLength: packed.length, byteStride: stride, count, mode}};
  const padded = Buffer.alloc((packed.length + 3) & ~3);
  packed.copy(padded);
  chunks.push(padded);
  offset += padded.length;
}
json.extensionsUsed = [extension];
json.extensionsRequired = [extension];
json.buffers = [{byteLength: offset}, {...json.buffers[0], extensions: {[extension]: {fallback: true}}}];
const text = Buffer.from(JSON.stringify(json));
const jsonChunk = Buffer.alloc((text.length + 3) & ~3, ' ');
text.copy(jsonChunk);
const header = Buffer.alloc(20);
header.write('glTF');
header.writeUInt32LE(2, 4);
header.writeUInt32LE(28 + jsonChunk.length + offset, 8);
header.writeUInt32LE(jsonChunk.length, 12);
header.write('JSON', 16);
const binHeader = Buffer.alloc(8);
binHeader.writeUInt32LE(offset);
binHeader.write('BIN', 4);
await writeFile(new URL('student-base.glb', target), Buffer.concat([header, jsonChunk, binHeader, ...chunks]));
