import * as THREE from 'three';

const TRIANGLES_PER_CHUNK = 96;
const WEIGHT_SUM_TOLERANCE = 1e-4;

type Attributes = ReturnType<typeof supportedAttributes>;

function supportedAttributes(geometry: THREE.BufferGeometry) {
  const { index, attributes, drawRange, groups, morphAttributes } = geometry;
  const { position, skinIndex, skinWeight } = attributes;
  if (!index || !position || !skinIndex || !skinWeight || groups.length > 1 || drawRange.start !== 0 ||
      drawRange.count < index.count || morphAttributes.position?.length || index.count % 3 !== 0 ||
      !(position instanceof THREE.BufferAttribute) || !(skinIndex instanceof THREE.BufferAttribute) ||
      !(skinWeight instanceof THREE.BufferAttribute) || position.itemSize !== 3 || skinIndex.itemSize !== 4 ||
      skinWeight.itemSize !== 4 || position.normalized || skinIndex.normalized || skinWeight.normalized ||
      position.count !== skinIndex.count || position.count !== skinWeight.count) return null;
  return { index, position, skinIndex, skinWeight };
}

function spreadBits(value: number) {
  value = (value | value << 16) & 0x30000ff;
  value = (value | value << 8) & 0x300f00f;
  value = (value | value << 4) & 0x30c30c3;
  return (value | value << 2) & 0x9249249;
}

function* sortMortonKeys(keys: Uint32Array, initialOrder: Uint32Array): Generator<void, Uint32Array> {
  const offsets = new Uint32Array(1024);
  let input = initialOrder;
  let output: Uint32Array = new Uint32Array(input.length);
  // Stable counting sort on each ten-bit part of the Morton key.
  for (let shift = 0; shift < 30; shift += 10) {
    offsets.fill(0);
    for (let i = 0; i < input.length; i++) {
      offsets[(keys[input[i]] >>> shift) & 1023]++;
      if ((i + 1) % 8192 === 0) yield;
    }
    let total = 0;
    for (let bucket = 0; bucket < offsets.length; bucket++) {
      const count = offsets[bucket];
      offsets[bucket] = total;
      total += count;
    }
    for (let i = 0; i < input.length; i++) {
      const triangle = input[i];
      const bucket = (keys[triangle] >>> shift) & 1023;
      output[offsets[bucket]++] = triangle;
      if ((i + 1) % 8192 === 0) yield;
    }
    const previousInput = input;
    input = output;
    output = previousInput;
  }
  return input;
}

function* prepareRaycast(mesh: THREE.SkinnedMesh, attributes: NonNullable<Attributes>): Generator<void, THREE.SkinnedMesh['raycast'] | undefined> {
  const { index, position, skinIndex, skinWeight } = attributes;
  const indices = index.array;
  const joints = skinIndex.array;
  const weights = skinWeight.array;
  const coordinate = position.array;
  const triangleCount = index.count / 3;
  const keys = new Uint32Array(triangleCount);
  const initialOrder = new Uint32Array(triangleCount);
  const bounds = new THREE.Box3().setFromBufferAttribute(position);
  const span = bounds.getSize(new THREE.Vector3());
  const origin = bounds.min.toArray();
  const binScale = span.toArray().map(length => length > 0 ? 1024 / (3 * length) : 0);
  const bin = (offset: number, axis: number) => {
    const sum = coordinate[indices[offset] * 3 + axis] + coordinate[indices[offset + 1] * 3 + axis] +
      coordinate[indices[offset + 2] * 3 + axis];
    const value = Math.floor((sum - 3 * origin[axis]) * binScale[axis]);
    return spreadBits(Math.max(0, Math.min(1023, value)));
  };
  for (let triangle = 0; triangle < triangleCount; triangle++) {
    const offset = triangle * 3;
    keys[triangle] = bin(offset, 0) | bin(offset, 1) << 1 | bin(offset, 2) << 2;
    initialOrder[triangle] = triangle;
    if ((triangle + 1) % 4096 === 0) yield;
  }
  yield;
  // Morton ordering groups nearby bind-pose triangles without changing the model index.
  const order = yield* sortMortonKeys(keys, initialOrder);
  yield;

  const { bones, boneInverses } = mesh.skeleton;
  const restPoint = new THREE.Vector3();
  const chunks: { start: number; end: number; boneBounds: [number, THREE.Box3][]; posed: THREE.Box3 }[] = [];
  for (let start = 0; start < triangleCount; start += TRIANGLES_PER_CHUNK) {
    const end = Math.min(start + TRIANGLES_PER_CHUNK, triangleCount);
    const boneBounds = new Map<number, THREE.Box3>();
    for (let item = start; item < end; item++) {
      const offset = order[item] * 3;
      for (let vertex = offset; vertex < offset + 3; vertex++) {
        const vertexIndex = indices[vertex];
        restPoint.fromBufferAttribute(position, vertexIndex);
        let weightSum = 0;
        for (let slot = vertexIndex * 4; slot < vertexIndex * 4 + 4; slot++) {
          const weight = weights[slot];
          const bone = joints[slot];
          if (weight < 0 || !Number.isFinite(weight) || bone >= bones.length) return undefined;
          weightSum += weight;
          if (!weight) continue;
          let box = boneBounds.get(bone);
          if (!box) {
            box = new THREE.Box3();
            boneBounds.set(bone, box);
          }
          box.expandByPoint(restPoint);
        }
        if (Math.abs(weightSum - 1) > WEIGHT_SUM_TOLERANCE) return undefined;
      }
    }
    chunks.push({ start, end, boneBounds: [...boneBounds], posed: new THREE.Box3() });
    if (chunks.length % 8 === 0) yield;
  }

  const previous = bones.map(() => new THREE.Matrix4());
  const bonePose = bones.map(() => new THREE.Matrix4());
  const localTransform = bones.map(() => new THREE.Matrix4());
  const previousBind = new THREE.Matrix4();
  const previousInverseBind = new THREE.Matrix4();
  const translatedBox = new THREE.Box3();
  let posed = false;

  function updateBounds() {
    if (posed && previousBind.equals(mesh.bindMatrix) && previousInverseBind.equals(mesh.bindMatrixInverse) &&
        bones.every((bone, i) => previous[i].equals(bone.matrixWorld))) return;
    posed = true;
    previousBind.copy(mesh.bindMatrix);
    previousInverseBind.copy(mesh.bindMatrixInverse);
    for (let i = 0; i < bones.length; i++) {
      previous[i].copy(bones[i].matrixWorld);
      bonePose[i].multiplyMatrices(bones[i].matrixWorld, boneInverses[i]);
      localTransform[i].multiplyMatrices(mesh.bindMatrixInverse, bonePose[i]).multiply(mesh.bindMatrix);
    }
    const inverse = mesh.bindMatrixInverse.elements;
    for (const chunk of chunks) {
      const box = chunk.posed.makeEmpty();
      // A weighted vertex lies inside the union of the bounds of its contributing bones.
      for (const [bone, rest] of chunk.boneBounds) {
        box.union(translatedBox.copy(rest).applyMatrix4(localTransform[bone]));
      }
      const radius = Math.max(box.min.length(), box.max.length()) + Math.hypot(inverse[12], inverse[13], inverse[14]);
      box.expandByScalar(1e-6 + radius * WEIGHT_SUM_TOLERANCE);
    }
  }

  const bindPoint = new THREE.Vector3();
  const contribution = new THREE.Vector3();
  function skinPosition(vertex: number, target: THREE.Vector3) {
    bindPoint.fromBufferAttribute(position, vertex).applyMatrix4(mesh.bindMatrix);
    target.set(0, 0, 0);
    for (let slot = vertex * 4; slot < vertex * 4 + 4; slot++) {
      const weight = weights[slot];
      if (weight) target.addScaledVector(contribution.copy(bindPoint).applyMatrix4(bonePose[joints[slot]]), weight);
    }
    target.applyMatrix4(mesh.bindMatrixInverse);
  }

  const inverseWorld = new THREE.Matrix4();
  const localRay = new THREE.Ray();
  const point = new THREE.Vector3();
  const worldPoint = new THREE.Vector3();
  const nearestPoint = new THREE.Vector3();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const originalRaycast = mesh.raycast;
  return (raycaster, intersections) => {
    const { geometry, material } = mesh;
    if (!material || Array.isArray(material) || geometry.index !== index || geometry.attributes.position !== position ||
        geometry.attributes.skinIndex !== skinIndex || geometry.attributes.skinWeight !== skinWeight ||
        geometry.groups.length > 1 || geometry.drawRange.start !== 0 || geometry.drawRange.count < index.count ||
        geometry.morphAttributes.position?.length) {
      originalRaycast.call(mesh, raycaster, intersections);
      return;
    }
    updateBounds();
    localRay.copy(raycaster.ray).applyMatrix4(inverseWorld.copy(mesh.matrixWorld).invert());
    const backSide = material.side === THREE.BackSide;
    const frontSide = material.side === THREE.FrontSide;
    let nearestDistance = Infinity;
    let nearestTriangle = -1;
    for (const { start, end, posed: box } of chunks) {
      if (!localRay.intersectBox(box, point)) continue;
      if (nearestTriangle >= 0 && !box.containsPoint(localRay.origin) &&
          worldPoint.copy(point).applyMatrix4(mesh.matrixWorld).distanceTo(raycaster.ray.origin) > nearestDistance) continue;
      for (let item = start; item < end; item++) {
        const triangle = order[item];
        const offset = triangle * 3;
        skinPosition(indices[offset], a);
        skinPosition(indices[offset + 1], b);
        skinPosition(indices[offset + 2], c);
        const hit = backSide ? localRay.intersectTriangle(c, b, a, true, point) :
          localRay.intersectTriangle(a, b, c, frontSide, point);
        if (!hit) continue;
        const distance = worldPoint.copy(hit).applyMatrix4(mesh.matrixWorld).distanceTo(raycaster.ray.origin);
        if (distance < raycaster.near || distance > raycaster.far || distance > nearestDistance ||
            (distance === nearestDistance && triangle > nearestTriangle)) continue;
        nearestPoint.copy(hit);
        nearestDistance = distance;
        nearestTriangle = triangle;
      }
    }
    if (nearestTriangle < 0) return;

    const offset = nearestTriangle * 3;
    const ai = indices[offset], bi = indices[offset + 1], ci = indices[offset + 2];
    skinPosition(ai, a);
    skinPosition(bi, b);
    skinPosition(ci, c);
    const barycoord = THREE.Triangle.getBarycoord(nearestPoint, a, b, c, new THREE.Vector3());
    const hit: THREE.Intersection = {
      object: mesh,
      distance: nearestDistance,
      point: nearestPoint.clone().applyMatrix4(mesh.matrixWorld),
      faceIndex: nearestTriangle,
      face: { a: ai, b: bi, c: ci, normal: THREE.Triangle.getNormal(a, b, c, new THREE.Vector3()), materialIndex: 0 },
      barycoord,
    };
    const { uv, uv1, normal } = geometry.attributes;
    if (barycoord && uv) hit.uv = THREE.Triangle.getInterpolatedAttribute(uv, ai, bi, ci, barycoord, new THREE.Vector2());
    if (barycoord && uv1) hit.uv1 = THREE.Triangle.getInterpolatedAttribute(uv1, ai, bi, ci, barycoord, new THREE.Vector2());
    if (barycoord && normal) {
      hit.normal = THREE.Triangle.getInterpolatedAttribute(normal, ai, bi, ci, barycoord, new THREE.Vector3());
      if (hit.normal.dot(localRay.direction) > 0) hit.normal.negate();
    }
    intersections.push(hit);
  };
}

/** Studio hover and click only need the nearest triangle on a LocalMesh character. */
export function prepareSkinnedMeshPicking(mesh: THREE.SkinnedMesh) {
  const attributes = supportedAttributes(mesh.geometry);
  if (!attributes || Array.isArray(mesh.material)) return;
  const build = prepareRaycast(mesh, attributes);
  const schedule = (callback: () => void) => {
    if (typeof requestIdleCallback === 'function') requestIdleCallback(callback, { timeout: 100 });
    else setTimeout(callback, 0);
  };
  const advance = () => {
    const end = performance.now() + 4;
    do {
      const step = build.next();
      if (step.done) {
        if (step.value) mesh.raycast = step.value;
        return;
      }
    } while (performance.now() < end);
    schedule(advance);
  };
  schedule(advance);
}
