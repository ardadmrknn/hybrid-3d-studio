import * as THREE from 'three';
import type {
  AnimationClipId,
  CharacterAnimator,
  CharacterRuntime,
  HitSelectionMeta,
  JointMeta,
  PosePreset,
} from '../types/character.ts';
import {
  QUADRIX_PIECE_SPECS,
  createQuadrixMaterialSet,
  type QuadrixFilterId,
  type QuadrixPieceKey,
} from './materials.ts';
import { createSharedUnitGeometries } from './unitCellGeometry.ts';

const CELL_PITCH = 0.1615;
const CELL_SIZE = 0.158;
const CELL_BEVEL = 0.010; // ~6.3% planar 45° chamfer (matches reference sheets)

interface PieceTransformPose {
  pos: [number, number, number];
  scale: number;
  baseRotY: number;
}

const SHOWCASE_LAYOUT: Record<QuadrixPieceKey, PieceTransformPose> = {
  j: { pos: [-0.30, 0.21, 0.10], scale: 0.92, baseRotY: 0.08 },
  l: { pos: [0.30, 0.21, 0.10], scale: 0.92, baseRotY: -0.08 },
  t: { pos: [-0.28, 0.55, -0.04], scale: 0.92, baseRotY: 0.06 },
  o: { pos: [0.28, 0.55, -0.04], scale: 0.92, baseRotY: -0.06 },
  i: { pos: [0.0, 0.86, -0.14], scale: 0.92, baseRotY: 0.0 },
};

const SOLO_LAYOUT: Record<QuadrixPieceKey, PieceTransformPose> = {
  t: { pos: [0, 0.48, 0], scale: 1.32, baseRotY: 0 },
  j: { pos: [0, 0.48, 0], scale: 1.32, baseRotY: 0 },
  l: { pos: [0, 0.48, 0], scale: 1.32, baseRotY: 0 },
  o: { pos: [0, 0.48, 0], scale: 1.44, baseRotY: 0 },
  i: { pos: [0, 0.48, 0], scale: 1.24, baseRotY: 0 },
};

export interface QuadrixBuiltModel {
  root: THREE.Group;
  runtime: CharacterRuntime;
  animator: CharacterAnimator;
  setPieceFilter: (filter: QuadrixFilterId) => void;
  getPieceFilter: () => QuadrixFilterId;
}

/**
 * Builds the 5-piece Quadrix Lit Tech Glass 3D showcase + individual isolatable
 * T, J, L, O, I tetromino rigs sharing procedural geometry and CanvasTexture PBR maps.
 */
export function createQuadrixPiecesModel(opts?: {
  initialPose?: PosePreset;
  initialFilter?: QuadrixFilterId;
  wireframe?: boolean;
}): QuadrixBuiltModel {
  const initialPose: PosePreset = opts?.initialPose ?? 'a-pose';
  let activeFilter: QuadrixFilterId = opts?.initialFilter ?? 'all';
  let neonPulseEnabled = true;

  const mats = createQuadrixMaterialSet(Boolean(opts?.wireframe));
  const geos = createSharedUnitGeometries(CELL_SIZE, CELL_BEVEL);

  const root = new THREE.Group();
  root.name = 'quadrix-root';

  const nodes: Record<string, THREE.Object3D> = { 'quadrix-root': root };
  const meshes: Record<string, THREE.Mesh> = {};
  const sockets: Record<string, THREE.Object3D> = {};
  const colliders: Record<string, { type: string; scale: [number, number, number] }> = {};
  const destructionGroups: Record<string, THREE.Object3D[]> = {};
  const joints: Record<string, JointMeta> = {};

  interface PieceBuildState {
    key: QuadrixPieceKey;
    group: THREE.Group;
    cellGroups: { node: THREE.Group; restPos: THREE.Vector3 }[];
    basePos: THREE.Vector3;
    baseScale: number;
    baseRotY: number;
    meshMeta: HitSelectionMeta;
  }

  const pieceStates = {} as Record<QuadrixPieceKey, PieceBuildState>;
  const meshToHitMeta = new Map<THREE.Object3D, HitSelectionMeta>();

  (Object.keys(QUADRIX_PIECE_SPECS) as QuadrixPieceKey[]).forEach((key) => {
    const spec = QUADRIX_PIECE_SPECS[key];
    const bundle = mats.pieces[key];
    const pieceId = `quadrix-piece-${key}`;
    const pieceGroup = new THREE.Group();
    pieceGroup.name = pieceId;
    root.add(pieceGroup);
    nodes[pieceId] = pieceGroup;

    // Anchor centroid cleanly at origin of pieceGroup so gizmo & rotation spin evenly
    let cx = 0;
    let cy = 0;
    for (const [gx, gy] of spec.gridCells) {
      cx += gx;
      cy += gy;
    }
    cx = (cx / spec.gridCells.length) * CELL_PITCH;
    cy = (cy / spec.gridCells.length) * CELL_PITCH;

    const meta: HitSelectionMeta = {
      partName: spec.titleTr,
      jointId: pieceId,
      materialName: `QUADRIX_LIT_TECH (${spec.hex})`,
    };
    const cellGroups: { node: THREE.Group; restPos: THREE.Vector3 }[] = [];

    spec.gridCells.forEach(([gx, gy], idx) => {
      const cellPos = new THREE.Vector3(gx * CELL_PITCH - cx, gy * CELL_PITCH - cy, 0);
      const cellGroup = new THREE.Group();
      cellGroup.name = `quadrix-${key}-cell-${idx}`;
      cellGroup.position.copy(cellPos);
      pieceGroup.add(cellGroup);

      const coreMesh = new THREE.Mesh(geos.smokedCore, bundle.smokedCore);
      coreMesh.name = `quadrix-${key}-cell-${idx}-core`;
      coreMesh.castShadow = true;
      coreMesh.receiveShadow = true;

      const glassMesh = new THREE.Mesh(geos.glassShell, bundle.outerShell);
      glassMesh.name = `quadrix-${key}-cell-${idx}-glass`;
      glassMesh.castShadow = true;
      glassMesh.receiveShadow = true;

      const rimMesh = new THREE.Mesh(geos.neonFrameLoops, bundle.neonRim);
      rimMesh.name = `quadrix-${key}-cell-${idx}-rim`;
      rimMesh.renderOrder = 2;

      glassMesh.renderOrder = 1;
      cellGroup.add(coreMesh, rimMesh, glassMesh);
      const glassId = glassMesh.name;
      meshes[glassId] = glassMesh;
      meshToHitMeta.set(glassMesh, meta);
      meshToHitMeta.set(coreMesh, meta);
      meshToHitMeta.set(rimMesh, meta);

      cellGroups.push({ node: cellGroup, restPos: cellPos.clone() });
    });

    // Recessed dark mechanical couplers linking touching neighbors cleanly inside seams
    for (let a = 0; a < spec.gridCells.length; a++) {
      for (let b = a + 1; b < spec.gridCells.length; b++) {
        const [ax, ay] = spec.gridCells[a];
        const [bx, by] = spec.gridCells[b];
        const dx = Math.abs(bx - ax);
        const dy = Math.abs(by - ay);
        if (Math.abs(Math.hypot(dx, dy) - 1) < 0.01) {
          const midX = ((ax + bx) * 0.5) * CELL_PITCH - cx;
          const midY = ((ay + by) * 0.5) * CELL_PITCH - cy;
          const seamMesh = new THREE.Mesh(geos.seamBar, mats.seamCollar);
          seamMesh.name = `quadrix-${key}-seam-${a}-${b}`;
          seamMesh.position.set(midX, midY, 0);
          seamMesh.scale.set(
            dx > 0.5 ? 0.024 : 0.114,
            dy > 0.5 ? 0.024 : 0.114,
            0.114,
          );
          seamMesh.userData.explodeWithParent = true;
          pieceGroup.add(seamMesh);
          meshToHitMeta.set(seamMesh, meta);
        }
      }
    }
    if (key === 'o') {
      const centerHub = new THREE.Mesh(geos.seamBar, mats.seamCollar);
      centerHub.name = 'quadrix-o-center-hub';
      centerHub.scale.set(0.044, 0.044, 0.114);
      centerHub.userData.explodeWithParent = true;
      pieceGroup.add(centerHub);
      meshToHitMeta.set(centerHub, meta);
    }

    const pieceSocket = new THREE.Object3D();
    pieceSocket.name = `${pieceId}-socket`;
    pieceGroup.add(pieceSocket);
    sockets[pieceSocket.name] = pieceSocket;

    colliders[pieceId] = { type: 'box', scale: [0.5, 0.35, 0.2] };
    destructionGroups[pieceId] = cellGroups.map((c) => c.node);

    const layout = activeFilter === 'all' ? SHOWCASE_LAYOUT[key] : SOLO_LAYOUT[key];
    pieceGroup.position.set(...layout.pos);
    pieceGroup.scale.setScalar(layout.scale);
    pieceGroup.rotation.set(0, layout.baseRotY, 0);

    joints[pieceId] = {
      id: pieceId,
      label: spec.titleTr,
      node: pieceGroup,
      defaultA: [0, THREE.MathUtils.radToDeg(layout.baseRotY), 0],
      defaultSide: [0, 90, 0],
      minDeg: [-180, -180, -180],
      maxDeg: [180, 180, 180],
    };

    pieceStates[key] = {
      key,
      group: pieceGroup,
      cellGroups,
      basePos: new THREE.Vector3(...layout.pos),
      baseScale: layout.scale,
      baseRotY: layout.baseRotY,
      meshMeta: meta,
    };
  });

  const applyFilterLayout = (filter: QuadrixFilterId) => {
    activeFilter = filter;
    (Object.keys(pieceStates) as QuadrixPieceKey[]).forEach((key) => {
      const st = pieceStates[key];
      const layout = filter === 'all' ? SHOWCASE_LAYOUT[key] : SOLO_LAYOUT[key];
      const isVisible = filter === 'all' || filter === key;
      st.group.visible = isVisible;
      st.basePos.set(...layout.pos);
      st.baseScale = layout.scale;
      st.baseRotY = layout.baseRotY;
      st.group.position.copy(st.basePos);
      st.group.scale.setScalar(st.baseScale);

      const j = joints[`quadrix-piece-${key}`];
      j.defaultA = [0, THREE.MathUtils.radToDeg(layout.baseRotY), 0];
    });
  };

  let explodeFactor = 0;
  const setExplodeFactor = (factor: number) => {
    explodeFactor = THREE.MathUtils.clamp(factor, 0, 1);
    (Object.keys(pieceStates) as QuadrixPieceKey[]).forEach((key) => {
      const st = pieceStates[key];
      for (const c of st.cellGroups) {
        const dir = c.restPos.clone();
        if (dir.lengthSq() > 1e-6) dir.normalize();
        c.node.position.copy(c.restPos).addScaledVector(dir, explodeFactor * 0.14);
      }
      if (activeFilter === 'all') {
        const centerOut = st.basePos.clone().sub(new THREE.Vector3(0, 0.45, 0));
        st.group.position.copy(st.basePos).addScaledVector(centerOut, explodeFactor * 0.35);
      }
    });
  };

  let activeClip: AnimationClipId = initialPose;
  let elapsedAccum = 0;

  const applyPosePreset = (preset: PosePreset) => {
    (Object.keys(pieceStates) as QuadrixPieceKey[]).forEach((key) => {
      const st = pieceStates[key];
      st.group.position.copy(st.basePos);
      st.group.rotation.set(0, preset === 'side-neutral' ? Math.PI * 0.5 : st.baseRotY, 0);
    });
    if (explodeFactor > 0) setExplodeFactor(explodeFactor);
  };

  applyFilterLayout(activeFilter);
  applyPosePreset(initialPose);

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
      }
    },
    stopAll: () => {
      mixer.stopAllAction();
    },
    update: (deltaSec: number, elapsedSec?: number) => {
      elapsedAccum += deltaSec;
      const t = elapsedSec ?? elapsedAccum;
      const pulse = neonPulseEnabled ? 1.55 + Math.sin(t * 3.1) * 0.45 : 1.15;

      (Object.keys(pieceStates) as QuadrixPieceKey[]).forEach((key, idx) => {
        const st = pieceStates[key];
        mats.pieces[key].neonRim.emissiveIntensity = pulse;
        mats.pieces[key].smokedCore.emissiveIntensity = neonPulseEnabled ? 0.38 + Math.sin(t * 3.1 + idx) * 0.10 : 0.18;

        if (!st.group.visible) return;
        const phase = t + idx * 0.65;
        if (activeClip === 'idle') {
          st.group.position.y = st.basePos.y + Math.sin(phase * 1.8) * 0.022;
          st.group.rotation.set(Math.sin(phase * 1.2) * 0.06, st.baseRotY + Math.sin(phase * 0.9) * 0.18, 0);
        } else if (activeClip === 'walk') {
          st.group.position.y = st.basePos.y + Math.sin(phase * 2.2) * 0.015;
          st.group.rotation.set(0.18, t * 0.85 + st.baseRotY, Math.sin(phase * 1.4) * 0.05);
        } else if (activeClip === 'wave') {
          // Hard-drop arcade slam & snap bounce
          const cycle = (phase * 0.72) % 1;
          const drop = cycle < 0.75 ? Math.pow(cycle / 0.75, 2) * 0.02 : (1 - cycle) * 0.42;
          const bounce = Math.abs(Math.sin(cycle * Math.PI * 2)) * 0.04;
          st.group.position.y = st.basePos.y + drop + bounce;
          st.group.rotation.set(0, st.baseRotY + Math.sin(phase * 2.0) * 0.10, 0);
        } else if (activeClip === 'hover') {
          st.group.position.y = st.basePos.y + 0.045 + Math.sin(phase * 2.5) * 0.028;
          st.group.rotation.set(Math.sin(phase * 1.3) * 0.25, t * 1.15 + st.baseRotY, Math.cos(phase * 1.1) * 0.12);
        }
      });
    },
    dispose: () => {
      mixer.stopAllAction();
    },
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
      if (key === 'neon-pulse') {
        neonPulseEnabled = value;
      }
    },
    resolveHitMeta: (hit: THREE.Intersection): HitSelectionMeta => {
      return (
        meshToHitMeta.get(hit.object) ?? {
          partName: hit.object.name || 'quadrix-piece',
          jointId: null,
          materialName: 'QUADRIX_LIT_TECH',
        }
      );
    },
    dispose: () => {
      animator.dispose();
      geos.dispose();
      mats.dispose();
    },
  };

  return {
    root,
    runtime,
    animator,
    setPieceFilter: (filter: QuadrixFilterId) => {
      applyFilterLayout(filter);
      applyPosePreset(activeClip === 'side-neutral' ? 'side-neutral' : 'a-pose');
    },
    getPieceFilter: () => activeFilter,
  };
}
