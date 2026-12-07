import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export interface SharedUnitGeometries {
  glassShell: THREE.BufferGeometry;
  smokedCore: THREE.BufferGeometry;
  neonFrameLoops: THREE.BufferGeometry;
  seamBar: THREE.BufferGeometry;
  dispose: () => void;
}

/**
 * Applies tri-planar normalized [0..1] box UVs so face textures align evenly
 * across all 6 faces and crisp 45° bevels.
 */
function applyBoxNormalizedUvs(geo: THREE.BufferGeometry, halfExtent: number): void {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const norm = geo.attributes.normal as THREE.BufferAttribute;
  const span = Math.max(1e-5, halfExtent * 2);
  const uvArr = new Float32Array(pos.count * 2);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const nz = Math.abs(norm.getZ(i));

    let u = 0.5;
    let v = 0.5;
    if (ny >= nx && ny >= nz) {
      u = (x + halfExtent) / span;
      v = (z + halfExtent) / span;
    } else if (nx >= ny && nx >= nz) {
      u = (z + halfExtent) / span;
      v = (y + halfExtent) / span;
    } else {
      u = (x + halfExtent) / span;
      v = (y + halfExtent) / span;
    }
    uvArr[i * 2] = THREE.MathUtils.clamp(u, 0, 1);
    uvArr[i * 2 + 1] = THREE.MathUtils.clamp(v, 0, 1);
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
}

/**
 * Builds crisp 12-edge 45° chamfered shell, smoked core, seam bar,
 * and merged 6-face square neon rim frames for a unit Lit Tech Glass cell.
 */
export function createSharedUnitGeometries(
  cellSize = 0.158,
  cellBevel = 0.010,
): SharedUnitGeometries {
  const innerSpan = cellSize - cellBevel * 2;
  const h = innerSpan * 0.5;
  const c = cellBevel * 0.92;
  const shape = new THREE.Shape();
  shape.moveTo(-h + c, -h);
  shape.lineTo(h - c, -h);
  shape.lineTo(h, -h + c);
  shape.lineTo(h, h - c);
  shape.lineTo(h - c, h);
  shape.lineTo(-h + c, h);
  shape.lineTo(-h, h - c);
  shape.lineTo(-h, -h + c);
  shape.closePath();

  const extruded = new THREE.ExtrudeGeometry(shape, {
    steps: 1,
    depth: innerSpan,
    bevelEnabled: true,
    bevelThickness: cellBevel,
    bevelSize: cellBevel,
    bevelSegments: 1,
    curveSegments: 1,
  });
  extruded.center();
  const nonIndexed = extruded.toNonIndexed();
  extruded.dispose();
  nonIndexed.computeVertexNormals();
  applyBoxNormalizedUvs(nonIndexed, cellSize * 0.5);

  const smokedCore = new THREE.BoxGeometry(cellSize * 0.85, cellSize * 0.85, cellSize * 0.85);
  const seamBar = new THREE.BoxGeometry(1, 1, 1);

  const loopSize = cellSize * 0.75;
  const stroke = Math.max(0.0012, cellSize * 0.0177);
  const depth = Math.max(0.001, cellSize * 0.0152);
  const faceDist = cellSize * 0.5 - cellSize * 0.003;
  const halfLoop = loopSize * 0.5;
  const loopParts: THREE.BufferGeometry[] = [];

  const addFaceLoop = (quat: THREE.Quaternion, normalOffset: THREE.Vector3) => {
    const hLen = loopSize + stroke;
    const vLen = Math.max(0.003, loopSize - stroke);
    const defs: [number, number, number, number][] = [
      [0, halfLoop, hLen, stroke],
      [0, -halfLoop, hLen, stroke],
      [-halfLoop, 0, stroke, vLen],
      [halfLoop, 0, stroke, vLen],
    ];
    for (const [lx, ly, w, bh] of defs) {
      const bar = new THREE.BoxGeometry(w, bh, depth);
      bar.translate(lx, ly, 0);
      bar.applyQuaternion(quat);
      bar.translate(normalOffset.x, normalOffset.y, normalOffset.z);
      loopParts.push(bar);
    }
  };

  addFaceLoop(new THREE.Quaternion(), new THREE.Vector3(0, 0, faceDist));
  addFaceLoop(
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI),
    new THREE.Vector3(0, 0, -faceDist),
  );
  addFaceLoop(
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2),
    new THREE.Vector3(faceDist, 0, 0),
  );
  addFaceLoop(
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.PI / 2),
    new THREE.Vector3(-faceDist, 0, 0),
  );
  addFaceLoop(
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2),
    new THREE.Vector3(0, faceDist, 0),
  );
  addFaceLoop(
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2),
    new THREE.Vector3(0, -faceDist, 0),
  );

  const neonFrameLoops = mergeGeometries(loopParts, false);
  for (const p of loopParts) p.dispose();
  if (!neonFrameLoops) {
    throw new Error('Failed to merge Quadrix neon frame loop geometry');
  }

  return {
    glassShell: nonIndexed,
    smokedCore,
    neonFrameLoops,
    seamBar,
    dispose: () => {
      nonIndexed.dispose();
      smokedCore.dispose();
      neonFrameLoops.dispose();
      seamBar.dispose();
    },
  };
}
