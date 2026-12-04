import * as THREE from 'three';
import type {
  AnimationClipId,
  CharacterAnimator,
  CharacterRuntime,
  HitSelectionMeta,
  JointMeta,
  PosePreset,
} from '../types/character.ts';
import { createLunaMaterials, type LunaMaterialSet } from './materials.ts';

interface BoneSpec {
  id: string;
  label: string;
  parent: string | null;
  worldPos: [number, number, number];
  defaultA: [number, number, number];
  defaultSide: [number, number, number];
  minDeg: [number, number, number];
  maxDeg: [number, number, number];
}

const deg = (x: number, y: number, z: number): [number, number, number] => [
  THREE.MathUtils.degToRad(x),
  THREE.MathUtils.degToRad(y),
  THREE.MathUtils.degToRad(z),
];

const BONE_SPECS: BoneSpec[] = [
  {
    id: 'luna-pelvis',
    label: 'Kalça / Kök (Pelvis)',
    parent: null,
    worldPos: [0, 0.545, 0],
    defaultA: [0, 0, 0],
    defaultSide: [0, 0, 0],
    minDeg: [-30, -55, -20],
    maxDeg: [30, 55, 20],
  },
  {
    id: 'luna-waist',
    label: 'Bel (Waist)',
    parent: 'luna-pelvis',
    worldPos: [0, 0.635, 0],
    defaultA: [0, 0, 0],
    defaultSide: [0, 0, 0],
    minDeg: [-25, -40, -20],
    maxDeg: [30, 40, 20],
  },
  {
    id: 'luna-chest',
    label: 'Üst Gövde (Chest)',
    parent: 'luna-waist',
    worldPos: [0, 0.705, 0],
    defaultA: [0, 0, 0],
    defaultSide: [0, 0, 0],
    minDeg: [-20, -30, -18],
    maxDeg: [22, 30, 18],
  },
  {
    id: 'luna-neck',
    label: 'Boyun (Neck)',
    parent: 'luna-chest',
    worldPos: [0, 0.8, -0.003],
    defaultA: [0, 0, 0],
    defaultSide: [0, 0, 0],
    minDeg: [-25, -45, -20],
    maxDeg: [25, 45, 20],
  },
  {
    id: 'luna-head',
    label: 'Baş & Saç (Head)',
    parent: 'luna-neck',
    worldPos: [0, 0.826, 0],
    defaultA: [0, 0, 0],
    defaultSide: [0, 0, 0],
    minDeg: [-30, -65, -25],
    maxDeg: [30, 65, 25],
  },
  // Arms (built in A-pose rest so defaultA is [0,0,0]!)
  {
    id: 'luna-shoulder-l',
    label: 'Sol Omuz',
    parent: 'luna-chest',
    worldPos: [0.056, 0.758, -0.002],
    defaultA: [0, 0, 0],
    defaultSide: deg(-8, 0, -14),
    minDeg: [-150, -60, -140],
    maxDeg: [150, 60, 140],
  },
  {
    id: 'luna-elbow-l',
    label: 'Sol Dirsek',
    parent: 'luna-shoulder-l',
    worldPos: [0.095, 0.658, -0.004],
    defaultA: [0, 0, 0],
    defaultSide: deg(-6, 0, 0),
    minDeg: [-135, -15, -15],
    maxDeg: [15, 15, 15],
  },
  {
    id: 'luna-hand-l',
    label: 'Sol Bilek & Eldiven',
    parent: 'luna-elbow-l',
    worldPos: [0.125, 0.562, 0.002],
    defaultA: [0, 0, 0],
    defaultSide: [0, 0, 0],
    minDeg: [-45, -35, -30],
    maxDeg: [45, 35, 30],
  },
  {
    id: 'luna-shoulder-r',
    label: 'Sağ Omuz',
    parent: 'luna-chest',
    worldPos: [-0.056, 0.758, -0.002],
    defaultA: [0, 0, 0],
    defaultSide: deg(-8, 0, 14),
    minDeg: [-150, -60, -140],
    maxDeg: [150, 60, 140],
  },
  {
    id: 'luna-elbow-r',
    label: 'Sağ Dirsek',
    parent: 'luna-shoulder-r',
    worldPos: [-0.095, 0.658, -0.004],
    defaultA: [0, 0, 0],
    defaultSide: deg(-6, 0, 0),
    minDeg: [-135, -15, -15],
    maxDeg: [15, 15, 15],
  },
  {
    id: 'luna-hand-r',
    label: 'Sağ Bilek & Eldiven',
    parent: 'luna-elbow-r',
    worldPos: [-0.125, 0.562, 0.002],
    defaultA: [0, 0, 0],
    defaultSide: [0, 0, 0],
    minDeg: [-45, -35, -30],
    maxDeg: [45, 35, 30],
  },
  // Legs
  {
    id: 'luna-thigh-l',
    label: 'Sol Kalça / Uyluk',
    parent: 'luna-pelvis',
    worldPos: [0.038, 0.515, 0],
    defaultA: [0, 0, 0],
    defaultSide: [0, 0, 0],
    minDeg: [-115, -35, -35],
    maxDeg: [60, 35, 55],
  },
  {
    id: 'luna-knee-l',
    label: 'Sol Diz',
    parent: 'luna-thigh-l',
    worldPos: [0.036, 0.285, 0],
    defaultA: [0, 0, 0],
    defaultSide: [0, 0, 0],
    minDeg: [-5, -15, -10],
    maxDeg: [135, 15, 10],
  },
  {
    id: 'luna-ankle-l',
    label: 'Sol Ayak Bileği',
    parent: 'luna-knee-l',
    worldPos: [0.034, 0.068, -0.002],
    defaultA: [0, 0, 0],
    defaultSide: [0, 0, 0],
    minDeg: [-35, -25, -20],
    maxDeg: [40, 25, 20],
  },
  {
    id: 'luna-thigh-r',
    label: 'Sağ Kalça / Çoraplı Uyluk',
    parent: 'luna-pelvis',
    worldPos: [-0.038, 0.515, 0],
    defaultA: [0, 0, 0],
    defaultSide: [0, 0, 0],
    minDeg: [-115, -35, -55],
    maxDeg: [60, 35, 35],
  },
  {
    id: 'luna-knee-r',
    label: 'Sağ Diz',
    parent: 'luna-thigh-r',
    worldPos: [-0.036, 0.285, 0],
    defaultA: [0, 0, 0],
    defaultSide: [0, 0, 0],
    minDeg: [-5, -15, -10],
    maxDeg: [135, 15, 10],
  },
  {
    id: 'luna-ankle-r',
    label: 'Sağ Ayak Bileği',
    parent: 'luna-knee-r',
    worldPos: [-0.034, 0.068, -0.002],
    defaultA: [0, 0, 0],
    defaultSide: [0, 0, 0],
    minDeg: [-35, -25, -20],
    maxDeg: [40, 25, 20],
  },
];

interface SkinnedRing {
  cx: number;
  cy: number;
  cz: number;
  rx: number;
  rz: number;
  rotZ?: number;
  squircle?: number;
  matGroup?: number; // Material index of the quad strip ending at this ring (strip [i -> i+1] uses ring[i].matGroup)
  weights: [number, number][]; // [boneIdx, weight]
  scallopAmp?: number;
  scallopFreq?: number;
  frontPinchZ?: number;
}

/**
 * Builds a clean, continuous low-poly BufferGeometry from welded rings, with exact
 * multi-material groups and per-ring SkinnedMesh bone weights (zero weight bleed!).
 */
function buildSkinnedRingLoft(
  rings: SkinnedRing[],
  radialSegments: number,
  capBottom = false,
  capTop = false,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const skinIndices: number[] = [];
  const skinWeights: number[] = [];
  const indices: number[] = [];

  const pushVertex = (x: number, y: number, z: number, u: number, v: number, weights: [number, number][]) => {
    positions.push(x, y, z);
    uvs.push(u, v);
    let sum = 0;
    const w = [0, 0, 0, 0];
    const idx = [0, 0, 0, 0];
    for (let k = 0; k < Math.min(4, weights.length); k++) {
      idx[k] = weights[k][0];
      w[k] = weights[k][1];
      sum += weights[k][1];
    }
    const inv = sum > 1e-6 ? 1 / sum : 1;
    skinIndices.push(idx[0], idx[1], idx[2], idx[3]);
    skinWeights.push(w[0] * inv, w[1] * inv, w[2] * inv, w[3] * inv);
  };

  const stride = radialSegments + 1;
  const ringStarts: number[] = [];

  for (let ri = 0; ri < rings.length; ri++) {
    const r = rings[ri];
    const vCoord = ri / Math.max(1, rings.length - 1);
    const p = r.squircle ?? 2.0;
    const cosRot = Math.cos(r.rotZ ?? 0);
    const sinRot = Math.sin(r.rotZ ?? 0);
    ringStarts.push(positions.length / 3);

    for (let s = 0; s <= radialSegments; s++) {
      const uCoord = s / radialSegments;
      const th = uCoord * Math.PI * 2;
      const c = Math.cos(th);
      const sn = Math.sin(th);
      const sqC = Math.sign(c) * Math.pow(Math.abs(c), 2 / p);
      const sqS = Math.sign(sn) * Math.pow(Math.abs(sn), 2 / p);

      let lx = sqC * r.rx;
      let ly = 0;
      let lz = sqS * r.rz;
      if (r.frontPinchZ && sn > 0) {
        lz += r.frontPinchZ * Math.pow(sn, 1.5);
      }
      if (r.scallopAmp && r.scallopFreq) {
        const wave = Math.sin(th * r.scallopFreq);
        lx += c * wave * r.scallopAmp;
        lz += sn * wave * r.scallopAmp;
        ly += wave * r.scallopAmp * 0.6;
      }

      const rx = lx * cosRot - ly * sinRot + r.cx;
      const ry = lx * sinRot + ly * cosRot + r.cy;
      const rz = lz + r.cz;
      pushVertex(rx, ry, rz, uCoord, vCoord, r.weights);
    }
  }

  // Group triangles by ring[ri].matGroup
  const triGroups: Array<{ matGroup: number; start: number; count: number }> = [];
  for (let ri = 0; ri < rings.length - 1; ri++) {
    const a = ringStarts[ri];
    const b = ringStarts[ri + 1];
    const mg = rings[ri].matGroup ?? 0;
    const triStart = indices.length;
    for (let s = 0; s < radialSegments; s++) {
      indices.push(a + s, b + s + 1, a + s + 1);
      indices.push(a + s, b + s, b + s + 1);
    }
    const lastGrp = triGroups[triGroups.length - 1];
    if (lastGrp && lastGrp.matGroup === mg) {
      lastGrp.count += indices.length - triStart;
    } else {
      triGroups.push({ matGroup: mg, start: triStart, count: indices.length - triStart });
    }
  }

  if (capBottom) {
    const r0 = rings[0];
    const cIdx = positions.length / 3;
    pushVertex(r0.cx, r0.cy, r0.cz, 0.5, 0, r0.weights);
    const start = indices.length;
    for (let s = 0; s < radialSegments; s++) {
      indices.push(cIdx, ringStarts[0] + s + 1, ringStarts[0] + s);
    }
    triGroups.push({ matGroup: r0.matGroup ?? 0, start, count: indices.length - start });
  }

  if (capTop) {
    const rl = rings[rings.length - 1];
    const lastStart = ringStarts[rings.length - 1];
    const cIdx = positions.length / 3;
    pushVertex(rl.cx, rl.cy, rl.cz, 0.5, 1, rl.weights);
    const start = indices.length;
    for (let s = 0; s < radialSegments; s++) {
      indices.push(cIdx, lastStart + s, lastStart + s + 1);
    }
    triGroups.push({ matGroup: rl.matGroup ?? 0, start, count: indices.length - start });
  }

  void stride;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geo.setIndex(indices);
  for (const g of triGroups) {
    geo.addGroup(g.start, g.count, g.matGroup);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a clean low-poly faceted flat diamond/wedge hair lock along a point strip.
 * Zero glossy cylinder noodles — crisp game-ready stylized polygons.
 */
function buildLowPolyHairBladeGeometry(
  pts: [number, number, number][],
  widths: number[],
  thicknesses: number[],
  normalHint: [number, number, number],
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const vecs = pts.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  const hint = new THREE.Vector3(normalHint[0], normalHint[1], normalHint[2]).normalize();

  // 4-sided crisp diamond cross-section (outward ridge, right edge, inner face, left edge)
  const ringStarts: number[] = [];
  for (let i = 0; i < vecs.length; i++) {
    const p = vecs[i];
    const tangent = new THREE.Vector3();
    if (i === 0) tangent.subVectors(vecs[1], vecs[0]).normalize();
    else if (i === vecs.length - 1) tangent.subVectors(vecs[i], vecs[i - 1]).normalize();
    else tangent.subVectors(vecs[i + 1], vecs[i - 1]).normalize();

    const side = new THREE.Vector3().crossVectors(hint, tangent);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    side.normalize();
    const out = new THREE.Vector3().crossVectors(tangent, side).normalize();

    const hw = widths[i] * 0.5;
    const hd = thicknesses[i] * 0.5;
    const vCoord = i / Math.max(1, vecs.length - 1);
    ringStarts.push(positions.length / 3);

    // 4 vertices around perimeter (0: outer crest, 1: +side edge, 2: inner crest, 3: -side edge)
    const offsets = [
      out.clone().multiplyScalar(hd * 1.1),
      side.clone().multiplyScalar(hw),
      out.clone().multiplyScalar(-hd * 0.65),
      side.clone().multiplyScalar(-hw),
    ];
    offsets.forEach((off, idx) => {
      positions.push(p.x + off.x, p.y + off.y, p.z + off.z);
      uvs.push(idx / 4, vCoord);
    });
  }

  for (let i = 0; i < ringStarts.length - 1; i++) {
    const a = ringStarts[i];
    const b = ringStarts[i + 1];
    for (let s = 0; s < 4; s++) {
      const ns = (s + 1) % 4;
      indices.push(a + s, b + ns, a + ns);
      indices.push(a + s, b + s, b + ns);
    }
  }
  // Cap root and sharp V tip cleanly
  const r0 = ringStarts[0];
  indices.push(r0, r0 + 1, r0 + 2, r0, r0 + 2, r0 + 3);
  const rl = ringStarts[ringStarts.length - 1];
  indices.push(rl, rl + 2, rl + 1, rl, rl + 3, rl + 2);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a sharp, faceted low-poly heart bun geometry (zero bevel ballooning!).
 */
function buildLowPolyHeartBunGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.017);
  shape.lineTo(-0.017, 0.001);
  shape.quadraticCurveTo(-0.022, 0.016, -0.009, 0.019);
  shape.lineTo(0, 0.007);
  shape.lineTo(0.009, 0.019);
  shape.quadraticCurveTo(0.022, 0.016, 0.017, 0.001);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.012,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.003,
    bevelSegments: 2,
    curveSegments: 5,
  });
  geo.translate(0, 0, -0.006);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a sleek, low-poly closed-toe shoe with integrated block heel, almond toe cap,
 * and Achilles heel spur. Seated cleanly around the ankle socket (0 overlap gap).
 */
function buildLowPolyShoeGroup(
  id: string,
  mats: LunaMaterialSet,
  withAnkleGoldRim: boolean,
): THREE.Group {
  const grp = new THREE.Group();
  grp.name = id;

  // Ankle bone sits at Y = 0.068 world, so ground plane is yLocal = -0.068
  const yf = -0.068;

  // Heeled low-poly dress bootie (distinct block heel + raised arch + sleek closed almond toe)
  const slices = [
    { z: -0.020, yBot: yf + 0.000, yTop: yf + 0.070, rx: 0.014 },
    { z: -0.004, yBot: yf + 0.000, yTop: yf + 0.071, rx: 0.0175 },
    { z: 0.008, yBot: yf + 0.014, yTop: yf + 0.044, rx: 0.0155 },
    { z: 0.026, yBot: yf + 0.000, yTop: yf + 0.026, rx: 0.0165 },
    { z: 0.048, yBot: yf + 0.000, yTop: yf + 0.015, rx: 0.011 },
    { z: 0.058, yBot: yf + 0.003, yTop: yf + 0.009, rx: 0.005 },
  ];
  const radial = 10;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  positions.push(0, (slices[0].yBot + slices[0].yTop) * 0.5, slices[0].z - 0.002);
  uvs.push(0.5, 0);
  const rings: number[] = [];

  for (let s = 0; s < slices.length; s++) {
    const sl = slices[s];
    const yc = (sl.yBot + sl.yTop) * 0.5;
    const ry = (sl.yTop - sl.yBot) * 0.5;
    rings.push(positions.length / 3);
    for (let r = 0; r <= radial; r++) {
      const th = (r / radial) * Math.PI * 2;
      const c = Math.cos(th);
      const sn = Math.sin(th);
      const yFlat = sn < 0 ? Math.max(yf, yc - ry * Math.pow(-sn, 0.45)) : yc + ry * sn;
      positions.push(c * sl.rx, yFlat, sl.z);
      uvs.push(r / radial, s / (slices.length - 1));
    }
  }
  const toeTipIdx = positions.length / 3;
  const last = slices[slices.length - 1];
  positions.push(0, (last.yBot + last.yTop) * 0.5, last.z + 0.002);
  uvs.push(0.5, 1);

  for (let r = 0; r < radial; r++) indices.push(0, rings[0] + r + 1, rings[0] + r);
  for (let s = 0; s < rings.length - 1; s++) {
    const a = rings[s];
    const b = rings[s + 1];
    for (let r = 0; r < radial; r++) {
      indices.push(a + r, b + r + 1, a + r + 1);
      indices.push(a + r, b + r, b + r + 1);
    }
  }
  const lr = rings[rings.length - 1];
  for (let r = 0; r < radial; r++) indices.push(toeTipIdx, lr + r, lr + r + 1);

  const shoeGeo = new THREE.BufferGeometry();
  shoeGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  shoeGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  shoeGeo.setIndex(indices);
  shoeGeo.computeVertexNormals();

  const shoeMesh = new THREE.Mesh(shoeGeo, mats.bootPatent);
  shoeMesh.name = `${id}-upper`;
  shoeMesh.castShadow = true;
  shoeMesh.receiveShadow = true;
  grp.add(shoeMesh);

  // Clean gold low-poly almond toe cap
  const capGeo = new THREE.SphereGeometry(0.0105, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55);
  capGeo.scale(0.92, 0.52, 1.25);
  const cap = new THREE.Mesh(capGeo, mats.goldTrim);
  cap.name = `${id}-gold-toecap`;
  cap.position.set(0, yf + 0.004, 0.046);
  grp.add(cap);

  // Subtle gold vamp chevron seated snugly & optional ankle collar lip
  const chevron = new THREE.Mesh(new THREE.OctahedronGeometry(0.0052, 0), mats.goldTrim);
  chevron.name = `${id}-gold-vamp`;
  chevron.scale.set(1.25, 0.42, 0.85);
  chevron.position.set(0, yf + 0.028, 0.017);
  chevron.rotation.x = -0.5;
  grp.add(chevron);

  if (withAnkleGoldRim) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.0172, 0.0012, 6, 12), mats.goldTrim);
    rim.name = `${id}-gold-rim`;
    rim.rotation.x = Math.PI / 2;
    rim.scale.set(1.0, 1.12, 1.0);
    rim.position.set(0, yf + 0.066, -0.004);
    grp.add(rim);
  }

  return grp;
}

/**
 * Builds crisp low-poly curved alpha-cutout eye patch hugging facial cheek surface cleanly.
 */
function buildCurvedEyePatchGeometry(sideSign: 1 | -1): THREE.BufferGeometry {
  const segX = 4;
  const segY = 2;
  const w = 0.0285;
  const h = 0.0235;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iy = 0; iy <= segY; iy++) {
    const v = iy / segY;
    const ly = (v - 0.5) * h;
    for (let ix = 0; ix <= segX; ix++) {
      const u = ix / segX;
      const lx = (u - 0.5) * w;
      // Gentle wrap back around cheek curvature toward outer temple
      const edgeFrac = sideSign > 0 ? u : 1 - u;
      const curveZ = -Math.pow(edgeFrac, 1.8) * 0.0055;
      positions.push(lx, ly, curveZ);
      uvs.push(u, v);
    }
  }
  const stride = segX + 1;
  for (let iy = 0; iy < segY; iy++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iy * stride + ix;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Adds a crisp low-poly gold botanical vine ribbon & diamond leaves cleanly offset along lower leg.
 */
function addLowPolyGoldVine(
  name: string,
  parent: THREE.Object3D,
  sideSign: 1 | -1,
  yBottom: number,
  yTop: number,
  radiusSample: (y: number) => { rx: number; rz: number; zOff: number },
  mats: LunaMaterialSet,
) {
  const pts: THREE.Vector3[] = [];
  const steps = 10;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const y = THREE.MathUtils.lerp(yBottom, yTop, t);
    const prof = radiusSample(y);
    const baseAngle = sideSign > 0 ? 0.55 : Math.PI - 0.55;
    const angle = baseAngle + Math.sin(t * Math.PI * 2.1) * 0.45;
    pts.push(new THREE.Vector3(Math.cos(angle) * (prof.rx + 0.0007), y, prof.zOff + Math.sin(angle) * (prof.rz + 0.0007)));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const vine = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.0013, 4, false), mats.goldTrim);
  vine.name = `${name}-vine`;
  parent.add(vine);

  const leafGeo = new THREE.OctahedronGeometry(0.0042, 0);
  leafGeo.scale(0.65, 1.45, 0.25);
  for (const t of [0.24, 0.52, 0.78]) {
    const p = curve.getPoint(t);
    const leaf = new THREE.Mesh(leafGeo, mats.goldTrim);
    leaf.name = `${name}-leaf-${t.toFixed(2)}`;
    leaf.position.copy(p);
    leaf.lookAt(p.x * 2, p.y, p.z * 2);
    leaf.rotateZ(t > 0.4 && t < 0.6 ? -0.55 : 0.55);
    parent.add(leaf);
  }
}

export interface LowPolyLunaOptions {
  wireframe?: boolean;
  initialPose?: PosePreset;
}

/**
 * Creates a clean, game-ready low-poly stylized 3D Luna character (~4,400 triangles total),
 * using continuous welded SkinnedMesh loops so joints bend seamlessly with zero horizontal cuts.
 */
export function createLowPolyLunaModel(options: LowPolyLunaOptions = {}): {
  root: THREE.Group;
  runtime: CharacterRuntime;
  animator: CharacterAnimator;
} {
  const mats = createLunaMaterials(options.wireframe ?? false);
  const root = new THREE.Group();
  root.name = 'luna-root';

  const bones: THREE.Bone[] = [];
  const boneMap: Record<string, THREE.Bone> = {};
  const boneIdxById: Record<string, number> = {};
  const joints: Record<string, JointMeta> = {};
  const nodes: Record<string, THREE.Object3D> = { 'luna-root': root };

  BONE_SPECS.forEach((spec, idx) => {
    const b = new THREE.Bone();
    b.name = spec.id;
    boneIdxById[spec.id] = idx;
    if (spec.parent) {
      const pSpec = BONE_SPECS.find((s) => s.id === spec.parent)!;
      b.position.set(
        spec.worldPos[0] - pSpec.worldPos[0],
        spec.worldPos[1] - pSpec.worldPos[1],
        spec.worldPos[2] - pSpec.worldPos[2],
      );
      boneMap[spec.parent].add(b);
    } else {
      b.position.set(spec.worldPos[0], spec.worldPos[1], spec.worldPos[2]);
    }
    bones.push(b);
    boneMap[spec.id] = b;
    nodes[spec.id] = b;
    joints[spec.id] = {
      id: spec.id,
      label: spec.label,
      node: b,
      defaultA: spec.defaultA,
      defaultSide: spec.defaultSide,
      minDeg: spec.minDeg,
      maxDeg: spec.maxDeg,
    };
  });

  // Attach bone hierarchy BEFORE computing Skeleton boneInverses!
  root.add(bones[0]);
  root.updateMatrixWorld(true);
  const sharedSkeleton = new THREE.Skeleton(bones);
  const identityBind = new THREE.Matrix4();

  const B = boneIdxById;
  const skinnedMeshes: THREE.SkinnedMesh[] = [];
  const pickableMeshes: Record<string, THREE.Mesh> = {};

  const regSkinned = (name: string, geo: THREE.BufferGeometry, materials: THREE.Material | THREE.Material[]) => {
    const sm = new THREE.SkinnedMesh(geo, materials);
    sm.name = name;
    sm.castShadow = true;
    sm.receiveShadow = true;
    sm.frustumCulled = false;
    sm.bind(sharedSkeleton, identityBind);
    root.add(sm);
    skinnedMeshes.push(sm);
    pickableMeshes[name] = sm;
    return sm;
  };

  // ==================== 1. CONTINUOUS SLEEVELESS HALTER TUNIC & COLLAR ====================
  const tunicRings: SkinnedRing[] = [
    { cx: 0, cy: 0.576, cz: 0, rx: 0.084, rz: 0.052, squircle: 2.15, weights: [[B['luna-pelvis'], 0.72], [B['luna-waist'], 0.28]] },
    { cx: 0, cy: 0.606, cz: 0, rx: 0.065, rz: 0.047, squircle: 2.1, weights: [[B['luna-pelvis'], 0.35], [B['luna-waist'], 0.65]] },
    { cx: 0, cy: 0.648, cz: 0, rx: 0.049, rz: 0.040, squircle: 2.05, weights: [[B['luna-waist'], 0.8], [B['luna-chest'], 0.2]] },
    { cx: 0, cy: 0.692, cz: 0.005, rx: 0.054, rz: 0.048, squircle: 2.0, weights: [[B['luna-waist'], 0.2], [B['luna-chest'], 0.8]] },
    { cx: 0, cy: 0.728, cz: 0.011, rx: 0.056, rz: 0.056, squircle: 2.0, weights: [[B['luna-chest'], 1.0]] },
    { cx: 0, cy: 0.768, cz: 0.002, rx: 0.042, rz: 0.040, squircle: 2.0, weights: [[B['luna-chest'], 1.0]] },
    { cx: 0, cy: 0.790, cz: -0.002, rx: 0.028, rz: 0.028, squircle: 2.0, weights: [[B['luna-chest'], 0.7], [B['luna-neck'], 0.3]] },
    { cx: 0, cy: 0.816, cz: -0.003, rx: 0.027, rz: 0.027, squircle: 2.0, weights: [[B['luna-chest'], 0.35], [B['luna-neck'], 0.65]] },
  ];
  regSkinned('luna-tunic-dress', buildSkinnedRingLoft(tunicRings, 14, true, true), mats.outfitDark);

  // Fitted Micro-Shorts cleanly overlapping upper thighs without lateral shelf
  const shortsRings: SkinnedRing[] = [
    { cx: 0, cy: 0.518, cz: 0, rx: 0.085, rz: 0.050, squircle: 2.15, weights: [[B['luna-pelvis'], 1.0]] },
    { cx: 0, cy: 0.548, cz: 0, rx: 0.087, rz: 0.051, squircle: 2.15, weights: [[B['luna-pelvis'], 1.0]] },
    { cx: 0, cy: 0.582, cz: 0, rx: 0.076, rz: 0.047, squircle: 2.1, weights: [[B['luna-pelvis'], 0.8], [B['luna-waist'], 0.2]] },
  ];
  regSkinned('luna-micro-shorts', buildSkinnedRingLoft(shortsRings, 14, true, false), mats.outfitDark);

  // Sloped, capped porcelain clavicle/shoulder collar tucked cleanly inside sleeveless chest & arms
  const yokeRings: SkinnedRing[] = [
    { cx: 0, cy: 0.744, cz: -0.002, rx: 0.038, rz: 0.024, squircle: 2.0, weights: [[B['luna-chest'], 1.0]] },
    { cx: 0, cy: 0.764, cz: -0.002, rx: 0.050, rz: 0.023, squircle: 2.05, weights: [[B['luna-chest'], 1.0]] },
    { cx: 0, cy: 0.782, cz: -0.002, rx: 0.030, rz: 0.022, squircle: 2.0, weights: [[B['luna-chest'], 0.4], [B['luna-neck'], 0.6]] },
    { cx: 0, cy: 0.834, cz: -0.001, rx: 0.019, rz: 0.019, squircle: 2.0, weights: [[B['luna-neck'], 0.5], [B['luna-head'], 0.5]] },
  ];
  regSkinned('luna-neck-yoke', buildSkinnedRingLoft(yokeRings, 12, true, true), mats.skin);

  // Origami / Low-Poly Neck Ribbon Bow & Chest-hugging Tails (on Chest bone)
  const chestBone = boneMap['luna-chest'];
  const bowGrp = new THREE.Group();
  bowGrp.name = 'luna-neck-bow';
  bowGrp.position.set(0, 0.794 - 0.705, 0.028); // chest-local
  chestBone.add(bowGrp);

  const bowKnot = new THREE.Mesh(new THREE.OctahedronGeometry(0.006, 0), mats.ribbonTeal);
  bowKnot.name = 'luna-bow-knot';
  bowGrp.add(bowKnot);
  for (const sgn of [1, -1]) {
    const wing = new THREE.Mesh(new THREE.ConeGeometry(0.007, 0.015, 4), mats.ribbonTeal);
    wing.name = `luna-bow-wing-${sgn > 0 ? 'l' : 'r'}`;
    wing.rotation.z = sgn * (Math.PI / 2 - 0.22);
    wing.scale.set(0.45, 1.0, 0.75);
    wing.position.set(sgn * 0.009, 0.002, 0);
    bowGrp.add(wing);

    const tail = new THREE.Mesh(
      buildLowPolyHairBladeGeometry(
        [
          [sgn * 0.003, -0.002, 0.001],
          [sgn * 0.006, -0.022, 0.014],
          [sgn * 0.007, -0.052, 0.029],
          [sgn * 0.008, -0.072, 0.032],
        ],
        [0.005, 0.008, 0.010, 0.002],
        [0.002, 0.002, 0.002, 0.001],
        [0, 0.15, 1],
      ),
      mats.ribbonTeal,
    );
    tail.name = `luna-bow-tail-${sgn > 0 ? 'l' : 'r'}`;
    bowGrp.add(tail);
  }

  // ==================== 2. CONTINUOUS WELDED ARMS, SCALLOPED GLOVES & STYLIZED HANDS ====================
  for (const [side, sgn] of [['l', 1], ['r', -1]] as const) {
    const shIdx = B[`luna-shoulder-${side}`];
    const elIdx = B[`luna-elbow-${side}`];
    const haIdx = B[`luna-hand-${side}`];
    const chIdx = B['luna-chest'];

    // Build from fingertips (bottom) UP to shoulder (top) so outward triangle winding stays +X/+Z
    const armRings: SkinnedRing[] = [
      // Sleek tapered low-poly stylized fingertips & slender palm
      { cx: sgn * 0.141, cy: 0.502, cz: 0.002, rx: 0.002, rz: 0.005, rotZ: sgn * 0.36, matGroup: 1, weights: [[haIdx, 1.0]] },
      { cx: sgn * 0.138, cy: 0.514, cz: 0.003, rx: 0.004, rz: 0.009, rotZ: sgn * 0.36, matGroup: 1, weights: [[haIdx, 1.0]] },
      { cx: sgn * 0.132, cy: 0.538, cz: 0.003, rx: 0.0048, rz: 0.0125, rotZ: sgn * 0.36, matGroup: 1, weights: [[haIdx, 1.0]] },
      { cx: sgn * 0.125, cy: 0.562, cz: 0.002, rx: 0.0115, rz: 0.012, rotZ: sgn * 0.36, matGroup: 1, weights: [[elIdx, 0.25], [haIdx, 0.75]] },
      { cx: sgn * 0.115, cy: 0.592, cz: 0.000, rx: 0.012, rz: 0.0125, rotZ: sgn * 0.36, matGroup: 1, weights: [[elIdx, 0.85], [haIdx, 0.15]] },
      // Transition from dark glove up to bare skin forearm at Y=0.620
      { cx: sgn * 0.106, cy: 0.620, cz: -0.002, rx: 0.013, rz: 0.0135, rotZ: sgn * 0.36, matGroup: 0, weights: [[elIdx, 1.0]] },
      { cx: sgn * 0.095, cy: 0.658, cz: -0.004, rx: 0.013, rz: 0.0135, rotZ: sgn * 0.36, matGroup: 0, weights: [[shIdx, 0.5], [elIdx, 0.5]] },
      { cx: sgn * 0.075, cy: 0.708, cz: -0.003, rx: 0.014, rz: 0.0145, rotZ: sgn * 0.36, matGroup: 0, weights: [[shIdx, 1.0]] },
      { cx: sgn * 0.055, cy: 0.758, cz: -0.002, rx: 0.0165, rz: 0.0165, rotZ: sgn * 0.28, matGroup: 0, weights: [[chIdx, 0.4], [shIdx, 0.6]] },
      // Embedded smoothly inside sloped shoulder collar (capTop = true prevents dark slit!)
      { cx: sgn * 0.036, cy: 0.768, cz: -0.002, rx: 0.017, rz: 0.017, rotZ: sgn * 0.18, matGroup: 0, weights: [[chIdx, 0.9], [shIdx, 0.1]] },
    ];
    regSkinned(`luna-arm-${side}`, buildSkinnedRingLoft(armRings, 8, true, true), [mats.skin, mats.gloveDark]);

    // Crisp scalloped open-ended glove cuff + flush gold wave trim + wrist button
    const elbowBone = boneMap[`luna-elbow-${side}`];
    const handBone = boneMap[`luna-hand-${side}`];

    const cuffGeo = new THREE.CylinderGeometry(0.0195, 0.0128, 0.019, 12, 1, true);
    const cuffPos = cuffGeo.attributes.position as THREE.BufferAttribute;
    for (let vi = 0; vi < cuffPos.count; vi++) {
      const vx = cuffPos.getX(vi);
      const vy = cuffPos.getY(vi);
      const vz = cuffPos.getZ(vi);
      if (vy > 0.002) {
        const wave = Math.sin(Math.atan2(vz, vx) * 6);
        cuffPos.setX(vi, vx * (1 + 0.14 * wave));
        cuffPos.setZ(vi, vz * (1 + 0.14 * wave));
        cuffPos.setY(vi, vy + wave * 0.002);
      }
    }
    cuffGeo.computeVertexNormals();
    const cuff = new THREE.Mesh(cuffGeo, mats.gloveDark);
    cuff.name = `luna-glove-cuff-${side}`;
    cuff.position.set(sgn * 0.011, -0.036, 0.002);
    cuff.rotation.z = sgn * 0.36;
    elbowBone.add(cuff);

    const cuffPts: THREE.Vector3[] = [];
    for (let si = 0; si < 18; si++) {
      const th = (si / 18) * Math.PI * 2;
      const wave = Math.sin(th * 6);
      const r = 0.0195 * (1 + 0.14 * wave);
      cuffPts.push(new THREE.Vector3(Math.cos(th) * r, 0.0095 + wave * 0.002, Math.sin(th) * r));
    }
    const cuffGold = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cuffPts, true), 24, 0.0011, 4, true),
      mats.goldTrim,
    );
    cuffGold.name = `luna-glove-gold-${side}`;
    cuff.add(cuffGold);

    const wristBtn = new THREE.Mesh(new THREE.OctahedronGeometry(0.0022, 0), mats.goldTrim);
    wristBtn.name = `luna-glove-btn-${side}`;
    wristBtn.position.set(sgn * 0.014, -0.004, 0.002);
    cuff.add(wristBtn);

    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.0032, 0.014, 3, 6), mats.gloveDark);
    thumb.name = `luna-hand-thumb-${side}`;
    thumb.position.set(sgn * 0.002, -0.021, 0.011);
    thumb.rotation.set(0.45, 0, sgn * -0.35);
    handBone.add(thumb);
  }

  // ==================== 3. CONTINUOUS WELDED ASYMMETRIC LEGS & INTEGRATED BOOTS ====================
  for (const [side, sgn] of [['l', 1], ['r', -1]] as const) {
    const pvIdx = B['luna-pelvis'];
    const thIdx = B[`luna-thigh-${side}`];
    const knIdx = B[`luna-knee-${side}`];
    const anIdx = B[`luna-ankle-${side}`];

    // Radius sampler shared strictly by sculpted leg rings & botanical vine
    const legRx = (y: number) => {
      if (y >= 0.468) return THREE.MathUtils.lerp(0.042, 0.043, (y - 0.468) / 0.052);
      if (y >= 0.416) return THREE.MathUtils.lerp(0.0345, 0.042, (y - 0.416) / 0.052);
      if (y >= 0.285) return THREE.MathUtils.lerp(0.0245, 0.0345, (y - 0.285) / 0.131);
      if (y >= 0.205) return THREE.MathUtils.lerp(0.0295, 0.0245, (y - 0.205) / 0.080);
      return THREE.MathUtils.lerp(0.0165, 0.0295, (y - 0.068) / 0.137);
    };
    const legRz = (y: number) => {
      if (y >= 0.285) return legRx(y) + 0.0025;
      if (y >= 0.205) return THREE.MathUtils.lerp(0.0335, 0.027, (y - 0.205) / 0.080);
      return THREE.MathUtils.lerp(0.019, 0.0335, (y - 0.068) / 0.137);
    };
    const legZOff = (y: number) => {
      if (y >= 0.285) return THREE.MathUtils.lerp(0.002, 0.0, (y - 0.285) / 0.183);
      if (y >= 0.205) return THREE.MathUtils.lerp(-0.007, 0.002, (y - 0.205) / 0.080);
      return THREE.MathUtils.lerp(-0.002, -0.007, (y - 0.068) / 0.137);
    };

    const isRightStocking = side === 'r';
    const xBase = sgn * 0.0375;
    const xAnkle = sgn * 0.034;

    // Ordered strictly BOTTOM-TO-TOP (cy: 0.052 -> 0.520) with organic inner-thigh taper & calf bulge
    const legRings: SkinnedRing[] = [
      { cx: xAnkle, cy: 0.052, cz: -0.002, rx: 0.0155, rz: 0.018, matGroup: 1, weights: [[anIdx, 1.0]] },
      { cx: xAnkle, cy: 0.072, cz: -0.002, rx: 0.0165, rz: 0.019, matGroup: 1, weights: [[knIdx, 0.55], [anIdx, 0.45]] },
      { cx: sgn * 0.0345, cy: 0.145, cz: -0.005, rx: 0.0245, rz: 0.028, matGroup: 1, weights: [[knIdx, 1.0]] },
      // Calf peak & Left Glossy Boot transition (Y=0.211)
      {
        cx: sgn * 0.035,
        cy: 0.208,
        cz: -0.007,
        rx: 0.0295,
        rz: 0.0335,
        matGroup: isRightStocking ? 1 : 0,
        weights: [[knIdx, 1.0]],
      },
      { cx: sgn * 0.0355, cy: 0.265, cz: 0.000, rx: 0.025, rz: 0.028, matGroup: isRightStocking ? 1 : 0, weights: [[thIdx, 0.22], [knIdx, 0.78]] },
      // Seamless welded knee (subtle forward patella contour)
      { cx: sgn * 0.036, cy: 0.285, cz: 0.002, rx: 0.0245, rz: 0.027, matGroup: isRightStocking ? 1 : 0, weights: [[thIdx, 0.50], [knIdx, 0.50]] },
      { cx: sgn * 0.0365, cy: 0.305, cz: 0.001, rx: 0.0255, rz: 0.028, matGroup: isRightStocking ? 1 : 0, weights: [[thIdx, 0.78], [knIdx, 0.22]] },
      { cx: sgn * 0.037, cy: 0.345, cz: 0.000, rx: 0.029, rz: 0.0315, matGroup: isRightStocking ? 1 : 0, weights: [[thIdx, 0.92], [knIdx, 0.08]] },
      // Transition point for Right Stocking (Y=0.416)
      {
        cx: sgn * 0.0375,
        cy: 0.416,
        cz: 0,
        rx: 0.0345,
        rz: 0.037,
        matGroup: 0,
        weights: [[thIdx, 1.0]],
      },
      { cx: sgn * 0.038, cy: 0.468, cz: 0, rx: 0.042, rz: 0.045, matGroup: 0, weights: [[thIdx, 1.0]] },
      { cx: xBase, cy: 0.520, cz: 0, rx: 0.043, rz: 0.046, matGroup: 0, weights: [[pvIdx, 0.4], [thIdx, 0.6]] },
    ];

    const secondMat = isRightStocking ? mats.stockingCharcoal : mats.bootPatent;
    regSkinned(`luna-leg-${side}`, buildSkinnedRingLoft(legRings, 10, false, false), [mats.skin, secondMat]);

    // Asymmetric leg accessories bound cleanly to thigh / knee / ankle bones
    const thighBone = boneMap[`luna-thigh-${side}`];
    const kneeBone = boneMap[`luna-knee-${side}`];
    const ankleBone = boneMap[`luna-ankle-${side}`];

    if (isRightStocking) {
      // Matched 12-segment scalloped dark lace garter + gold thigh cuff + curved wrap-around wings
      const laceGeo = new THREE.CylinderGeometry(0.0362, 0.0372, 0.011, 12, 1, false);
      const lPos = laceGeo.attributes.position as THREE.BufferAttribute;
      for (let vi = 0; vi < lPos.count; vi++) {
        const vx = lPos.getX(vi);
        const vy = lPos.getY(vi);
        const vz = lPos.getZ(vi);
        if (vy > 0) {
          const sc = Math.sin(Math.atan2(vz, vx) * 6);
          lPos.setX(vi, vx * (1 + 0.045 * sc));
          lPos.setZ(vi, vz * (1 + 0.045 * sc));
          lPos.setY(vi, vy + sc * 0.0018);
        }
      }
      laceGeo.computeVertexNormals();
      const laceBand = new THREE.Mesh(laceGeo, mats.stockingLace);
      laceBand.name = 'luna-thigh-r-lace';
      laceBand.scale.set(1.0, 1.0, 1.08);
      laceBand.position.set(0, 0.415 - 0.515, 0);
      thighBone.add(laceBand);

      const cuffGeo = new THREE.CylinderGeometry(0.0362, 0.0342, 0.018, 12);
      const cuff = new THREE.Mesh(cuffGeo, mats.goldTrim);
      cuff.name = 'luna-thigh-r-gold-cuff';
      cuff.scale.set(1.0, 1.0, 1.08);
      cuff.position.set(0, 0.402 - 0.515, 0);
      thighBone.add(cuff);

      // Two contoured angled wing feathers wrapping snugly around cuff cylinder (no flat horn protrusion)
      for (const [wSide, wSgn] of [['l', 1], ['r', -1]] as const) {
        const feather = new THREE.Shape();
        feather.moveTo(0, -0.006);
        feather.lineTo(wSgn * 0.017, 0.008);
        feather.lineTo(wSgn * 0.005, 0.005);
        feather.lineTo(0, 0.009);
        feather.closePath();
        const fMesh = new THREE.Mesh(
          new THREE.ExtrudeGeometry(feather, { depth: 0.0025, bevelEnabled: false }),
          mats.goldTrim,
        );
        fMesh.name = `luna-thigh-r-wing-${wSide}`;
        fMesh.position.set(wSgn * 0.004, 0.001, 0.0362);
        fMesh.rotation.y = wSgn * 0.36;
        cuff.add(fMesh);
      }

      addLowPolyGoldVine(
        'luna-shin-r',
        kneeBone,
        -1,
        0.055 - 0.285,
        0.250 - 0.285,
        (yLocal) => {
          const yw = yLocal + 0.285;
          return { rx: legRx(yw), rz: legRz(yw), zOff: legZOff(yw) };
        },
        mats,
      );
    } else {
      addLowPolyGoldVine(
        'luna-boot-l',
        kneeBone,
        1,
        0.055 - 0.285,
        0.205 - 0.285,
        (yLocal) => {
          const yw = yLocal + 0.285;
          return { rx: legRx(yw), rz: legRz(yw), zOff: legZOff(yw) };
        },
        mats,
      );
    }

    const shoe = buildLowPolyShoeGroup(`luna-shoe-${side}`, mats, isRightStocking);
    ankleBone.add(shoe);
    pickableMeshes[`luna-shoe-${side}`] = shoe.getObjectByName(`luna-shoe-${side}-upper`) as THREE.Mesh;
  }

  // ==================== 4. STYLIZED ANIME HEAD, CURVED EYES & LOW-POLY HAIR (ON HEAD BONE) ====================
  const headBone = boneMap['luna-head'];
  const headCenterY = 0.826;

  // Low-poly stylized anime head (chin -> V-jaw -> flat-plane cheeks -> broad crown)
  const headRings: SkinnedRing[] = [
    { cx: 0, cy: 0.822, cz: 0.005, rx: 0.010, rz: 0.011, squircle: 2.0, weights: [[B['luna-head'], 1.0]] },
    { cx: 0, cy: 0.842, cz: 0.005, rx: 0.040, rz: 0.042, squircle: 2.1, weights: [[B['luna-head'], 1.0]] },
    { cx: 0, cy: 0.872, cz: 0.002, rx: 0.054, rz: 0.052, squircle: 2.05, weights: [[B['luna-head'], 1.0]] },
    { cx: 0, cy: 0.902, cz: 0.000, rx: 0.056, rz: 0.056, squircle: 2.0, weights: [[B['luna-head'], 1.0]] },
    { cx: 0, cy: 0.935, cz: -0.002, rx: 0.049, rz: 0.051, squircle: 2.0, weights: [[B['luna-head'], 1.0]] },
    { cx: 0, cy: 0.962, cz: -0.003, rx: 0.028, rz: 0.030, squircle: 2.0, weights: [[B['luna-head'], 1.0]] },
  ];
  const headMesh = regSkinned('luna-head-sculpt', buildSkinnedRingLoft(headRings, 14, true, true), mats.skin);
  void headMesh;

  // Facial features attached directly to luna-head bone
  const faceGrp = new THREE.Group();
  faceGrp.name = 'luna-face-features';
  headBone.add(faceGrp);

  for (const [side, sgn] of [['l', 1], ['r', -1]] as const) {
    const eyePatch = new THREE.Mesh(
      buildCurvedEyePatchGeometry(sgn),
      side === 'l' ? mats.eyeLeft : mats.eyeRight,
    );
    eyePatch.name = `luna-eye-${side}`;
    eyePatch.position.set(sgn * 0.0205, 0.871 - headCenterY, 0.0522);
    eyePatch.rotation.y = sgn * 0.22;
    faceGrp.add(eyePatch);

    // Serene arched low-poly eyebrow sitting comfortably over eye
    const brow = new THREE.Mesh(
      buildLowPolyHairBladeGeometry(
        [
          [-sgn * 0.009, 0.0105, 0],
          [0, 0.0118, 0.0005],
          [sgn * 0.011, 0.0102, -0.001],
        ],
        [0.0015, 0.0015, 0.0011],
        [0.0009, 0.0009, 0.0007],
        [0, 0, 1],
      ),
      mats.eyebrow,
    );
    brow.name = `luna-brow-${side}`;
    brow.position.copy(eyePatch.position);
    brow.rotation.y = eyePatch.rotation.y;
    faceGrp.add(brow);

    // Flush subtle cheek blush
    const blush = new THREE.Mesh(new THREE.CircleGeometry(0.0085, 8), mats.blush);
    blush.name = `luna-blush-${side}`;
    blush.scale.set(1.25, 0.65, 1);
    blush.position.set(sgn * 0.0265, 0.854 - headCenterY, 0.0422);
    blush.rotation.y = sgn * 0.56;
    faceGrp.add(blush);
  }

  // Cute wedge nose shadow + gentle smile curve proudly ahead of cheek surface
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.0020, 0.0042, 3), mats.noseShadow);
  nose.name = 'luna-nose';
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 0.855 - headCenterY, 0.0518);
  faceGrp.add(nose);

  const smileCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.0055, 0.842 - headCenterY, 0.0484),
    new THREE.Vector3(0, 0.8405 - headCenterY, 0.0502),
    new THREE.Vector3(0.0055, 0.842 - headCenterY, 0.0484),
  ]);
  const mouth = new THREE.Mesh(new THREE.TubeGeometry(smileCurve, 6, 0.0007, 4, false), mats.mouthLip);
  mouth.name = 'luna-mouth';
  faceGrp.add(mouth);

  // Clean Stylized Low-Poly Hair on headBone
  const hairGrp = new THREE.Group();
  hairGrp.name = 'luna-hair-group';
  headBone.add(hairGrp);

  // Upper crown helmet cap sealing upper temples cleanly while keeping front forehead open between V-bangs
  const scalpGeo = new THREE.SphereGeometry(0.0595, 14, 7, 0, Math.PI * 2, 0, Math.PI * 0.49);
  scalpGeo.scale(1.02, 1.05, 1.04);
  const scalp = new THREE.Mesh(scalpGeo, mats.hair);
  scalp.name = 'luna-hair-scalp';
  scalp.position.set(0, 0.914 - headCenterY, -0.004);
  scalp.rotation.x = -0.10;
  scalp.castShadow = true;
  hairGrp.add(scalp);
  pickableMeshes['luna-hair-scalp'] = scalp;

  // Front angular V-bangs (wider temple roots seal upper temple triangles cleanly)
  const frontBlades: Array<{ pts: [number, number, number][]; w: number[]; d: number[]; n: [number, number, number] }> = [
    {
      pts: [[0, 0.136, 0.016], [0, 0.110, 0.055], [0, 0.075, 0.059], [0, 0.048, 0.056]],
      w: [0.034, 0.028, 0.014, 0.002],
      d: [0.010, 0.009, 0.006, 0.002],
      n: [0, 0.25, 1],
    },
    {
      pts: [[0.012, 0.134, 0.016], [0.022, 0.106, 0.053], [0.029, 0.074, 0.054], [0.036, 0.046, 0.047]],
      w: [0.036, 0.030, 0.017, 0.002],
      d: [0.010, 0.009, 0.006, 0.002],
      n: [0.3, 0.2, 1],
    },
    {
      pts: [[-0.012, 0.134, 0.016], [-0.022, 0.106, 0.053], [-0.029, 0.074, 0.054], [-0.036, 0.046, 0.047]],
      w: [0.036, 0.030, 0.017, 0.002],
      d: [0.010, 0.009, 0.006, 0.002],
      n: [-0.3, 0.2, 1],
    },
    {
      pts: [[0.030, 0.132, 0.008], [0.052, 0.084, 0.032], [0.051, 0.036, 0.034], [0.036, -0.004, 0.028]],
      w: [0.044, 0.035, 0.024, 0.003],
      d: [0.012, 0.012, 0.009, 0.002],
      n: [0.75, 0.05, 0.65],
    },
    {
      pts: [[-0.030, 0.132, 0.008], [-0.052, 0.084, 0.032], [-0.051, 0.036, 0.034], [-0.036, -0.004, 0.028]],
      w: [0.044, 0.035, 0.024, 0.003],
      d: [0.012, 0.012, 0.009, 0.002],
      n: [-0.75, 0.05, 0.65],
    },
  ];
  frontBlades.forEach((b, idx) => {
    const m = new THREE.Mesh(buildLowPolyHairBladeGeometry(b.pts, b.w, b.d, b.n), mats.hair);
    m.name = `luna-front-bang-${idx}`;
    m.castShadow = true;
    hairGrp.add(m);
  });

  // Back/side inward-curling bob skirt (recessed inner shadow liner hidden behind blade tips)
  const bobBackPivot = new THREE.Group();
  bobBackPivot.name = 'luna-bob-pivot';
  bobBackPivot.position.set(0, 0.905 - headCenterY, -0.006);
  hairGrp.add(bobBackPivot);

  const innerBobLiner = new THREE.Mesh(
    new THREE.CylinderGeometry(0.054, 0.042, 0.088, 10, 1, false, Math.PI * 0.42, Math.PI * 1.16),
    mats.hairShadow,
  );
  innerBobLiner.name = 'luna-bob-liner';
  innerBobLiner.position.set(0, -0.036, -0.006);
  bobBackPivot.add(innerBobLiner);

  const bobAngles = [-1.76, -1.46, -1.16, -0.86, -0.56, -0.24, 0.24, 0.56, 0.86, 1.16, 1.46, 1.76];
  bobAngles.forEach((ang, idx) => {
    const sx = Math.sin(ang);
    const sz = -Math.cos(ang);
    const sideBias = Math.abs(ang) / 1.76;
    const tipY = THREE.MathUtils.lerp(-0.088, -0.102, sideBias);
    const wMid = idx % 2 === 0 ? 0.036 : 0.031;
    const lock = new THREE.Mesh(
      buildLowPolyHairBladeGeometry(
        [
          [sx * 0.050, 0.025, sz * 0.050],
          [sx * 0.065, -0.020, sz * 0.065],
          [sx * 0.061, -0.062, sz * 0.061],
          [sx * 0.044, tipY, sz * 0.044],
        ],
        [0.030, wMid, wMid * 0.9, 0.012],
        [0.014, 0.016, 0.012, 0.004],
        [sx, 0.1, sz],
      ),
      mats.hair,
    );
    lock.name = `luna-bob-blade-${idx}`;
    lock.castShadow = true;
    bobBackPivot.add(lock);
  });

  // Twin Crisp Low-Poly Heart Buns (zero puffy spheres!)
  const heartGeo = buildLowPolyHeartBunGeometry();
  for (const [side, sgn] of [['l', 1], ['r', -1]] as const) {
    const bun = new THREE.Mesh(heartGeo, mats.hair);
    bun.name = `luna-heart-bun-${side}`;
    bun.position.set(sgn * 0.042, 0.960 - headCenterY, -0.004);
    bun.rotation.z = sgn * -THREE.MathUtils.degToRad(26);
    bun.rotation.y = sgn * THREE.MathUtils.degToRad(12);
    bun.castShadow = true;
    hairGrp.add(bun);
  }

  // Smooth 7-point C-curl Low-Poly Ahoge Blade
  const ahogePivot = new THREE.Group();
  ahogePivot.name = 'luna-ahoge-pivot';
  ahogePivot.position.set(0, 0.962 - headCenterY, -0.002);
  hairGrp.add(ahogePivot);

  const ahogeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.004, 0),
    new THREE.Vector3(-0.002, 0.018, 0),
    new THREE.Vector3(0.004, 0.035, 0.002),
    new THREE.Vector3(-0.010, 0.042, 0.004),
    new THREE.Vector3(-0.022, 0.030, 0.004),
  ]);
  const ahogePts: [number, number, number][] = Array.from({ length: 7 }, (_, i) => {
    const p = ahogeCurve.getPoint(i / 6);
    return [p.x, p.y, p.z];
  });
  const ahoge = new THREE.Mesh(
    buildLowPolyHairBladeGeometry(
      ahogePts,
      [0.008, 0.0085, 0.008, 0.007, 0.0055, 0.0035, 0.001],
      [0.006, 0.006, 0.0055, 0.005, 0.004, 0.0025, 0.001],
      [0, 0, 1],
    ),
    mats.hair,
  );
  ahoge.name = 'luna-ahoge';
  ahogePivot.add(ahoge);

  // ==================== 5. RUNTIME CONTRACT & ANIMATOR ====================
  const baseBonePos = new Map<THREE.Bone, THREE.Vector3>();
  for (const b of bones) baseBonePos.set(b, b.position.clone());

  const applyPosePreset = (preset: PosePreset) => {
    for (const j of Object.values(joints)) {
      const target = preset === 'a-pose' ? j.defaultA : j.defaultSide;
      j.node.rotation.set(target[0], target[1], target[2]);
    }
    root.position.set(0, 0, 0);
    root.rotation.set(0, 0, 0);
  };
  applyPosePreset(options.initialPose ?? 'a-pose');

  const tmpW = new THREE.Vector3();
  const tmpD = new THREE.Vector3();
  const center = new THREE.Vector3(0, 0.5, 0);

  const setExplodeFactor = (factor: number) => {
    const f = THREE.MathUtils.clamp(factor, 0, 1);
    for (const [b, p] of baseBonePos.entries()) b.position.copy(p);
    if (f <= 1e-4) return;
    root.updateMatrixWorld(true);
    for (let i = 1; i < BONE_SPECS.length; i++) {
      const b = bones[i];
      const basePos = baseBonePos.get(b)!;
      b.getWorldPosition(tmpW);
      tmpD.copy(tmpW).sub(center);
      if (tmpD.lengthSq() < 1e-6) tmpD.set(0, 1, 0);
      const offsetWorld = tmpD.multiplyScalar(f * 0.25);
      const pq = new THREE.Quaternion();
      b.parent!.getWorldQuaternion(pq);
      offsetWorld.applyQuaternion(pq.invert());
      b.position.copy(basePos).add(offsetWorld);
    }
  };

  let springHair = true;

  const resolveHitMeta = (hit: THREE.Intersection): HitSelectionMeta => {
    const mesh = hit.object as THREE.Mesh;
    // If clicked a rigid accessory mesh (shoe, hair, cuff), climb parent bones directly
    let cur: THREE.Object3D | null = mesh;
    while (cur) {
      if (cur.name && joints[cur.name]) {
        return {
          partName: mesh.name || cur.name,
          jointId: cur.name,
          materialName: (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material)?.name || 'Material',
        };
      }
      cur = cur.parent;
    }
    // Otherwise resolve dominant bone index from clicked SkinnedMesh face
    const sm = mesh as THREE.SkinnedMesh;
    if (sm.isSkinnedMesh && typeof hit.faceIndex === 'number') {
      const idxAttr = sm.geometry.index;
      const vi = idxAttr ? idxAttr.getX(hit.faceIndex * 3) : hit.faceIndex * 3;
      const skinIdxAttr = sm.geometry.attributes.skinIndex as THREE.BufferAttribute | undefined;
      if (skinIdxAttr) {
        const bi = skinIdxAttr.getX(vi);
        const boneSpec = BONE_SPECS[bi];
        if (boneSpec) {
          return {
            partName: `${sm.name} (${boneSpec.id})`,
            jointId: boneSpec.id,
            materialName: 'LUNA_LOWPOLY_PBR',
          };
        }
      }
    }
    return { partName: mesh.name || 'luna', jointId: 'luna-head', materialName: 'LUNA_LOWPOLY' };
  };

  // Register all named child meshes cleanly into pickableMeshes so raycasting hits hair/cuffs/shoes too
  root.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (m.isMesh && m.name && !pickableMeshes[m.name]) {
      pickableMeshes[m.name] = m;
    }
  });

  const runtime: CharacterRuntime = {
    nodes,
    meshes: pickableMeshes,
    sockets: {},
    colliders: { 'luna-root': { type: 'box', scale: [0.28, 1.0, 0.16] } },
    destructionGroups: {},
    joints,
    materialsAll: mats.all,
    applyPosePreset,
    setExplodeFactor,
    setSpecialOption: (k, v) => {
      if (k === 'spring-hair') springHair = v;
    },
    resolveHitMeta,
    dispose: () => {
      root.traverse((c) => {
        if ((c as THREE.Mesh).isMesh) (c as THREE.Mesh).geometry.dispose();
      });
      mats.dispose();
    },
  };
  root.userData.sculptRuntime = runtime;

  // ==================== ANIMATOR (relative to crisp A-pose bind) ====================
  const mixer = new THREE.AnimationMixer(root);
  const quatTrack = (boneId: string, times: number[], eulersDeg: [number, number, number][]) => {
    const vals: number[] = [];
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    for (const [dx, dy, dz] of eulersDeg) {
      e.set(THREE.MathUtils.degToRad(dx), THREE.MathUtils.degToRad(dy), THREE.MathUtils.degToRad(dz), 'XYZ');
      q.setFromEuler(e);
      vals.push(q.x, q.y, q.z, q.w);
    }
    return new THREE.QuaternionKeyframeTrack(`${boneId}.quaternion`, times, vals);
  };

  const aPoseClip = new THREE.AnimationClip('a-pose', 1, [
    quatTrack('luna-pelvis', [0, 1], [[0, 0, 0], [0, 0, 0]]),
    quatTrack('luna-shoulder-l', [0, 1], [[0, 0, 0], [0, 0, 0]]),
    quatTrack('luna-shoulder-r', [0, 1], [[0, 0, 0], [0, 0, 0]]),
    quatTrack('luna-elbow-l', [0, 1], [[0, 0, 0], [0, 0, 0]]),
    quatTrack('luna-elbow-r', [0, 1], [[0, 0, 0], [0, 0, 0]]),
    new THREE.NumberKeyframeTrack('.position[y]', [0, 1], [0, 0]),
  ]);

  const sideNeutralClip = new THREE.AnimationClip('side-neutral', 1, [
    quatTrack('luna-shoulder-l', [0, 1], [[-8, 0, -14], [-8, 0, -14]]),
    quatTrack('luna-shoulder-r', [0, 1], [[-8, 0, 14], [-8, 0, 14]]),
    quatTrack('luna-elbow-l', [0, 1], [[-6, 0, 0], [-6, 0, 0]]),
    quatTrack('luna-elbow-r', [0, 1], [[-6, 0, 0], [-6, 0, 0]]),
    new THREE.NumberKeyframeTrack('.position[y]', [0, 1], [0, 0]),
  ]);

  const idleClip = new THREE.AnimationClip('idle', 4, [
    quatTrack('luna-chest', [0, 2, 4], [[0, 0, 0], [2, 0, 0], [0, 0, 0]]),
    quatTrack('luna-waist', [0, 2, 4], [[0, 0, 0], [-1.5, 2, 1], [0, 0, 0]]),
    quatTrack('luna-head', [0, 1, 2, 3, 4], [[0, 0, 0], [-2, 10, 3], [0, 0, 0], [-2, -10, -3], [0, 0, 0]]),
    quatTrack('luna-shoulder-l', [0, 2, 4], [[0, 0, -4], [2, 0, -2], [0, 0, -4]]),
    quatTrack('luna-shoulder-r', [0, 2, 4], [[0, 0, 4], [2, 0, 2], [0, 0, 4]]),
    quatTrack('luna-elbow-l', [0, 2, 4], [[-6, 0, 0], [-10, 0, 0], [-6, 0, 0]]),
    quatTrack('luna-elbow-r', [0, 2, 4], [[-6, 0, 0], [-10, 0, 0], [-6, 0, 0]]),
    new THREE.NumberKeyframeTrack('.position[y]', [0, 2, 4], [0, 0.005, 0]),
  ]);

  const walkClip = new THREE.AnimationClip('walk', 1.2, [
    new THREE.NumberKeyframeTrack('.position[y]', [0, 0.3, 0.6, 0.9, 1.2], [0, 0.014, 0, 0.014, 0]),
    quatTrack('luna-pelvis', [0, 0.3, 0.6, 0.9, 1.2], [[2, -6, 2], [2, 0, 0], [2, 6, -2], [2, 0, 0], [2, -6, 2]]),
    quatTrack('luna-chest', [0, 0.3, 0.6, 0.9, 1.2], [[3, 6, -1.5], [3, 0, 0], [3, -6, 1.5], [3, 0, 0], [3, 6, -1.5]]),
    quatTrack('luna-head', [0, 0.6, 1.2], [[-2, -3, 0], [-2, 3, 0], [-2, -3, 0]]),
    quatTrack('luna-thigh-l', [0, 0.3, 0.6, 0.9, 1.2], [[-24, 0, 0], [0, 0, 0], [20, 0, 0], [-10, 0, 0], [-24, 0, 0]]),
    quatTrack('luna-knee-l', [0, 0.3, 0.6, 0.9, 1.2], [[6, 0, 0], [14, 0, 0], [8, 0, 0], [44, 0, 0], [6, 0, 0]]),
    quatTrack('luna-ankle-l', [0, 0.3, 0.6, 0.9, 1.2], [[10, 0, 0], [-4, 0, 0], [-14, 0, 0], [4, 0, 0], [10, 0, 0]]),
    quatTrack('luna-thigh-r', [0, 0.3, 0.6, 0.9, 1.2], [[20, 0, 0], [-10, 0, 0], [-24, 0, 0], [0, 0, 0], [20, 0, 0]]),
    quatTrack('luna-knee-r', [0, 0.3, 0.6, 0.9, 1.2], [[8, 0, 0], [44, 0, 0], [6, 0, 0], [14, 0, 0], [8, 0, 0]]),
    quatTrack('luna-ankle-r', [0, 0.3, 0.6, 0.9, 1.2], [[-14, 0, 0], [4, 0, 0], [10, 0, 0], [-4, 0, 0], [-14, 0, 0]]),
    quatTrack('luna-shoulder-l', [0, 0.3, 0.6, 0.9, 1.2], [[18, 0, -10], [0, 0, -10], [-20, 0, -10], [0, 0, -10], [18, 0, -10]]),
    quatTrack('luna-elbow-l', [0, 0.6, 1.2], [[-12, 0, 0], [-24, 0, 0], [-12, 0, 0]]),
    quatTrack('luna-shoulder-r', [0, 0.3, 0.6, 0.9, 1.2], [[-20, 0, 10], [0, 0, 10], [18, 0, 10], [0, 0, 10], [-20, 0, 10]]),
    quatTrack('luna-elbow-r', [0, 0.6, 1.2], [[-24, 0, 0], [-12, 0, 0], [-24, 0, 0]]),
  ]);

  const waveClip = new THREE.AnimationClip('wave', 2.4, [
    quatTrack('luna-chest', [0, 1.2, 2.4], [[0, -6, 4], [0, -8, 6], [0, -6, 4]]),
    quatTrack('luna-head', [0, 0.6, 1.2, 1.8, 2.4], [[-4, -8, -6], [-6, -10, -9], [-4, -8, -6], [-6, -10, -9], [-4, -8, -6]]),
    quatTrack('luna-shoulder-r', [0, 0.5, 1.9, 2.4], [[-15, 0, -110], [-15, 0, -116], [-15, 0, -112], [-15, 0, -110]]),
    quatTrack('luna-elbow-r', [0, 0.4, 0.8, 1.2, 1.6, 2.0, 2.4], [[-80, 0, 0], [-48, 0, 0], [-84, 0, 0], [-48, 0, 0], [-84, 0, 0], [-48, 0, 0], [-80, 0, 0]]),
    quatTrack('luna-hand-r', [0, 0.4, 0.8, 1.2, 1.6, 2.0, 2.4], [[0, 0, -14], [0, 0, 14], [0, 0, -14], [0, 0, 14], [0, 0, -14], [0, 0, 14], [0, 0, -14]]),
    quatTrack('luna-shoulder-l', [0, 1.2, 2.4], [[4, 0, -6], [6, 0, -4], [4, 0, -6]]),
    quatTrack('luna-elbow-l', [0, 2.4], [[-12, 0, 0], [-12, 0, 0]]),
  ]);

  const hoverClip = new THREE.AnimationClip('hover', 2.6, [
    new THREE.NumberKeyframeTrack('.position[y]', [0, 1.3, 2.6], [0.09, 0.14, 0.09]),
    quatTrack('luna-pelvis', [0, 1.3, 2.6], [[6, 0, 0], [10, 0, 0], [6, 0, 0]]),
    quatTrack('luna-chest', [0, 1.3, 2.6], [[8, 0, 0], [4, 0, 0], [8, 0, 0]]),
    quatTrack('luna-head', [0, 1.3, 2.6], [[-10, 0, 0], [-6, 0, 0], [-10, 0, 0]]),
    quatTrack('luna-shoulder-l', [0, 1.3, 2.6], [[10, 0, 12], [16, 0, 18], [10, 0, 12]]),
    quatTrack('luna-shoulder-r', [0, 1.3, 2.6], [[10, 0, -12], [16, 0, -18], [10, 0, -12]]),
    quatTrack('luna-thigh-l', [0, 1.3, 2.6], [[-16, 0, 3], [-12, 0, 4], [-16, 0, 3]]),
    quatTrack('luna-knee-l', [0, 1.3, 2.6], [[32, 0, 0], [26, 0, 0], [32, 0, 0]]),
    quatTrack('luna-ankle-l', [0, 1.3, 2.6], [[24, 0, -3], [20, 0, -4], [24, 0, -3]]),
    quatTrack('luna-thigh-r', [0, 1.3, 2.6], [[-8, 0, -3], [-4, 0, -4], [-8, 0, -3]]),
    quatTrack('luna-knee-r', [0, 1.3, 2.6], [[14, 0, 0], [10, 0, 0], [14, 0, 0]]),
    quatTrack('luna-ankle-r', [0, 1.3, 2.6], [[28, 0, 3], [24, 0, 4], [28, 0, 3]]),
  ]);

  const actions: Record<AnimationClipId, THREE.AnimationAction> = {
    'a-pose': mixer.clipAction(aPoseClip),
    'side-neutral': mixer.clipAction(sideNeutralClip),
    idle: mixer.clipAction(idleClip),
    walk: mixer.clipAction(walkClip),
    wave: mixer.clipAction(waveClip),
    hover: mixer.clipAction(hoverClip),
  };

  let activeId: AnimationClipId = options.initialPose ?? 'a-pose';
  actions[activeId].play();

  const playClip = (id: AnimationClipId, fadeSec = 0.3) => {
    const prev = actions[activeId];
    const next = actions[id];
    if (!next) return;
    if (prev === next && next.isRunning()) return;
    if (id === 'a-pose' || id === 'side-neutral') {
      mixer.stopAllAction();
      applyPosePreset(id);
      next.reset().setEffectiveWeight(1).play();
    } else {
      next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();
      if (prev && prev !== next) prev.crossFadeTo(next, fadeSec, false);
    }
    activeId = id;
  };

  const animator: CharacterAnimator = {
    mixer,
    get activeId() {
      return activeId;
    },
    playClip,
    stopAll: () => mixer.stopAllAction(),
    update: (deltaSec: number, elapsedSec = 0) => {
      mixer.update(deltaSec);
      const isStatic = activeId === 'a-pose' || activeId === 'side-neutral';
      if (springHair && !isStatic) {
        const amp = activeId === 'walk' || activeId === 'hover' ? 1.0 : 0.45;
        ahogePivot.rotation.z = Math.sin(elapsedSec * 4.2) * 0.08 * amp;
        bobBackPivot.rotation.x = 0.03 * amp + Math.sin(elapsedSec * 4.2 - 0.5) * 0.04 * amp;
      } else {
        ahogePivot.rotation.set(0, 0, 0);
        bobBackPivot.rotation.set(0, 0, 0);
      }
    },
    dispose: () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
    },
  };

  return { root, runtime, animator };
}
