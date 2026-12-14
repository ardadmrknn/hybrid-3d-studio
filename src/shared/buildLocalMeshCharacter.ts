import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { prepareSkinnedMeshPicking } from './skinnedMeshPicking.ts';
import { loadOnDemand } from './loadOnDemand.ts';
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
  useAssetAnimations?: boolean;
}

export interface LocalMeshCharacterBuiltModel {
  root: THREE.Group;
  runtime: CharacterRuntime;
  animator: CharacterAnimator;
  ready: Promise<void>;
  setOnModelLoaded: (cb: () => void) => void;
}

interface BoneUiSpec {
  label: string;
  minDeg: [number, number, number];
  maxDeg: [number, number, number];
}

const BONE_UI_SPECS: Record<string, BoneUiSpec> = {
  hips: { label: 'Kalça / Pelvis', minDeg: [-45, -180, -45], maxDeg: [45, 180, 45] },
  spine: { label: 'Bel (Omurga)', minDeg: [-35, -45, -30], maxDeg: [45, 45, 30] },
  chest: { label: 'Göğüs', minDeg: [-30, -45, -25], maxDeg: [35, 45, 25] },
  neck: { label: 'Boyun', minDeg: [-30, -45, -25], maxDeg: [35, 45, 25] },
  head: { label: 'Kafa (Maske)', minDeg: [-40, -75, -35], maxDeg: [40, 75, 35] },
  shoulder_l: { label: 'Sol Köprücük', minDeg: [-25, -30, -25], maxDeg: [25, 30, 35] },
  upper_arm_l: { label: 'Sol Üst Kol', minDeg: [-130, -90, -55], maxDeg: [85, 90, 120] },
  forearm_l: { label: 'Sol Dirsek / Ön Kol', minDeg: [-125, -70, -45], maxDeg: [20, 70, 45] },
  hand_l: { label: 'Sol Bilek / El', minDeg: [-55, -45, -45], maxDeg: [55, 45, 45] },
  shoulder_r: { label: 'Sağ Köprücük', minDeg: [-25, -30, -35], maxDeg: [25, 30, 25] },
  upper_arm_r: { label: 'Sağ Üst Kol', minDeg: [-130, -90, -120], maxDeg: [85, 90, 55] },
  forearm_r: { label: 'Sağ Dirsek / Ön Kol', minDeg: [-125, -70, -45], maxDeg: [20, 70, 45] },
  hand_r: { label: 'Sağ Bilek / El', minDeg: [-55, -45, -45], maxDeg: [55, 45, 45] },
  thigh_l: { label: 'Sol Uyluk', minDeg: [-85, -45, -35], maxDeg: [65, 45, 55] },
  shin_l: { label: 'Sol Diz', minDeg: [-15, -25, -15], maxDeg: [115, 25, 15] },
  foot_l: { label: 'Sol Ayak Bileği', minDeg: [-45, -30, -25], maxDeg: [50, 30, 25] },
  thigh_r: { label: 'Sağ Uyluk', minDeg: [-85, -45, -55], maxDeg: [65, 45, 35] },
  shin_r: { label: 'Sağ Diz', minDeg: [-15, -25, -15], maxDeg: [115, 25, 15] },
  foot_r: { label: 'Sağ Ayak Bileği', minDeg: [-45, -30, -25], maxDeg: [50, 30, 25] },
};

const ASSET_BONE_LABELS: Record<string, string> = {
  hips: 'Kalça / Pelvis',
  spine: 'Bel / Spine',
  chest: 'Göğüs / Chest',
  neck: 'Boyun / Neck',
  head: 'Baş / Head',
  shoulder_l: 'Sol Köprücük / Left Clavicle',
  upper_arm_l: 'Sol Üst Kol / Left Upper Arm',
  forearm_l: 'Sol Dirsek / Left Elbow',
  hand_l: 'Sol Bilek / Left Wrist',
  shoulder_r: 'Sağ Köprücük / Right Clavicle',
  upper_arm_r: 'Sağ Üst Kol / Right Upper Arm',
  forearm_r: 'Sağ Dirsek / Right Elbow',
  hand_r: 'Sağ Bilek / Right Wrist',
  thigh_l: 'Sol Uyluk / Left Thigh',
  shin_l: 'Sol Diz / Left Knee',
  foot_l: 'Sol Ayak Bileği / Left Ankle',
  thigh_r: 'Sağ Uyluk / Right Thigh',
  shin_r: 'Sağ Diz / Right Knee',
  foot_r: 'Sağ Ayak Bileği / Right Ankle',
};

/**
 * Loads a LocalMesh character GLB. Authored clips use the original bone hierarchy.
 * Procedural clips use aligned bone controls or animate the body on an unrigged asset.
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
    useAssetAnimations = false,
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
  let activeSkinned: THREE.SkinnedMesh | null = null;
  const bonePivots: Record<string, THREE.Object3D> = {};
  const mixer = new THREE.AnimationMixer(root);
  const assetClips = new Map<string, THREE.AnimationClip>();
  let assetAction: THREE.AnimationAction | null = null;

  const resetBonePivots = () => {
    for (const piv of Object.values(bonePivots)) {
      piv.rotation.set(0, 0, 0);
    }
  };

  const setBoneDeg = (boneName: string, rx: number, ry: number, rz: number) => {
    const piv = bonePivots[boneName];
    if (!piv) return;
    piv.rotation.set(
      THREE.MathUtils.degToRad(rx),
      THREE.MathUtils.degToRad(ry),
      THREE.MathUtils.degToRad(rz),
      'XYZ',
    );
  };

  const registerBoneControl = (boneName: string, node: THREE.Object3D) => {
    const id = `${idPrefix}-${boneName}`;
    bonePivots[boneName] = node;
    nodes[id] = node;
    const ui = BONE_UI_SPECS[boneName];
    if (!ui) return;
    const assetElbow = useAssetAnimations && boneName.startsWith('forearm_');
    joints[id] = {
      id,
      label: useAssetAnimations ? ASSET_BONE_LABELS[boneName] : ui.label,
      node,
      defaultA: [0, 0, 0],
      defaultSide: [0, 0, 0],
      minDeg: assetElbow ? [-75, -45, -80] : ui.minDeg,
      maxDeg: assetElbow ? [65, 45, 80] : ui.maxDeg,
    };
  };

  /**
   * Inserts world-aligned control pivots around each exported THREE.Bone while preserving
   * exact bind-pose world transforms (`parentWorld^-1 * ctrlPivot * boneWorld = boneWorld`).
   */
  const installBonePivots = (skinned: THREE.SkinnedMesh) => {
    activeSkinned = skinned;
    skinned.updateMatrixWorld(true);
    const bones = skinned.skeleton?.bones ?? [];
    if (!bones.length) return;

    // Record bind-pose world quaternions before altering parent hierarchy
    const bindWorldQuats = new Map<THREE.Bone, THREE.Quaternion>();
    for (const bone of bones) {
      const q = new THREE.Quaternion();
      bone.getWorldQuaternion(q);
      bindWorldQuats.set(bone, q);
    }

    // Order parent-before-child so ancestor wrappers exist first
    const ordered: THREE.Bone[] = [];
    const seen = new Set<THREE.Bone>();
    const visit = (b: THREE.Bone) => {
      if (seen.has(b)) return;
      if (b.parent && (b.parent as THREE.Bone).isBone) {
        visit(b.parent as THREE.Bone);
      }
      seen.add(b);
      ordered.push(b);
    };
    bones.forEach(visit);

    const tmpParentWorld = new THREE.Quaternion();
    for (const bone of ordered) {
      const parent = bone.parent;
      if (!parent) continue;

      const boneWorldQuat = bindWorldQuats.get(bone)!;
      if ((parent as THREE.Bone).isBone) {
        tmpParentWorld.copy(bindWorldQuats.get(parent as THREE.Bone)!);
      } else {
        parent.getWorldQuaternion(tmpParentWorld);
      }

      const alignGroup = new THREE.Group();
      alignGroup.name = `${idPrefix}-align-${bone.name}`;
      alignGroup.position.copy(bone.position);
      alignGroup.quaternion.copy(tmpParentWorld).invert();

      const ctrlPivot = new THREE.Group();
      ctrlPivot.name = `${idPrefix}-${bone.name}`;

      const offsetGroup = new THREE.Group();
      offsetGroup.name = `${idPrefix}-offset-${bone.name}`;
      offsetGroup.quaternion.copy(boneWorldQuat);

      const childIdx = parent.children.indexOf(bone);
      parent.add(alignGroup);
      if (childIdx >= 0 && childIdx < parent.children.length - 1) {
        // Keep stable sibling order
        parent.children.splice(childIdx, 0, parent.children.pop()!);
      }
      alignGroup.add(ctrlPivot);
      ctrlPivot.add(offsetGroup);

      bone.position.set(0, 0, 0);
      bone.quaternion.identity();
      offsetGroup.add(bone);

      registerBoneControl(bone.name, ctrlPivot);
    }
    root.updateMatrixWorld(true);
  };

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
      m.frustumCulled = false;
      meshes[meshName] = m;
      meshIdx += 1;

      if ((m as THREE.SkinnedMesh).isSkinnedMesh && !activeSkinned) {
        const skinned = m as THREE.SkinnedMesh;
        if (useAssetAnimations) {
          activeSkinned = skinned;
          // Authored bones start at identity. Keep their hierarchy for the GLB tracks.
          for (const bone of skinned.skeleton.bones) registerBoneControl(bone.name, bone);
          skinned.computeBoundingSphere();
          // Picking must reach the waving hand beyond the bind-pose bounds.
          if (!skinned.boundingBox) skinned.computeBoundingBox();
          const margin = (skinned.boundingBox.max.y - skinned.boundingBox.min.y) * 0.18;
          skinned.boundingSphere.radius += margin;
          skinned.boundingBox.expandByScalar(margin);
        } else {
          installBonePivots(skinned);
        }
        prepareSkinnedMeshPicking(skinned);
      }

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
    resetBonePivots();
    bodyPivot.position.set(0, explodeFactor * 0.08, 0);
    bodyPivot.rotation.set(0, preset === 'side-neutral' ? THREE.MathUtils.degToRad(-18) : 0, 0);
    if (preset === 'side-neutral' && !useAssetAnimations && Object.keys(bonePivots).length) {
      setBoneDeg('upper_arm_l', 0, 0, -14);
      setBoneDeg('upper_arm_r', 0, 0, 14);
      setBoneDeg('forearm_l', -12, 0, 0);
      setBoneDeg('forearm_r', -12, 0, 0);
    }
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

    // Pick dominant rigged bone under clicked triangle vertex
    const skinned = m as THREE.SkinnedMesh;
    if (skinned.isSkinnedMesh && skinned.skeleton && hit.face) {
      const si = skinned.geometry.getAttribute('skinIndex');
      const sw = skinned.geometry.getAttribute('skinWeight');
      if (si && sw) {
        const vi = hit.face.a;
        let bestIdx = si.getX(vi);
        let bestW = sw.getX(vi);
        const candidates: [number, number][] = [
          [si.getY(vi), sw.getY(vi)],
          [si.getZ(vi), sw.getZ(vi)],
          [si.getW(vi), sw.getW(vi)],
        ];
        for (const [bi, bw] of candidates) {
          if (bw > bestW) {
            bestW = bw;
            bestIdx = bi;
          }
        }
        const bone = skinned.skeleton.bones[bestIdx];
        const jId = bone ? `${idPrefix}-${bone.name}` : null;
        if (jId && joints[jId]) {
          return {
            partName: `${idPrefix}-${bone.name}`,
            jointId: jId,
            materialName: matName,
          };
        }
      }
    }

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

  const load = loadOnDemand(async () => {
    const gltf = await loader.loadAsync(glbUrl);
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
    if (useAssetAnimations) {
      for (const clip of gltf.animations) assetClips.set(clip.name, clip);
    }
    applyPosePreset(initialPose);
    if (useAssetAnimations) animator.playClip(activeId);
    onModelLoaded?.();
  });

  const applyClipPose = (id: AnimationClipId, t: number) => {
    const baseY = explodeFactor * 0.08;
    const spin = turntableEnabled ? t * 0.55 : 0;

    if (useAssetAnimations) {
      bodyPivot.position.set(0, baseY, 0);
      bodyPivot.rotation.set(0, spin + (id === 'side-neutral' ? THREE.MathUtils.degToRad(-18) : 0), 0);
      return;
    }

    const hasRig = activeSkinned !== null;
    if (id === 'a-pose') {
      resetBonePivots();
      bodyPivot.position.set(0, baseY, 0);
      bodyPivot.rotation.set(0, spin, 0);
      return;
    }
    if (id === 'side-neutral') {
      resetBonePivots();
      bodyPivot.position.set(0, baseY, 0);
      bodyPivot.rotation.set(0, THREE.MathUtils.degToRad(-18) + spin, 0);
      if (hasRig) {
        setBoneDeg('upper_arm_l', 0, 0, -14);
        setBoneDeg('upper_arm_r', 0, 0, 14);
        setBoneDeg('forearm_l', -12, 0, 0);
        setBoneDeg('forearm_r', -12, 0, 0);
      }
      return;
    }

    if (!hasRig) {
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
      bodyPivot.position.set(0, 0.065 + baseY + Math.sin(t * 2.4) * 0.024, 0);
      bodyPivot.rotation.set(
        0.03 + Math.sin(t * 1.7) * 0.03,
        turntableEnabled ? t * 0.75 : Math.sin(t * 0.9) * 0.22,
        Math.cos(t * 1.5) * 0.03,
      );
      return;
    }

    // Rigged skeletal animation clips
    resetBonePivots();
    if (id === 'idle') {
      const breath = Math.sin(t * 2.1);
      bodyPivot.position.set(0, baseY, 0);
      bodyPivot.rotation.set(0, turntableEnabled ? t * 0.45 : 0, 0);
      setBoneDeg('chest', breath * 2.2, Math.sin(t * 0.8) * 4, 0);
      setBoneDeg('head', -2 + breath * 1.8, Math.sin(t * 0.7) * 12, Math.sin(t * 0.5) * 2.5);
      setBoneDeg('upper_arm_l', breath * 2.5, 0, -10 + breath * 2);
      setBoneDeg('upper_arm_r', -breath * 2.0, 0, 10 - breath * 2);
      setBoneDeg('forearm_l', -12 - breath * 2, 0, 0);
      setBoneDeg('forearm_r', -12 - breath * 2, 0, 0);
      return;
    }
    if (id === 'walk') {
      const w = t * 4.4;
      const s = Math.sin(w);
      const liftL = Math.max(0, -s);
      const liftR = Math.max(0, s);
      bodyPivot.position.set(0, baseY + Math.abs(Math.sin(w)) * 0.014, 0);
      bodyPivot.rotation.set(0, turntableEnabled ? t * 0.48 : 0, 0);
      setBoneDeg('hips', 0, s * 6, s * 2.5);
      setBoneDeg('chest', 4, -s * 8, -s * 2);
      setBoneDeg('head', -3, s * 4, 0);
      setBoneDeg('thigh_l', -s * 28, 0, 2);
      setBoneDeg('shin_l', 8 + liftL * 42, 0, 0);
      setBoneDeg('foot_l', -s * 12 - liftL * 10, 0, 0);
      setBoneDeg('thigh_r', s * 28, 0, -2);
      setBoneDeg('shin_r', 8 + liftR * 42, 0, 0);
      setBoneDeg('foot_r', s * 12 - liftR * 10, 0, 0);
      setBoneDeg('upper_arm_l', s * 24, 0, -8);
      setBoneDeg('forearm_l', -16 - Math.max(0, -s) * 16, 0, 0);
      setBoneDeg('upper_arm_r', -s * 24, 0, 8);
      setBoneDeg('forearm_r', -16 - Math.max(0, s) * 16, 0, 0);
      return;
    }
    if (id === 'wave') {
      const wv = Math.sin(t * 5.2);
      bodyPivot.position.set(0, baseY, 0);
      bodyPivot.rotation.set(0, turntableEnabled ? t * 0.45 : -0.1, 0);
      setBoneDeg('chest', -3, -6, -4);
      setBoneDeg('head', 4, -14, 12);
      // Split lift across clavicle + upper_arm with zero Y twist to prevent sleeve candy-wrapper pinch
      setBoneDeg('shoulder_l', -6, 0, 22);
      setBoneDeg('upper_arm_l', -24, 0, 68);
      setBoneDeg('forearm_l', -56 + wv * 8, 0, wv * 18);
      setBoneDeg('hand_l', 0, 0, wv * 14);
      setBoneDeg('upper_arm_r', 6, 0, 10);
      setBoneDeg('forearm_r', -16, 0, 0);
      return;
    }
    // hover
    const h = Math.sin(t * 2.5);
    bodyPivot.position.set(0, 0.075 + baseY + h * 0.024, 0);
    bodyPivot.rotation.set(0, turntableEnabled ? t * 0.72 : Math.sin(t * 0.9) * 0.16, 0);
    setBoneDeg('spine', 6 + h * 2, 0, 0);
    setBoneDeg('head', -6, Math.sin(t * 1.1) * 10, 0);
    setBoneDeg('thigh_l', -24 + h * 4, 0, 6);
    setBoneDeg('shin_l', 38 + h * 6, 0, 0);
    setBoneDeg('foot_l', 18, 0, 0);
    setBoneDeg('thigh_r', -14 - h * 4, 0, -6);
    setBoneDeg('shin_r', 26 - h * 6, 0, 0);
    setBoneDeg('foot_r', 16, 0, 0);
    setBoneDeg('upper_arm_l', -18, 0, 26 + h * 5);
    setBoneDeg('forearm_l', -28, 0, 0);
    setBoneDeg('upper_arm_r', -18, 0, -26 - h * 5);
    setBoneDeg('forearm_r', -28, 0, 0);
  };

  const animator: CharacterAnimator = {
    mixer,
    get activeId() {
      return activeId;
    },
    playClip: (id: AnimationClipId) => {
      if (useAssetAnimations) {
        mixer.stopAllAction();
        resetBonePivots();
        const clip = assetClips.get(id);
        assetAction = clip ? mixer.clipAction(clip).reset().play() : null;
        mixer.update(0);
      }
      activeId = id;
      animPhase = 0;
      applyClipPose(id, 0);
    },
    stopAll: () => {
      // The studio suspends updates in manual mode and keeps the sampled pose.
      if (assetAction) assetAction.paused = true;
      else mixer.stopAllAction();
    },
    update: (deltaSec: number) => {
      animPhase += deltaSec;
      if (assetAction) mixer.update(deltaSec);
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
    get ready() {
      return load();
    },
    setOnModelLoaded: (cb) => {
      onModelLoaded = cb;
    },
  };
}
