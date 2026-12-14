import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import {
  buildBeveledExtrude,
  buildConformalArcPatchGeometry,
  buildSculptedLoftGeometry,
  createRoundedRectShape,
  createRoundedTrapezoidShape,
  registerMesh,
  type LoftStation,
} from './geometryHelpers.ts';
import { createScoutRobotMaterials, type RobotMaterialSet } from './materials.ts';

export type RobotPosePreset = 'a-pose' | 'side-neutral';

export interface JointMeta {
  id: string;
  label: string;
  node: THREE.Object3D;
  defaultA: [number, number, number];
  defaultSide: [number, number, number];
  minDeg: [number, number, number];
  maxDeg: [number, number, number];
}

export interface ScoutRobotRuntime {
  nodes: Record<string, THREE.Object3D>;
  meshes: Record<string, THREE.Mesh>;
  sockets: Record<string, THREE.Object3D>;
  colliders: Record<string, { type: string; scale: [number, number, number] }>;
  destructionGroups: Record<string, THREE.Object3D[]>;
  joints: Record<string, JointMeta>;
  fingerJoints: { l: THREE.Object3D[]; r: THREE.Object3D[] };
  backpackRailGroup: THREE.Group;
  materials: RobotMaterialSet;
  applyPosePreset: (preset: RobotPosePreset) => void;
  setExplodeFactor: (factor: number) => void;
  setBackpackRailVisible: (visible: boolean) => void;
  dispose: () => void;
}

export interface ScoutRobotOptions {
  wireframe?: boolean;
  initialPose?: RobotPosePreset;
  showAsymmetricBackpackRail?: boolean;
}

function deg(x: number, y: number, z: number): [number, number, number] {
  return [
    THREE.MathUtils.degToRad(x),
    THREE.MathUtils.degToRad(y),
    THREE.MathUtils.degToRad(z),
  ];
}

function createPowerCore(
  prefix: string,
  mats: RobotMaterialSet,
  meshes: Record<string, THREE.Mesh>,
  explodeWithParent = true,
): THREE.Group {
  const g = new THREE.Group();
  g.name = `${prefix}-assembly`;

  const bezel = registerMesh(
    `${prefix}-bezel`,
    new THREE.CylinderGeometry(0.0175, 0.0185, 0.008, 32),
    mats.seamRecess,
    meshes,
    { explodeWithParent },
  );
  bezel.rotation.x = Math.PI / 2;
  g.add(bezel);

  const ledRing = registerMesh(
    `${prefix}-ring`,
    new THREE.TorusGeometry(0.0112, 0.0028, 16, 36),
    mats.coreEmissive,
    meshes,
    { explodeWithParent },
  );
  ledRing.position.z = 0.0036;
  g.add(ledRing);

  const centerDisc = registerMesh(
    `${prefix}-disc`,
    new THREE.CylinderGeometry(0.0078, 0.0078, 0.009, 24),
    mats.darkJoint,
    meshes,
    { explodeWithParent },
  );
  centerDisc.rotation.x = Math.PI / 2;
  centerDisc.position.z = 0.0005;
  g.add(centerDisc);

  return g;
}

function createEarPod(
  id: string,
  sideSign: 1 | -1,
  mats: RobotMaterialSet,
  meshes: Record<string, THREE.Mesh>,
): THREE.Group {
  const pod = new THREE.Group();
  pod.name = id;

  const collar = registerMesh(
    `${id}-collar`,
    new THREE.CylinderGeometry(0.047, 0.049, 0.016, 40),
    mats.darkJoint,
    meshes,
    { explodeWithParent: true },
  );
  collar.rotation.z = -sideSign * (Math.PI / 2);
  collar.position.x = -sideSign * 0.004;
  pod.add(collar);

  const profile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.044, 0.0),
    new THREE.Vector2(0.044, 0.010),
    new THREE.Vector2(0.040, 0.017),
    new THREE.Vector2(0.030, 0.017),
    new THREE.Vector2(0.029, 0.009),
    new THREE.Vector2(0.025, 0.009),
    new THREE.Vector2(0.024, 0.018),
    new THREE.Vector2(0.020, 0.020),
    new THREE.Vector2(0.0, 0.020),
  ];
  const shellGeometry = new THREE.LatheGeometry(profile, 44);
  shellGeometry.normalizeNormals();
  const shell = registerMesh(`${id}-shell`, shellGeometry, mats.orangeAccent, meshes, {
    explodeWithParent: true,
  });
  shell.rotation.z = -sideSign * (Math.PI / 2);
  shell.position.x = sideSign * 0.002;
  pod.add(shell);

  const groove = registerMesh(
    `${id}-groove`,
    new THREE.TorusGeometry(0.027, 0.0018, 10, 40),
    mats.seamRecess,
    meshes,
    { explodeWithParent: true },
  );
  groove.rotation.y = Math.PI / 2;
  groove.position.x = sideSign * 0.0155;
  pod.add(groove);

  return pod;
}

function splitBootUpperAtToe(upper: THREE.BufferGeometry): [THREE.BufferGeometry, THREE.BufferGeometry] {
  const { position, normal, uv } = upper.attributes;
  const split = (side: -1 | 1) => {
    const points: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const planeOffset = (p: THREE.Vector3) => (p.z - 0.057 - (p.y - 0.045) * 0.32) * side;
    for (let i = 0; i < position.count; i += 3) {
      const triangle = [i, i + 1, i + 2].map((index) => ({
        p: new THREE.Vector3().fromBufferAttribute(position, index),
        n: new THREE.Vector3().fromBufferAttribute(normal, index),
        uv: new THREE.Vector2(uv.getX(index), uv.getY(index)),
      }));
      const polygon: typeof triangle = [];
      for (let edge = 0; edge < 3; edge++) {
        const a = triangle[edge];
        const b = triangle[(edge + 1) % 3];
        const da = planeOffset(a.p);
        const db = planeOffset(b.p);
        if (da >= 0) polygon.push(a);
        if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
          const mix = da / (da - db);
          polygon.push({
            p: a.p.clone().lerp(b.p, mix),
            n: a.n.clone().lerp(b.n, mix).normalize(),
            uv: a.uv.clone().lerp(b.uv, mix),
          });
        }
      }
      for (let fan = 1; fan < polygon.length - 1; fan++) {
        for (const { p, n, uv } of [polygon[0], polygon[fan], polygon[fan + 1]]) {
          points.push(p.x, p.y, p.z);
          normals.push(n.x, n.y, n.z);
          uvs.push(uv.x, uv.y);
        }
      }
    }
    const clipped = new THREE.BufferGeometry();
    clipped.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    clipped.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    clipped.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    return clipped;
  };
  return [split(-1), split(1)];
}

function createBootAssembly(
  id: string,
  sideSign: 1 | -1,
  mats: RobotMaterialSet,
  meshes: Record<string, THREE.Mesh>,
): THREE.Group {
  const boot = new THREE.Group();
  boot.name = id;

  const yFloor = -0.092;

  // 1. Contoured Sneaker Upper (rounded side walls, sloped instep)
  const profile = new THREE.Shape();
  profile.moveTo(-0.044, 0.024);
  profile.lineTo(0.082, 0.024);
  profile.quadraticCurveTo(0.094, 0.028, 0.092, 0.042);
  profile.quadraticCurveTo(0.072, 0.056, 0.040, 0.064);
  profile.quadraticCurveTo(0.025, 0.082, 0.016, 0.090);
  profile.lineTo(-0.028, 0.090);
  profile.quadraticCurveTo(-0.046, 0.072, -0.046, 0.042);
  profile.closePath();

  const upperGeo = new THREE.ExtrudeGeometry(profile, {
    depth: 0.048,
    bevelEnabled: true,
    bevelThickness: 0.017,
    bevelSize: 0.014,
    bevelSegments: 5,
    curveSegments: 22,
  });
  upperGeo.translate(0, 0, -0.024);
  upperGeo.rotateY(-Math.PI / 2);
  upperGeo.computeVertexNormals();

  // Follow the same curved shoe surface across the paint seam.
  const [upperShellGeo, toeGeo] = splitBootUpperAtToe(upperGeo);
  upperGeo.dispose();
  const upperMesh = registerMesh(`${id}-upper-shell`, upperShellGeo, mats.whiteShell, meshes, {
    explodeWithParent: false,
  });
  upperMesh.position.set(0, yFloor, 0.008);
  boot.add(upperMesh);

  const toe = registerMesh(`${id}-toe-cap`, toeGeo, mats.orangeAccent, meshes, {
    explodeWithParent: true,
  });
  toe.position.copy(upperMesh.position);
  boot.add(toe);

  // 3. Clean Contoured Orange Heel Counter Cup wrapping rear heel only (no side sliver)
  const heelGeo = new THREE.CylinderGeometry(0.043, 0.046, 0.036, 28, 1, false, Math.PI * 0.62, Math.PI * 0.76);
  heelGeo.scale(0.94, 1.0, 1.14);
  const heel = registerMesh(`${id}-heel-counter`, heelGeo, mats.orangeAccent, meshes, {
    explodeWithParent: true,
  });
  heel.position.set(0, yFloor + 0.041, -0.004);
  boot.add(heel);

  // 4. Chunky Rubber Outsole + 5 Perimeter Lug Tread Blocks per Side
  const soleShape = createRoundedRectShape(0.096, 0.168, 0.044);
  const soleGeo = buildBeveledExtrude(soleShape, 0.020, 0.003, 0.003, 2, 24);
  soleGeo.rotateX(Math.PI / 2);
  const sole = registerMesh(`${id}-outsole`, soleGeo, mats.darkJoint, meshes, {
    explodeWithParent: true,
  });
  sole.position.set(0, yFloor + 0.013, 0.032);
  boot.add(sole);

  for (let i = 0; i < 5; i++) {
    const zPos = -0.028 + i * 0.029;
    for (const sx of [-1, 1] as const) {
      const lug = registerMesh(
        `${id}-tread-lug-${sx > 0 ? 'l' : 'r'}-${i}`,
        buildBeveledExtrude(createRoundedRectShape(0.018, 0.015, 0.003), 0.012, 0.002, 0.002, 1),
        mats.darkJoint,
        meshes,
        { explodeWithParent: true },
      );
      lug.rotation.y = Math.PI / 2;
      lug.position.set(sx * 0.046, yFloor + 0.009, zPos);
      boot.add(lug);
    }
  }

  const frontLug = registerMesh(
    `${id}-tread-toe`,
    new THREE.CylinderGeometry(0.045, 0.048, 0.014, 20, 1, false, -Math.PI * 0.35, Math.PI * 0.7),
    mats.darkJoint,
    meshes,
    { explodeWithParent: true },
  );
  frontLug.position.set(0, yFloor + 0.007, 0.074);
  boot.add(frontLug);

  const archPad = registerMesh(
    `${id}-medial-arch`,
    new THREE.BoxGeometry(0.008, 0.012, 0.038),
    mats.seamRecess,
    meshes,
    { explodeWithParent: true },
  );
  archPad.position.set(-sideSign * 0.047, yFloor + 0.016, 0.026);
  boot.add(archPad);

  return boot;
}

export function createScoutExplorerRobotModel(options: ScoutRobotOptions = {}): {
  root: THREE.Group;
  runtime: ScoutRobotRuntime;
} {
  const mats = createScoutRobotMaterials(options.wireframe ?? false);
  const nodes: Record<string, THREE.Object3D> = {};
  const meshes: Record<string, THREE.Mesh> = {};
  const sockets: Record<string, THREE.Object3D> = {};
  const colliders: Record<string, { type: string; scale: [number, number, number] }> = {};
  const destructionGroups: Record<string, THREE.Object3D[]> = {};
  const joints: Record<string, JointMeta> = {};
  const fingerJoints: { l: THREE.Object3D[]; r: THREE.Object3D[] } = { l: [], r: [] };

  const root = new THREE.Group();
  root.name = 'root';
  nodes['root'] = root;
  colliders['root'] = { type: 'box', scale: [0.56, 1.0, 0.27] };

  const regNode = (id: string, node: THREE.Object3D, fractureGroup: string) => {
    node.name = id;
    nodes[id] = node;
    (destructionGroups[fractureGroup] ??= []).push(node);
    return node;
  };

  const regSocket = (name: string, parent: THREE.Object3D, pos: [number, number, number]) => {
    const s = new THREE.Object3D();
    s.name = name;
    s.position.set(...pos);
    parent.add(s);
    sockets[name] = s;
    return s;
  };

  const regJoint = (
    id: string,
    label: string,
    node: THREE.Object3D,
    defaultA: [number, number, number],
    defaultSide: [number, number, number],
    minDeg: [number, number, number],
    maxDeg: [number, number, number],
  ) => {
    joints[id] = { id, label, node, defaultA, defaultSide, minDeg, maxDeg };
  };

  // ==================== PELVIS (Y = 0.500) ====================
  const pelvis = regNode('pelvis', new THREE.Group(), 'pelvis-shell');
  pelvis.position.set(0, 0.500, 0);
  root.add(pelvis);
  colliders['pelvis'] = { type: 'box', scale: [0.165, 0.085, 0.120] };
  regJoint('pelvis', 'Pelvis / Root Tilt', pelvis, [0, 0, 0], [0, 0, 0], [-35, -60, -25], [35, 60, 25]);

  const pelvisStations: LoftStation[] = [
    { y: -0.042, rx: 0.036, rz: 0.050, zOffset: 0.002, squircle: 2.3 },
    { y: -0.015, rx: 0.076, rz: 0.058, zOffset: 0.002, squircle: 2.4 },
    { y: 0.018, rx: 0.080, rz: 0.059, zOffset: 0.001, squircle: 2.5 },
    { y: 0.038, rx: 0.074, rz: 0.054, zOffset: 0.000, squircle: 2.4 },
  ];
  pelvis.add(registerMesh('pelvis-shell', buildSculptedLoftGeometry(pelvisStations, 36), mats.whiteShell, meshes));

  const groinCore = registerMesh(
    'pelvis-groin-core',
    new THREE.SphereGeometry(0.038, 24, 16),
    mats.darkJoint,
    meshes,
    { explodeWithParent: true },
  );
  groinCore.scale.set(0.78, 0.78, 1.12);
  groinCore.position.set(0, -0.020, 0.002);
  pelvis.add(groinCore);

  // Flush conformal orange upper-lateral hip corner trim
  for (const sgn of [1, -1] as const) {
    const hipSocket = registerMesh(
      `pelvis-hip-socket-${sgn > 0 ? 'l' : 'r'}`,
      new THREE.SphereGeometry(0.030, 20, 14),
      mats.darkJoint,
      meshes,
      { explodeWithParent: true },
    );
    hipSocket.position.set(sgn * 0.062, -0.014, 0);
    pelvis.add(hipSocket);

    const hipTrimStations: LoftStation[] = [
      { y: 0.012, rx: 0.080, rz: 0.059, zOffset: 0.001, squircle: 2.5 },
      { y: 0.024, rx: 0.078, rz: 0.057, zOffset: 0.0005, squircle: 2.45 },
      { y: 0.035, rx: 0.075, rz: 0.055, zOffset: 0.0, squircle: 2.4 },
    ];
    const hipTrimAngle = sgn > 0 ? 0.15 : Math.PI - 0.15;
    pelvis.add(
      registerMesh(
        `pelvis-orange-trim-${sgn > 0 ? 'l' : 'r'}`,
        buildConformalArcPatchGeometry(hipTrimStations, hipTrimAngle, 0.42, 0.0025, 14),
        mats.orangeAccent,
        meshes,
        { explodeWithParent: true },
      ),
    );
  }

  const waistSocket = regSocket('waist-socket', pelvis, [0, 0.038, 0]);
  regSocket('hip-l', pelvis, [0.066, -0.012, 0]);
  regSocket('hip-r', pelvis, [-0.066, -0.012, 0]);

  // ==================== ABDOMEN (Y = 0.538..0.592) ====================
  const abdomen = regNode('abdomen', new THREE.Group(), 'abdomen-core');
  abdomen.position.copy(waistSocket.position);
  pelvis.add(abdomen);
  colliders['abdomen'] = { type: 'cylinder', scale: [0.125, 0.056, 0.098] };
  regJoint('abdomen', 'Waist / Abdomen', abdomen, [0, 0, 0], [0, 0, 0], [-25, -45, -20], [35, 45, 20]);

  const abdomenGeo = buildSculptedLoftGeometry(
    [
      { y: -0.006, rx: 0.062, rz: 0.048, squircle: 2.3 },
      { y: 0.018, rx: 0.060, rz: 0.046, squircle: 2.3 },
      { y: 0.038, rx: 0.064, rz: 0.049, squircle: 2.4 },
      { y: 0.056, rx: 0.068, rz: 0.052, squircle: 2.4 },
    ],
    32,
  );
  abdomen.add(registerMesh('abdomen-core', abdomenGeo, mats.darkJoint, meshes));

  const chestSocket = regSocket('chest-socket', abdomen, [0, 0.052, 0]);

  // ==================== TORSO CHEST (Y = 0.590..0.742) ====================
  const torso = regNode('torso-chest', new THREE.Group(), 'torso-armor');
  torso.position.copy(chestSocket.position);
  abdomen.add(torso);
  colliders['torso-chest'] = { type: 'box', scale: [0.205, 0.152, 0.140] };
  regJoint('torso-chest', 'Upper Torso / Chest', torso, [0, 0, 0], [0, 0, 0], [-20, -30, -18], [25, 30, 18]);

  const chestStations: LoftStation[] = [
    { y: 0.000, rx: 0.072, rz: 0.053, zOffset: 0.000, squircle: 2.4 },
    { y: 0.045, rx: 0.092, rz: 0.066, zOffset: 0.004, squircle: 2.5 },
    { y: 0.098, rx: 0.102, rz: 0.070, zOffset: 0.004, squircle: 2.5 },
    { y: 0.135, rx: 0.094, rz: 0.064, zOffset: 0.001, squircle: 2.3 },
    { y: 0.152, rx: 0.068, rz: 0.050, zOffset: 0.000, squircle: 2.1 },
  ];
  torso.add(registerMesh('torso-chest-shell', buildSculptedLoftGeometry(chestStations, 40), mats.whiteShell, meshes));

  // Contoured Flush Orange Upper Chest Bib (conformal shell following upper chest curve!)
  const chestBib = regNode('chest-bib', new THREE.Group(), 'chest-bib-plate');
  torso.add(chestBib);

  const bibStations: LoftStation[] = [
    { y: 0.086, rx: 0.097, rz: 0.069, zOffset: 0.004, squircle: 2.5 },
    { y: 0.112, rx: 0.100, rz: 0.068, zOffset: 0.003, squircle: 2.45 },
    { y: 0.136, rx: 0.092, rz: 0.063, zOffset: 0.001, squircle: 2.3 },
    { y: 0.148, rx: 0.076, rz: 0.054, zOffset: 0.000, squircle: 2.15 },
  ];
  const bibMesh = registerMesh(
    'chest-bib-plate',
    buildConformalArcPatchGeometry(bibStations, Math.PI / 2, 0.56, 0.0045, 20),
    mats.orangeAccent,
    meshes,
  );
  chestBib.add(bibMesh);

  const bibVent = registerMesh(
    'chest-bib-vent-slot',
    new THREE.BoxGeometry(0.024, 0.0048, 0.006),
    mats.seamRecess,
    meshes,
    { explodeWithParent: true },
  );
  bibVent.position.set(0, 0.132, 0.066);
  bibVent.rotation.x = -0.22;
  chestBib.add(bibVent);

  // Front Circular Chest Core
  const chestCore = regNode('chest-core', createPowerCore('chest-core', mats, meshes, false), 'chest-core-module');
  chestCore.position.set(0, 0.054, 0.071);
  torso.add(chestCore);

  // ==================== BACKPACK (High-mounted so shoulders peek clearly in Front View!) ====================
  const backpackMount = regSocket('backpack-mount', torso, [0, 0.145, -0.056]);
  const backpack = regNode('backpack', new THREE.Group(), 'backpack-pack');
  backpack.position.copy(backpackMount.position);
  torso.add(backpack);
  colliders['backpack'] = { type: 'box', scale: [0.194, 0.172, 0.088] };

  const packShellShape = createRoundedRectShape(0.190, 0.168, 0.032);
  const packShellGeo = buildBeveledExtrude(packShellShape, 0.076, 0.007, 0.007, 4);
  const packShell = registerMesh('backpack-orange-shell', packShellGeo, mats.orangeAccent, meshes);
  packShell.position.set(0, 0, -0.044);
  backpack.add(packShell);

  // Recessed WHITE center rear panel
  const packWhiteShape = createRoundedRectShape(0.126, 0.084, 0.014);
  const packWhiteGeo = buildBeveledExtrude(packWhiteShape, 0.014, 0.003, 0.003, 2);
  const packWhite = registerMesh('backpack-white-panel', packWhiteGeo, mats.whiteShell, meshes, {
    explodeWithParent: true,
  });
  packWhite.position.set(0, -0.006, -0.082);
  backpack.add(packWhite);

  const packTopVent = registerMesh(
    'backpack-top-vent-slot',
    new THREE.BoxGeometry(0.024, 0.005, 0.008),
    mats.seamRecess,
    meshes,
    { explodeWithParent: true },
  );
  packTopVent.position.set(0, 0.062, -0.087);
  backpack.add(packTopVent);

  const ventBlockShape = createRoundedTrapezoidShape(0.094, 0.078, 0.040, 0.007);
  const ventBlockGeo = buildBeveledExtrude(ventBlockShape, 0.016, 0.003, 0.003, 2);
  const ventBlock = registerMesh('backpack-lower-vent-block', ventBlockGeo, mats.darkJoint, meshes, {
    explodeWithParent: true,
  });
  ventBlock.position.set(0, -0.064, -0.081);
  backpack.add(ventBlock);

  for (const vy of [-0.056, -0.070]) {
    const slot = registerMesh(
      `backpack-vent-slot-${vy.toFixed(3)}`,
      new THREE.BoxGeometry(0.062, 0.005, 0.008),
      mats.seamRecess,
      meshes,
      { explodeWithParent: true },
    );
    slot.position.set(0, vy, -0.090);
    backpack.add(slot);
  }

  const mountSpacer = registerMesh(
    'backpack-mount-spacer',
    buildBeveledExtrude(createRoundedRectShape(0.164, 0.125, 0.018), 0.018, 0.002, 0.002, 2),
    mats.darkJoint,
    meshes,
    { explodeWithParent: true },
  );
  mountSpacer.position.set(0, 0, -0.002);
  backpack.add(mountSpacer);

  const packCore = createPowerCore('backpack-core', mats, meshes, true);
  packCore.rotation.y = Math.PI;
  packCore.position.set(0, -0.006, -0.090);
  backpack.add(packCore);

  // Vertical Dark Rear Harness Straps framing the white panel on backpack back (robo_arka.png!)
  for (const [side, sgn] of [
    ['l', 1],
    ['r', -1],
  ] as const) {
    const rearStrap = registerMesh(
      `backpack-rear-strap-${side}`,
      buildBeveledExtrude(createRoundedRectShape(0.020, 0.132, 0.004), 0.012, 0.002, 0.002, 2),
      mats.darkJoint,
      meshes,
      { explodeWithParent: true },
    );
    rearStrap.position.set(sgn * 0.066, 0.016, -0.084);
    backpack.add(rearStrap);

    // Brushed Silver Rear Buckle on upper backpack strap
    const rearBuckle = registerMesh(
      `buckle-rear-${side}`,
      buildBeveledExtrude(createRoundedRectShape(0.025, 0.015, 0.003), 0.008, 0.0015, 0.0015, 2),
      mats.silverBuckle,
      meshes,
      { explodeWithParent: true },
    );
    rearBuckle.position.set(sgn * 0.066, 0.056, -0.091);
    backpack.add(rearBuckle);
  }

  // Asymmetric Right (-X) Vertical Dark Utility Rail (robo_sağ_yan.png)
  const backpackRailGroup = new THREE.Group();
  backpackRailGroup.name = 'backpack-right-rail-group';
  const rightRail = registerMesh(
    'backpack-right-rail',
    buildBeveledExtrude(createRoundedRectShape(0.015, 0.084, 0.005), 0.014, 0.002, 0.002, 2),
    mats.darkJoint,
    meshes,
    { explodeWithParent: true },
  );
  rightRail.rotation.y = Math.PI / 2;
  rightRail.position.set(-0.097, 0.002, -0.044);
  backpackRailGroup.add(rightRail);
  backpackRailGroup.visible = options.showAsymmetricBackpackRail ?? true;
  backpack.add(backpackRailGroup);

  // Flush Over-Shoulder & Ribcage Harness Straps + 2 Front Silver Buckles (hugging chest tightly!)
  const strapPtsTorsoL = [
    new THREE.Vector3(0.064, 0.219, -0.138), // top of rear vertical backpack strap
    new THREE.Vector3(0.062, 0.221, -0.086), // over top of backpack lid
    new THREE.Vector3(0.058, 0.160, -0.018), // clavicle arch
    new THREE.Vector3(0.050, 0.128, 0.054),  // upper front chest
    new THREE.Vector3(0.048, 0.084, 0.068),  // mid chest framing orange bib
    new THREE.Vector3(0.060, 0.044, 0.054),  // lower chest curve
    new THREE.Vector3(0.074, 0.038, 0.006),  // tucked tightly against white ribcage
    new THREE.Vector3(0.070, 0.062, -0.058), // cleanly into lower backpack mount
  ];
  const strapPtsTorsoR = strapPtsTorsoL.map((p) => new THREE.Vector3(-p.x, p.y, p.z));

  for (const [side, pts] of [
    ['l', strapPtsTorsoL],
    ['r', strapPtsTorsoR],
  ] as const) {
    const sgn = side === 'l' ? 1 : -1;
    const curve = new THREE.CatmullRomCurve3(pts);
    const tubeGeo = new THREE.TubeGeometry(curve, 48, 0.0082, 10, false);
    const strap = registerMesh(`harness-strap-${side}`, tubeGeo, mats.darkJoint, meshes, {
      explodeWithParent: true,
    });
    torso.add(strap);

    const frontBuckle = registerMesh(
      `buckle-front-${side}`,
      buildBeveledExtrude(createRoundedRectShape(0.025, 0.015, 0.003), 0.008, 0.0015, 0.0015, 2),
      mats.silverBuckle,
      meshes,
      { explodeWithParent: true },
    );
    frontBuckle.position.set(sgn * 0.052, 0.094, 0.071);
    frontBuckle.rotation.y = sgn * 0.16;
    frontBuckle.rotation.x = -0.14;
    torso.add(frontBuckle);
  }

  // ==================== NECK & HELMET (FIXED CREST ORIENTATION + SMOOTH TALL VISOR!) ====================
  const neckSocket = regSocket('neck-socket', torso, [0, 0.148, 0]);
  const neck = regNode('neck', new THREE.Group(), 'neck-column');
  neck.position.copy(neckSocket.position);
  torso.add(neck);
  colliders['neck'] = { type: 'cylinder', scale: [0.088, 0.028, 0.088] };
  regJoint('neck', 'Neck Collar', neck, [0, 0, 0], [0, 0, 0], [-20, -40, -18], [20, 40, 18]);

  const neckGeo = buildSculptedLoftGeometry(
    [
      { y: -0.008, rx: 0.048, rz: 0.048, squircle: 2.0 },
      { y: 0.008, rx: 0.044, rz: 0.044, squircle: 2.0 },
      { y: 0.012, rx: 0.038, rz: 0.038, squircle: 2.0 },
      { y: 0.024, rx: 0.037, rz: 0.037, squircle: 2.0 },
    ],
    28,
  );
  neck.add(registerMesh('neck-collar', neckGeo, mats.darkJoint, meshes));

  const headSocket = regSocket('head-socket', neck, [0, 0.022, 0.003]);

  const helmet = regNode('helmet', new THREE.Group(), 'helmet-shell');
  helmet.position.copy(headSocket.position);
  neck.add(helmet);
  colliders['helmet'] = { type: 'sphere', scale: [0.242, 0.232, 0.245] };
  regJoint('helmet', 'Helmet / Head', helmet, [0, 0, 0], [0, 0, 0], [-30, -70, -25], [30, 70, 25]);

  const helmetCenterY = 0.115;
  const craniumGeo = buildSculptedLoftGeometry(
    [
      { y: 0.000, rx: 0.072, rz: 0.074, zOffset: 0.000, squircle: 2.2 },
      { y: 0.028, rx: 0.100, rz: 0.100, zOffset: -0.002, squircle: 2.25 },
      { y: 0.072, rx: 0.116, rz: 0.114, zOffset: -0.003, squircle: 2.2 },
      { y: 0.118, rx: 0.118, rz: 0.116, zOffset: -0.002, squircle: 2.1 },
      { y: 0.165, rx: 0.106, rz: 0.106, zOffset: -0.003, squircle: 2.0 },
      { y: 0.204, rx: 0.074, rz: 0.078, zOffset: -0.003, squircle: 2.0 },
      { y: 0.224, rx: 0.032, rz: 0.036, zOffset: -0.003, squircle: 2.0 },
    ],
    48,
  );
  helmet.add(registerMesh('helmet-cranium-shell', craniumGeo, mats.whiteShell, meshes));

  // Wide Squircle Astronaut Bubble Visor — uniform superellipsoid mapping on ALL vertices (zero poles/spikes!)
  const visor = regNode('visor', new THREE.Group(), 'helmet-visor');
  visor.position.set(0, helmetCenterY - 0.014, 0.068);
  helmet.add(visor);

  const rawVisorGeo = new THREE.IcosahedronGeometry(1.0, 4);
  const vPos = rawVisorGeo.attributes.position;
  const pVisor = 2.6;
  const rxV = 0.098;
  const ryV = 0.078;
  const rzV = 0.062;
  for (let i = 0; i < vPos.count; i++) {
    const ux = vPos.getX(i);
    const uy = vPos.getY(i);
    const uz = vPos.getZ(i);
    const normP = Math.pow(
      Math.pow(Math.abs(ux), pVisor) + Math.pow(Math.abs(uy), pVisor) + Math.pow(Math.abs(uz), pVisor),
      1 / pVisor,
    );
    const inv = normP > 1e-6 ? 1 / normP : 1;
    vPos.setXYZ(i, ux * inv * rxV, uy * inv * ryV, uz * inv * rzV);
  }
  const visorGeo = BufferGeometryUtils.mergeVertices(rawVisorGeo);
  rawVisorGeo.dispose();
  visorGeo.computeVertexNormals();
  visor.add(registerMesh('visor-obsidian-dome', visorGeo, mats.visorGlass, meshes));

  // Sagittal Orange Crest Arch: wider laterally (0.072) & flush-contoured (outerR 0.119) into helmet dome!
  const crest = regNode('helmet-crest', new THREE.Group(), 'helmet-crest');
  crest.position.set(0, helmetCenterY, -0.002);
  helmet.add(crest);

  const crestShape = new THREE.Shape();
  crestShape.absarc(0, 0, 0.119, THREE.MathUtils.degToRad(48), THREE.MathUtils.degToRad(186), false);
  crestShape.absarc(0, 0, 0.104, THREE.MathUtils.degToRad(186), THREE.MathUtils.degToRad(48), true);
  crestShape.closePath();

  const crestGeo = buildBeveledExtrude(crestShape, 0.068, 0.004, 0.004, 3, 44);
  crestGeo.rotateY(-Math.PI / 2);
  crest.add(registerMesh('helmet-crest-band', crestGeo, mats.orangeAccent, meshes));

  // Flush recessed Front & Rear Crest Vent Slots (seated cleanly inside the crest band!)
  const frontCrestSlot = registerMesh(
    'crest-vent-front',
    new THREE.BoxGeometry(0.024, 0.0045, 0.005),
    mats.seamRecess,
    meshes,
    { explodeWithParent: true },
  );
  frontCrestSlot.position.set(0, 0.098, 0.070);
  frontCrestSlot.rotation.x = -0.68;
  crest.add(frontCrestSlot);

  const rearCrestSlot = registerMesh(
    'crest-vent-rear',
    new THREE.BoxGeometry(0.024, 0.0045, 0.005),
    mats.seamRecess,
    meshes,
    { explodeWithParent: true },
  );
  rearCrestSlot.position.set(0, 0.020, -0.117);
  rearCrestSlot.rotation.x = 0.16;
  crest.add(rearCrestSlot);

  // Subtle flush temple pill inlays tucked smoothly into upper temple contour
  const templeStations: LoftStation[] = [
    { y: helmetCenterY + 0.052, rx: 0.104, rz: 0.104, zOffset: -0.003, squircle: 2.0 },
    { y: helmetCenterY + 0.060, rx: 0.099, rz: 0.099, zOffset: -0.003, squircle: 2.0 },
  ];
  for (const sgn of [1, -1] as const) {
    const templeAngle = sgn > 0 ? 0.34 : Math.PI - 0.34;
    helmet.add(
      registerMesh(
        `helmet-temple-pill-${sgn > 0 ? 'l' : 'r'}`,
        buildConformalArcPatchGeometry(templeStations, templeAngle, 0.10, 0.0022, 10),
        mats.orangeAccent,
        meshes,
        { explodeWithParent: true },
      ),
    );
  }

  // Concentric Layered Ear Pods (-l at +X, -r at -X)
  for (const [side, sgn] of [
    ['l', 1],
    ['r', -1],
  ] as const) {
    const earId = `ear-pod-${side}`;
    const earNode = regNode(earId, createEarPod(earId, sgn, mats, meshes), `ear-pod-${side}`);
    earNode.position.set(sgn * 0.114, helmetCenterY - 0.010, -0.004);
    helmet.add(earNode);
  }

  // ==================== MIRRORED ARMS & CHUNKY 5-FINGERED HANDS ====================
  for (const [side, sgn] of [
    ['l', 1],
    ['r', -1],
  ] as const) {
    const shSocket = regSocket(`shoulder-${side}`, torso, [sgn * 0.118, 0.114, -0.004]);
    // Keep the socket key stable while giving mixer tracks an unambiguous node name.
    shSocket.name = `shoulder-${side}-socket`;
    const shoulder = regNode(`shoulder-${side}`, new THREE.Group(), `shoulder-${side}`);
    shoulder.position.copy(shSocket.position);
    torso.add(shoulder);
    colliders[`shoulder-${side}`] = { type: 'sphere', scale: [0.084, 0.080, 0.090] };

    const aPoseArmZ = sgn * 25.0;
    const sideArmZ = sgn * 3.5;
    regJoint(
      `shoulder-${side}`,
      `${side === 'l' ? 'Left' : 'Right'} Shoulder`,
      shoulder,
      deg(0, 0, aPoseArmZ),
      deg(0, 0, sideArmZ),
      [-150, -60, side === 'l' ? -15 : -140],
      [150, 60, side === 'l' ? 140 : 15],
    );

    shoulder.add(
      registerMesh(`shoulder-socket-ball-${side}`, new THREE.SphereGeometry(0.028, 20, 14), mats.darkJoint, meshes, {
        explodeWithParent: true,
      }),
    );

    const pauldronStations: LoftStation[] = [
      { y: -0.036, rx: 0.033, rz: 0.036, squircle: 2.2 },
      { y: -0.010, rx: 0.040, rz: 0.043, squircle: 2.3 },
      { y: 0.018, rx: 0.038, rz: 0.040, squircle: 2.2 },
      { y: 0.034, rx: 0.022, rz: 0.026, squircle: 2.0 },
    ];
    const pauldron = registerMesh(
      `shoulder-pauldron-${side}`,
      buildSculptedLoftGeometry(pauldronStations, 28),
      mats.whiteShell,
      meshes,
    );
    pauldron.position.set(sgn * 0.006, -0.004, 0);
    pauldron.rotation.z = sgn * -0.18;
    shoulder.add(pauldron);

    const shPillStations: LoftStation[] = [
      { y: -0.022, rx: 0.037, rz: 0.040, squircle: 2.25 },
      { y: -0.008, rx: 0.040, rz: 0.043, squircle: 2.3 },
      { y: 0.008, rx: 0.039, rz: 0.042, squircle: 2.25 },
    ];
    const shPillAngle = sgn > 0 ? 0.08 : Math.PI - 0.08;
    const shPill = registerMesh(
      `shoulder-orange-pill-${side}`,
      buildConformalArcPatchGeometry(shPillStations, shPillAngle, 0.16, 0.0028, 10),
      mats.orangeAccent,
      meshes,
      { explodeWithParent: true },
    );
    shPill.position.set(sgn * 0.006, -0.004, 0);
    shPill.rotation.z = sgn * -0.18;
    shoulder.add(shPill);

    const upperArm = regNode(`upper-arm-${side}`, new THREE.Group(), `upper-arm-${side}`);
    upperArm.position.set(sgn * 0.008, -0.028, 0);
    shoulder.add(upperArm);
    colliders[`upper-arm-${side}`] = { type: 'capsule', scale: [0.050, 0.105, 0.050] };
    regJoint(
      `upper-arm-${side}`,
      `${side === 'l' ? 'Left' : 'Right'} Upper Arm Twist`,
      upperArm,
      [0, 0, 0],
      [0, 0, 0],
      [-20, -85, -15],
      [20, 85, 15],
    );

    const bicep = registerMesh(
      `upper-arm-bicep-${side}`,
      new THREE.CylinderGeometry(0.024, 0.023, 0.104, 24),
      mats.darkJoint,
      meshes,
    );
    bicep.position.y = -0.050;
    upperArm.add(bicep);

    const elbow = regNode(`elbow-${side}`, new THREE.Group(), `elbow-${side}`);
    elbow.position.set(0, -0.104, 0);
    upperArm.add(elbow);
    colliders[`elbow-${side}`] = { type: 'cylinder', scale: [0.046, 0.038, 0.046] };
    regJoint(
      `elbow-${side}`,
      `${side === 'l' ? 'Left' : 'Right'} Elbow`,
      elbow,
      deg(-14, 0, 0),
      deg(-6, 0, 0),
      [-135, -15, -10],
      [5, 15, 10],
    );

    const elbowDrum = registerMesh(
      `elbow-drum-${side}`,
      new THREE.CylinderGeometry(0.023, 0.023, 0.044, 24),
      mats.darkJoint,
      meshes,
    );
    elbowDrum.rotation.z = Math.PI / 2;
    elbow.add(elbowDrum);

    const forearm = regNode(`forearm-${side}`, new THREE.Group(), `forearm-${side}`);
    forearm.position.set(0, -0.015, 0);
    elbow.add(forearm);
    colliders[`forearm-${side}`] = { type: 'capsule', scale: [0.062, 0.098, 0.066] };

    const forearmStations: LoftStation[] = [
      { y: -0.094, rx: 0.022, rz: 0.024, squircle: 2.2 },
      { y: -0.072, rx: 0.027, rz: 0.030, squircle: 2.3 },
      { y: -0.028, rx: 0.031, rz: 0.034, squircle: 2.4 },
      { y: -0.002, rx: 0.026, rz: 0.028, squircle: 2.2 },
    ];
    forearm.add(
      registerMesh(`forearm-bracer-${side}`, buildSculptedLoftGeometry(forearmStations, 28), mats.whiteShell, meshes),
    );

    // Conformal curved orange shield wrapping forward (+Z) onto outer-anterior forearm!
    const forearmInlayStations: LoftStation[] = [
      { y: -0.074, rx: 0.027, rz: 0.030, squircle: 2.3 },
      { y: -0.048, rx: 0.030, rz: 0.033, squircle: 2.38 },
      { y: -0.024, rx: 0.031, rz: 0.034, squircle: 2.4 },
      { y: -0.010, rx: 0.028, rz: 0.031, squircle: 2.3 },
    ];
    const forearmAngle = sgn > 0 ? 0.56 : Math.PI - 0.56;
    forearm.add(
      registerMesh(
        `forearm-orange-shield-${side}`,
        buildConformalArcPatchGeometry(forearmInlayStations, forearmAngle, 0.62, 0.0032, 16),
        mats.orangeAccent,
        meshes,
        { explodeWithParent: true },
      ),
    );

    // Chunky Sculpted 5-Fingered Glove Hand
    const hand = regNode(`hand-${side}`, new THREE.Group(), `hand-${side}`);
    hand.position.set(0, -0.100, 0);
    hand.scale.setScalar(1.12);
    forearm.add(hand);
    colliders[`hand-${side}`] = { type: 'box', scale: [0.042, 0.098, 0.068] };
    regJoint(
      `hand-${side}`,
      `${side === 'l' ? 'Left' : 'Right'} Wrist`,
      hand,
      [0, 0, 0],
      [0, 0, 0],
      [-45, -35, -30],
      [45, 35, 30],
    );

    hand.add(
      registerMesh(
        `hand-wrist-collar-${side}`,
        new THREE.CylinderGeometry(0.018, 0.017, 0.016, 20),
        mats.darkJoint,
        meshes,
        { explodeWithParent: true },
      ),
    );

    // Sculpted rounded glove palm
    const palmGeo = new THREE.SphereGeometry(0.025, 22, 16);
    palmGeo.scale(0.68, 1.05, 1.12);
    const palm = registerMesh(`hand-palm-${side}`, palmGeo, mats.darkJoint, meshes);
    palm.position.set(0, -0.026, 0.002);
    hand.add(palm);

    const fingerSpecs = [
      { name: 'index', z: 0.020, len: 0.044, r: 0.0064, splay: 0.10 },
      { name: 'middle', z: 0.007, len: 0.048, r: 0.0066, splay: 0.02 },
      { name: 'ring', z: -0.006, len: 0.044, r: 0.0062, splay: -0.05 },
      { name: 'pinky', z: -0.018, len: 0.036, r: 0.0056, splay: -0.12 },
    ];
    for (const f of fingerSpecs) {
      const knuckle = new THREE.Group();
      knuckle.name = `hand-${side}-${f.name}-knuckle`;
      knuckle.position.set(0, -0.046, f.z);
      knuckle.rotation.set(f.splay, 0, sgn * -0.26);
      hand.add(knuckle);
      fingerJoints[side].push(knuckle);

      const seg1 = registerMesh(
        `hand-${side}-${f.name}-prox`,
        new THREE.CapsuleGeometry(f.r, f.len * 0.42, 6, 12),
        mats.darkJoint,
        meshes,
        { explodeWithParent: true },
      );
      seg1.position.y = -f.len * 0.26;
      knuckle.add(seg1);

      const midJoint = new THREE.Group();
      midJoint.name = `hand-${side}-${f.name}-mid`;
      midJoint.position.y = -f.len * 0.52;
      midJoint.rotation.z = sgn * -0.34;
      knuckle.add(midJoint);
      fingerJoints[side].push(midJoint);

      const seg2 = registerMesh(
        `hand-${side}-${f.name}-dist`,
        new THREE.CapsuleGeometry(f.r * 0.88, f.len * 0.34, 6, 12),
        mats.darkJoint,
        meshes,
        { explodeWithParent: true },
      );
      seg2.position.y = -f.len * 0.22;
      midJoint.add(seg2);
    }

    const thumbPivot = new THREE.Group();
    thumbPivot.name = `hand-${side}-thumb`;
    thumbPivot.position.set(-sgn * 0.009, -0.022, 0.027);
    thumbPivot.rotation.set(0.56, 0, sgn * -0.28);
    hand.add(thumbPivot);
    const thumbMesh = registerMesh(
      `hand-${side}-thumb-mesh`,
      new THREE.CapsuleGeometry(0.0070, 0.028, 6, 12),
      mats.darkJoint,
      meshes,
      { explodeWithParent: true },
    );
    thumbMesh.position.y = -0.014;
    thumbPivot.add(thumbMesh);
  }

  // ==================== MIRRORED LEGS & CONTOURED SNEAKER BOOTS ====================
  for (const [side, sgn] of [
    ['l', 1],
    ['r', -1],
  ] as const) {
    const hipSocket = sockets[`hip-${side}`];
    const thigh = regNode(`thigh-${side}`, new THREE.Group(), `thigh-${side}`);
    thigh.position.copy(hipSocket.position);
    pelvis.add(thigh);
    colliders[`thigh-${side}`] = { type: 'capsule', scale: [0.084, 0.180, 0.088] };

    const legSplayZ = sgn * 4.2;
    regJoint(
      `thigh-${side}`,
      `${side === 'l' ? 'Left' : 'Right'} Hip`,
      thigh,
      deg(0, 0, legSplayZ),
      deg(0, 0, legSplayZ),
      [-115, -35, side === 'l' ? -15 : -55],
      [60, 35, side === 'l' ? 55 : 15],
    );

    const thighStations: LoftStation[] = [
      { y: -0.172, rx: 0.032, rz: 0.035, squircle: 2.2 },
      { y: -0.135, rx: 0.039, rz: 0.042, squircle: 2.3 },
      { y: -0.072, rx: 0.044, rz: 0.047, squircle: 2.4 },
      { y: -0.018, rx: 0.042, rz: 0.044, squircle: 2.3 },
      { y: 0.012, rx: 0.032, rz: 0.034, squircle: 2.1 },
    ];
    thigh.add(registerMesh(`thigh-shell-${side}`, buildSculptedLoftGeometry(thighStations, 36), mats.whiteShell, meshes));

    // Smooth single-piece conformal orange lateral-anterior thigh inlay (NO hourglass pinch!)
    const thighInlayStations: LoftStation[] = [
      { y: -0.138, rx: 0.0385, rz: 0.0415, squircle: 2.3 },
      { y: -0.105, rx: 0.042, rz: 0.045, squircle: 2.35 },
      { y: -0.072, rx: 0.044, rz: 0.047, squircle: 2.4 },
      { y: -0.036, rx: 0.043, rz: 0.0455, squircle: 2.35 },
      { y: -0.020, rx: 0.0415, rz: 0.0435, squircle: 2.3 },
    ];
    const thighAngle = sgn > 0 ? 0.50 : Math.PI - 0.50;
    thigh.add(
      registerMesh(
        `thigh-orange-blade-${side}`,
        buildConformalArcPatchGeometry(thighInlayStations, thighAngle, 0.60, 0.0032, 16),
        mats.orangeAccent,
        meshes,
        { explodeWithParent: true },
      ),
    );

    const knee = regNode(`knee-${side}`, new THREE.Group(), `knee-${side}`);
    knee.position.set(0, -0.194, 0.002);
    thigh.add(knee);
    colliders[`knee-${side}`] = { type: 'cylinder', scale: [0.060, 0.062, 0.062] };
    regJoint(
      `knee-${side}`,
      `${side === 'l' ? 'Left' : 'Right'} Knee`,
      knee,
      deg(0, 0, 0),
      deg(0, 0, 0),
      [-5, -10, -8],
      [130, 10, 8],
    );

    const kneeDrum = registerMesh(
      `knee-drum-${side}`,
      new THREE.CylinderGeometry(0.030, 0.030, 0.058, 28),
      mats.darkJoint,
      meshes,
    );
    kneeDrum.rotation.z = Math.PI / 2;
    knee.add(kneeDrum);

    const kneeCap = registerMesh(
      `knee-pivot-cap-${side}`,
      new THREE.CylinderGeometry(0.018, 0.018, 0.062, 24),
      mats.seamRecess,
      meshes,
      { explodeWithParent: true },
    );
    kneeCap.rotation.z = Math.PI / 2;
    knee.add(kneeCap);

    const kneeGuard = registerMesh(
      `knee-front-guard-${side}`,
      buildBeveledExtrude(createRoundedTrapezoidShape(0.043, 0.035, 0.046, 0.008), 0.012, 0.004, 0.004, 3, 10),
      mats.darkJoint,
      meshes,
      { explodeWithParent: true },
    );
    kneeGuard.position.set(0, -0.003, 0.026);
    knee.add(kneeGuard);

    const shin = regNode(`shin-${side}`, new THREE.Group(), `shin-${side}`);
    shin.position.set(0, -0.008, -0.002);
    knee.add(shin);
    colliders[`shin-${side}`] = { type: 'capsule', scale: [0.088, 0.180, 0.092] };

    const shinStations: LoftStation[] = [
      { y: -0.178, rx: 0.030, rz: 0.033, zOffset: 0.000, squircle: 2.2 },
      { y: -0.135, rx: 0.038, rz: 0.041, zOffset: -0.002, squircle: 2.3 },
      { y: -0.082, rx: 0.046, rz: 0.049, zOffset: -0.005, squircle: 2.4 },
      { y: -0.036, rx: 0.041, rz: 0.043, zOffset: -0.001, squircle: 2.3 },
      { y: -0.016, rx: 0.031, rz: 0.034, zOffset: 0.000, squircle: 2.1 },
    ];
    shin.add(registerMesh(`shin-greave-${side}`, buildSculptedLoftGeometry(shinStations, 36), mats.whiteShell, meshes));

    // Smooth single-piece conformal orange lateral-anterior calf shield
    const shinInlayStations: LoftStation[] = [
      { y: -0.134, rx: 0.038, rz: 0.041, zOffset: -0.002, squircle: 2.3 },
      { y: -0.105, rx: 0.043, rz: 0.046, zOffset: -0.0038, squircle: 2.36 },
      { y: -0.080, rx: 0.046, rz: 0.049, zOffset: -0.005, squircle: 2.4 },
      { y: -0.054, rx: 0.0435, rz: 0.046, zOffset: -0.0028, squircle: 2.35 },
      { y: -0.038, rx: 0.041, rz: 0.043, zOffset: -0.001, squircle: 2.3 },
    ];
    const shinAngle = sgn > 0 ? 0.48 : Math.PI - 0.48;
    shin.add(
      registerMesh(
        `shin-orange-shield-${side}`,
        buildConformalArcPatchGeometry(shinInlayStations, shinAngle, 0.58, 0.0032, 16),
        mats.orangeAccent,
        meshes,
        { explodeWithParent: true },
      ),
    );

    const ankle = regNode(`ankle-${side}`, new THREE.Group(), `ankle-${side}`);
    ankle.position.set(0, -0.188, 0);
    shin.add(ankle);
    colliders[`ankle-${side}`] = { type: 'sphere', scale: [0.044, 0.03, 0.044] };
    regJoint(
      `ankle-${side}`,
      `${side === 'l' ? 'Left' : 'Right'} Ankle`,
      ankle,
      deg(0, 0, -legSplayZ),
      deg(0, 0, -legSplayZ),
      [-40, -25, -25],
      [45, 25, 25],
    );

    ankle.add(
      registerMesh(`ankle-ball-${side}`, new THREE.SphereGeometry(0.022, 20, 14), mats.darkJoint, meshes),
    );

    const boot = regNode(`boot-${side}`, createBootAssembly(`boot-${side}`, sgn, mats, meshes), `boot-${side}`);
    ankle.add(boot);
    colliders[`boot-${side}`] = { type: 'box', scale: [0.104, 0.095, 0.168] };
  }

  // ==================== EXPLODE & POSE ENGINE ====================
  const basePositions = new Map<THREE.Object3D, THREE.Vector3>();
  root.traverse((obj) => {
    if (obj !== root) {
      basePositions.set(obj, obj.position.clone());
    }
  });

  const modelCenter = new THREE.Vector3(0, 0.50, 0);
  const tmpWorld = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();

  const applyPosePreset = (preset: RobotPosePreset) => {
    for (const j of Object.values(joints)) {
      const target = preset === 'a-pose' ? j.defaultA : j.defaultSide;
      j.node.rotation.set(target[0], target[1], target[2]);
    }
    root.position.set(0, 0, 0);
    root.rotation.set(0, 0, 0);
  };

  applyPosePreset(options.initialPose ?? 'a-pose');

  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  if (Math.abs(box.min.y) > 1e-4) {
    pelvis.position.y -= box.min.y;
    basePositions.set(pelvis, pelvis.position.clone());
  }

  const setExplodeFactor = (factor: number) => {
    const f = THREE.MathUtils.clamp(factor, 0, 1);
    for (const [obj, pos] of basePositions.entries()) {
      obj.position.copy(pos);
    }
    if (f <= 1e-4) return;

    root.updateMatrixWorld(true);
    const partIds = Object.keys(nodes).filter((id) => id !== 'root');
    for (const id of partIds) {
      const node = nodes[id];
      const base = basePositions.get(node);
      if (!base || !node.parent) continue;
      node.getWorldPosition(tmpWorld);
      tmpDir.copy(tmpWorld).sub(modelCenter);
      if (tmpDir.lengthSq() < 1e-6) tmpDir.set(0, 1, 0);
      const offsetWorld = tmpDir.multiplyScalar(f * 0.55);
      const parentQuat = new THREE.Quaternion();
      node.parent.getWorldQuaternion(parentQuat);
      offsetWorld.applyQuaternion(parentQuat.invert());
      node.position.copy(base).add(offsetWorld);
    }
  };

  const setBackpackRailVisible = (visible: boolean) => {
    backpackRailGroup.visible = visible;
  };

  const runtime: ScoutRobotRuntime = {
    nodes,
    meshes,
    sockets,
    colliders,
    destructionGroups,
    joints,
    fingerJoints,
    backpackRailGroup,
    materials: mats,
    applyPosePreset,
    setExplodeFactor,
    setBackpackRailVisible,
    dispose: () => {
      root.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          (child as THREE.Mesh).geometry.dispose();
        }
      });
      mats.dispose();
    },
  };

  return { root, runtime };
}
