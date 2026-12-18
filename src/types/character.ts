import type * as THREE from 'three';

export type CharacterId = 'robot' | 'luna' | 'kitsune' | 'quadrix' | 'quadrix-board' | 'corvette' | 'aurelia';
export type AnimationClipId = 'a-pose' | 'side-neutral' | 'idle' | 'walk' | 'wave' | 'hover';
export type PosePreset = 'a-pose' | 'side-neutral';
export type CameraPreset = 'front' | 'back' | 'right' | 'left' | 'hero';

export interface JointMeta {
  id: string;
  label: string;
  node: THREE.Object3D;
  defaultA: [number, number, number];
  defaultSide: [number, number, number];
  minDeg: [number, number, number];
  maxDeg: [number, number, number];
}

export interface HitSelectionMeta {
  partName: string;
  jointId: string | null;
  materialName: string;
}

export interface CharacterRuntime {
  nodes: Record<string, THREE.Object3D>;
  meshes: Record<string, THREE.Mesh>;
  sockets: Record<string, THREE.Object3D>;
  colliders: Record<string, { type: string; scale: [number, number, number] }>;
  destructionGroups: Record<string, THREE.Object3D[]>;
  joints: Record<string, JointMeta>;
  materialsAll: THREE.Material[];
  applyPosePreset: (preset: PosePreset) => void;
  setExplodeFactor: (factor: number) => void;
  setSpecialOption?: (key: string, value: boolean) => void;
  resolveHitMeta?: (hit: THREE.Intersection) => HitSelectionMeta;
  handleClickHit?: (hit: THREE.Intersection) => boolean;
  dispose: () => void;
}

export interface CharacterAnimator {
  mixer: THREE.AnimationMixer;
  activeId: AnimationClipId;
  playClip: (id: AnimationClipId, fadeSec?: number) => void;
  stopAll: () => void;
  update: (deltaSec: number, elapsedSec?: number) => void;
  dispose: () => void;
}

export interface CharacterEntry {
  id: CharacterId;
  label: string;
  badge: string;
  root: THREE.Group;
  runtime: CharacterRuntime;
  animator: CharacterAnimator;
  cameraFraming: {
    targetY: number;
    dist: number;
    heroPos: [number, number, number];
  };
  contactShadowConfig: {
    positions: [number, number, number][];
    size: [number, number];
  };
  specialToggle: {
    key: string;
    label: string;
    defaultChecked: boolean;
  };
}
