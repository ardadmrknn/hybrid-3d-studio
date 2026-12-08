import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type {
  AnimationClipId,
  CharacterAnimator,
  CharacterRuntime,
  HitSelectionMeta,
  JointMeta,
  PosePreset,
} from '../types/character.ts';

export interface LocalMeshCharacterOptions {
  initialPose?: PosePreset;
  wireframe?: boolean;
}

export interface LocalMeshCharacterSpec {
  idPrefix: string;
  displayName: string;
  modelRelPath: string;
  targetHeight?: number;
  roughness?: number;
  metalness?: number;
  envMapIntensity?: number;
  colliderScale?: [number, number, number];
}

export interface LocalMeshCharacterBuiltModel {
  root: THREE.Group;
  runtime: CharacterRuntime;
  animator: CharacterAnimator;
  ready: Promise<void>;
  setOnModelLoaded: (cb: () => void) => void;
}

/**
 * Loads a 4-view LocalMesh Engine GLB character via GLTFLoader, normalizes its height and
 * ground placement, calibrates PBR surface properties for matte/satin studio lighting, and
 * wires studio joints, hit selection, wireframe toggle, turntable rotation, and preview clips.
 */
export function createLocalMeshCharacterModel(
  spec: LocalMeshCharacterSpec,
  opts: LocalMeshCharacterOptions = {},
): LocalMeshCharacterBuiltModel {
  const {
    idPrefix,
    displayName,
    modelRelPath,
    targetHeight = 0.96,
    roughness = 0.88,
    metalness = 0.0,
    envMapIntensity = 0.3,
    colliderScale = [0.16, 0.96, 0.14],
  } = spec;

  const initialPose: PosePreset = opts.initialPose ?? 'a-pose';
  const wireframeEnabled = Boolean(opts.wireframe);
  let turntableEnabled = false;
  let explodeFactor = 0;
  let onModelLoaded: (() => void) | null = null;

  const rootKey = `${idPrefix}-root`;
  const bodyKey = `${idPrefix}-body`;
  const assetKey = `${idPrefix}-localmesh-asset`;
  const defaultMatName = `${idPrefix}-localmesh-pbr`;

  const root = new THREE.Group();
  root.name = rootKey;

  const bodyPivot = new THREE.Group();
  bodyPivot.name = bodyKey;
  root.add(bodyPivot);

  const nodes: Record<string, THREE.Object3D> = {
    [rootKey]: root,
    [bodyKey]: bodyPivot,
  };
  const meshes: Record<string, THREE.Mesh> = {};
  const sockets: Record<string, THREE.Object3D> = {};
  const colliders: Record<string, { type: string; scale: [number, number, number] }> = {
    [bodyKey]: { type: 'capsule', scale: colliderScale },
  };
  const destructionGroups: Record<string, THREE.Object3D[]> = {};
  const materialsAll: THREE.Material[] = [];

  const joints: Record<string, JointMeta> = {
    [bodyKey]: {
      id: bodyKey,
      label: `${displayName} Gövde`,
      node: bodyPivot,
      defaultA: [0, 0, 0],
      defaultSide: [0, -18, 0],
      minDeg: [-45, -180, -45],
      maxDeg: [45, 180, 45],
    },
    [rootKey]: {
      id: rootKey,
      label: `${displayName} Kök (Yön / Eğim)`,
      node: root,
      defaultA: [0, 0, 0],
      defaultSide: [0, 0, 0],
      minDeg: [-45, -180, -45],
      maxDeg: [45, 180, 45],
    },
  };

  let loadedGroup: THREE.Object3D | null = null;

  const tuneMaterials = (obj: THREE.Object3D) => {
    materialsAll.length = 0;
    const seen = new Set<THREE.Material>();
    let meshIdx = 0;
    obj.traverse((child) => {
      const m = child as THREE.Mesh;
      if (!m.isMesh) return;
      const meshName = meshIdx === 0 ? `${idPrefix}-localmesh-mesh` : `${idPrefix}-localmesh-mesh-${meshIdx}`;
      m.name = meshName;
      m.castShadow = true;
      m.receiveShadow = true;
      meshes[meshName] = m;
      meshIdx += 1;

      const mats = Array.isArray(m.material) ? m.material : [m.material];
      mats.forEach((mat) => {
        if (!mat || seen.has(mat)) return;
        seen.add(mat);
        const std = mat as THREE.MeshStandardMaterial;
        if ('roughness' in std) std.roughness = roughness;
        if ('metalness' in std) std.metalness = metalness;
        if ('envMapIntensity' in std) std.envMapIntensity = envMapIntensity;
        if ('wireframe' in std) std.wireframe = wireframeEnabled;
        if (std.map) {
          std.map.anisotropy = 8;
        }
        std.side = THREE.DoubleSide;
        std.name = std.name || defaultMatName;
        std.needsUpdate = true;
        materialsAll.push(std);
      });
    });
  };

  const applyPosePreset = (preset: PosePreset) => {
    bodyPivot.position.set(0, explodeFactor * 0.08, 0);
    bodyPivot.rotation.set(0, preset === 'side-neutral' ? THREE.MathUtils.degToRad(-18) : 0, 0);
  };

  const setExplodeFactor = (factor: number) => {
    explodeFactor = THREE.MathUtils.clamp(factor, 0, 1);
    bodyPivot.position.y = explodeFactor * 0.08;
  };

  let activeId: AnimationClipId = initialPose;
  let animPhase = 0;

  const setSpecialOption = (key: string, value: boolean) => {
    if (key === 'turntable') {
      turntableEnabled = value;
      if (!value && activeId === 'a-pose') {
        bodyPivot.rotation.y = 0;
      }
    }
  };

  const resolveHitMeta = (hit: THREE.Intersection): HitSelectionMeta => {
    const m = hit.object as THREE.Mesh;
    const matName =
      (Array.isArray(m.material) ? m.material[0]?.name : m.material?.name) || defaultMatName;
    return {
      partName: `${idPrefix}-localmesh-body`,
      jointId: bodyKey,
      materialName: matName,
    };
  };

  const loader = new GLTFLoader();
  const baseUrl = import.meta.env.BASE_URL.endsWith('/')
    ? import.meta.env.BASE_URL
    : `${import.meta.env.BASE_URL}/`;
  const glbUrl = new URL(`${baseUrl}${modelRelPath}`, window.location.href).href;

  const ready = loader.loadAsync(glbUrl).then((gltf) => {
    const model = gltf.scene;
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const scale = size.y > 1e-4 ? targetHeight / size.y : 1;

    model.scale.setScalar(scale);
    model.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
    model.name = assetKey;

    loadedGroup = model;
    bodyPivot.add(model);
    nodes[assetKey] = model;

    tuneMaterials(model);
    applyPosePreset(initialPose);
    onModelLoaded?.();
  });

  const mixer = new THREE.AnimationMixer(root);

  const applyClipPose = (id: AnimationClipId, t: number) => {
    const baseY = explodeFactor * 0.08;
    const spin = turntableEnabled ? t * 0.55 : 0;
    if (id === 'a-pose') {
      bodyPivot.position.set(0, baseY, 0);
      bodyPivot.rotation.set(0, spin, 0);
      return;
    }
    if (id === 'side-neutral') {
      bodyPivot.position.set(0, baseY, 0);
      bodyPivot.rotation.set(0, THREE.MathUtils.degToRad(-18) + spin, 0);
      return;
    }
    if (id === 'idle') {
      bodyPivot.position.set(0, baseY + Math.sin(t * 2.1) * 0.005, 0);
      bodyPivot.rotation.set(
        Math.sin(t * 1.4) * 0.02,
        (turntableEnabled ? t * 0.45 : 0) + Math.sin(t * 0.9) * 0.14,
        Math.cos(t * 1.2) * 0.018,
      );
      return;
    }
    if (id === 'walk') {
      bodyPivot.position.set(0, baseY + Math.abs(Math.sin(t * 5.2)) * 0.016, 0);
      bodyPivot.rotation.set(
        0.04 + Math.sin(t * 5.2) * 0.025,
        (turntableEnabled ? t * 0.5 : 0) + Math.sin(t * 2.6) * 0.12,
        Math.sin(t * 2.6) * 0.03,
      );
      return;
    }
    if (id === 'wave') {
      bodyPivot.position.set(0, baseY + Math.sin(t * 2.8) * 0.006, 0);
      bodyPivot.rotation.set(
        -0.02 + Math.sin(t * 2.8) * 0.02,
        (turntableEnabled ? t * 0.45 : -0.16) + Math.sin(t * 1.8) * 0.10,
        Math.sin(t * 3.2) * 0.045,
      );
      return;
    }
    // hover
    bodyPivot.position.set(0, 0.065 + baseY + Math.sin(t * 2.4) * 0.024, 0);
    bodyPivot.rotation.set(
      0.03 + Math.sin(t * 1.7) * 0.03,
      turntableEnabled ? t * 0.75 : Math.sin(t * 0.9) * 0.22,
      Math.cos(t * 1.5) * 0.03,
    );
  };

  const animator: CharacterAnimator = {
    mixer,
    get activeId() {
      return activeId;
    },
    playClip: (id: AnimationClipId) => {
      activeId = id;
      animPhase = 0;
      applyClipPose(id, 0);
    },
    stopAll: () => {
      mixer.stopAllAction();
    },
    update: (deltaSec: number) => {
      animPhase += deltaSec;
      applyClipPose(activeId, animPhase);
    },
    dispose: () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
    },
  };

  const runtime: CharacterRuntime = {
    nodes,
    meshes,
    sockets,
    colliders,
    destructionGroups,
    joints,
    materialsAll,
    applyPosePreset,
    setExplodeFactor,
    setSpecialOption,
    resolveHitMeta,
    dispose: () => {
      if (loadedGroup) {
        loadedGroup.traverse((c) => {
          const m = c as THREE.Mesh;
          if (m.isMesh) {
            m.geometry.dispose();
          }
        });
      }
      for (const mat of materialsAll) {
        mat.dispose();
      }
    },
  };
  root.userData.sculptRuntime = runtime;

  return {
    root,
    runtime,
    animator,
    ready,
    setOnModelLoaded: (cb) => {
      onModelLoaded = cb;
    },
  };
}
