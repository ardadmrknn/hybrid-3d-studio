/** Round float normals and UVs to aid HTTP compression without altering mesh positions.
 *
 * Usage: node scripts/round_render_attributes.mjs source.glb optimized.glb
 */
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const [source, target] = process.argv.slice(2);
if (!source || !target || resolve(source) === resolve(target)) {
  throw new Error('Use separate source and output GLB files');
}
const file = await readFile(source);
const jsonLength = file.readUInt32LE(12);
const binaryStart = 28 + jsonLength;
assert.equal(file.toString('ascii', 0, 4), 'glTF');
assert.equal(file.readUInt32LE(4), 2);
assert.equal(file.readUInt32LE(8), file.length);
assert.equal(file.readUInt32LE(16), 0x4e4f534a);
assert.equal(file.readUInt32LE(binaryStart - 4), 0x004e4942);
assert.equal(file.readUInt32LE(binaryStart - 8), file.length - binaryStart);
const document = JSON.parse(file.subarray(20, 20 + jsonLength));
assert.equal(document.buffers.length, 1, 'Expected one embedded buffer');

const rounded = new Set();
function roundAccessor(accessorIndex, width, scale) {
  if (accessorIndex === undefined || rounded.has(accessorIndex)) return;
  const accessor = document.accessors[accessorIndex];
  const view = document.bufferViews[accessor.bufferView];
  assert.equal(accessor.componentType, 5126, 'Expected a float accessor');
  assert.equal(accessor.type, `VEC${width}`);
  assert.equal(accessor.byteOffset ?? 0, 0);
  assert.ok(!accessor.sparse && !accessor.min && !accessor.max, 'Expected a fully stored accessor without bounds');
  assert.equal(view.byteStride ?? width * 4, width * 4, 'Expected a tightly packed accessor');
  assert.equal(view.byteLength, accessor.count * width * 4);
  const start = binaryStart + (view.byteOffset ?? 0);
  const end = start + view.byteLength;
  for (let byte = start; byte < end; byte += 4) {
    const value = file.readFloatLE(byte);
    file.writeFloatLE(Math.round(value * scale) / scale, byte);
  }
  rounded.add(accessorIndex);
}

for (const mesh of document.meshes) {
  for (const primitive of mesh.primitives) {
    roundAccessor(primitive.attributes.NORMAL, 3, 2 ** 14);
    // The highest-resolution atlas is 4096 px, so UV error is at most 1/32 px.
    roundAccessor(primitive.attributes.TEXCOORD_0, 2, 2 ** 16);
  }
}
assert.ok(rounded.size > 0, 'No normal or texture-coordinate accessors found');
await writeFile(target, file);
