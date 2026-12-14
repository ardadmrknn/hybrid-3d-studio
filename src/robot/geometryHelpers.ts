import * as THREE from 'three';

export interface LoftStation {
  y: number;
  rx: number;
  rz: number;
  zOffset?: number;
  xOffset?: number;
  squircle?: number; // 2 = pure ellipse, >2 = squircle/beveled box (e.g. 2.8)
}

/**
 * Builds a closed, smooth variable-cross-section lofted solid along Y.
 * Avoids flat 2.5D extrude slabs by continuously tapering rx/rz and squircle factor.
 */
export function buildSculptedLoftGeometry(
  stations: LoftStation[],
  radialSegments = 36,
): THREE.BufferGeometry {
  if (stations.length < 2) {
    throw new Error('buildSculptedLoftGeometry requires at least 2 stations');
  }

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const yMin = stations[0].y;
  const yMax = stations[stations.length - 1].y;
  const ySpan = Math.max(1e-5, yMax - yMin);

  // Bottom pole
  const s0 = stations[0];
  const bottomCenterIdx = 0;
  positions.push(s0.xOffset ?? 0, s0.y, s0.zOffset ?? 0);
  uvs.push(0.5, 0);

  const ringStarts: number[] = [];
  for (let si = 0; si < stations.length; si++) {
    const st = stations[si];
    const p = st.squircle ?? 2.2;
    const v = (st.y - yMin) / ySpan;
    const start = positions.length / 3;
    ringStarts.push(start);

    for (let ri = 0; ri < radialSegments; ri++) {
      const theta = (ri / radialSegments) * Math.PI * 2;
      const ct = Math.cos(theta);
      const stSin = Math.sin(theta);
      const sx = Math.sign(ct) * Math.pow(Math.abs(ct), 2 / p);
      const sz = Math.sign(stSin) * Math.pow(Math.abs(stSin), 2 / p);
      const x = (st.xOffset ?? 0) + sx * st.rx;
      const z = (st.zOffset ?? 0) + sz * st.rz;
      positions.push(x, st.y, z);
      uvs.push(ri / radialSegments, v);
    }
  }

  // Top pole
  const sLast = stations[stations.length - 1];
  const topCenterIdx = positions.length / 3;
  positions.push(sLast.xOffset ?? 0, sLast.y, sLast.zOffset ?? 0);
  uvs.push(0.5, 1);

  // Bottom cap (outward normal -Y)
  const firstRing = ringStarts[0];
  for (let ri = 0; ri < radialSegments; ri++) {
    const next = (ri + 1) % radialSegments;
    indices.push(bottomCenterIdx, firstRing + ri, firstRing + next);
  }

  // Side quads
  for (let si = 0; si < ringStarts.length - 1; si++) {
    const a = ringStarts[si];
    const b = ringStarts[si + 1];
    for (let ri = 0; ri < radialSegments; ri++) {
      const next = (ri + 1) % radialSegments;
      indices.push(a + ri, b + next, a + next);
      indices.push(a + ri, b + ri, b + next);
    }
  }

  // Top cap (outward normal +Y)
  const lastRing = ringStarts[ringStarts.length - 1];
  for (let ri = 0; ri < radialSegments; ri++) {
    const next = (ri + 1) % radialSegments;
    indices.push(topCenterIdx, lastRing + next, lastRing + ri);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a closed curved shell patch that follows the exact cross-sectional stations
 * of a limb loft (preventing hourglass clipping on curved thighs/shins/forearms).
 */
export function buildConformalArcPatchGeometry(
  stations: LoftStation[],
  centerAngleRad: number,
  arcHalfSpanRad: number,
  thickness: number,
  arcSegments = 16,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const rowsPerSpan = 3;
  const nRows = (stations.length - 1) * rowsPerSpan + 1;
  const cols = arcSegments + 1;
  const samples = Array.from({ length: nRows }, (_, row) => {
    const span = Math.min(Math.floor(row / rowsPerSpan), stations.length - 2);
    const t = row / rowsPerSpan - span;
    const start = stations[span];
    const end = stations[span + 1];
    return {
      y: THREE.MathUtils.lerp(start.y, end.y, t),
      rx: THREE.MathUtils.lerp(start.rx, end.rx, t),
      rz: THREE.MathUtils.lerp(start.rz, end.rz, t),
      xOffset: THREE.MathUtils.lerp(start.xOffset ?? 0, end.xOffset ?? 0, t),
      zOffset: THREE.MathUtils.lerp(start.zOffset ?? 0, end.zOffset ?? 0, t),
      squircle: THREE.MathUtils.lerp(start.squircle ?? 2.3, end.squircle ?? 2.3, t),
    };
  });

  // Outer surface + inner surface so the patch is a clean watertight curved plate
  const addRingSet = (isOuter: boolean) => {
    const baseVertex = positions.length / 3;
    for (let r = 0; r < nRows; r++) {
      const st = samples[r];
      const v = r / Math.max(1, nRows - 1);
      // Smooth angular taper at top & bottom ends of the patch
      const endTaper = Math.sin(v * Math.PI);
      const localHalfArc = arcHalfSpanRad * (0.55 + 0.45 * Math.pow(endTaper, 0.45));
      const localThick = isOuter ? thickness * (0.35 + 0.65 * Math.pow(endTaper, 0.35)) : -0.002;

      for (let c = 0; c < cols; c++) {
        const u = c / arcSegments;
        const theta = centerAngleRad - localHalfArc + u * (2 * localHalfArc);
        const ct = Math.cos(theta);
        const stSin = Math.sin(theta);
        const sx = Math.sign(ct) * Math.pow(Math.abs(ct), 2 / st.squircle);
        const sz = Math.sign(stSin) * Math.pow(Math.abs(stSin), 2 / st.squircle);
        const x = st.xOffset + sx * (st.rx + localThick);
        const z = st.zOffset + sz * (st.rz + localThick);
        positions.push(x, st.y, z);
        uvs.push(u, v);
      }
    }
    return baseVertex;
  };

  const outerBase = addRingSet(true);
  const innerBase = addRingSet(false);

  // Outer surface triangles
  for (let r = 0; r < nRows - 1; r++) {
    for (let c = 0; c < arcSegments; c++) {
      const a = outerBase + r * cols + c;
      const b = outerBase + r * cols + c + 1;
      const d = outerBase + (r + 1) * cols + c;
      const e = outerBase + (r + 1) * cols + c + 1;
      indices.push(a, e, b);
      indices.push(a, d, e);
    }
  }
  // Inner surface triangles (reversed winding)
  for (let r = 0; r < nRows - 1; r++) {
    for (let c = 0; c < arcSegments; c++) {
      const a = innerBase + r * cols + c;
      const b = innerBase + r * cols + c + 1;
      const d = innerBase + (r + 1) * cols + c;
      const e = innerBase + (r + 1) * cols + c + 1;
      indices.push(a, b, e);
      indices.push(a, e, d);
    }
  }
  // Side perimeter walls
  for (let r = 0; r < nRows - 1; r++) {
    // left edge (c = 0)
    const o0 = outerBase + r * cols;
    const o1 = outerBase + (r + 1) * cols;
    const i0 = innerBase + r * cols;
    const i1 = innerBase + (r + 1) * cols;
    indices.push(o0, i1, o1);
    indices.push(o0, i0, i1);
    // right edge (c = arcSegments)
    const ro0 = o0 + arcSegments;
    const ro1 = o1 + arcSegments;
    const ri0 = i0 + arcSegments;
    const ri1 = i1 + arcSegments;
    indices.push(ro0, ro1, ri1);
    indices.push(ro0, ri1, ri0);
  }
  for (let c = 0; c < arcSegments; c++) {
    // bottom edge (r = 0)
    const bo0 = outerBase + c;
    const bo1 = outerBase + c + 1;
    const bi0 = innerBase + c;
    const bi1 = innerBase + c + 1;
    indices.push(bo0, bo1, bi1);
    indices.push(bo0, bi1, bi0);
    // top edge (r = nRows - 1)
    const to0 = outerBase + (nRows - 1) * cols + c;
    const to1 = outerBase + (nRows - 1) * cols + c + 1;
    const ti0 = innerBase + (nRows - 1) * cols + c;
    const ti1 = innerBase + (nRows - 1) * cols + c + 1;
    indices.push(to0, ti1, to1);
    indices.push(to0, ti0, ti1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Rounded rectangle 2D THREE.Shape centered at (0,0). */
export function createRoundedRectShape(width: number, height: number, radius: number): THREE.Shape {
  const w = width / 2;
  const h = height / 2;
  const r = Math.min(radius, w * 0.9, h * 0.9);
  const s = new THREE.Shape();
  s.moveTo(-w + r, -h);
  s.lineTo(w - r, -h);
  s.quadraticCurveTo(w, -h, w, -h + r);
  s.lineTo(w, h - r);
  s.quadraticCurveTo(w, h, w - r, h);
  s.lineTo(-w + r, h);
  s.quadraticCurveTo(-w, h, -w, h - r);
  s.lineTo(-w, -h + r);
  s.quadraticCurveTo(-w, -h, -w + r, -h);
  return s;
}

/** Rounded trapezoid 2D THREE.Shape centered vertically at (0,0). */
export function createRoundedTrapezoidShape(
  topWidth: number,
  bottomWidth: number,
  height: number,
  cornerRadius: number,
): THREE.Shape {
  const tw = topWidth / 2;
  const bw = bottomWidth / 2;
  const hh = height / 2;
  const r = Math.min(cornerRadius, tw * 0.45, bw * 0.45, hh * 0.45);
  const s = new THREE.Shape();

  s.moveTo(-bw + r, -hh);
  s.lineTo(bw - r, -hh);
  s.quadraticCurveTo(bw, -hh, bw + (tw - bw) * (r / height), -hh + r);
  s.lineTo(tw - (tw - bw) * (r / height), hh - r);
  s.quadraticCurveTo(tw, hh, tw - r, hh);
  s.lineTo(-tw + r, hh);
  s.quadraticCurveTo(-tw, hh, -tw + (tw - bw) * (r / height), hh - r);
  s.lineTo(-bw - (tw - bw) * (r / height), -hh + r);
  s.quadraticCurveTo(-bw, -hh, -bw + r, -hh);
  return s;
}

/** Creates a centered, smoothly beveled ExtrudeGeometry along Z. */
export function buildBeveledExtrude(
  shape: THREE.Shape,
  depth: number,
  bevelThickness = 0.004,
  bevelSize = 0.004,
  bevelSegments = 3,
  curveSegments = 20,
): THREE.ExtrudeGeometry {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevelThickness > 0 && bevelSize > 0,
    bevelThickness,
    bevelSize,
    bevelSegments,
    curveSegments,
  });
  geo.translate(0, 0, -depth / 2);
  geo.computeVertexNormals();
  return geo;
}

/** Tags a mesh and registers it in the runtime map cleanly. */
export function registerMesh(
  name: string,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  meshes: Record<string, THREE.Mesh>,
  options: { castShadow?: boolean; receiveShadow?: boolean; explodeWithParent?: boolean } = {},
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = options.castShadow ?? true;
  mesh.receiveShadow = options.receiveShadow ?? true;
  if (options.explodeWithParent) {
    mesh.userData.explodeWithParent = true;
  }
  meshes[name] = mesh;
  return mesh;
}
