import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadStudioGltf } from '../shared/loadStudioGltf.ts';
import { loadOnDemand } from '../shared/loadOnDemand.ts';
import { modelAssetPaths } from '../shared/modelAssetPaths.ts';
import {
  createHardtopPose,
  createRearHatchPose,
  REAR_HATCH_CLOSE_SECONDS,
  REAR_HATCH_OPEN_SECONDS,
  ROOF_TRAVEL_SECONDS,
  sampleHardtop,
  sampleRearHatch,
} from './hardtop.ts';
import { corvetteExportNodes, createCorvetteExport, type CorvetteRestTransform } from './exportCorvette.ts';
import { frontWheelYaw } from './steering.ts';
import type {
  AnimationClipId,
  CharacterAnimator,
  CharacterRuntime,
  HitSelectionMeta,
  JointMeta,
  PosePreset,
} from '../types/character.ts';
import {
  upgradeCorvetteGlbMaterials,
  type CorvetteGlbMaterialHandles,
} from './materials.ts';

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

interface CorvetteAnimator extends CharacterAnimator {
  update: (deltaSec: number, elapsedSec?: number, mechanicalDeltaSec?: number) => void;
}

export interface CorvetteBuiltModel {
  root: THREE.Group;
  runtime: CharacterRuntime;
  animator: CorvetteAnimator;
  ready: Promise<void>;
  togglePart: (part: CorvettePartToggle) => void;
  setAllOpen: (open: boolean) => void;
  setSteerDeg: (deg: number) => void;
  getInteractiveState: () => CorvetteInteractiveState;
  setOnStateChange: (cb: (st: CorvetteInteractiveState) => void) => void;
  setOnModelLoaded: (cb: () => void) => void;
  createAnimatedExport: () => ReturnType<typeof createCorvetteExport>;
}

const STUDIO_CAR_SCALE = 0.48;

function resolveToggleForMesh(name: string, parentJointName: string | null): {
  toggle?: CorvettePartToggle;
  jointId: string | null;
  label: string;
} {
  if (parentJointName === 'corvette-door-l' || name.endsWith('-door-l')) {
    return { toggle: 'doorL', jointId: 'corvette-door-l', label: name };
  }
  if (parentJointName === 'corvette-door-r' || name.endsWith('-door-r')) {
    return { toggle: 'doorR', jointId: 'corvette-door-r', label: name };
  }
  if (parentJointName === 'corvette-hood' || name.includes('hood')) {
    return { toggle: 'hood', jointId: 'corvette-hood', label: name };
  }
  if (parentJointName === 'corvette-rear-hatch' || name.includes('deck')) {
    return { toggle: 'rearHatch', jointId: 'corvette-rear-hatch', label: name };
  }
  if (parentJointName === 'corvette-roof' || name.includes('roof')) {
    return { toggle: 'roof', jointId: 'corvette-roof', label: name };
  }
  if (name.startsWith('corvette-hl-') || name.startsWith('corvette-tl-')) {
    return { toggle: 'lights', jointId: 'corvette-chassis', label: name };
  }
  if (parentJointName === 'corvette-steer-fl') {
    return { jointId: 'corvette-steer-fl', label: name };
  }
  if (parentJointName === 'corvette-steer-fr') {
    return { jointId: 'corvette-steer-fr', label: name };
  }
  return { jointId: 'corvette-chassis', label: name };
}

/**
 * Loads the Blender Class-A 2024 Chevrolet Corvette E-Ray (`corvette-eray.glb`)
 * via GLTFLoader and wires outward-opening doors, frunk hood, LT2 rear engine hatch,
 * motorized HTC hardtop roof, steerable front wheels, and toggleable LED optics.
 */
export function createCorvetteERayModel(opts?: {
  initialPose?: PosePreset;
  wireframe?: boolean;
}): CorvetteBuiltModel {
  const initialPose: PosePreset = opts?.initialPose ?? 'a-pose';
  let wireframeEnabled = Boolean(opts?.wireframe);

  const state: CorvetteInteractiveState = {
    doorL: false,
    doorR: false,
    hood: false,
    rearHatch: false,
    roofClosed: true,
    lightsOn: true,
    steerDeg: 0,
  };
  let onStateChange: ((st: CorvetteInteractiveState) => void) | null = null;
  let onModelLoaded: (() => void) | null = null;
  const emitState = () => onStateChange?.({ ...state });

  const root = new THREE.Group();
  root.name = 'corvette-root';

  let chassis: THREE.Object3D = new THREE.Group();
  chassis.name = 'corvette-chassis';
  root.add(chassis);

  const nodes: Record<string, THREE.Object3D> = {
    'corvette-root': root,
    'corvette-chassis': chassis,
  };
  const meshes: Record<string, THREE.Mesh> = {};
  const sockets: Record<string, THREE.Object3D> = {};
  const colliders: Record<string, { type: string; scale: [number, number, number] }> = {
    'corvette-chassis': { type: 'box', scale: [0.95, 0.56, 2.24] },
  };
  const destructionGroups: Record<string, THREE.Object3D[]> = {};
  const joints: Record<string, JointMeta> = {};
  const meshToHitMeta = new Map<THREE.Object3D, HitSelectionMeta>();
  const meshToToggle = new Map<THREE.Object3D, CorvettePartToggle>();

  let matHandles: CorvetteGlbMaterialHandles | null = null;
  let doorLPivot: THREE.Object3D | null = null;
  let doorRPivot: THREE.Object3D | null = null;
  let hoodPivot: THREE.Object3D | null = null;
  let rearHatchPivot: THREE.Object3D | null = null;
  let roofPivot: THREE.Object3D | null = null;
  let glassL: THREE.Object3D | null = null;
  let glassR: THREE.Object3D | null = null;
  let frontLeft: THREE.Object3D | null = null;
  let frontRight: THREE.Object3D | null = null;
  let spinPivots: { node: THREE.Object3D; radius: number }[] = [];

  let doorLRest = new THREE.Vector3();
  let doorRRest = new THREE.Vector3();
  let hoodRest = new THREE.Vector3();
  let rearRest = new THREE.Vector3();
  const roofRest = new THREE.Vector3();
  const roofRestRotation = new THREE.Euler();
  const hardtopPose = createHardtopPose();
  const rearHatchPose = createRearHatchPose();
  let roofTravel = 0;
  let manualHatchStroke = 0;
  let steeringAngle = 0;
  let sideWindows: { node: THREE.Mesh; scaleY: number; sillY: number; restY: number; door: THREE.Object3D }[] = [];
  let explodeFactor = 0;
  const exportRestTransforms = new Map<string, CorvetteRestTransform>();

  const bodyMeta: HitSelectionMeta = {
    partName: 'corvette-body-shell',
    jointId: 'corvette-chassis',
    materialName: 'corvette-riptide-blue-metallic',
  };

  const syncRearHatchPosition = () => {
    if (!rearHatchPivot) return;
    rearHatchPivot.position.set(
      rearRest.x,
      rearRest.y + rearHatchPose.lift + explodeFactor * 0.34,
      rearRest.z + rearHatchPose.forward - explodeFactor * 0.24,
    );
  };

  const syncHardtop = () => {
    const phase = roofTravel;
    sampleHardtop(phase, hardtopPose);
    sampleRearHatch(Math.max(manualHatchStroke, hardtopPose.hatchStroke), rearHatchPose);
    if (rearHatchPivot) rearHatchPivot.rotation.x = rearHatchPose.angle;
    syncRearHatchPosition();

    if (roofPivot) {
      roofPivot.position.set(roofRest.x, roofRest.y + hardtopPose.lift, roofRest.z + hardtopPose.setback);
      roofPivot.rotation.x = roofRestRotation.x + hardtopPose.tilt;
    }

    const extension = hardtopPose.windowExtension;
    for (const window of sideWindows) {
      const doorDrop = THREE.MathUtils.smoothstep(Math.abs(window.door.rotation.y), 0, 0.13) * 0.036;
      window.node.scale.y = window.scaleY * Math.max(extension, 0.001);
      window.node.position.y = window.restY + window.sillY * window.scaleY * (1 - extension) - doorDrop * extension;
      window.node.visible = extension > 0;
    }
  };

  const syncSteering = () => {
    if (frontLeft) frontLeft.rotation.y = frontWheelYaw(steeringAngle, 1);
    if (frontRight) frontRight.rotation.y = frontWheelYaw(steeringAngle, -1);
  };

  const syncTargetsImmediate = () => {
    if (doorLPivot) doorLPivot.rotation.y = THREE.MathUtils.degToRad(state.doorL ? -58 : 0);
    if (doorRPivot) doorRPivot.rotation.y = THREE.MathUtils.degToRad(state.doorR ? 58 : 0);
    if (hoodPivot) hoodPivot.rotation.x = THREE.MathUtils.degToRad(state.hood ? -42 : 0);
    manualHatchStroke = state.rearHatch ? 1 : 0;
    roofTravel = state.roofClosed ? 0 : 1;
    syncHardtop();
    steeringAngle = THREE.MathUtils.degToRad(state.steerDeg);
    syncSteering();
  };

  const applyExplode = (factor: number) => {
    explodeFactor = THREE.MathUtils.clamp(factor, 0, 1);
    if (doorLPivot) {
      doorLPivot.position.set(doorLRest.x + explodeFactor * 0.38, doorLRest.y, doorLRest.z);
    }
    if (doorRPivot) {
      doorRPivot.position.set(doorRRest.x - explodeFactor * 0.38, doorRRest.y, doorRRest.z);
    }
    if (hoodPivot) {
      hoodPivot.position.set(hoodRest.x, hoodRest.y + explodeFactor * 0.30, hoodRest.z + explodeFactor * 0.24);
    }
    syncRearHatchPosition();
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
      state.roofClosed = true;
      state.steerDeg = 0;
    }
    syncTargetsImmediate();
    emitState();
  };

  const loader = new GLTFLoader();
  const glbUrl = new URL(`${import.meta.env.BASE_URL}${modelAssetPaths.corvette}`, window.location.href).href;

  const load = loadOnDemand(async () => {
    const gltf = await loadStudioGltf(loader, glbUrl);
    const loadedChassis = gltf.scene.getObjectByName('corvette-chassis') ?? gltf.scene;
    root.remove(chassis);
    chassis = loadedChassis;
    chassis.name = 'corvette-chassis';
    chassis.scale.setScalar(STUDIO_CAR_SCALE);
    chassis.position.set(0, 0, 0);
    root.add(chassis);

    for (const k of Object.keys(nodes)) delete nodes[k];
    for (const k of Object.keys(meshes)) delete meshes[k];
    for (const k of Object.keys(joints)) delete joints[k];
    meshToHitMeta.clear();
    meshToToggle.clear();
    nodes['corvette-root'] = root;
    nodes['corvette-chassis'] = chassis;

    matHandles = upgradeCorvetteGlbMaterials(chassis, wireframeEnabled);
    matHandles.setLightsOn(state.lightsOn);
    for (const name of corvetteExportNodes) {
      const node = chassis.getObjectByName(name);
      if (!node) continue;
      exportRestTransforms.set(name, { position: node.position.clone(), quaternion: node.quaternion.clone(), scale: node.scale.clone() });
    }

    doorLPivot = chassis.getObjectByName('corvette-door-l') ?? null;
    doorRPivot = chassis.getObjectByName('corvette-door-r') ?? null;
    hoodPivot = chassis.getObjectByName('corvette-hood') ?? null;
    rearHatchPivot = chassis.getObjectByName('corvette-rear-hatch') ?? null;
    roofPivot = chassis.getObjectByName('corvette-roof') ?? null;

    if (doorLPivot) doorLRest = doorLPivot.position.clone();
    if (doorRPivot) doorRRest = doorRPivot.position.clone();
    if (hoodPivot) hoodRest = hoodPivot.position.clone();
    if (rearHatchPivot) rearRest = rearHatchPivot.position.clone();
    if (roofPivot) {
      roofRest.copy(roofPivot.position);
      roofRestRotation.copy(roofPivot.rotation);
    }

    glassL = doorLPivot?.getObjectByName('corvette-door-glass-l') ?? null;
    glassR = doorRPivot?.getObjectByName('corvette-door-glass-r') ?? null;
    sideWindows = [];
    for (const [glass, door] of [[glassL, doorLPivot], [glassR, doorRPivot]]) {
      if (!(glass instanceof THREE.Mesh) || !door) continue;
      glass.geometry.computeBoundingBox();
      const sillY = glass.geometry.boundingBox?.min.y ?? 0;
      sideWindows.push({ node: glass, restY: glass.position.y, scaleY: glass.scale.y, sillY, door });
    }

    const steerFL = chassis.getObjectByName('corvette-steer-fl') ?? null;
    const steerFR = chassis.getObjectByName('corvette-steer-fr') ?? null;
    frontLeft = steerFL;
    frontRight = steerFR;

    spinPivots = [
      { node: chassis.getObjectByName('corvette-steer-fl-spin'), radius: 0.340 * STUDIO_CAR_SCALE },
      { node: chassis.getObjectByName('corvette-steer-fr-spin'), radius: 0.340 * STUDIO_CAR_SCALE },
      { node: chassis.getObjectByName('corvette-wheel-rl-spin'), radius: 0.362 * STUDIO_CAR_SCALE },
      { node: chassis.getObjectByName('corvette-wheel-rr-spin'), radius: 0.362 * STUDIO_CAR_SCALE },
    ].filter((item): item is { node: THREE.Object3D; radius: number } => Boolean(item.node));

    const pivotOwners = new Set([
      'corvette-door-l',
      'corvette-door-r',
      'corvette-hood',
      'corvette-rear-hatch',
      'corvette-roof',
      'corvette-steer-fl',
      'corvette-steer-fr',
    ]);

    const visit = (obj: THREE.Object3D, ownerName: string | null) => {
      const nextOwner = pivotOwners.has(obj.name) ? obj.name : ownerName;
      if (obj.name) nodes[obj.name] = obj;
      if (obj instanceof THREE.Mesh) {
        const meshName = obj.name || `corvette-part-${Object.keys(meshes).length}`;
        meshes[meshName] = obj;
        const firstMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
        const resolved = resolveToggleForMesh(meshName, nextOwner);
        meshToHitMeta.set(obj, {
          partName: resolved.label,
          jointId: resolved.jointId,
          materialName: firstMat?.name || 'corvette-pbr',
        });
        if (resolved.toggle) {
          meshToToggle.set(obj, resolved.toggle);
        }
      }
      for (const child of obj.children) visit(child, nextOwner);
    };
    visit(chassis, null);

    joints['corvette-chassis'] = {
      id: 'corvette-chassis',
      label: 'Gövde (Corvette E-Ray)',
      node: chassis,
      defaultA: [0, 0, 0],
      defaultSide: [0, 0, 0],
      minDeg: [-25, -180, -25],
      maxDeg: [25, 180, 25],
    };
    if (doorLPivot) {
      joints['corvette-door-l'] = {
        id: 'corvette-door-l',
        label: 'Sol Kapı (Sürücü)',
        node: doorLPivot,
        defaultA: [0, 0, 0],
        defaultSide: [0, -58, 0],
        minDeg: [0, -65, 0],
        maxDeg: [0, 0, 0],
      };
    }
    if (doorRPivot) {
      joints['corvette-door-r'] = {
        id: 'corvette-door-r',
        label: 'Sağ Kapı (Yolcu)',
        node: doorRPivot,
        defaultA: [0, 0, 0],
        defaultSide: [0, 58, 0],
        minDeg: [0, 0, 0],
        maxDeg: [0, 65, 0],
      };
    }
    if (hoodPivot) {
      joints['corvette-hood'] = {
        id: 'corvette-hood',
        label: 'Ön Kaput (Frunk)',
        node: hoodPivot,
        defaultA: [0, 0, 0],
        defaultSide: [-42, 0, 0],
        minDeg: [-48, 0, 0],
        maxDeg: [0, 0, 0],
      };
    }
    if (rearHatchPivot) {
      joints['corvette-rear-hatch'] = {
        id: 'corvette-rear-hatch',
        label: 'Arka Motor / Bagaj Kapağı',
        node: rearHatchPivot,
        defaultA: [0, 0, 0],
        defaultSide: [-44, 0, 0],
        minDeg: [-54, 0, 0],
        maxDeg: [0, 0, 0],
      };
    }
    if (roofPivot) {
      joints['corvette-roof'] = {
        id: 'corvette-roof',
        label: 'Açılır Tavan (HTC)',
        node: roofPivot,
        defaultA: [0, 0, 0],
        defaultSide: [0, 0, 0],
        minDeg: [-35, 0, 0],
        maxDeg: [35, 0, 0],
      };
    }
    if (steerFL) {
      joints['corvette-steer-fl'] = {
        id: 'corvette-steer-fl',
        label: 'Ön Sol Direksiyon',
        node: steerFL,
        defaultA: [0, 0, 0],
        defaultSide: [0, 22, 0],
        minDeg: [0, -30, 0],
        maxDeg: [0, 30, 0],
      };
    }
    if (steerFR) {
      joints['corvette-steer-fr'] = {
        id: 'corvette-steer-fr',
        label: 'Ön Sağ Direksiyon',
        node: steerFR,
        defaultA: [0, 0, 0],
        defaultSide: [0, 22, 0],
        minDeg: [0, -30, 0],
        maxDeg: [0, 30, 0],
      };
    }

    destructionGroups['corvette-chassis'] = [
      doorLPivot,
      doorRPivot,
      hoodPivot,
      rearHatchPivot,
      roofPivot,
    ].filter((n): n is THREE.Object3D => n !== null);

    applyPosePreset(initialPose);
    applyExplode(explodeFactor);
    onModelLoaded?.();
  });

  let activeClip: AnimationClipId = initialPose;
  const mixer = new THREE.AnimationMixer(root);
  const animator: CorvetteAnimator = {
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
    update: (deltaSec, elapsedSec, mechanicalDeltaSec = deltaSec) => {
      const alpha = 1 - Math.exp(-Math.min(0.1, mechanicalDeltaSec) * 9.5);
      const t = elapsedSec ?? 0;

      const tDoorL = THREE.MathUtils.degToRad(state.doorL ? -58 : 0);
      const tDoorR = THREE.MathUtils.degToRad(state.doorR ? 58 : 0);
      const tHood = THREE.MathUtils.degToRad(state.hood ? -42 : 0);
      const tSteer = THREE.MathUtils.degToRad(state.steerDeg);

      if (doorLPivot) doorLPivot.rotation.y = THREE.MathUtils.lerp(doorLPivot.rotation.y, tDoorL, alpha);
      if (doorRPivot) doorRPivot.rotation.y = THREE.MathUtils.lerp(doorRPivot.rotation.y, tDoorR, alpha);
      if (hoodPivot) hoodPivot.rotation.x = THREE.MathUtils.lerp(hoodPivot.rotation.x, tHood, alpha);
      const mechanicalStep = Math.max(0, mechanicalDeltaSec);
      const hatchStep = state.rearHatch
        ? mechanicalStep / REAR_HATCH_OPEN_SECONDS
        : -mechanicalStep / REAR_HATCH_CLOSE_SECONDS;
      manualHatchStroke = THREE.MathUtils.clamp(manualHatchStroke + hatchStep, 0, 1);
      steeringAngle = THREE.MathUtils.lerp(steeringAngle, tSteer, alpha);
      syncSteering();

      const travelStep = mechanicalStep / ROOF_TRAVEL_SECONDS;
      roofTravel = THREE.MathUtils.clamp(roofTravel + (state.roofClosed ? -travelStep : travelStep), 0, 1);
      syncHardtop();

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
      matHandles?.setLightsOn(state.lightsOn);
    }
    emitState();
  };

  const setAllOpen = (open: boolean) => {
    state.doorL = open;
    state.doorR = open;
    state.hood = open;
    state.rearHatch = open;
    state.roofClosed = !open;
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
    get materialsAll() {
      return matHandles?.materialsAll ?? [];
    },
    applyPosePreset,
    setExplodeFactor: applyExplode,
    setSpecialOption: (key, value) => {
      if (key === 'corvette-lights') {
        state.lightsOn = value;
        matHandles?.setLightsOn(value);
        emitState();
      }
    },
    resolveHitMeta: (hit: THREE.Intersection): HitSelectionMeta => {
      return meshToHitMeta.get(hit.object) ?? bodyMeta;
    },
    handleClickHit: (hit: THREE.Intersection) => {
      const toggle = meshToToggle.get(hit.object);
      if (!toggle) return false;
      togglePart(toggle);
      return true;
    },
    dispose: () => {
      animator.dispose();
      chassis.traverse((obj) => {
        if (obj instanceof THREE.Mesh) obj.geometry?.dispose();
      });
      matHandles?.dispose();
    },
  };

  return {
    root,
    runtime,
    animator,
    get ready() {
      return load();
    },
    togglePart,
    setAllOpen,
    setSteerDeg,
    getInteractiveState: () => ({ ...state }),
    createAnimatedExport: () => createCorvetteExport(chassis, exportRestTransforms),
    setOnStateChange: (cb) => {
      onStateChange = cb;
      cb({ ...state });
    },
    setOnModelLoaded: (cb) => {
      onModelLoaded = cb;
    },
  };
}
