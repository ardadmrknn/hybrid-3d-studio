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
  {
    id: 'luna-thigh-l',
    label: 'Sol Kalça / Uyluk',
    parent: 'luna-pelvis',
    worldPos: [0.040, 0.515, 0],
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
    worldPos: [-0.040, 0.515, 0],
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
  matGroup?: number;
  weights: [number, number][];
  scallopAmp?: number;
  scallopFreq?: number;
  archCutY?: number;
  crotchPinchZ?: number;
  crotchLiftY?: number;
}

/**
 * Builds a welded multi-material SkinnedMesh tube from contoured cross-section rings.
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
      if (r.crotchPinchZ || r.crotchLiftY) {
        const centerW = Math.exp(-Math.pow(c * 2.8, 2));
        const thighLobe = 4 * c * c * sqS * sqS;
        if (r.crotchPinchZ) lz *= 1 - r.crotchPinchZ * centerW + 0.14 * thighLobe;
        if (r.crotchLiftY) ly += r.crotchLiftY * centerW;
      }
      if (r.archCutY) {
        // Raised outer-hip leg arch for fitted micro-shorts
        ly += Math.pow(Math.abs(c), 2.2) * r.archCutY;
      }
      if (r.scallopAmp && r.scallopFreq) {
        const wave = Math.sin(th * r.scallopFreq);
        lx += c * wave * r.scallopAmp;
        ly += wave * r.scallopAmp * 0.55;
      }

      const rx = lx * cosRot - ly * sinRot + r.cx;
      const ry = lx * sinRot + ly * cosRot + r.cy;
      const rz = lz + r.cz;
      pushVertex(rx, ry, rz, uCoord, vCoord, r.weights);
    }
  }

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
    pushVertex(r0.cx, r0.cy + (r0.crotchLiftY ?? 0), r0.cz, 0.5, 0, r0.weights);
    const start = indices.length;
    for (let s = 0; s < radialSegments; s++) {
      indices.push(cIdx, ringStarts[0] + s, ringStarts[0] + s + 1);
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
      indices.push(cIdx, lastStart + s + 1, lastStart + s);
    }
    triGroups.push({ matGroup: rl.matGroup ?? 0, start, count: indices.length - start });
  }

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
 * Builds a sleek 6-sided curved hair ribbon blade with smooth outward silhouette & soft tip.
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

    const offsets = [
      out.clone().multiplyScalar(hd),
      side.clone().multiplyScalar(hw * 0.65).addScaledVector(out, hd * 0.5),
      side.clone().multiplyScalar(hw),
      out.clone().multiplyScalar(-hd * 0.65),
      side.clone().multiplyScalar(-hw),
      side.clone().multiplyScalar(-hw * 0.65).addScaledVector(out, hd * 0.5),
    ];
    offsets.forEach((off, idx) => {
      positions.push(p.x + off.x, p.y + off.y, p.z + off.z);
      uvs.push(idx / 6, vCoord);
    });
  }

  for (let i = 0; i < ringStarts.length - 1; i++) {
    const a = ringStarts[i];
    const b = ringStarts[i + 1];
    for (let s = 0; s < 6; s++) {
      const ns = (s + 1) % 6;
      indices.push(a + s, b + ns, a + ns);
      indices.push(a + s, b + s, b + ns);
    }
  }
  const r0 = ringStarts[0];
  indices.push(r0, r0 + 1, r0 + 2, r0, r0 + 2, r0 + 3, r0, r0 + 3, r0 + 4, r0, r0 + 4, r0 + 5);
  const rl = ringStarts[ringStarts.length - 1];
  indices.push(rl, rl + 2, rl + 1, rl, rl + 3, rl + 2, rl, rl + 4, rl + 3, rl, rl + 5, rl + 4);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a unified smooth inward-curling bob hair cap wrapping back & sides (zero accordion tubes!).
 * Also emits an inner darker lining mesh offset subtly inward for clean undercut depth.
 */
function buildCohesiveBobHairGeometry(
  radialSegments = 24,
  isInnerLiner = false,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Continuous sealed-apex dome-to-nape hair cap (zero top hole specks, sleek rounded back silhouette)
  const levels = isInnerLiner
    ? [
        { y: 0.018, rx: 0.052, rz: 0.053, cz: -0.004, maxPhi: Math.PI * 0.50, notch: 0.000 },
        { y: -0.022, rx: 0.056, rz: 0.056, cz: -0.005, maxPhi: Math.PI * 0.48, notch: 0.000 },
        { y: -0.058, rx: 0.052, rz: 0.051, cz: -0.005, maxPhi: Math.PI * 0.46, notch: 0.0003 },
        { y: -0.082, rx: 0.043, rz: 0.040, cz: -0.004, maxPhi: Math.PI * 0.44, notch: 0.0006 },
      ]
    : [
        { y: 0.072, rx: 0.001, rz: 0.001, cz: -0.002, maxPhi: Math.PI * 1.00, notch: 0.000 },
        { y: 0.064, rx: 0.036, rz: 0.038, cz: -0.002, maxPhi: Math.PI * 1.00, notch: 0.000 },
        { y: 0.052, rx: 0.050, rz: 0.052, cz: -0.003, maxPhi: Math.PI * 0.90, notch: 0.000 },
        { y: 0.036, rx: 0.059, rz: 0.060, cz: -0.003, maxPhi: Math.PI * 0.85, notch: 0.000 },
        { y: 0.018, rx: 0.063, rz: 0.063, cz: -0.004, maxPhi: Math.PI * 0.82, notch: 0.000 },
        { y: -0.004, rx: 0.064, rz: 0.063, cz: -0.005, maxPhi: Math.PI * 0.80, notch: 0.000 },
        { y: -0.024, rx: 0.063, rz: 0.062, cz: -0.005, maxPhi: Math.PI * 0.78, notch: 0.000 },
        { y: -0.044, rx: 0.060, rz: 0.058, cz: -0.005, maxPhi: Math.PI * 0.75, notch: 0.0003 },
        { y: -0.064, rx: 0.052, rz: 0.050, cz: -0.005, maxPhi: Math.PI * 0.72, notch: 0.0004 },
        { y: -0.076, rx: 0.046, rz: 0.044, cz: -0.004, maxPhi: Math.PI * 0.68, notch: 0.0005 },
        { y: -0.086, rx: 0.041, rz: 0.039, cz: -0.004, maxPhi: Math.PI * 0.64, notch: 0.0006 },
        { y: -0.072, rx: 0.022, rz: 0.022, cz: -0.004, maxPhi: Math.PI * 0.64, notch: 0.0000 },
      ];

  const inset = isInnerLiner ? 0.86 : 1.0;
  const ringStarts: number[] = [];
  for (let li = 0; li < levels.length; li++) {
    const lv = levels[li];
    const vCoord = li / (levels.length - 1);
    ringStarts.push(positions.length / 3);
    for (let s = 0; s <= radialSegments; s++) {
      const u = s / radialSegments;
      const phi = (u - 0.5) * 2 * lv.maxPhi;
      const x = Math.sin(phi) * lv.rx * inset;
      const z = -Math.cos(phi) * lv.rz * inset + lv.cz;
      const sideLonger = Math.abs(phi) / lv.maxPhi;
      const centerU = Math.cos(phi * 1.1) * 0.007 * (li / Math.max(1, levels.length - 1));
      const notchWave = Math.sin(u * Math.PI * 10) * lv.notch;
      const y = lv.y - sideLonger * 0.0015 * (li / Math.max(1, levels.length - 1)) - centerU - notchWave;
      positions.push(x, y, z);
      uvs.push(u * 2, 0.16 + vCoord * 0.78);
    }
  }

  for (let li = 0; li < levels.length - 1; li++) {
    const a = ringStarts[li];
    const b = ringStarts[li + 1];
    for (let s = 0; s < radialSegments; s++) {
      if (isInnerLiner) {
        // Inner dark lining faces inward (+Z toward neck)
        indices.push(a + s, b + s + 1, a + s + 1);
        indices.push(a + s, b + s, b + s + 1);
      } else {
        // Outer teal bob shell faces strictly outward (-Z / radial out)
        indices.push(a + s, a + s + 1, b + s + 1);
        indices.push(a + s, b + s + 1, b + s);
      }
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
 * Builds one unified, plush 3D beveled heart bun (rounded lobe volume + crisp heart V-point, zero bead pairs).
 */
function buildLowPolyHeartBunGroup(name: string, mats: LunaMaterialSet): THREE.Group {
  const grp = new THREE.Group();
  grp.name = name;

  const shape = new THREE.Shape();
  shape.moveTo(0, -0.0175);
  shape.bezierCurveTo(-0.014, -0.006, -0.022, 0.006, -0.016, 0.0155);
  shape.bezierCurveTo(-0.010, 0.021, -0.002, 0.016, 0, 0.0085);
  shape.bezierCurveTo(0.002, 0.016, 0.010, 0.021, 0.016, 0.0155);
  shape.bezierCurveTo(0.022, 0.006, 0.014, -0.006, 0, -0.0175);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.009,
    bevelEnabled: true,
    bevelThickness: 0.0085,
    bevelSize: 0.0048,
    bevelSegments: 3,
    curveSegments: 8,
  });
  geo.translate(0, 0, -0.0045);
  // Normalize ExtrudeGeometry planar UVs into [0.25..0.75] so hair texture reads uniform deep teal
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, 0.5 + uv.getX(i) * 8, 0.42 + uv.getY(i) * 8);
  }
  geo.computeVertexNormals();

  const bun = new THREE.Mesh(geo, mats.hair);
  bun.castShadow = true;
  grp.add(bun);
  return grp;
}

/**
 * Builds sculpted open-instep heeled pumps with true solid block heel, arched sole,
 * closed rounded-almond toe, winged gold toe-cap crest, and curved gold heel filigree.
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

  // Shoe hull: raised heel-cup wrapping ankle seamlessly -> dipped open instep throat -> rounded closed almond toe
  const slices = [
    { z: -0.022, yBot: yf + 0.000, yTop: yf + 0.072, rx: 0.0168 },
    { z: -0.005, yBot: yf + 0.000, yTop: yf + 0.072, rx: 0.0195 },
    { z: 0.008, yBot: yf + 0.017, yTop: yf + 0.044, rx: 0.0184 }, // lifted arch + vamp dip
    { z: 0.025, yBot: yf + 0.000, yTop: yf + 0.025, rx: 0.0192 }, // forefoot ball
    { z: 0.044, yBot: yf + 0.000, yTop: yf + 0.018, rx: 0.0164 }, // almond toe wall
    { z: 0.053, yBot: yf + 0.001, yTop: yf + 0.013, rx: 0.0112 }, // rounded-square tip
  ];
  const radial = 12;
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
      const yFlat = sn < 0 ? Math.max(sl.yBot, yc - ry * Math.pow(-sn, 0.42)) : yc + ry * sn;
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

  // Smooth rounded block heel tapered cleanly under heel counter
  const heel = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.0085, 0.018, 10), mats.bootPatent);
  heel.scale.set(0.95, 1.0, 0.90);
  heel.name = `${id}-block-heel`;
  heel.position.set(0, yf + 0.009, -0.013);
  heel.castShadow = true;
  grp.add(heel);

  // Flush curved gold toe plate + winged vamp crest (sleek metallic cap, not ball dome)
  const capPlateShape = new THREE.Shape();
  capPlateShape.moveTo(-0.012, 0);
  capPlateShape.quadraticCurveTo(-0.010, 0.015, 0, 0.018);
  capPlateShape.quadraticCurveTo(0.010, 0.015, 0.012, 0);
  capPlateShape.quadraticCurveTo(0, 0.004, -0.012, 0);
  const cap = new THREE.Mesh(
    new THREE.ExtrudeGeometry(capPlateShape, { depth: 0.0018, bevelEnabled: false }),
    mats.goldTrim,
  );
  cap.name = `${id}-gold-toecap`;
  cap.rotation.x = -Math.PI / 2 + 0.34;
  cap.position.set(0, yf + 0.0120, 0.0355);
  grp.add(cap);

  // Winged gold vamp crest at open instep edge
  const vampWingShape = new THREE.Shape();
  vampWingShape.moveTo(0, -0.003);
  vampWingShape.lineTo(0.0095, 0.0042);
  vampWingShape.lineTo(0.0035, 0.0025);
  vampWingShape.lineTo(0, 0.0062);
  vampWingShape.lineTo(-0.0035, 0.0025);
  vampWingShape.lineTo(-0.0095, 0.0042);
  vampWingShape.closePath();
  const vampCrest = new THREE.Mesh(
    new THREE.ExtrudeGeometry(vampWingShape, { depth: 0.0018, bevelEnabled: false }),
    mats.goldTrim,
  );
  vampCrest.name = `${id}-gold-vamp`;
  vampCrest.position.set(0, yf + 0.025, 0.0215);
  vampCrest.rotation.x = -0.68;
  grp.add(vampCrest);

  // Curved gold heel-collar filigree piping recessed tightly into heel wall
  const heelArcPts = [
    new THREE.Vector3(-0.0135, yf + 0.028, 0.000),
    new THREE.Vector3(-0.0135, yf + 0.021, -0.014),
    new THREE.Vector3(0.0, yf + 0.024, -0.017),
    new THREE.Vector3(0.0135, yf + 0.021, -0.014),
    new THREE.Vector3(0.0135, yf + 0.028, 0.000),
  ];
  const heelTrim = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(heelArcPts, false, 'chordal', 0.2), 14, 0.0009, 5, false),
    mats.goldTrim,
  );
  heelTrim.name = `${id}-gold-heel-trim`;
  grp.add(heelTrim);

  if (withAnkleGoldRim) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.0176, 0.0010, 6, 16), mats.goldTrim);
    rim.name = `${id}-gold-rim`;
    rim.rotation.x = Math.PI / 2;
    rim.scale.set(1.0, 1.12, 1.0);
    rim.position.set(0, yf + 0.068, 0.000);
    grp.add(rim);
  }

  return grp;
}

/**
 * Builds an enlarged, contoured eye patch hugging cheek curvature cleanly.
 */
function buildCurvedEyePatchGeometry(sideSign: 1 | -1): THREE.BufferGeometry {
  const segX = 6;
  const segY = 3;
  const w = 0.036;
  const h = 0.0295;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iy = 0; iy <= segY; iy++) {
    const v = iy / segY;
    const ly = (v - 0.5) * h;
    for (let ix = 0; ix <= segX; ix++) {
      const u = ix / segX;
      const lx = (u - 0.5) * w;
      const edgeFrac = sideSign > 0 ? u : 1 - u;
      const curveZ = -Math.pow(edgeFrac, 1.75) * 0.0072;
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
 * Adds a gleaming gold botanical vine ribbon & diamond leaves hugging the lower leg,
 * extending past the cuff when protrudingLeaves is true (matching luna_arka/luna_sol).
 */
function addLowPolyGoldVine(
  name: string,
  parent: THREE.Object3D,
  sideSign: 1 | -1,
  yBottom: number,
  yTop: number,
  radiusSample: (y: number) => { cx: number; rx: number; rz: number; zOff: number },
  mats: LunaMaterialSet,
  protrudingTip = false,
) {
  // Primary outer-side & front diagonal botanical vine hugging surface smoothly
  const pts: THREE.Vector3[] = [];
  const steps = 26;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const y = THREE.MathUtils.lerp(yBottom, yTop, t);
    const prof = radiusSample(y);
    const baseAngle = sideSign > 0 ? 0.68 : Math.PI - 0.68;
    const angle = baseAngle + Math.sin(t * Math.PI * 2.1) * 0.52;
    pts.push(
      new THREE.Vector3(
        prof.cx + Math.cos(angle) * (prof.rx - 0.0005),
        y,
        prof.zOff + Math.sin(angle) * (prof.rz - 0.0005),
      ),
    );
  }
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.15);
  const vine = new THREE.Mesh(new THREE.TubeGeometry(curve, 32, 0.0010, 5, false), mats.goldTrim);
  vine.name = `${name}-vine`;
  parent.add(vine);

  // Back-calf botanical vine recessed smoothly along outer-back curve (zero posterior silhouette bump)
  const backTop = protrudingTip ? yTop : yTop - 0.048;
  const backPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 18; i++) {
    const t = i / 18;
    const y = THREE.MathUtils.lerp(yBottom + 0.03, backTop, t);
    const prof = radiusSample(y);
    const angle = -Math.PI * 0.5 + sideSign * (0.72 - t * 0.25);
    backPts.push(
      new THREE.Vector3(
        prof.cx + Math.cos(angle) * (prof.rx - 0.0008),
        y,
        prof.zOff + Math.sin(angle) * (prof.rz - 0.0008),
      ),
    );
  }
  const backCurve = new THREE.CatmullRomCurve3(backPts, false, 'centripetal', 0.15);
  const backVine = new THREE.Mesh(new THREE.TubeGeometry(backCurve, 20, 0.00075, 5, false), mats.goldTrim);
  backVine.name = `${name}-back-vine`;
  parent.add(backVine);

  const leafGeo = new THREE.SphereGeometry(0.0028, 5, 4);
  const addLeaves = (c: THREE.CatmullRomCurve3, tag: string, stops: number[]) => {
    stops.forEach((t, idx) => {
      const p = c.getPoint(t);
      const tangent = c.getTangent(t);
      const prof = radiusSample(p.y);
      const radialOut = new THREE.Vector3(p.x - prof.cx, 0, p.z - prof.zOff).normalize();
      const side = new THREE.Vector3().crossVectors(radialOut, tangent).normalize();
      const leafUp = new THREE.Vector3()
        .copy(tangent)
        .addScaledVector(side, idx % 2 === 0 ? 0.30 : -0.30)
        .normalize();
      const orthoSide = new THREE.Vector3().crossVectors(leafUp, radialOut).normalize();
      const adjOut = new THREE.Vector3().crossVectors(orthoSide, leafUp).normalize();
      const basis = new THREE.Matrix4().makeBasis(orthoSide, leafUp, adjOut);

      const leaf = new THREE.Mesh(leafGeo, mats.goldTrim);
      leaf.name = `${name}-${tag}-leaf-${t.toFixed(2)}`;
      leaf.position.set(p.x - radialOut.x * 0.0016, p.y, p.z - radialOut.z * 0.0016);
      leaf.quaternion.setFromRotationMatrix(basis);
      leaf.scale.set(0.40, 0.84, 0.12);
      parent.add(leaf);
    });
  };
  addLeaves(curve, 'f', [0.38, 0.62, 0.80]);

  // Sculpted back-calf golden crescent moon crest hugged tangent onto calf without -Z wing overhang
  if (!protrudingTip) {
    const cProf = radiusSample(yTop - 0.022);
    const moon = new THREE.Mesh(
      new THREE.TorusGeometry(0.0048, 0.00075, 6, 14, Math.PI * 1.25),
      mats.goldTrim,
    );
    moon.name = `${name}-crescent`;
    moon.position.set(cProf.cx + sideSign * 0.008, yTop - 0.022, cProf.zOff - cProf.rz * 0.94);
    moon.rotation.y = sideSign * -0.26;
    moon.rotation.z = 0.65;
    parent.add(moon);
  }
}

export interface LowPolyLunaOptions {
  wireframe?: boolean;
  initialPose?: PosePreset;
}

/**
 * Builds an upgraded stylized low-poly 3D Luna character (~6,800 triangles) with cohesive curved hair,
 * expressive anime facial proportions, sculpted bust/spine/leg curves, seamless ankle-to-pump fit,
 * wrist-length scalloped gloves with bow/pearl studs, alpha lace garter + winged star crest, and rich PBR contrast.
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

  root.add(bones[0]);
  root.updateMatrixWorld(true);
  const sharedSkeleton = new THREE.Skeleton(bones);
  const identityBind = new THREE.Matrix4();

  const B = boneIdxById;
  const pickableMeshes: Record<string, THREE.Mesh> = {};

  const regSkinned = (name: string, geo: THREE.BufferGeometry, materials: THREE.Material | THREE.Material[]) => {
    const sm = new THREE.SkinnedMesh(geo, materials);
    sm.name = name;
    sm.castShadow = true;
    sm.receiveShadow = true;
    sm.frustumCulled = false;
    sm.bind(sharedSkeleton, identityBind);
    root.add(sm);
    pickableMeshes[name] = sm;
    return sm;
  };

  // Section 1: Flared A-line halter tunic draping over single unified Figure-8 micro-shorts
  const outfitRings: SkinnedRing[] = [
    { cx: 0, cy: 0.556, cz: -0.002, rx: 0.0775, rz: 0.050, squircle: 2.00, weights: [[B['luna-pelvis'], 0.75], [B['luna-waist'], 0.25]] },
    { cx: 0, cy: 0.586, cz: -0.003, rx: 0.074, rz: 0.049, squircle: 2.00, weights: [[B['luna-pelvis'], 0.45], [B['luna-waist'], 0.55]] },
    { cx: 0, cy: 0.614, cz: -0.003, rx: 0.056, rz: 0.042, squircle: 2.00, weights: [[B['luna-pelvis'], 0.20], [B['luna-waist'], 0.80]] },
    { cx: 0, cy: 0.638, cz: -0.004, rx: 0.045, rz: 0.036, squircle: 2.00, weights: [[B['luna-waist'], 0.82], [B['luna-chest'], 0.18]] },
    { cx: 0, cy: 0.678, cz: 0.006, rx: 0.051, rz: 0.046, squircle: 2.00, weights: [[B['luna-waist'], 0.20], [B['luna-chest'], 0.80]] },
    { cx: 0, cy: 0.708, cz: 0.015, rx: 0.055, rz: 0.051, squircle: 2.00, weights: [[B['luna-chest'], 1.0]] },
    { cx: 0, cy: 0.730, cz: 0.011, rx: 0.048, rz: 0.047, squircle: 2.00, weights: [[B['luna-chest'], 1.0]] },
    { cx: 0, cy: 0.752, cz: 0.005, rx: 0.038, rz: 0.038, squircle: 2.00, weights: [[B['luna-chest'], 1.0]] },
    { cx: 0, cy: 0.772, cz: 0.000, rx: 0.027, rz: 0.027, squircle: 2.00, weights: [[B['luna-chest'], 0.75], [B['luna-neck'], 0.25]] },
    { cx: 0, cy: 0.794, cz: -0.001, rx: 0.0215, rz: 0.0215, squircle: 2.00, weights: [[B['luna-chest'], 0.30], [B['luna-neck'], 0.70]] },
    { cx: 0, cy: 0.812, cz: -0.001, rx: 0.0195, rz: 0.0195, squircle: 2.00, weights: [[B['luna-neck'], 0.85], [B['luna-head'], 0.15]] },
  ];
  regSkinned('luna-tunic-dress', buildSkinnedRingLoft(outfitRings, 24, true, true), mats.outfitDark);

  // Clean non-clipping shorts hem (+5mm clear of tapered thigh tops — zero sawtooth serration!)
  const shortsPelvisRings: SkinnedRing[] = [
    { cx: 0, cy: 0.514, cz: 0.000, rx: 0.0805, rz: 0.0525, squircle: 2.00, crotchPinchZ: 0.10, weights: [[B['luna-pelvis'], 1.0]] },
    { cx: 0, cy: 0.548, cz: -0.001, rx: 0.076, rz: 0.0495, squircle: 2.00, crotchPinchZ: 0.04, weights: [[B['luna-pelvis'], 1.0]] },
    { cx: 0, cy: 0.570, cz: -0.002, rx: 0.068, rz: 0.045, squircle: 2.00, weights: [[B['luna-pelvis'], 0.65], [B['luna-waist'], 0.35]] },
  ];
  regSkinned('luna-shorts-pelvis', buildSkinnedRingLoft(shortsPelvisRings, 32, true, true), mats.outfitDark);

  // Inner neck column strictly inside high halter collar
  const yokeRings: SkinnedRing[] = [
    { cx: 0, cy: 0.738, cz: -0.002, rx: 0.028, rz: 0.020, squircle: 2.0, weights: [[B['luna-chest'], 1.0]] },
    { cx: 0, cy: 0.756, cz: -0.002, rx: 0.026, rz: 0.018, squircle: 2.0, weights: [[B['luna-chest'], 1.0]] },
    { cx: 0, cy: 0.772, cz: -0.002, rx: 0.020, rz: 0.016, squircle: 2.0, weights: [[B['luna-chest'], 0.45], [B['luna-neck'], 0.55]] },
    { cx: 0, cy: 0.818, cz: 0.000, rx: 0.0170, rz: 0.0170, squircle: 2.0, weights: [[B['luna-neck'], 0.5], [B['luna-head'], 0.5]] },
  ];
  regSkinned('luna-neck-yoke', buildSkinnedRingLoft(yokeRings, 18, true, true), mats.skin);

  // Sculpted deeper teal-navy neck bow & softly parted curved ribbon tails hugging bust contour
  const chestBone = boneMap['luna-chest'];
  const bowGrp = new THREE.Group();
  bowGrp.name = 'luna-neck-bow';
  bowGrp.position.set(0, 0.782 - 0.705, 0.0245);
  chestBone.add(bowGrp);

  const bowKnot = new THREE.Mesh(new THREE.SphereGeometry(0.0058, 8, 6), mats.ribbonTeal);
  bowKnot.scale.set(1.1, 0.85, 0.75);
  bowKnot.name = 'luna-bow-knot';
  bowGrp.add(bowKnot);

  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 0);
  wingShape.quadraticCurveTo(0.014, 0.009, 0.020, 0.003);
  wingShape.quadraticCurveTo(0.020, -0.007, 0.011, -0.006);
  wingShape.closePath();
  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    depth: 0.0035,
    bevelEnabled: true,
    bevelThickness: 0.001,
    bevelSize: 0.001,
    bevelSegments: 1,
  });
  wingGeo.translate(0, 0, -0.0018);

  for (const [wSide, sgn] of [['l', 1], ['r', -1]] as const) {
    const wing = new THREE.Mesh(wingGeo, mats.ribbonTeal);
    wing.name = `luna-bow-wing-${wSide}`;
    wing.scale.x = sgn;
    wing.rotation.z = sgn * -0.16;
    wing.rotation.y = sgn * -0.22;
    wing.position.set(sgn * 0.003, 0.001, 0.001);
    bowGrp.add(wing);

    const tail = new THREE.Mesh(
      buildLowPolyHairBladeGeometry(
        [
          [sgn * 0.0025, -0.002, 0.0005],
          [sgn * 0.0060, -0.018, 0.0075],
          [sgn * 0.0105, -0.040, 0.0190],
          [sgn * 0.0135, -0.062, 0.0285],
        ],
        [0.006, 0.0095, 0.0115, 0.003],
        [0.0025, 0.0025, 0.0025, 0.0015],
        [0, 0.15, 1],
      ),
      mats.ribbonTeal,
    );
    tail.name = `luna-bow-tail-${wSide}`;
    bowGrp.add(tail);
  }

  // Section 2: Sloped deltoid arms, wrist gloves, outer bow & palm/thumb detail
  for (const [side, sgn] of [['l', 1], ['r', -1]] as const) {
    const shIdx = B[`luna-shoulder-${side}`];
    const elIdx = B[`luna-elbow-${side}`];
    const haIdx = B[`luna-hand-${side}`];
    const chIdx = B['luna-chest'];

    // Palm ends cleanly at knuckles Y=0.526 so 4 articulated fingers separate cleanly
    const armRings: SkinnedRing[] = [
      { cx: sgn * 0.135, cy: 0.526, cz: 0.003, rx: 0.0056, rz: 0.0124, rotZ: sgn * 0.36, matGroup: 1, weights: [[haIdx, 1.0]] },
      { cx: sgn * 0.131, cy: 0.542, cz: 0.003, rx: 0.0074, rz: 0.0136, rotZ: sgn * 0.36, matGroup: 1, weights: [[haIdx, 1.0]] },
      { cx: sgn * 0.125, cy: 0.562, cz: 0.002, rx: 0.0108, rz: 0.0115, rotZ: sgn * 0.36, matGroup: 1, weights: [[elIdx, 0.2], [haIdx, 0.8]] },
      { cx: sgn * 0.120, cy: 0.577, cz: 0.001, rx: 0.0112, rz: 0.0118, rotZ: sgn * 0.36, matGroup: 0, weights: [[elIdx, 0.55], [haIdx, 0.45]] },
      { cx: sgn * 0.111, cy: 0.610, cz: -0.001, rx: 0.0124, rz: 0.0128, rotZ: sgn * 0.36, matGroup: 0, weights: [[elIdx, 0.92], [haIdx, 0.08]] },
      { cx: sgn * 0.095, cy: 0.658, cz: -0.004, rx: 0.0132, rz: 0.0138, rotZ: sgn * 0.36, matGroup: 0, weights: [[shIdx, 0.5], [elIdx, 0.5]] },
      { cx: sgn * 0.075, cy: 0.708, cz: -0.003, rx: 0.0148, rz: 0.0154, rotZ: sgn * 0.38, matGroup: 0, weights: [[shIdx, 1.0]] },
      { cx: sgn * 0.056, cy: 0.738, cz: -0.002, rx: 0.0150, rz: 0.0152, rotZ: sgn * 0.55, matGroup: 0, weights: [[chIdx, 0.55], [shIdx, 0.45]] },
      { cx: sgn * 0.038, cy: 0.752, cz: -0.001, rx: 0.0140, rz: 0.0142, rotZ: sgn * 0.85, matGroup: 0, weights: [[chIdx, 1.0]] },
      { cx: sgn * 0.022, cy: 0.758, cz: 0.000, rx: 0.0090, rz: 0.0090, rotZ: sgn * 1.05, matGroup: 0, weights: [[chIdx, 1.0]] },
    ];
    regSkinned(`luna-arm-${side}`, buildSkinnedRingLoft(armRings, 14, true, true), [mats.skin, mats.gloveDark]);

    const handBone = boneMap[`luna-hand-${side}`];

    // Flared scalloped wrist cuff with gold trim and crisp ribbon bow
    const cuffGeo = new THREE.CylinderGeometry(0.0185, 0.0110, 0.015, 32, 1, false);
    const cuffPos = cuffGeo.attributes.position as THREE.BufferAttribute;
    for (let vi = 0; vi < cuffPos.count; vi++) {
      const vx = cuffPos.getX(vi);
      const vy = cuffPos.getY(vi);
      const vz = cuffPos.getZ(vi);
      if (vy > 0.001) {
        const wave = Math.sin(Math.atan2(vz, vx) * 7);
        cuffPos.setX(vi, vx * (1 + 0.10 * wave));
        cuffPos.setZ(vi, vz * (1 + 0.10 * wave));
        cuffPos.setY(vi, vy + wave * 0.0015);
      }
    }
    cuffGeo.computeVertexNormals();
    const cuff = new THREE.Mesh(cuffGeo, mats.gloveDark);
    cuff.name = `luna-glove-cuff-${side}`;
    cuff.position.set(sgn * -0.004, 0.013, 0.000);
    cuff.rotation.z = sgn * 0.36;
    handBone.add(cuff);

    const cuffPts: THREE.Vector3[] = [];
    for (let si = 0; si < 32; si++) {
      const th = (si / 32) * Math.PI * 2;
      const wave = Math.sin(th * 7);
      const r = 0.0182 * (1 + 0.10 * wave);
      cuffPts.push(new THREE.Vector3(Math.cos(th) * r, 0.0074 + wave * 0.0014, Math.sin(th) * r));
    }
    const cuffGold = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cuffPts, true), 28, 0.0010, 5, true),
      mats.goldTrim,
    );
    cuffGold.name = `luna-glove-gold-${side}`;
    cuff.add(cuffGold);

    const wristBow = new THREE.Group();
    wristBow.name = `luna-glove-bow-${side}`;
    wristBow.position.set(sgn * 0.0132, -0.001, 0.002);
    wristBow.rotation.y = sgn * (Math.PI / 2);
    cuff.add(wristBow);

    for (const bs of [1, -1]) {
      const loop = new THREE.Mesh(new THREE.SphereGeometry(0.0052, 6, 5), mats.gloveDark);
      loop.scale.set(1.25, 0.55, 0.25);
      loop.rotation.z = bs * 0.24;
      loop.position.set(bs * 0.0048, 0, 0);
      wristBow.add(loop);
    }
    const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.0020, 8, 6), mats.goldTrim);
    pearl.name = `luna-glove-btn-${side}`;
    pearl.position.set(0, 0, 0.0014);
    wristBow.add(pearl);

    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.0029, 0.010, 4, 6), mats.gloveDark);
    thumb.name = `luna-hand-thumb-${side}`;
    thumb.position.set(sgn * 0.004, -0.023, 0.010);
    thumb.rotation.set(0.28, 0, sgn * -0.14);
    handBone.add(thumb);

    const fingerSpecs: Array<[string, number, number, number, number]> = [
      ['index', sgn * 0.0145, 0.0070, 0.0145, -0.045],
      ['middle', sgn * 0.0128, 0.0023, 0.0165, -0.046],
      ['ring', sgn * 0.0110, -0.0024, 0.0150, -0.045],
      ['pinky', sgn * 0.0092, -0.0068, 0.0120, -0.043],
    ];
    for (const [fName, fx, fz, fLen, fy] of fingerSpecs) {
      const fMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.0023, fLen, 4, 6), mats.gloveDark);
      fMesh.name = `luna-hand-${fName}-${side}`;
      fMesh.position.set(fx, fy, fz);
      fMesh.rotation.set(fz * 4.5, 0, sgn * 0.36);
      handBone.add(fMesh);
    }
  }

  // Section 3: Asymmetric legs, lace garter + winged star crest, boot vines, and heeled pumps
  for (const [side, sgn] of [['l', 1], ['r', -1]] as const) {
    const pvIdx = B['luna-pelvis'];
    const thIdx = B[`luna-thigh-${side}`];
    const knIdx = B[`luna-knee-${side}`];
    const anIdx = B[`luna-ankle-${side}`];

    const isRightStocking = side === 'r';

    // Smooth 7-ring lower leg calf silhouette (zero backward mid-calf < spike)
    const legRings: SkinnedRing[] = [
      { cx: sgn * 0.034, cy: 0.026, cz: -0.002, rx: 0.0165, rz: 0.0195, matGroup: 1, weights: [[anIdx, 1.0]] },
      { cx: sgn * 0.034, cy: 0.068, cz: -0.002, rx: 0.0178, rz: 0.0210, matGroup: 1, weights: [[knIdx, 0.45], [anIdx, 0.55]] },
      { cx: sgn * 0.0345, cy: 0.138, cz: -0.005, rx: 0.0260, rz: isRightStocking ? 0.0298 : 0.0310, matGroup: 1, weights: [[knIdx, 1.0]] },
      { cx: sgn * 0.0348, cy: 0.175, cz: -0.0075, rx: 0.0292, rz: isRightStocking ? 0.0335 : 0.0350, matGroup: 1, weights: [[knIdx, 1.0]] },
      { cx: sgn * 0.0350, cy: 0.208, cz: -0.0080, rx: 0.0306, rz: isRightStocking ? 0.0352 : 0.0370, matGroup: isRightStocking ? 1 : 0, weights: [[knIdx, 1.0]] },
      { cx: sgn * 0.0352, cy: 0.240, cz: -0.0055, rx: 0.0286, rz: isRightStocking ? 0.0322 : 0.0335, matGroup: isRightStocking ? 1 : 0, weights: [[thIdx, 0.15], [knIdx, 0.85]] },
      { cx: sgn * 0.0355, cy: 0.268, cz: -0.003, rx: 0.0270, rz: 0.0305, matGroup: isRightStocking ? 1 : 0, weights: [[thIdx, 0.30], [knIdx, 0.70]] },
      { cx: sgn * 0.036, cy: 0.285, cz: -0.001, rx: 0.0265, rz: 0.0305, matGroup: isRightStocking ? 1 : 0, weights: [[thIdx, 0.50], [knIdx, 0.50]] },
      { cx: sgn * 0.0365, cy: 0.305, cz: 0.002, rx: 0.0278, rz: 0.0325, matGroup: isRightStocking ? 1 : 0, weights: [[thIdx, 0.78], [knIdx, 0.22]] },
      { cx: sgn * 0.0372, cy: 0.358, cz: 0.007, rx: 0.0324, rz: 0.0400, matGroup: isRightStocking ? 1 : 0, weights: [[thIdx, 0.92], [knIdx, 0.08]] },
      { cx: sgn * 0.0384, cy: 0.388, cz: 0.006, rx: 0.0352, rz: 0.0430, matGroup: 0, weights: [[thIdx, 1.0]] },
      { cx: sgn * 0.0388, cy: 0.416, cz: 0.0055, rx: 0.0378, rz: isRightStocking ? 0.0462 : 0.0500, matGroup: 0, weights: [[thIdx, 1.0]] },
      { cx: sgn * 0.0390, cy: 0.468, cz: isRightStocking ? 0.0030 : 0.0040, rx: 0.0402, rz: isRightStocking ? 0.0480 : 0.0495, matGroup: 0, weights: [[thIdx, 1.0]] },
      { cx: sgn * 0.0385, cy: 0.506, cz: 0.000, rx: 0.0385, rz: 0.0425, matGroup: 0, weights: [[pvIdx, 0.40], [thIdx, 0.60]] },
      // Pure skin thighs terminating strictly inside fitted shorts shell
      { cx: sgn * 0.0375, cy: 0.534, cz: 0.000, rx: 0.0360, rz: 0.0395, rotZ: 0, matGroup: 0, weights: [[pvIdx, 0.75], [thIdx, 0.25]] },
    ];

    const secondMat = isRightStocking ? mats.stockingCharcoal : mats.bootPatent;
    regSkinned(`luna-leg-${side}`, buildSkinnedRingLoft(legRings, 24, false, true), [mats.skin, secondMat, mats.outfitDark]);

    const thighBone = boneMap[`luna-thigh-${side}`];
    const kneeBone = boneMap[`luna-knee-${side}`];
    const ankleBone = boneMap[`luna-ankle-${side}`];

    const sampleLowerLeg = (yLocal: number) => {
      const yw = yLocal + 0.285;
      const stops = legRings.slice(0, 7);
      for (let i = 0; i < stops.length - 1; i++) {
        if (yw <= stops[i + 1].cy || i === stops.length - 2) {
          const t = THREE.MathUtils.clamp((yw - stops[i].cy) / (stops[i + 1].cy - stops[i].cy), 0, 1);
          return {
            cx: THREE.MathUtils.lerp(stops[i].cx, stops[i + 1].cx, t) - sgn * 0.036,
            rx: THREE.MathUtils.lerp(stops[i].rx, stops[i + 1].rx, t),
            rz: THREE.MathUtils.lerp(stops[i].rz, stops[i + 1].rz, t),
            zOff: THREE.MathUtils.lerp(stops[i].cz, stops[i + 1].cz, t),
          };
        }
      }
      return { cx: 0, rx: 0.03, rz: 0.03, zOff: 0 };
    };

    if (isRightStocking) {
      // Clean scalloped black garter collar strictly proud of slimmer thigh (+5.5mm clear!)
      const laceGeo = new THREE.CylinderGeometry(0.0428, 0.0422, 0.012, 32, 1, false);
      const lPos = laceGeo.attributes.position as THREE.BufferAttribute;
      for (let vi = 0; vi < lPos.count; vi++) {
        const vx = lPos.getX(vi);
        const vy = lPos.getY(vi);
        const vz = lPos.getZ(vi);
        if (vy > 0.001) {
          const wave = Math.sin(Math.atan2(vz, vx) * 10);
          lPos.setY(vi, vy + wave * 0.0014);
        }
      }
      laceGeo.computeVertexNormals();
      const laceBand = new THREE.Mesh(laceGeo, mats.outfitDark);
      laceBand.name = 'luna-thigh-r-lace';
      laceBand.scale.set(1.0, 1.0, 1.16);
      laceBand.position.set(0.001, 0.421 - 0.515, 0.0065);
      thighBone.add(laceBand);

      const cuff = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0412, 0.0396, 0.015, 32),
        mats.goldTrim,
      );
      cuff.name = 'luna-thigh-r-gold-cuff';
      cuff.scale.set(1.0, 1.0, 1.15);
      cuff.position.set(0.001, 0.403 - 0.515, 0.0065);
      cuff.castShadow = false;
      cuff.receiveShadow = false;
      thighBone.add(cuff);

      for (const [rimY, rimR] of [[0.0076, 0.0413], [-0.0076, 0.0398]] as const) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(rimR, 0.0012, 8, 28), mats.goldTrim);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = rimY;
        ring.castShadow = false;
        ring.receiveShadow = false;
        cuff.add(ring);
      }

      // Curved winged crest bent cleanly onto the cylindrical thigh surface (zero flat ear overhang)
      const wingShape = new THREE.Shape();
      wingShape.moveTo(0, -0.0075);
      wingShape.lineTo(0.023, 0.0135);
      wingShape.lineTo(0.011, 0.0072);
      wingShape.lineTo(0.019, 0.0032);
      wingShape.lineTo(0.008, -0.0008);
      wingShape.lineTo(0, 0.0125);
      wingShape.lineTo(-0.008, -0.0008);
      wingShape.lineTo(-0.019, 0.0032);
      wingShape.lineTo(-0.011, 0.0072);
      wingShape.lineTo(-0.023, 0.0135);
      wingShape.closePath();
      const crestGeo = new THREE.ExtrudeGeometry(wingShape, {
        depth: 0.0014,
        bevelEnabled: false,
        curveSegments: 6,
      });
      const crPos = crestGeo.attributes.position as THREE.BufferAttribute;
      for (let vi = 0; vi < crPos.count; vi++) {
        const vx = crPos.getX(vi);
        const vz = crPos.getZ(vi);
        const ang = vx / 0.040;
        const rWrap = 0.0494;
        crPos.setX(vi, Math.sin(ang) * rWrap);
        crPos.setZ(vi, vz + (Math.cos(ang) - 1) * rWrap);
      }
      crestGeo.computeVertexNormals();
      const crest = new THREE.Mesh(crestGeo, mats.goldTrim);
      crest.name = 'luna-thigh-r-star-crest';
      crest.position.set(0.001, 0.404 - 0.515, 0.0065 + 0.0456);
      crest.castShadow = false;
      thighBone.add(crest);

      // Dark backing outline behind winged crest so gold star wings pop crisply against gold cuff
      const crestOutline = new THREE.Mesh(crestGeo, mats.outfitDark);
      crestOutline.name = 'luna-thigh-r-crest-outline';
      crestOutline.scale.set(1.09, 1.12, 0.72);
      crestOutline.position.set(0, 0, -0.0004);
      crest.add(crestOutline);

      const starShape = new THREE.Shape();
      starShape.moveTo(0, 0.0125);
      starShape.lineTo(0.0038, 0.0038);
      starShape.lineTo(0.0125, 0);
      starShape.lineTo(0.0038, -0.0038);
      starShape.lineTo(0, -0.0125);
      starShape.lineTo(-0.0038, -0.0038);
      starShape.lineTo(-0.0125, 0);
      starShape.lineTo(-0.0038, 0.0038);
      starShape.closePath();
      const star = new THREE.Mesh(
        new THREE.ExtrudeGeometry(starShape, { depth: 0.0010, bevelEnabled: false }),
        mats.goldTrim,
      );
      star.name = 'luna-thigh-r-star-gem';
      star.position.set(0, 0.001, 0.0014);
      star.castShadow = false;
      crest.add(star);

      addLowPolyGoldVine(
        'luna-shin-r',
        kneeBone,
        -1,
        0.092 - 0.285,
        0.245 - 0.285,
        sampleLowerLeg,
        mats,
        false,
      );
    } else {
      // Sleek boot top collar hugging left calf tightly at Z=-0.0080 (never peeks behind right calf)
      const bootRim = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0310, 0.0316, 0.008, 20),
        mats.bootPatent,
      );
      bootRim.name = 'luna-boot-l-collar';
      bootRim.scale.set(1.0, 1.0, 1.14);
      bootRim.position.set(0, 0.205 - 0.285, -0.0080);
      kneeBone.add(bootRim);

      addLowPolyGoldVine(
        'luna-boot-l',
        kneeBone,
        1,
        0.092 - 0.285,
        0.188 - 0.285,
        sampleLowerLeg,
        mats,
        false,
      );
    }

    const shoe = buildLowPolyShoeGroup(`luna-shoe-${side}`, mats, isRightStocking);
    ankleBone.add(shoe);
    pickableMeshes[`luna-shoe-${side}`] = shoe.getObjectByName(`luna-shoe-${side}-upper`) as THREE.Mesh;
  }

  // Section 4: Anime head proportions, lower expressive eyes, and full layered bob hair
  const headBone = boneMap['luna-head'];
  const headCenterY = 0.826;

  // Lowered head gently onto compact anime neck + soft jaw taper
  const headDropY = -0.018;
  const headRings: SkinnedRing[] = [
    { cx: 0, cy: 0.818 + headDropY, cz: 0.005, rx: 0.0135, rz: 0.0135, squircle: 2.0, weights: [[B['luna-head'], 1.0]] },
    { cx: 0, cy: 0.843 + headDropY, cz: 0.005, rx: 0.0385, rz: 0.041, squircle: 2.0, weights: [[B['luna-head'], 1.0]] },
    { cx: 0, cy: 0.873 + headDropY, cz: 0.002, rx: 0.0530, rz: 0.054, squircle: 2.0, weights: [[B['luna-head'], 1.0]] },
    { cx: 0, cy: 0.903 + headDropY, cz: 0.000, rx: 0.0550, rz: 0.057, squircle: 2.0, weights: [[B['luna-head'], 1.0]] },
    { cx: 0, cy: 0.936 + headDropY, cz: -0.002, rx: 0.049, rz: 0.051, squircle: 2.0, weights: [[B['luna-head'], 1.0]] },
    { cx: 0, cy: 0.962 + headDropY, cz: -0.003, rx: 0.029, rz: 0.031, squircle: 2.0, weights: [[B['luna-head'], 1.0]] },
  ];
  regSkinned('luna-head-sculpt', buildSkinnedRingLoft(headRings, 24, true, true), mats.skin);

  const faceGrp = new THREE.Group();
  faceGrp.name = 'luna-face-features';
  faceGrp.position.y = headDropY;
  headBone.add(faceGrp);

  for (const [side, sgn] of [['l', 1], ['r', -1]] as const) {
    const eyePatch = new THREE.Mesh(
      buildCurvedEyePatchGeometry(sgn),
      side === 'l' ? mats.eyeLeft : mats.eyeRight,
    );
    eyePatch.name = `luna-eye-${side}`;
    eyePatch.scale.set(1.03, 1.09, 1.0);
    eyePatch.position.set(sgn * 0.0222, 0.865 - headCenterY, 0.0540);
    eyePatch.rotation.y = sgn * 0.24;
    faceGrp.add(eyePatch);

    // Gentle brow tucked flush along curved brow ridge (zero outer temple dot)
    const brow = new THREE.Mesh(
      buildLowPolyHairBladeGeometry(
        [
          [-sgn * 0.010, 0.0135, -0.001],
          [0, 0.0150, -0.001],
          [sgn * 0.010, 0.0130, -0.0055],
        ],
        [0.0011, 0.0011, 0.0008],
        [0.0008, 0.0008, 0.0006],
        [0, 0, 1],
      ),
      mats.eyebrow,
    );
    brow.name = `luna-brow-${side}`;
    brow.position.copy(eyePatch.position);
    brow.rotation.y = eyePatch.rotation.y;
    faceGrp.add(brow);

    const blush = new THREE.Mesh(new THREE.PlaneGeometry(0.022, 0.012), mats.blush);
    blush.name = `luna-blush-${side}`;
    blush.position.set(sgn * 0.0260, 0.852 - headCenterY, 0.0480);
    blush.rotation.y = sgn * 0.48;
    faceGrp.add(blush);
  }

  // Subtle low-relief nose & natural smile tucked flush inside jaw contour
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.0015, 6, 4), mats.noseShadow);
  nose.scale.set(0.75, 1.30, 0.45);
  nose.name = 'luna-nose';
  nose.position.set(0, 0.853 - headCenterY, 0.0518);
  faceGrp.add(nose);

  const smileCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.0062, 0.8404 - headCenterY, 0.0412),
    new THREE.Vector3(0, 0.8384 - headCenterY, 0.0422),
    new THREE.Vector3(0.0062, 0.8404 - headCenterY, 0.0412),
  ]);
  const mouth = new THREE.Mesh(new THREE.TubeGeometry(smileCurve, 6, 0.00046, 4, false), mats.mouthLip);
  mouth.name = 'luna-mouth';
  faceGrp.add(mouth);

  const hairGrp = new THREE.Group();
  hairGrp.name = 'luna-hair-group';
  hairGrp.position.y = headDropY;
  headBone.add(hairGrp);

  const bobBackPivot = new THREE.Group();
  bobBackPivot.name = 'luna-bob-pivot';
  bobBackPivot.position.set(0, 0.905 - headCenterY, -0.005);
  hairGrp.add(bobBackPivot);

  const bobShell = new THREE.Mesh(buildCohesiveBobHairGeometry(32, false), mats.hair);
  bobShell.name = 'luna-bob-shell';
  bobShell.castShadow = true;
  bobShell.receiveShadow = true;
  bobBackPivot.add(bobShell);
  pickableMeshes['luna-hair-scalp'] = bobShell;

  // Inner recessed scalp dome strictly inside bobShell & bangs (eliminates forehead z-fighting)
  const scalpCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.0555, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
    mats.hair,
  );
  scalpCap.name = 'luna-scalp-cap';
  scalpCap.scale.set(1.00, 1.05, 1.00);
  scalpCap.position.set(0, 0.908 - headCenterY, -0.002);
  hairGrp.add(scalpCap);

  const bobLiner = new THREE.Mesh(buildCohesiveBobHairGeometry(20, true), mats.hairShadow);
  bobLiner.name = 'luna-bob-liner';
  bobBackPivot.add(bobLiner);

  const smoothBang = (
    ctrl: [number, number, number][],
    wRange: [number, number, number],
    dRange: [number, number, number],
    n: [number, number, number],
  ) => {
    const c = new THREE.CatmullRomCurve3(ctrl.map((v) => new THREE.Vector3(v[0], v[1], v[2])));
    const steps = 8;
    const pts: [number, number, number][] = [];
    const w: number[] = [];
    const d: number[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const p = c.getPoint(t);
      pts.push([p.x, p.y, p.z]);
      w.push(t < 0.5 ? THREE.MathUtils.lerp(wRange[0], wRange[1], t * 2) : THREE.MathUtils.lerp(wRange[1], wRange[2], (t - 0.5) * 2));
      d.push(t < 0.5 ? THREE.MathUtils.lerp(dRange[0], dRange[1], t * 2) : THREE.MathUtils.lerp(dRange[1], dRange[2], (t - 0.5) * 2));
    }
    return buildLowPolyHairBladeGeometry(pts, w, d, n);
  };

  // Crown-enclosed bang roots starting cleanly below bobShell top curve (zero upward fin tips!)
  const frontBlades: Array<{ pts: [number, number, number][]; w: [number, number, number]; d: [number, number, number]; n: [number, number, number] }> = [
    {
      pts: [[0, 0.138, 0.014], [0, 0.124, 0.044], [0, 0.104, 0.059], [0, 0.078, 0.060], [0, 0.048, 0.056]],
      w: [0.046, 0.046, 0.012],
      d: [0.002, 0.006, 0.002],
      n: [0, 0.25, 1],
    },
    {
      pts: [[0.012, 0.137, 0.014], [0.016, 0.123, 0.044], [0.019, 0.103, 0.057], [0.023, 0.078, 0.056], [0.026, 0.054, 0.050]],
      w: [0.046, 0.044, 0.012],
      d: [0.002, 0.006, 0.002],
      n: [0.22, 0.22, 1],
    },
    {
      pts: [[-0.012, 0.137, 0.014], [-0.016, 0.123, 0.044], [-0.019, 0.103, 0.057], [-0.023, 0.078, 0.056], [-0.026, 0.054, 0.050]],
      w: [0.046, 0.044, 0.012],
      d: [0.002, 0.006, 0.002],
      n: [-0.22, 0.22, 1],
    },
    {
      pts: [[0.020, 0.136, 0.012], [0.028, 0.120, 0.040], [0.036, 0.098, 0.049], [0.040, 0.070, 0.044], [0.041, 0.040, 0.036]],
      w: [0.048, 0.046, 0.014],
      d: [0.002, 0.006, 0.002],
      n: [0.44, 0.18, 0.88],
    },
    {
      pts: [[-0.020, 0.136, 0.012], [-0.028, 0.120, 0.040], [-0.036, 0.098, 0.049], [-0.040, 0.070, 0.044], [-0.041, 0.040, 0.036]],
      w: [0.048, 0.046, 0.014],
      d: [0.002, 0.006, 0.002],
      n: [-0.44, 0.18, 0.88],
    },
    {
      pts: [[0.020, 0.135, 0.010], [0.048, 0.106, 0.032], [0.052, 0.056, 0.028], [0.042, 0.012, 0.016]],
      w: [0.052, 0.048, 0.014],
      d: [0.002, 0.005, 0.002],
      n: [0.80, 0.08, 0.59],
    },
    {
      pts: [[-0.020, 0.135, 0.010], [-0.048, 0.106, 0.032], [-0.052, 0.056, 0.028], [-0.042, 0.012, 0.016]],
      w: [0.052, 0.048, 0.014],
      d: [0.002, 0.005, 0.002],
      n: [-0.80, 0.08, 0.59],
    },
  ];
  frontBlades.forEach((b, idx) => {
    const m = new THREE.Mesh(smoothBang(b.pts, b.w, b.d, b.n), mats.hair);
    m.name = `luna-front-bang-${idx}`;
    m.castShadow = true;
    hairGrp.add(m);
  });

  // Plush Unified 3D Heart Buns
  for (const [side, sgn] of [['l', 1], ['r', -1]] as const) {
    const bun = buildLowPolyHeartBunGroup(`luna-heart-bun-${side}`, mats);
    bun.scale.setScalar(1.14);
    bun.position.set(sgn * 0.046, 0.960 - headCenterY, -0.006);
    bun.rotation.z = sgn * -THREE.MathUtils.degToRad(34);
    bun.rotation.y = sgn * THREE.MathUtils.degToRad(14);
    hairGrp.add(bun);
  }

  // Sculpted 3D Ahoge loop visible in front & curved in side profiles
  const ahogePivot = new THREE.Group();
  ahogePivot.name = 'luna-ahoge-pivot';
  ahogePivot.position.set(0, 0.966 - headCenterY, -0.002);
  ahogePivot.rotation.y = THREE.MathUtils.degToRad(24);
  hairGrp.add(ahogePivot);

  const ahogeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.002, 0),
    new THREE.Vector3(0.003, 0.020, -0.005),
    new THREE.Vector3(-0.004, 0.042, 0.004),
    new THREE.Vector3(0.007, 0.052, 0.016),
    new THREE.Vector3(0.022, 0.044, 0.012),
    new THREE.Vector3(0.027, 0.028, 0.004),
  ]);
  const ahogePts: [number, number, number][] = Array.from({ length: 12 }, (_, i) => {
    const p = ahogeCurve.getPoint(i / 11);
    return [p.x, p.y, p.z];
  });
  const ahoge = new THREE.Mesh(
    buildLowPolyHairBladeGeometry(
      ahogePts,
      [0.0075, 0.0078, 0.0075, 0.0070, 0.0065, 0.0060, 0.0055, 0.0048, 0.0040, 0.0030, 0.0020, 0.0010],
      [0.0065, 0.0065, 0.0060, 0.0055, 0.0050, 0.0046, 0.0042, 0.0036, 0.0030, 0.0024, 0.0018, 0.0010],
      [0.25, 0.1, 0.96],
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

  // Animation clips relative to A-pose bind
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
