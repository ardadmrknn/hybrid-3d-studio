import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadStudioGltf } from '../shared/loadStudioGltf.ts';
import { loadOnDemand } from '../shared/loadOnDemand.ts';
import { modelAssetPaths } from '../shared/modelAssetPaths.ts';
import type {
  AnimationClipId,
  CharacterAnimator,
  CharacterRuntime,
  HitSelectionMeta,
  JointMeta,
  PosePreset,
} from '../types/character.ts';

export type AureliaPartToggle = 'doorL' | 'doorR' | 'hood' | 'hatch' | 'roof' | 'spoiler' | 'lights';

export interface AureliaInteractiveState {
  doorL: boolean;
  doorR: boolean;
  hood: boolean;
  hatch: boolean;
  roofClosed: boolean;
  spoilerRaised: boolean;
  spoiler: boolean;
  lightsOn: boolean;
  steerDeg: number;
}

interface AureliaAnimator extends CharacterAnimator {
  update: (deltaSec: number, elapsedSec?: number, mechanicalDeltaSec?: number) => void;
}

export interface AureliaBuiltModel {
  root: THREE.Group;
  runtime: CharacterRuntime;
  animator: AureliaAnimator;
  ready: Promise<void>;
  togglePart: (part: AureliaPartToggle) => void;
  setAllOpen: (open: boolean) => void;
  setSteerDeg: (deg: number) => void;
  getInteractiveState: () => AureliaInteractiveState;
  setOnStateChange: (cb: (state: AureliaInteractiveState) => void) => void;
  setOnModelLoaded: (cb: () => void) => void;
}

const CAR_SCALE = 0.48;
const DOOR_ANGLE = THREE.MathUtils.degToRad(62);
const HOOD_ANGLE = THREE.MathUtils.degToRad(-38);
const HATCH_ANGLE = THREE.MathUtils.degToRad(50);
const SPOILER_ANGLE = THREE.MathUtils.degToRad(16);

function setMaterialLights(root: THREE.Object3D, enabled: boolean) {
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      const name = material.name.toLowerCase();
      if (!name.includes('lamp')) continue;
      const physical = material as THREE.MeshStandardMaterial;
      physical.emissiveIntensity = enabled ? (name.includes('tail') ? 1.8 : 2.4) : 0.08;
    }
  });
}

export function createAureliaModel(opts?: { initialPose?: PosePreset }): AureliaBuiltModel {
  const initialPose = opts?.initialPose ?? 'a-pose';
  const root = new THREE.Group();
  root.name = 'aurelia-root';
  const placeholder = new THREE.Group();
  placeholder.name = 'aurelia-chassis';
  root.add(placeholder);

  const nodes: Record<string, THREE.Object3D> = {
    'aurelia-root': root,
    'aurelia-chassis': placeholder,
  };
  const meshes: Record<string, THREE.Mesh> = {};
  const sockets: Record<string, THREE.Object3D> = {};
  const colliders: Record<string, { type: string; scale: [number, number, number] }> = {
    'aurelia-chassis': { type: 'box', scale: [0.62, 1.18, 0.33] },
  };
  const destructionGroups: Record<string, THREE.Object3D[]> = {};
  const joints: Record<string, JointMeta> = {};
  const meshToHitMeta = new Map<THREE.Object3D, HitSelectionMeta>();
  const meshToToggle = new Map<THREE.Object3D, AureliaPartToggle>();
  const restPositions = new Map<string, THREE.Vector3>();
  const restRotations = new Map<string, THREE.Euler>();
  const state: AureliaInteractiveState = {
    doorL: false,
    doorR: false,
    hood: false,
    hatch: false,
    roofClosed: true,
    spoilerRaised: false,
    spoiler: false,
    lightsOn: true,
    steerDeg: 0,
  };
  let chassis: THREE.Object3D = placeholder;
  let onStateChange: ((next: AureliaInteractiveState) => void) | null = null;
  let onModelLoaded: (() => void) | null = null;
  let explodeFactor = 0;
  let steerAngle = 0;
  let activeClip: AnimationClipId = initialPose;
  let doorL: THREE.Object3D | null = null;
  let doorR: THREE.Object3D | null = null;
  let hood: THREE.Object3D | null = null;
  let hatch: THREE.Object3D | null = null;
  let spoiler: THREE.Object3D | null = null;
  let wheelFL: THREE.Object3D | null = null;
  let wheelFR: THREE.Object3D | null = null;
  let wheelRL: THREE.Object3D | null = null;
  let wheelRR: THREE.Object3D | null = null;
  let wheelSpin = 0;
  const authoredActions = new Map<string, THREE.AnimationAction>();

  const emitState = () => onStateChange?.({ ...state });
  const getNode = (name: string) => chassis.getObjectByName(name) ?? null;

  const syncPanels = () => {
    const setRotation = (node: THREE.Object3D | null, angle: number, axis: 'x' | 'y') => {
      if (!node) return;
      const rest = restRotations.get(node.name);
      if (rest) node.rotation.copy(rest);
      node.rotation[axis] += angle;
    };
    setRotation(doorL, state.doorL ? -DOOR_ANGLE : 0, 'y');
    setRotation(doorR, state.doorR ? DOOR_ANGLE : 0, 'y');
    setRotation(hood, state.hood ? HOOD_ANGLE : 0, 'x');
    setRotation(hatch, state.hatch ? HATCH_ANGLE : 0, 'x');
    setRotation(spoiler, state.spoilerRaised ? SPOILER_ANGLE : 0, 'x');
  };

  const syncSteering = () => {
    const left = wheelFL;
    const right = wheelFR;
    if (left) {
      const rest = restRotations.get(left.name);
      if (rest) {
        left.rotation.copy(rest);
        left.rotation.x += wheelSpin;
        left.rotation.y += steerAngle;
      }
    }
    if (right) {
      const rest = restRotations.get(right.name);
      if (rest) {
        right.rotation.copy(rest);
        right.rotation.x += wheelSpin;
        right.rotation.y += steerAngle;
      }
    }
    for (const wheel of [wheelRL, wheelRR]) {
      if (!wheel) continue;
      const rest = restRotations.get(wheel.name);
      if (!rest) continue;
      wheel.rotation.copy(rest);
      wheel.rotation.x += wheelSpin;
    }
  };

  const syncNonAuthoredWheels = () => {
    const right = wheelFR;
    if (right) {
      const rest = restRotations.get(right.name);
      if (rest) {
        right.rotation.copy(rest);
        right.rotation.x += wheelSpin;
        right.rotation.y += steerAngle;
      }
    }
    for (const wheel of [wheelRL, wheelRR]) {
      if (!wheel) continue;
      const rest = restRotations.get(wheel.name);
      if (!rest) continue;
      wheel.rotation.copy(rest);
      wheel.rotation.x += wheelSpin;
    }
  };

  const applyExplode = (factor: number) => {
    explodeFactor = THREE.MathUtils.clamp(factor, 0, 1);
    const move = (node: THREE.Object3D | null, x: number, y: number, z: number) => {
      if (!node) return;
      const rest = restPositions.get(node.name);
      if (!rest) return;
      node.position.set(rest.x + x * explodeFactor, rest.y + y * explodeFactor, rest.z + z * explodeFactor);
    };
    move(doorL, 0.18, 0, 0);
    move(doorR, -0.18, 0, 0);
    move(hood, 0, -0.04, 0.16);
    move(hatch, 0, 0.04, 0.16);
    move(spoiler, 0, 0.03, 0.10);
  };

  const applyPosePreset = (preset: PosePreset) => {
    chassis.position.set(0, 0, 0);
    chassis.rotation.set(0, 0, 0);
    state.doorL = preset === 'side-neutral';
    state.doorR = preset === 'side-neutral';
    state.hood = preset === 'side-neutral';
    state.hatch = preset === 'side-neutral';
    state.roofClosed = true;
    state.spoilerRaised = false;
    state.spoiler = false;
    state.steerDeg = preset === 'side-neutral' ? 16 : 0;
    steerAngle = THREE.MathUtils.degToRad(state.steerDeg);
    syncPanels();
    syncSteering();
    applyExplode(explodeFactor);
    emitState();
  };

  const syncAuthoredClip = () => {
    const selected = activeClip === 'idle'
      ? 'Aurelia_Showroom_Idle'
      : activeClip === 'walk'
        ? 'Aurelia_Wheel_Spin'
        : null;
    for (const [name, action] of authoredActions) {
      if (name === selected) {
        action.enabled = true;
        action.reset();
        action.setLoop(THREE.LoopRepeat, Infinity);
        action.play();
      } else {
        action.stop();
      }
    }
  };

  const loader = new GLTFLoader();
  const glbUrl = new URL(`${import.meta.env.BASE_URL}${modelAssetPaths.aurelia}`, window.location.href).href;
  const load = loadOnDemand(async () => {
    const gltf = await loadStudioGltf(loader, glbUrl);
    const loadedChassis = gltf.scene.getObjectByName('aurelia-chassis') ?? gltf.scene;
    root.remove(chassis);
    chassis = loadedChassis;
    chassis.name = 'aurelia-chassis';
    chassis.scale.setScalar(CAR_SCALE);
    chassis.position.set(0, 0, 0);
    root.add(chassis);
    for (const clip of gltf.animations) {
      authoredActions.set(clip.name, mixer.clipAction(clip, root));
    }
    for (const key of Object.keys(nodes)) delete nodes[key];
    for (const key of Object.keys(meshes)) delete meshes[key];
    for (const key of Object.keys(joints)) delete joints[key];
    nodes['aurelia-root'] = root;
    nodes['aurelia-chassis'] = chassis;
    doorL = getNode('aurelia-door-l');
    doorR = getNode('aurelia-door-r');
    hood = getNode('aurelia-hood');
    hatch = getNode('aurelia-hatch');
    spoiler = getNode('aurelia-rear-spoiler');
    wheelFL = getNode('aurelia-wheel-fl');
    wheelFR = getNode('aurelia-wheel-fr');
    wheelRL = getNode('aurelia-wheel-rl');
    wheelRR = getNode('aurelia-wheel-rr');
    for (const part of [doorL, doorR, hood, hatch, spoiler, wheelFL, wheelFR, wheelRL, wheelRR]) {
      if (!part) continue;
      restPositions.set(part.name, part.position.clone());
      restRotations.set(part.name, part.rotation.clone());
    }
    const pivotOwners = new Set([
      'aurelia-door-l', 'aurelia-door-r', 'aurelia-hood', 'aurelia-hatch',
      'aurelia-rear-spoiler', 'aurelia-wheel-fl', 'aurelia-wheel-fr', 'aurelia-wheel-rl', 'aurelia-wheel-rr',
    ]);
    const visit = (object: THREE.Object3D, owner: string | null) => {
      const nextOwner = pivotOwners.has(object.name) ? object.name : owner;
      if (object.name) nodes[object.name] = object;
      if (object instanceof THREE.Mesh) {
        const material = Array.isArray(object.material) ? object.material[0] : object.material;
        const toggle = nextOwner === 'aurelia-door-l' ? 'doorL'
          : nextOwner === 'aurelia-door-r' ? 'doorR'
            : nextOwner === 'aurelia-hood' ? 'hood'
              : nextOwner === 'aurelia-hatch' ? 'hatch'
                : nextOwner === 'aurelia-rear-spoiler' ? 'spoiler'
                  : undefined;
        meshes[object.name] = object;
        meshToHitMeta.set(object, {
          partName: object.name,
          jointId: nextOwner ?? 'aurelia-chassis',
          materialName: material?.name ?? 'aurelia-pbr',
        });
        if (toggle) meshToToggle.set(object, toggle);
      }
      for (const child of object.children) visit(child, nextOwner);
    };
    visit(chassis, null);
    const addJoint = (id: string, label: string, node: THREE.Object3D | null, minDeg: [number, number, number], maxDeg: [number, number, number]) => {
      if (!node) return;
      joints[id] = { id, label, node, defaultA: [0, 0, 0], defaultSide: [0, 0, 0], minDeg, maxDeg };
    };
    addJoint('aurelia-chassis', 'Aurelia GT-R Gövde / Body', chassis, [-25, -180, -25], [25, 180, 25]);
    addJoint('aurelia-door-l', 'Sol Kapı / Left Door', doorL, [0, -70, 0], [0, 0, 0]);
    addJoint('aurelia-door-r', 'Sağ Kapı / Right Door', doorR, [0, 0, 0], [0, 70, 0]);
    addJoint('aurelia-hood', 'Ön Kaput / Hood', hood, [-50, 0, 0], [0, 0, 0]);
    addJoint('aurelia-hatch', 'Arka Hatch / Liftgate', hatch, [0, 0, 0], [55, 0, 0]);
    addJoint('aurelia-rear-spoiler', 'Aktif Spoiler / Active Spoiler', spoiler, [-25, 0, 0], [0, 0, 0]);
    addJoint('aurelia-wheel-fl', 'Sol Ön Teker / Front Left Wheel', wheelFL, [0, -30, 0], [0, 30, 0]);
    addJoint('aurelia-wheel-fr', 'Sağ Ön Teker / Front Right Wheel', wheelFR, [0, -30, 0], [0, 30, 0]);
    destructionGroups['aurelia-chassis'] = [doorL, doorR, hood, hatch, spoiler].filter((part): part is THREE.Object3D => Boolean(part));
    setMaterialLights(chassis, state.lightsOn);
    applyPosePreset(initialPose);
    syncAuthoredClip();
    onModelLoaded?.();
  });

  const mixer = new THREE.AnimationMixer(root);
  const animator: AureliaAnimator = {
    mixer,
    get activeId() { return activeClip; },
    playClip: (id) => {
      activeClip = id;
      if (id === 'a-pose' || id === 'side-neutral') applyPosePreset(id);
      syncAuthoredClip();
    },
    stopAll: () => mixer.stopAllAction(),
    update: (deltaSec, elapsedSec, mechanicalDeltaSec = deltaSec) => {
      const alpha = 1 - Math.exp(-Math.min(0.1, Math.max(0, mechanicalDeltaSec)) * 10);
      const t = elapsedSec ?? 0;
      if (doorL) doorL.rotation.y = THREE.MathUtils.lerp(doorL.rotation.y, state.doorL ? -DOOR_ANGLE : 0, alpha);
      if (doorR) doorR.rotation.y = THREE.MathUtils.lerp(doorR.rotation.y, state.doorR ? DOOR_ANGLE : 0, alpha);
      if (hood) hood.rotation.x = THREE.MathUtils.lerp(hood.rotation.x, state.hood ? HOOD_ANGLE : 0, alpha);
      if (hatch) hatch.rotation.x = THREE.MathUtils.lerp(hatch.rotation.x, state.hatch ? HATCH_ANGLE : 0, alpha);
      if (spoiler) spoiler.rotation.x = THREE.MathUtils.lerp(spoiler.rotation.x, state.spoilerRaised ? SPOILER_ANGLE : 0, alpha);
      steerAngle = THREE.MathUtils.lerp(steerAngle, THREE.MathUtils.degToRad(state.steerDeg), alpha);
      syncSteering();
      const authoredWheelSpin = authoredActions.has('Aurelia_Wheel_Spin');
      if (activeClip === 'walk') {
        wheelSpin += deltaSec * 4.2;
        if (!authoredWheelSpin) syncSteering();
      } else if (activeClip === 'idle' && !authoredActions.has('Aurelia_Showroom_Idle')) {
        chassis.position.y = Math.sin(t * 2.2) * 0.0008;
      } else if (activeClip === 'hover') {
        chassis.rotation.y += deltaSec * 0.45;
      }
      mixer.update(deltaSec);
      if (activeClip === 'walk' && authoredWheelSpin) syncNonAuthoredWheels();
    },
    dispose: () => mixer.stopAllAction(),
  };
  const togglePart = (part: AureliaPartToggle) => {
    if (part === 'doorL') state.doorL = !state.doorL;
    else if (part === 'doorR') state.doorR = !state.doorR;
    else if (part === 'hood') state.hood = !state.hood;
    else if (part === 'hatch') state.hatch = !state.hatch;
    else if (part === 'roof') state.roofClosed = !state.roofClosed;
    else if (part === 'spoiler') { state.spoilerRaised = !state.spoilerRaised; state.spoiler = state.spoilerRaised; }
    else if (part === 'lights') { state.lightsOn = !state.lightsOn; setMaterialLights(chassis, state.lightsOn); }
    emitState();
  };
  const setAllOpen = (open: boolean) => {
    state.doorL = open; state.doorR = open; state.hood = open; state.hatch = open; state.roofClosed = !open; state.spoilerRaised = open; state.spoiler = open; emitState();
  };
  const setSteerDeg = (deg: number) => { state.steerDeg = THREE.MathUtils.clamp(deg, -28, 28); emitState(); };
  const runtime: CharacterRuntime = {
    nodes, meshes, sockets, colliders, destructionGroups, joints,
    get materialsAll() {
      const result: THREE.Material[] = [];
      for (const mesh of Object.values(meshes)) for (const material of (Array.isArray(mesh.material) ? mesh.material : [mesh.material])) result.push(material);
      return result;
    },
    applyPosePreset,
    setExplodeFactor: applyExplode,
    setSpecialOption: (key, value) => { if (key === 'aurelia-lights') { state.lightsOn = value; setMaterialLights(chassis, value); emitState(); } },
    resolveHitMeta: (hit) => meshToHitMeta.get(hit.object) ?? { partName: 'aurelia-chassis', jointId: 'aurelia-chassis', materialName: 'aurelia-deep-forest-green' },
    handleClickHit: (hit) => { const toggle = meshToToggle.get(hit.object); if (!toggle) return false; togglePart(toggle); return true; },
    dispose: () => animator.dispose(),
  };
  return {
    root, runtime, animator,
    get ready() { return load(); },
    togglePart, setAllOpen, setSteerDeg,
    getInteractiveState: () => ({ ...state }),
    setOnStateChange: (callback) => { onStateChange = callback; callback({ ...state }); },
    setOnModelLoaded: (callback) => { onModelLoaded = callback; },
  };
}
