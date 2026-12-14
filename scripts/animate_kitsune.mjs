/** Bake Kitsune's Studio motion into an existing rigged GLB using Node.js 24+. */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Euler, MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import { applyKitsuneMotion, KITSUNE_CLIP_DURATIONS } from '../src/kitsune/kitsuneMotion.ts';

const [source, output] = process.argv.slice(2);
if (!source || !output || path.resolve(source) === path.resolve(output)) {
  throw Error('Usage: node scripts/animate_kitsune.mjs rigged.glb animated.glb');
}
const MOTION_SAMPLE_RATE = { idle: 30, walk: 60, wave: 60, hover: 30 };
const TARGET_HEIGHT = .96;
const file = await readFile(source);
const jsonLength = file.readUInt32LE(12);
const binStart = 28 + jsonLength;
if (file.toString('ascii', 0, 4) !== 'glTF' || file.readUInt32LE(4) !== 2 || file.length !== file.readUInt32LE(8) ||
    file.readUInt32LE(16) !== 0x4e4f534a || file.readUInt32LE(binStart - 4) !== 0x004e4942 ||
    file.readUInt32LE(binStart - 8) + binStart !== file.length) throw Error('Expected a complete glTF 2.0 binary');
const document = JSON.parse(file.toString('utf8', 20, 20 + jsonLength));
if (document.animations?.length) throw Error('Use the unanimated rig as the source');
const [skin] = document.skins;
const nodes = document.nodes;
const rigIndex = nodes.findIndex(node => node.name === 'kitsune_rig');
const mesh = nodes.find(node => Number.isInteger(node.skin));
if (!mesh || rigIndex < 0 || skin.joints.length !== 19) throw Error('Expected the Kitsune-09 19-bone rig');
const rig = nodes[rigIndex];
if (rig.matrix || rig.translation || rig.rotation || rig.scale) throw Error('Expected the identity rig organizer');
const primitive = document.meshes[mesh.mesh].primitives[0];
const positionAccessor = document.accessors[primitive.attributes.POSITION];
const min = new Vector3().fromArray(positionAccessor.min);
const max = new Vector3().fromArray(positionAccessor.max);
const scale = TARGET_HEIGHT / (max.y - min.y);
const studioOffset = min.clone().add(max).multiplyScalar(-.5 * scale);
studioOffset.y = -min.y * scale;

const parents = new Map(nodes.flatMap((node, id) => (node.children ?? []).map(child => [child, id])));
const bindWorld = new Map();
function getBindWorld(id) {
  if (bindWorld.has(id)) return bindWorld.get(id);
  const node = nodes[id];
  const matrix = node.matrix ? new Matrix4().fromArray(node.matrix) : new Matrix4().compose(
    new Vector3().fromArray(node.translation ?? [0, 0, 0]),
    new Quaternion().fromArray(node.rotation ?? [0, 0, 0, 1]),
    new Vector3().fromArray(node.scale ?? [1, 1, 1]),
  );
  if (parents.has(id)) matrix.premultiply(getBindWorld(parents.get(id)));
  bindWorld.set(id, matrix);
  return matrix;
}
function bindOrientation(id) {
  const orientation = new Quaternion();
  if (id !== undefined) getBindWorld(id).decompose(new Vector3(), orientation, new Vector3());
  return orientation.normalize();
}
const bindings = new Map(skin.joints.map(id => [nodes[id].name, {
  id,
  worldRotation: bindOrientation(id),
  inverseParentRotation: bindOrientation(parents.get(id)).invert(),
}]));

let bytes = file.length - binStart;
const binary = [file.subarray(binStart)];
function addAccessor(data, type, range) {
  const view = document.bufferViews.length;
  const values = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  document.bufferViews.push({ buffer: 0, byteLength: values.length, byteOffset: bytes });
  binary.push(values);
  bytes += values.length;
  const id = document.accessors.length;
  const count = data.length / (type === 'SCALAR' ? 1 : Number(type.at(-1)));
  document.accessors.push({ bufferView: view, componentType: 5126, count, type, ...range });
  return id;
}

const axis = new Euler(0, 0, 0, 'XYZ');
const rotation = new Quaternion();
const bodyRotation = new Quaternion();
const bodyPosition = new Vector3();
const translation = new Vector3();
document.animations = [];
for (const [name, duration] of Object.entries(KITSUNE_CLIP_DURATIONS)) {
  const samples = Math.ceil(duration * MOTION_SAMPLE_RATE[name]);
  const times = Float32Array.from({ length: samples + 1 }, (_, i) => (i / samples) * duration);
  const clip = { name, channels: [], samplers: [] };
  const input = addAccessor(times, 'SCALAR', { min: [0], max: [times.at(-1)] });
  let constantInput;
  const tracks = new Map();
  function record(id, trackPath, i, value) {
    const cardinality = trackPath === 'rotation' ? 4 : 3;
    const key = `${id}/${trackPath}`;
    if (!tracks.has(key)) tracks.set(key, { id, trackPath, cardinality, data: new Float32Array((samples + 1) * cardinality) });
    value.toArray(tracks.get(key).data, i * cardinality);
  }
  for (let i = 0; i <= samples; i++) {
    const time = i === samples ? 0 : (i / samples) * duration;
    applyKitsuneMotion(name, time, 0, false,
      (x, y, z) => bodyPosition.set(x, y, z),
      (x, y, z) => bodyRotation.setFromEuler(axis.set(x, y, z)),
      (name, x, y, z) => {
        const binding = bindings.get(name);
        if (!binding) throw Error(`Missing Kitsune joint ${name}`);
        axis.set(MathUtils.degToRad(x), MathUtils.degToRad(y), MathUtils.degToRad(z));
        rotation.setFromEuler(axis).premultiply(binding.inverseParentRotation).multiply(binding.worldRotation).normalize();
        record(binding.id, 'rotation', i, rotation);
      },
    );
    // Studio normalizes the model before posing the body. Apply the same transform in asset space.
    translation.copy(studioOffset).applyQuaternion(bodyRotation).sub(studioOffset).add(bodyPosition).multiplyScalar(1 / scale);
    record(rigIndex, 'rotation', i, bodyRotation);
    record(rigIndex, 'translation', i, translation);
  }
  for (const { id, trackPath, cardinality, data } of tracks.values()) {
    const original = nodes[id][trackPath] ?? (cardinality === 4 ? [0, 0, 0, 1] : [0, 0, 0]);
    if (data.every((value, i) => Math.abs(value - original[i % cardinality]) < 1e-6)) continue;
    const constant = data.every((value, i) => value === data[i % cardinality]);
    const timeAccessor = constant ? (constantInput ??= addAccessor(new Float32Array([0]), 'SCALAR', { min: [0], max: [0] })) : input;
    const values = constant ? data.subarray(0, cardinality) : data;
    const sampler = clip.samplers.length;
    clip.channels.push({ sampler, target: { node: id, path: trackPath } });
    clip.samplers.push({ input: timeAccessor, output: addAccessor(values, `VEC${cardinality}`), interpolation: 'LINEAR' });
  }
  document.animations.push(clip);
}

document.buffers[0].byteLength = bytes;
let json = Buffer.from(JSON.stringify(document));
json = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 0x20)]);
const header = Buffer.alloc(20);
header.write('glTF');
header.writeUInt32LE(2, 4);
header.writeUInt32LE(header.length + json.length + 8 + bytes, 8);
header.writeUInt32LE(json.length, 12);
header.writeUInt32LE(0x4e4f534a, 16);
const binHeader = Buffer.alloc(8);
binHeader.writeUInt32LE(bytes);
binHeader.writeUInt32LE(0x004e4942, 4);
await writeFile(output, Buffer.concat([header, json, binHeader, ...binary]));
console.log(document.animations.map(clip => `${clip.name} (${clip.channels.length} tracks)`).join(', '));
