import * as THREE from 'three';
import type {
  AnimationClipId,
  CharacterAnimator,
  CharacterRuntime,
  HitSelectionMeta,
  JointMeta,
  PosePreset,
} from '../types/character.ts';
import { createCorvetteMaterialSet } from './materials.ts';

export type CorvettePartToggle = 'doorL' | 'doorR' | 'hood' | 'rearHatch' | 'roof' | 'lights';

export interface CorvetteInteractiveState {
  doorL: boolean;
  doorR: boolean;
  hood: boolean;
  rearHatch: boolean;
  roofClosed: boolean;
  lightsOn: boolean;
  steerDeg: number;
}

export interface CorvetteBuiltModel {
  root: THREE.Group;
  runtime: CharacterRuntime;
  animator: CharacterAnimator;
  togglePart: (part: CorvettePartToggle) => void;
  setAllOpen: (open: boolean) => void;
  setSteerDeg: (deg: number) => void;
  getInteractiveState: () => CorvetteInteractiveState;
  setOnStateChange: (cb: (st: CorvetteInteractiveState) => void) => void;
}

/**
 * Extrudes a 2D silhouette defined directly in world (z, y) coordinates symmetrically
 * along X centered at x=0 (NO recentering so world coordinates align exactly).
 */
function extrudeSideProfileZY(
  shape: THREE.Shape,
  widthX: number,
  bevel = 0.010,
): THREE.BufferGeometry {
  const depth = Math.max(0.01, widthX - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    steps: 1,
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 16,
  });
  // Shift extrude Z from [0..depth] to [-depth/2..+depth/2], then rotateY(-PI/2):
  // (x_shape, y_shape, z_ext) -> (-z_ext, y_shape, +x_shape) so x_shape maps directly to +Z!
  geo.translate(0, 0, -depth * 0.5);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Extrudes a 2D plan-view polygon defined directly in (x, z) coordinates along Y.
 * rotateX(+PI/2) maps (x_s, y_s, z_ext) -> (x_s, -z_ext, +y_s), so +y_s maps directly to +Z!
 */
function extrudePlanXZ(
  pointsXZ: [number, number][],
  thicknessY: number,
  bevel = 0.006,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(pointsXZ[0][0], pointsXZ[0][1]);
  for (let i = 1; i < pointsXZ.length; i++) {
    shape.lineTo(pointsXZ[i][0], pointsXZ[i][1]);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    steps: 1,
    depth: Math.max(0.004, thicknessY),
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 10,
  });
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds an interactive 2024 Chevrolet Corvette E-Ray (C8 Widebody HTC)
 * in Riptide Blue Metallic with carved wheel arches, sculpted nose/hood,
 * Tension Blue cockpit, outward-opening doors, LT2 V8 engine bay, motorized HTC roof,
 * staggered 5-split-star silver wheels, and LED lights.
 */
export function createCorvetteERayModel(opts?: {
  initialPose?: PosePreset;
  wireframe?: boolean;
}): CorvetteBuiltModel {
  const initialPose: PosePreset = opts?.initialPose ?? 'a-pose';
  const mats = createCorvetteMaterialSet(Boolean(opts?.wireframe));
  // Tune ruby taillights deeper crimson for crisp contrast against studio gray
  mats.taillightRed.color.set('#9e0814');
  mats.taillightRed.emissive.set('#d80e1f');
  mats.taillightRed.emissiveIntensity = 1.25;

  const ownedGeos: THREE.BufferGeometry[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    ownedGeos.push(g);
    return g;
  };

  const state: CorvetteInteractiveState = {
    doorL: false,
    doorR: false,
    hood: false,
    rearHatch: false,
    roofClosed: false,
    lightsOn: true,
    steerDeg: 0,
  };
  let onStateChange: ((st: CorvetteInteractiveState) => void) | null = null;
  const emitState = () => onStateChange?.({ ...state });

  const root = new THREE.Group();
  root.name = 'corvette-root';

  const chassis = new THREE.Group();
  chassis.name = 'corvette-chassis';
  root.add(chassis);

  const nodes: Record<string, THREE.Object3D> = {
    'corvette-root': root,
    'corvette-chassis': chassis,
  };
  const meshes: Record<string, THREE.Mesh> = {};
  const sockets: Record<string, THREE.Object3D> = {};
  const colliders: Record<string, { type: string; scale: [number, number, number] }> = {
    'corvette-chassis': { type: 'box', scale: [0.84, 0.50, 1.90] },
  };
  const destructionGroups: Record<string, THREE.Object3D[]> = {};
  const meshToHitMeta = new Map<THREE.Object3D, HitSelectionMeta>();
  const meshToToggle = new Map<THREE.Object3D, CorvettePartToggle>();

  const addPart = (
    name: string,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    parent: THREE.Object3D,
    pos: [number, number, number],
    rot: [number, number, number] = [0, 0, 0],
    meta?: HitSelectionMeta,
    toggleKey?: CorvettePartToggle,
  ): THREE.Mesh => {
    trackGeo(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.position.set(...pos);
    mesh.rotation.set(...rot);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    meshes[name] = mesh;
    if (meta) meshToHitMeta.set(mesh, meta);
    if (toggleKey) meshToToggle.set(mesh, toggleKey);
    return mesh;
  };

  const bodyMeta: HitSelectionMeta = {
    partName: 'Corvette E-Ray Gövde (Riptide Blue)',
    jointId: 'corvette-chassis',
    materialName: 'RIPTIDE_BLUE_METALLIC (#0E63DB)',
  };
  const hoodMeta: HitSelectionMeta = {
    partName: 'Ön Kaput / Frunk (Tıkla: Aç/Kapa)',
    jointId: 'corvette-hood',
    materialName: 'RIPTIDE_BLUE_METALLIC',
  };
  const doorLMeta: HitSelectionMeta = {
    partName: 'Sol Kapı / Sürücü (Tıkla: Aç/Kapa)',
    jointId: 'corvette-door-l',
    materialName: 'RIPTIDE_BLUE_METALLIC',
  };
  const doorRMeta: HitSelectionMeta = {
    partName: 'Sağ Kapı / Yolcu (Tıkla: Aç/Kapa)',
    jointId: 'corvette-door-r',
    materialName: 'RIPTIDE_BLUE_METALLIC',
  };
  const rearMeta: HitSelectionMeta = {
    partName: 'Arka Motor / Bagaj Kapağı (Tıkla: Aç/Kapa)',
    jointId: 'corvette-rear-hatch',
    materialName: 'RIPTIDE_BLUE_METALLIC',
  };
  const roofMeta: HitSelectionMeta = {
    partName: 'Açılır Sert Tavan — HTC (Tıkla: Aç/Kapa)',
    jointId: 'corvette-roof',
    materialName: 'RIPTIDE_BLUE_METALLIC',
  };

  // 1. Underbody chassis floor, front splitter & side rocker skirts
  addPart('corvette-underbody', new THREE.BoxGeometry(0.60, 0.036, 1.66), mats.matteBlack, chassis, [0, 0.072, 0.01], [0, 0, 0], bodyMeta);

  const splitterGeo = extrudePlanXZ(
    [
      [-0.39, 0.72],
      [-0.37, 0.89],
      [-0.18, 0.955],
      [0.0, 0.97],
      [0.18, 0.955],
      [0.37, 0.89],
      [0.39, 0.72],
    ],
    0.014,
    0.004,
  );
  addPart('corvette-front-splitter', splitterGeo, mats.carbonBlack, chassis, [0, 0.072, 0], [0, 0, 0], bodyMeta);

  for (const side of [1, -1]) {
    const tag = side > 0 ? 'l' : 'r';
    addPart(`corvette-canard-${tag}`, new THREE.BoxGeometry(0.012, 0.044, 0.11), mats.carbonBlack, chassis, [side * 0.396, 0.086, 0.82], [0, side * -0.14, side * 0.14], bodyMeta);
    addPart(`corvette-rocker-${tag}`, new THREE.BoxGeometry(0.052, 0.032, 0.80), mats.carbonBlack, chassis, [side * 0.382, 0.072, 0.01], [0, 0, 0], bodyMeta);
    addPart(`corvette-rocker-wing-${tag}`, new THREE.BoxGeometry(0.012, 0.042, 0.075), mats.carbonBlack, chassis, [side * 0.392, 0.086, -0.34], [0.12, 0, side * -0.06], bodyMeta);
  }

  // 2. Sculpted Front Fascia, Nose Beak & Carved Front Fenders (with real wheel-arch cutouts!)
  const noseUpperGeo = extrudePlanXZ(
    [
      [-0.385, 0.71],
      [-0.365, 0.85],
      [-0.21, 0.925],
      [0.0, 0.952],
      [0.21, 0.925],
      [0.365, 0.85],
      [0.385, 0.71],
    ],
    0.075,
    0.012,
  );
  addPart('corvette-front-nose', noseUpperGeo, mats.riptideBlue, chassis, [0, 0.252, 0], [0, 0, 0], bodyMeta);

  // Lower front bumper cheek wraps flanking the widebody honeycomb intakes
  addPart('corvette-grille-center', new THREE.BoxGeometry(0.30, 0.092, 0.035), mats.grilleMesh, chassis, [0, 0.125, 0.915], [0.14, 0, 0], bodyMeta);
  for (const side of [1, -1]) {
    const tag = side > 0 ? 'l' : 'r';
    addPart(`corvette-grille-side-${tag}`, new THREE.BoxGeometry(0.20, 0.096, 0.038), mats.grilleMesh, chassis, [side * 0.255, 0.130, 0.875], [0.08, side * -0.28, 0], bodyMeta);
    addPart(`corvette-front-strake-${tag}`, new THREE.BoxGeometry(0.205, 0.017, 0.044), mats.riptideBlue, chassis, [side * 0.258, 0.138, 0.885], [0, side * -0.28, 0], bodyMeta);
    addPart(`corvette-front-strut-${tag}`, new THREE.BoxGeometry(0.016, 0.082, 0.044), mats.carbonBlack, chassis, [side * 0.148, 0.122, 0.918], [0.12, 0, side * -0.22], bodyMeta);
  }

  // Carved Front Fender Shape in world (z, y) with semicircular cutout at (z=0.555, y=0.138, R=0.162)
  const frontFenderShape = new THREE.Shape();
  frontFenderShape.moveTo(0.29, 0.068);
  frontFenderShape.lineTo(0.393, 0.068);
  frontFenderShape.absarc(0.555, 0.138, 0.162, Math.PI + 0.44, -0.44, true);
  frontFenderShape.lineTo(0.89, 0.082);
  frontFenderShape.lineTo(0.915, 0.215);
  frontFenderShape.lineTo(0.76, 0.282);
  frontFenderShape.lineTo(0.56, 0.330);
  frontFenderShape.lineTo(0.33, 0.328);
  frontFenderShape.lineTo(0.29, 0.295);
  frontFenderShape.closePath();

  for (const side of [1, -1]) {
    const tag = side > 0 ? 'l' : 'r';
    addPart(`corvette-fender-front-${tag}`, extrudeSideProfileZY(frontFenderShape, 0.132, 0.014), mats.riptideBlue, chassis, [side * 0.332, 0, 0], [0, 0, 0], bodyMeta);
    // Dark recessed wheelhouse backing wall behind front wheel
    addPart(`corvette-wheelwell-f-${tag}`, new THREE.BoxGeometry(0.025, 0.24, 0.34), mats.matteBlack, chassis, [side * 0.262, 0.185, 0.555], [0, 0, 0], bodyMeta);
  }

  // Recessed front frunk luggage bay (tucked cleanly below closed hood cowl!)
  addPart('corvette-frunk-well', new THREE.BoxGeometry(0.44, 0.12, 0.40), mats.interiorCharcoal, chassis, [0, 0.170, 0.56], [0, 0, 0], hoodMeta, 'hood');
  addPart('corvette-frunk-rim', new THREE.BoxGeometry(0.46, 0.014, 0.42), mats.matteBlack, chassis, [0, 0.232, 0.56], [0, 0, 0], hoodMeta, 'hood');

  // Flush Boomerang LED Headlights aligned to exact front fender slope (0.42 rad)
  for (const side of [1, -1]) {
    const tag = side > 0 ? 'l' : 'r';
    const hlGroup = new THREE.Group();
    hlGroup.name = `corvette-headlight-${tag}`;
    hlGroup.position.set(side * 0.304, 0.260, 0.818);
    hlGroup.rotation.set(0.42, side * -0.10, 0);
    chassis.add(hlGroup);
    addPart(`corvette-hl-house-${tag}`, new THREE.BoxGeometry(0.076, 0.014, 0.148), mats.headlightHousing, hlGroup, [0, 0.004, 0], [0, 0, 0], bodyMeta, 'lights');
    addPart(`corvette-hl-drl-a-${tag}`, new THREE.BoxGeometry(0.068, 0.006, 0.015), mats.headlightLed, hlGroup, [0, 0.012, 0.062], [0, 0, 0], bodyMeta, 'lights');
    addPart(`corvette-hl-drl-b-${tag}`, new THREE.BoxGeometry(0.014, 0.006, 0.132), mats.headlightLed, hlGroup, [side * 0.028, 0.012, 0.0], [0, 0, 0], bodyMeta, 'lights');
    addPart(`corvette-hl-proj-${tag}`, new THREE.SphereGeometry(0.011, 12, 10), mats.headlightLed, hlGroup, [side * -0.008, 0.012, 0.020], [0, 0, 0], bodyMeta, 'lights');
  }

  // 3. Interactive Front Frunk Hood (hinges at cowl z=+0.33, extends FORWARD to z=+0.92!)
  const hoodPivot = new THREE.Group();
  hoodPivot.name = 'corvette-hood';
  hoodPivot.position.set(0, 0.320, 0.33);
  chassis.add(hoodPivot);
  nodes['corvette-hood'] = hoodPivot;

  const hoodPanelGeo = extrudePlanXZ(
    [
      [-0.275, 0.0],
      [-0.255, 0.35],
      [-0.175, 0.53],
      [0.0, 0.585],
      [0.175, 0.53],
      [0.255, 0.35],
      [0.275, 0.0],
    ],
    0.022,
    0.008,
  );
  addPart('corvette-hood-skin', hoodPanelGeo, mats.riptideBlue, hoodPivot, [0, 0.004, 0], [0.125, 0, 0], hoodMeta, 'hood');
  for (const side of [1, -1]) {
    addPart(`corvette-hood-crease-${side > 0 ? 'l' : 'r'}`, new THREE.BoxGeometry(0.018, 0.010, 0.45), mats.riptideBlue, hoodPivot, [side * 0.145, -0.026, 0.27], [0.125, side * -0.15, 0], hoodMeta, 'hood');
  }
  addPart('corvette-front-emblem', new THREE.PlaneGeometry(0.052, 0.034), mats.emblemBadge, hoodPivot, [0, -0.056, 0.515], [-Math.PI / 2 + 0.16, 0, 0], hoodMeta, 'hood');

  // 4. Cabin, Tension Blue GT2 Seats, Squircle Steering Wheel & Raked Windshield
  addPart('corvette-cabin-bulkhead', new THREE.BoxGeometry(0.64, 0.34, 0.055), mats.interiorCharcoal, chassis, [0, 0.235, -0.225], [0, 0, 0], bodyMeta);
  addPart('corvette-dash-body', new THREE.BoxGeometry(0.64, 0.115, 0.21), mats.interiorCharcoal, chassis, [0, 0.255, 0.24], [0.08, 0, 0], bodyMeta);
  addPart('corvette-center-console', new THREE.BoxGeometry(0.11, 0.13, 0.48), mats.interiorCharcoal, chassis, [0, 0.175, 0.03], [0, 0, 0], bodyMeta);
  addPart('corvette-digital-dash', new THREE.PlaneGeometry(0.19, 0.065), mats.dashCluster, chassis, [0.165, 0.275, 0.152], [-0.22, Math.PI, 0], bodyMeta);

  const steerCol = new THREE.Group();
  steerCol.name = 'corvette-steering-wheel';
  steerCol.position.set(0.175, 0.268, 0.105);
  steerCol.rotation.x = -0.32;
  chassis.add(steerCol);
  addPart('corvette-steer-rim', new THREE.TorusGeometry(0.060, 0.009, 10, 16), mats.interiorCharcoal, steerCol, [0, 0, 0], [0, 0, 0], bodyMeta);
  addPart('corvette-steer-hub', new THREE.CylinderGeometry(0.020, 0.020, 0.016, 12), mats.interiorCharcoal, steerCol, [0, 0, 0], [Math.PI / 2, 0, 0], bodyMeta);
  addPart('corvette-steer-stripe', new THREE.BoxGeometry(0.014, 0.012, 0.012), mats.tensionBlueLeather, steerCol, [0, 0.060, 0], [0, 0, 0], bodyMeta);

  for (const side of [1, -1]) {
    const tag = side > 0 ? 'l' : 'r';
    const sx = side * 0.172;
    addPart(`corvette-seat-base-${tag}`, new THREE.BoxGeometry(0.205, 0.055, 0.225), mats.tensionBlueLeather, chassis, [sx, 0.125, -0.02], [-0.1, 0, 0], bodyMeta);
    addPart(`corvette-seat-back-${tag}`, new THREE.BoxGeometry(0.195, 0.235, 0.055), mats.tensionBlueLeather, chassis, [sx, 0.252, -0.145], [-0.26, 0, 0], bodyMeta);
    addPart(`corvette-seat-center-${tag}`, new THREE.BoxGeometry(0.105, 0.185, 0.058), mats.interiorCharcoal, chassis, [sx, 0.242, -0.140], [-0.26, 0, 0], bodyMeta);
    addPart(`corvette-seat-headrest-${tag}`, new THREE.BoxGeometry(0.122, 0.086, 0.048), mats.tensionBlueLeather, chassis, [sx, 0.392, -0.188], [-0.18, 0, 0], bodyMeta);
  }

  // Steeply raked C8 windshield (tilted rearward from cowl z=+0.34, y=0.315 to header z=+0.08, y=0.478)
  addPart('corvette-windshield', new THREE.BoxGeometry(0.58, 0.010, 0.32), mats.windshieldGlass, chassis, [0, 0.396, 0.210], [0.56, 0, 0], bodyMeta);
  addPart('corvette-windshield-header', new THREE.BoxGeometry(0.60, 0.022, 0.038), mats.carbonBlack, chassis, [0, 0.478, 0.082], [0.12, 0, 0], bodyMeta);
  for (const side of [1, -1]) {
    addPart(`corvette-a-pillar-${side > 0 ? 'l' : 'r'}`, new THREE.BoxGeometry(0.026, 0.022, 0.33), mats.riptideBlue, chassis, [side * 0.298, 0.396, 0.210], [0.56, side * -0.10, 0], bodyMeta);
  }

  // 5. Interactive Left & Right Doors (hinges at front A-pillar, swing cleanly OUTWARD!)
  const makeDoor = (side: 1 | -1): THREE.Group => {
    const tag = side > 0 ? 'l' : 'r';
    const meta = side > 0 ? doorLMeta : doorRMeta;
    const toggleKey: CorvettePartToggle = side > 0 ? 'doorL' : 'doorR';
    const pivot = new THREE.Group();
    pivot.name = `corvette-door-${tag}`;
    pivot.position.set(side * 0.376, 0.205, 0.305);
    chassis.add(pivot);
    nodes[pivot.name] = pivot;

    addPart(`corvette-door-skin-${tag}`, new THREE.BoxGeometry(0.042, 0.232, 0.50), mats.riptideBlue, pivot, [0, 0, -0.25], [0, 0, 0], meta, toggleKey);
    // Subtle sculpted Riptide Blue lower aero character crease (clean blue door flank matching photo!)
    addPart(`corvette-door-crease-${tag}`, new THREE.BoxGeometry(0.014, 0.036, 0.40), mats.riptideBlue, pivot, [side * 0.020, -0.024, -0.28], [0, side * 0.04, 0], meta, toggleKey);
    addPart(`corvette-door-card-${tag}`, new THREE.BoxGeometry(0.020, 0.19, 0.45), mats.interiorCharcoal, pivot, [-side * 0.022, -0.005, -0.245], [0, 0, 0], meta, toggleKey);
    addPart(`corvette-door-armrest-${tag}`, new THREE.BoxGeometry(0.024, 0.028, 0.32), mats.tensionBlueLeather, pivot, [-side * 0.030, -0.015, -0.24], [0, 0, 0], meta, toggleKey);

    // Frameless side window glass (retracted inside door when Roof DOWN, raised cleanly when Roof UP!)
    addPart(`corvette-door-glass-${tag}`, new THREE.BoxGeometry(0.008, 0.105, 0.25), mats.windshieldGlass, pivot, [-side * 0.026, 0.148, -0.31], [0, 0, side * 0.28], meta, toggleKey);

    // Body-color wing mirror on sleek black stalk
    addPart(`corvette-mirror-stalk-${tag}`, new THREE.BoxGeometry(0.064, 0.015, 0.028), mats.carbonBlack, pivot, [side * 0.040, 0.112, -0.06], [0, 0, side * 0.14], meta, toggleKey);
    addPart(`corvette-mirror-cap-${tag}`, new THREE.BoxGeometry(0.072, 0.036, 0.052), mats.riptideBlue, pivot, [side * 0.084, 0.128, -0.07], [0, side * -0.12, 0], meta, toggleKey);

    return pivot;
  };
  const doorLPivot = makeDoor(1);
  const doorRPivot = makeDoor(-1);

  // 6. Carved Widebody Rear Quarters (with real semicircular wheel-arch cutouts!) & Wishbone Side Scoops
  const rearQuarterShape = new THREE.Shape();
  rearQuarterShape.moveTo(-0.905, 0.125);
  rearQuarterShape.lineTo(-0.708, 0.088);
  rearQuarterShape.absarc(-0.535, 0.148, 0.172, Math.PI + 0.38, -0.44, true);
  rearQuarterShape.lineTo(-0.19, 0.072);
  rearQuarterShape.lineTo(-0.19, 0.322);
  rearQuarterShape.lineTo(-0.34, 0.365);
  rearQuarterShape.lineTo(-0.66, 0.382);
  rearQuarterShape.lineTo(-0.905, 0.355);
  rearQuarterShape.closePath();

  const nacelleShape = new THREE.Shape();
  nacelleShape.moveTo(-0.42, 0.365);
  nacelleShape.lineTo(-0.14, 0.365);
  nacelleShape.lineTo(-0.14, 0.452);
  nacelleShape.lineTo(-0.22, 0.456);
  nacelleShape.lineTo(-0.36, 0.398);
  nacelleShape.closePath();

  for (const side of [1, -1]) {
    const tag = side > 0 ? 'l' : 'r';
    addPart(`corvette-quarter-${tag}`, extrudeSideProfileZY(rearQuarterShape, 0.148, 0.014), mats.riptideBlue, chassis, [side * 0.338, 0, 0], [0, 0, 0], bodyMeta);
    addPart(`corvette-wheelwell-r-${tag}`, new THREE.BoxGeometry(0.025, 0.25, 0.36), mats.matteBlack, chassis, [side * 0.264, 0.195, -0.535], [0, 0, 0], bodyMeta);

    // Signature C8 Widebody Wishbone Side Air Scoop (Riptide Blue outer surround + dark duct)
    addPart(`corvette-scoop-duct-${tag}`, new THREE.BoxGeometry(0.050, 0.172, 0.11), mats.matteBlack, chassis, [side * 0.395, 0.215, -0.22], [0, side * -0.14, 0], bodyMeta);
    addPart(`corvette-scoop-upper-${tag}`, new THREE.BoxGeometry(0.028, 0.024, 0.20), mats.riptideBlue, chassis, [side * 0.414, 0.292, -0.245], [0.22, side * -0.12, 0], bodyMeta);
    addPart(`corvette-scoop-lower-${tag}`, new THREE.BoxGeometry(0.028, 0.024, 0.19), mats.riptideBlue, chassis, [side * 0.414, 0.148, -0.245], [-0.18, side * -0.12, 0], bodyMeta);
    addPart(`corvette-scoop-vane-${tag}`, new THREE.BoxGeometry(0.024, 0.014, 0.14), mats.carbonBlack, chassis, [side * 0.410, 0.220, -0.235], [0, side * -0.12, 0], bodyMeta);

    // Sculpted HTC Flying-Buttress Nacelles widened slightly to open a clean central V8 bay
    addPart(`corvette-nacelle-${tag}`, extrudeSideProfileZY(nacelleShape, 0.112, 0.011), mats.riptideBlue, chassis, [side * 0.262, 0, 0], [0, 0, 0], bodyMeta);
  }

  // 7. Interactive Retractable Hardtop Convertible (HTC) Roof Panel
  const roofPivot = new THREE.Group();
  roofPivot.name = 'corvette-roof';
  roofPivot.position.set(0, 0.484, -0.045);
  chassis.add(roofPivot);
  nodes['corvette-roof'] = roofPivot;

  const roofPanelGeo = extrudePlanXZ(
    [
      [-0.275, -0.135],
      [0.275, -0.135],
      [0.288, 0.135],
      [-0.288, 0.135],
    ],
    0.018,
    0.008,
  );
  addPart('corvette-roof-panel', roofPanelGeo, mats.riptideBlue, roofPivot, [0, 0.004, 0], [-0.02, 0, 0], roofMeta, 'roof');
  addPart('corvette-roof-rear-glass', new THREE.BoxGeometry(0.30, 0.095, 0.010), mats.windshieldGlass, roofPivot, [0, -0.048, -0.145], [-0.20, 0, 0], roofMeta, 'roof');

  // 8. Visible LT2 6.2L V8 Engine Bay (flush below closed decklid, fully showcased when hatch opens)
  const engineBay = new THREE.Group();
  engineBay.name = 'corvette-lt2-engine';
  engineBay.position.set(0, 0.292, -0.53);
  chassis.add(engineBay);

  addPart('corvette-engine-floor', new THREE.BoxGeometry(0.46, 0.024, 0.56), mats.matteBlack, engineBay, [0, -0.055, -0.04], [0, 0, 0], rearMeta, 'rearHatch');
  for (const side of [1, -1]) {
    addPart(`corvette-engine-wall-${side > 0 ? 'l' : 'r'}`, new THREE.BoxGeometry(0.018, 0.145, 0.60), mats.matteBlack, engineBay, [side * 0.244, 0.032, -0.02], [0, 0, 0], rearMeta, 'rearHatch');
  }
  addPart('corvette-engine-block', new THREE.BoxGeometry(0.32, 0.10, 0.34), mats.engineAlloy, engineBay, [0, 0.0, 0.02], [0, 0, 0], rearMeta, 'rearHatch');
  addPart('corvette-lt2-plenum', new THREE.BoxGeometry(0.25, 0.048, 0.30), mats.engineRed, engineBay, [0, 0.068, 0.02], [0, 0, 0], rearMeta, 'rearHatch');
  for (const side of [1, -1]) {
    addPart(`corvette-lt2-valvecover-${side > 0 ? 'l' : 'r'}`, new THREE.BoxGeometry(0.068, 0.044, 0.32), mats.engineRed, engineBay, [side * 0.162, 0.040, 0.02], [0, 0, side * 0.26], rearMeta, 'rearHatch');
    addPart(`corvette-lt2-rail-${side > 0 ? 'l' : 'r'}`, new THREE.CylinderGeometry(0.012, 0.012, 0.30, 10), mats.engineAlloy, engineBay, [side * 0.092, 0.088, 0.02], [Math.PI / 2, 0, 0], rearMeta, 'rearHatch');
  }
  for (let rIdx = 0; rIdx < 4; rIdx++) {
    const rz = -0.08 + rIdx * 0.066;
    addPart(`corvette-lt2-runner-${rIdx}`, new THREE.BoxGeometry(0.27, 0.012, 0.020), mats.engineAlloy, engineBay, [0, 0.094, rz], [0, 0, 0], rearMeta, 'rearHatch');
  }
  addPart('corvette-rear-trunk-well', new THREE.BoxGeometry(0.46, 0.10, 0.16), mats.interiorCharcoal, chassis, [0, 0.250, -0.785], [0, 0, 0], rearMeta, 'rearHatch');

  // Interactive Rear Engine/Tonneau Clamshell Hatch (hinges at REAR z=-0.86, lifts front UPWARD -54° so LT2 V8 shines toward 3/4 hero!)
  const rearHatchPivot = new THREE.Group();
  rearHatchPivot.name = 'corvette-rear-hatch';
  rearHatchPivot.position.set(0, 0.392, -0.86);
  chassis.add(rearHatchPivot);
  nodes['corvette-rear-hatch'] = rearHatchPivot;

  const rearDeckGeo = extrudePlanXZ(
    [
      [-0.268, 0.0],
      [0.268, 0.0],
      [0.272, 0.61],
      [-0.272, 0.61],
    ],
    0.022,
    0.008,
  );
  addPart('corvette-rear-deck-skin', rearDeckGeo, mats.riptideBlue, rearHatchPivot, [0, 0.018, 0], [-0.032, 0, 0], rearMeta, 'rearHatch');
  addPart('corvette-rear-deck-liner', new THREE.BoxGeometry(0.44, 0.010, 0.54), mats.matteBlack, rearHatchPivot, [0, -0.002, 0.30], [-0.032, 0, 0], rearMeta, 'rearHatch');
  for (const side of [1, -1]) {
    addPart(`corvette-deck-vent-${side > 0 ? 'l' : 'r'}`, new THREE.BoxGeometry(0.085, 0.010, 0.24), mats.grilleMesh, rearHatchPivot, [side * 0.145, 0.022, 0.31], [-0.032, 0, 0], rearMeta, 'rearHatch');
  }

  // 9. Rear Fascia, Quad Ruby LED Taillights, Spoiler Wickers & E-Ray Outboard Quad Exhausts
  addPart('corvette-rear-bumper', new THREE.BoxGeometry(0.79, 0.22, 0.09), mats.riptideBlue, chassis, [0, 0.252, -0.875], [0, 0, 0], bodyMeta);
  addPart('corvette-rear-upper-trim', new THREE.BoxGeometry(0.76, 0.048, 0.024), mats.carbonBlack, chassis, [0, 0.312, -0.916], [0, 0, 0], bodyMeta);
  addPart('corvette-rear-script', new THREE.PlaneGeometry(0.24, 0.030), mats.rearScriptBadge, chassis, [0, 0.272, -0.922], [0, Math.PI, 0], bodyMeta);
  addPart('corvette-rear-plate-pocket', new THREE.BoxGeometry(0.22, 0.085, 0.022), mats.carbonBlack, chassis, [0, 0.215, -0.918], [0, 0, 0], bodyMeta);
  addPart('corvette-rear-diffuser', new THREE.BoxGeometry(0.76, 0.098, 0.095), mats.carbonBlack, chassis, [0, 0.106, -0.885], [0.12, 0, 0], bodyMeta);
  for (const fx of [-0.14, -0.05, 0.05, 0.14]) {
    addPart(`corvette-diffuser-fin-${fx}`, new THREE.BoxGeometry(0.010, 0.072, 0.075), mats.carbonBlack, chassis, [fx, 0.098, -0.908], [0, 0, 0], bodyMeta);
  }

  // Low-profile rear spoiler + gloss-black outboard wickers
  addPart('corvette-rear-spoiler-base', new THREE.BoxGeometry(0.76, 0.020, 0.070), mats.riptideBlue, chassis, [0, 0.376, -0.895], [-0.12, 0, 0], bodyMeta);
  for (const side of [1, -1]) {
    const tag = side > 0 ? 'l' : 'r';
    addPart(`corvette-spoiler-wicker-${tag}`, new THREE.BoxGeometry(0.24, 0.034, 0.022), mats.carbonBlack, chassis, [side * 0.26, 0.394, -0.922], [-0.20, 0, 0], bodyMeta);

    // Quad Angular Deep-Ruby LED Taillights nested in smoked upper trim
    for (const offsetIdx of [0, 1]) {
      const tx = side * (0.205 + offsetIdx * 0.112);
      addPart(`corvette-taillight-red-${tag}-${offsetIdx}`, new THREE.BoxGeometry(0.088, 0.028, 0.022), mats.taillightRed, chassis, [tx, 0.308, -0.926], [0, side * 0.06, side * -0.05], bodyMeta, 'lights');
      addPart(`corvette-taillight-clear-${tag}-${offsetIdx}`, new THREE.BoxGeometry(0.082, 0.008, 0.022), mats.taillightClear, chassis, [tx, 0.326, -0.926], [0, side * 0.06, side * -0.05], bodyMeta, 'lights');
    }

    // Slatted outboard rear vents below taillights
    addPart(`corvette-rear-vent-${tag}`, new THREE.BoxGeometry(0.145, 0.072, 0.022), mats.grilleMesh, chassis, [side * 0.295, 0.222, -0.918], [0, side * 0.08, 0], bodyMeta);

    // E-Ray Outboard Quad Polished Stainless Exhaust Tips (2 far-left, 2 far-right)
    for (const tipIdx of [0, 1]) {
      const ex = side * (0.245 + tipIdx * 0.070);
      addPart(`corvette-exhaust-outer-${tag}-${tipIdx}`, new THREE.BoxGeometry(0.054, 0.040, 0.065), mats.chromeExhaust, chassis, [ex, 0.112, -0.912], [0, 0, 0], bodyMeta);
      addPart(`corvette-exhaust-bore-${tag}-${tipIdx}`, new THREE.BoxGeometry(0.042, 0.028, 0.068), mats.matteBlack, chassis, [ex, 0.112, -0.916], [0, 0, 0], bodyMeta);
    }
  }

  // 10. Staggered 20"/21" 5-Split-Star Bright Silver Forged E-Ray Wheels + Cross-Drilled Brakes
  const steerPivots: THREE.Group[] = [];
  const spinPivots: { node: THREE.Group; radius: number }[] = [];

  const buildWheelAssembly = (
    id: string,
    side: 1 | -1,
    isFront: boolean,
    pos: [number, number, number],
  ): THREE.Group => {
    const outerR = isFront ? 0.138 : 0.148;
    const rimR = outerR * 0.72;
    const tireW = isFront ? 0.112 : 0.138;
    const wheelMeta: HitSelectionMeta = {
      partName: isFront
        ? side > 0
          ? 'Ön Sol Tekerlek (20" E-Ray)'
          : 'Ön Sağ Tekerlek (20" E-Ray)'
        : side > 0
          ? 'Arka Sol Tekerlek (21" E-Ray)'
          : 'Arka Sağ Tekerlek (21" E-Ray)',
      jointId: isFront ? `corvette-steer-${side > 0 ? 'fl' : 'fr'}` : 'corvette-chassis',
      materialName: 'ERAY_FORGED_SILVER & CERAMIC_BRAKE',
    };

    const steerGroup = new THREE.Group();
    steerGroup.name = id;
    steerGroup.position.set(...pos);
    chassis.add(steerGroup);
    if (isFront) {
      nodes[id] = steerGroup;
      steerPivots.push(steerGroup);
    }

    // Brake caliper stays fixed on steering knuckle behind spokes
    addPart(
      `${id}-caliper`,
      new THREE.BoxGeometry(0.030, outerR * 0.54, 0.048),
      mats.brakeCaliper,
      steerGroup,
      [side * 0.008, 0.01, isFront ? -rimR * 0.56 : rimR * 0.56],
      [0, 0, 0],
      wheelMeta,
    );

    const spinGroup = new THREE.Group();
    spinGroup.name = `${id}-spin`;
    steerGroup.add(spinGroup);
    spinPivots.push({ node: spinGroup, radius: outerR });

    // Tire outer tread (open-ended cylinder) + sidewall rings so wheel interior stays open!
    addPart(`${id}-tire-tread`, new THREE.CylinderGeometry(outerR, outerR, tireW, 28, 1, true), mats.tireRubber, spinGroup, [0, 0, 0], [0, 0, Math.PI / 2], wheelMeta);
    for (const sFace of [1, -1]) {
      const sideWallGeo = new THREE.RingGeometry(rimR * 0.96, outerR, 28);
      addPart(
        `${id}-sidewall-${sFace > 0 ? 'o' : 'i'}`,
        sideWallGeo,
        mats.tireRubber,
        spinGroup,
        [sFace * (tireW * 0.5), 0, 0],
        [0, sFace > 0 ? Math.PI / 2 : -Math.PI / 2, 0],
        wheelMeta,
      );
    }

    // Open-ended dark inner barrel + bright machined silver rim outer lip
    const barrelGeo = new THREE.CylinderGeometry(rimR * 0.96, rimR * 0.96, tireW * 0.92, 24, 1, true);
    mats.matteBlack.side = THREE.DoubleSide;
    addPart(`${id}-rim-barrel`, barrelGeo, mats.matteBlack, spinGroup, [0, 0, 0], [0, 0, Math.PI / 2], wheelMeta);
    addPart(`${id}-rim-lip`, new THREE.TorusGeometry(rimR, 0.010, 10, 28), mats.silverWheel, spinGroup, [side * (tireW * 0.46), 0, 0], [0, Math.PI / 2, 0], wheelMeta);

    // Recessed cross-drilled carbon-ceramic brake rotor visible through open spokes
    addPart(`${id}-rotor`, new THREE.CylinderGeometry(rimR * 0.78, rimR * 0.78, 0.012, 24), mats.brakeRotor, spinGroup, [side * (tireW * 0.08), 0, 0], [0, 0, Math.PI / 2], wheelMeta);

    // Bright machined silver 5-Split-Star E-Ray spokes positioned cleanly on outer face
    for (let s = 0; s < 5; s++) {
      const baseAngle = (s / 5) * Math.PI * 2;
      for (const spread of [-0.17, 0.17]) {
        const a = baseAngle + spread;
        const spokeLen = rimR * 0.90;
        const midR = spokeLen * 0.5;
        addPart(
          `${id}-spoke-${s}-${spread > 0 ? 'a' : 'b'}`,
          new THREE.BoxGeometry(0.014, spokeLen, 0.011),
          mats.silverWheel,
          spinGroup,
          [side * (tireW * 0.43), Math.cos(a) * midR, Math.sin(a) * midR],
          [a, 0, 0],
          wheelMeta,
        );
      }
    }
    addPart(`${id}-hub`, new THREE.CylinderGeometry(0.026, 0.026, 0.022, 16), mats.silverWheel, spinGroup, [side * (tireW * 0.43), 0, 0], [0, 0, Math.PI / 2], wheelMeta);

    return steerGroup;
  };

  const steerFL = buildWheelAssembly('corvette-steer-fl', 1, true, [0.344, 0.138, 0.555]);
  const steerFR = buildWheelAssembly('corvette-steer-fr', -1, true, [-0.344, 0.138, 0.555]);
  buildWheelAssembly('corvette-wheel-rl', 1, false, [0.354, 0.148, -0.535]);
  buildWheelAssembly('corvette-wheel-rr', -1, false, [-0.354, 0.148, -0.535]);

  // 11. Joints, Explode & Outward-Opening Interactive Animations
  const joints: Record<string, JointMeta> = {
    'corvette-chassis': {
      id: 'corvette-chassis',
      label: 'Gövde (Corvette E-Ray)',
      node: chassis,
      defaultA: [0, 0, 0],
      defaultSide: [0, 0, 0],
      minDeg: [-25, -180, -25],
      maxDeg: [25, 180, 25],
    },
    'corvette-door-l': {
      id: 'corvette-door-l',
      label: 'Sol Kapı (Sürücü)',
      node: doorLPivot,
      defaultA: [0, 0, 0],
      defaultSide: [0, -58, 0],
      minDeg: [0, -65, 0],
      maxDeg: [0, 0, 0],
    },
    'corvette-door-r': {
      id: 'corvette-door-r',
      label: 'Sağ Kapı (Yolcu)',
      node: doorRPivot,
      defaultA: [0, 0, 0],
      defaultSide: [0, 58, 0],
      minDeg: [0, 0, 0],
      maxDeg: [0, 65, 0],
    },
    'corvette-hood': {
      id: 'corvette-hood',
      label: 'Ön Kaput (Frunk)',
      node: hoodPivot,
      defaultA: [0, 0, 0],
      defaultSide: [-42, 0, 0],
      minDeg: [-48, 0, 0],
      maxDeg: [0, 0, 0],
    },
    'corvette-rear-hatch': {
      id: 'corvette-rear-hatch',
      label: 'Arka Motor / Bagaj Kapağı',
      node: rearHatchPivot,
      defaultA: [0, 0, 0],
      defaultSide: [-54, 0, 0],
      minDeg: [-60, 0, 0],
      maxDeg: [0, 0, 0],
    },
    'corvette-roof': {
      id: 'corvette-roof',
      label: 'Açılır Tavan (HTC)',
      node: roofPivot,
      defaultA: [0, 0, 0],
      defaultSide: [0, 0, 0],
      minDeg: [-35, 0, 0],
      maxDeg: [35, 0, 0],
    },
    'corvette-steer-fl': {
      id: 'corvette-steer-fl',
      label: 'Ön Sol Direksiyon',
      node: steerFL,
      defaultA: [0, 0, 0],
      defaultSide: [0, 22, 0],
      minDeg: [0, -30, 0],
      maxDeg: [0, 30, 0],
    },
    'corvette-steer-fr': {
      id: 'corvette-steer-fr',
      label: 'Ön Sağ Direksiyon',
      node: steerFR,
      defaultA: [0, 0, 0],
      defaultSide: [0, 22, 0],
      minDeg: [0, -30, 0],
      maxDeg: [0, 30, 0],
    },
  };

  destructionGroups['corvette-chassis'] = [doorLPivot, doorRPivot, hoodPivot, rearHatchPivot, roofPivot];

  const doorLRest = doorLPivot.position.clone();
  const doorRRest = doorRPivot.position.clone();
  const hoodRest = hoodPivot.position.clone();
  const rearRest = rearHatchPivot.position.clone();

  const applyLights = () => {
    mats.headlightLed.emissiveIntensity = state.lightsOn ? 2.4 : 0.06;
    mats.taillightRed.emissiveIntensity = state.lightsOn ? 1.25 : 0.08;
    mats.taillightClear.emissiveIntensity = state.lightsOn ? 0.55 : 0.05;
    mats.dashCluster.emissiveIntensity = state.lightsOn ? 0.95 : 0.15;
  };
  applyLights();

  const syncTargetsImmediate = () => {
    // Left door (+X) opens outward with NEGATIVE Y rotation; Right door (-X) opens outward with POSITIVE Y rotation
    doorLPivot.rotation.y = THREE.MathUtils.degToRad(state.doorL ? -58 : 0);
    doorRPivot.rotation.y = THREE.MathUtils.degToRad(state.doorR ? 58 : 0);
    hoodPivot.rotation.x = THREE.MathUtils.degToRad(state.hood ? -42 : 0);
    rearHatchPivot.rotation.x = THREE.MathUtils.degToRad(state.rearHatch ? -44 : 0);
    roofPivot.visible = state.roofClosed;
    roofPivot.position.set(0, state.roofClosed ? 0.484 : 0.365, state.roofClosed ? -0.045 : -0.34);
    const glL0 = doorLPivot.getObjectByName('corvette-door-glass-l');
    const glR0 = doorRPivot.getObjectByName('corvette-door-glass-r');
    if (glL0) glL0.visible = state.roofClosed;
    if (glR0) glR0.visible = state.roofClosed;
    const steerRad = THREE.MathUtils.degToRad(state.steerDeg);
    for (const sp of steerPivots) sp.rotation.y = steerRad;
  };

  const setExplodeFactor = (factor: number) => {
    const f = THREE.MathUtils.clamp(factor, 0, 1);
    doorLPivot.position.set(doorLRest.x + f * 0.20, doorLRest.y, doorLRest.z);
    doorRPivot.position.set(doorRRest.x - f * 0.20, doorRRest.y, doorRRest.z);
    hoodPivot.position.set(hoodRest.x, hoodRest.y + f * 0.16, hoodRest.z + f * 0.12);
    rearHatchPivot.position.set(rearRest.x, rearRest.y + f * 0.18, rearRest.z - f * 0.12);
  };

  const applyPosePreset = (preset: PosePreset) => {
    chassis.position.set(0, 0, 0);
    chassis.rotation.set(0, 0, 0);
    if (preset === 'side-neutral') {
      state.doorL = true;
      state.doorR = true;
      state.hood = true;
      state.rearHatch = true;
      state.steerDeg = 20;
    } else {
      state.doorL = false;
      state.doorR = false;
      state.hood = false;
      state.rearHatch = false;
      state.steerDeg = 0;
    }
    syncTargetsImmediate();
    emitState();
  };

  applyPosePreset(initialPose);

  let activeClip: AnimationClipId = initialPose;
  const mixer = new THREE.AnimationMixer(root);
  const animator: CharacterAnimator = {
    mixer,
    get activeId() {
      return activeClip;
    },
    playClip: (id: AnimationClipId) => {
      activeClip = id;
      if (id === 'a-pose' || id === 'side-neutral') {
        applyPosePreset(id);
      } else if (id === 'wave') {
        state.doorL = true;
        state.doorR = true;
        state.hood = true;
        state.rearHatch = true;
        emitState();
      }
    },
    stopAll: () => {
      mixer.stopAllAction();
    },
    update: (deltaSec: number, elapsedSec?: number) => {
      const alpha = 1 - Math.exp(-Math.min(0.1, deltaSec) * 9.5);
      const t = elapsedSec ?? 0;

      const tDoorL = THREE.MathUtils.degToRad(state.doorL ? -58 : 0);
      const tDoorR = THREE.MathUtils.degToRad(state.doorR ? 58 : 0);
      const tHood = THREE.MathUtils.degToRad(state.hood ? -42 : 0);
      const tRear = THREE.MathUtils.degToRad(state.rearHatch ? -44 : 0);
      const tSteer = THREE.MathUtils.degToRad(state.steerDeg);

      doorLPivot.rotation.y = THREE.MathUtils.lerp(doorLPivot.rotation.y, tDoorL, alpha);
      doorRPivot.rotation.y = THREE.MathUtils.lerp(doorRPivot.rotation.y, tDoorR, alpha);
      hoodPivot.rotation.x = THREE.MathUtils.lerp(hoodPivot.rotation.x, tHood, alpha);
      rearHatchPivot.rotation.x = THREE.MathUtils.lerp(rearHatchPivot.rotation.x, tRear, alpha);
      for (const sp of steerPivots) {
        sp.rotation.y = THREE.MathUtils.lerp(sp.rotation.y, tSteer, alpha);
      }

      const tRoofY = state.roofClosed ? 0.484 : 0.365;
      const tRoofZ = state.roofClosed ? -0.045 : -0.34;
      roofPivot.position.y = THREE.MathUtils.lerp(roofPivot.position.y, tRoofY, alpha);
      roofPivot.position.z = THREE.MathUtils.lerp(roofPivot.position.z, tRoofZ, alpha);
      roofPivot.visible = state.roofClosed || roofPivot.position.y > 0.382;

      const glL = doorLPivot.getObjectByName('corvette-door-glass-l');
      const glR = doorRPivot.getObjectByName('corvette-door-glass-r');
      if (glL) {
        glL.visible = state.roofClosed;
        glL.position.y = THREE.MathUtils.lerp(glL.position.y, state.doorL ? 0.130 : 0.148, alpha);
      }
      if (glR) {
        glR.visible = state.roofClosed;
        glR.position.y = THREE.MathUtils.lerp(glR.position.y, state.doorR ? 0.130 : 0.148, alpha);
      }

      if (activeClip === 'walk') {
        const roadSpeed = 1.65;
        for (const wp of spinPivots) {
          wp.node.rotation.x += (roadSpeed / wp.radius) * deltaSec;
        }
        chassis.position.y = Math.sin(t * 9.0) * 0.0025;
      } else if (activeClip === 'idle') {
        chassis.position.y = Math.sin(t * 18.0) * 0.0008;
      } else if (activeClip === 'hover') {
        chassis.rotation.y += deltaSec * 0.55;
      }
    },
    dispose: () => {
      mixer.stopAllAction();
    },
  };

  const togglePart = (part: CorvettePartToggle) => {
    if (part === 'doorL') state.doorL = !state.doorL;
    else if (part === 'doorR') state.doorR = !state.doorR;
    else if (part === 'hood') state.hood = !state.hood;
    else if (part === 'rearHatch') state.rearHatch = !state.rearHatch;
    else if (part === 'roof') state.roofClosed = !state.roofClosed;
    else if (part === 'lights') {
      state.lightsOn = !state.lightsOn;
      applyLights();
    }
    emitState();
  };

  const setAllOpen = (open: boolean) => {
    state.doorL = open;
    state.doorR = open;
    state.hood = open;
    state.rearHatch = open;
    if (open) state.roofClosed = false;
    emitState();
  };

  const setSteerDeg = (deg: number) => {
    state.steerDeg = THREE.MathUtils.clamp(deg, -28, 28);
    emitState();
  };

  const runtime: CharacterRuntime = {
    nodes,
    meshes,
    sockets,
    colliders,
    destructionGroups,
    joints,
    materialsAll: mats.all,
    applyPosePreset,
    setExplodeFactor,
    setSpecialOption: (key, value) => {
      if (key === 'corvette-lights') {
        state.lightsOn = value;
        applyLights();
        emitState();
      }
    },
    resolveHitMeta: (hit: THREE.Intersection): HitSelectionMeta => {
      return meshToHitMeta.get(hit.object) ?? bodyMeta;
    },
    handleClickHit: (hit: THREE.Intersection): void => {
      const toggle = meshToToggle.get(hit.object);
      if (toggle) {
        togglePart(toggle);
      }
    },
    dispose: () => {
      animator.dispose();
      for (const g of ownedGeos) g.dispose();
      mats.dispose();
    },
  };

  return {
    root,
    runtime,
    animator,
    togglePart,
    setAllOpen,
    setSteerDeg,
    getInteractiveState: () => ({ ...state }),
    setOnStateChange: (cb) => {
      onStateChange = cb;
      cb({ ...state });
    },
  };
}
