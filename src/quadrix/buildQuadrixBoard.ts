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
  ALL_TETROMINO_SPECS,
  createQuadrixMaterialSet,
  type QuadrixTetrominoKey,
} from './materials.ts';
import { createSharedUnitGeometries } from './unitCellGeometry.ts';
import {
  BOARD_COLS,
  BOARD_ROWS,
  QuadrixTetrisEngine,
  getTetrominoPreviewCells,
  type TetrisSnapshot,
} from './tetrisEngine.ts';

const CELL_PITCH = 0.044;
const CELL_SIZE = 0.0422;
const CELL_BEVEL = 0.0028;
const BOARD_W = BOARD_COLS * CELL_PITCH;
const BOARD_H = BOARD_ROWS * CELL_PITCH;
const BOARD_CENTER_Y = 0.50;
const RAIL_THICK = 0.022;
const BOARD_DEPTH = 0.056;

interface PooledCell {
  group: THREE.Group;
  core: THREE.Mesh;
  rim: THREE.Mesh;
  glass: THREE.Mesh;
}

/**
 * Generates a crisp neon header label texture for the 3D HOLD / NEXT / QUADRIX plates.
 */
function createPanelLabelTexture(text: string, accentHex = '#00FFDD'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#080c1c';
  ctx.fillRect(0, 0, 256, 64);

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 248, 56);

  ctx.font = '700 28px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#e8f6ff';
  ctx.fillText(text, 128, 34);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export interface QuadrixBoardBuiltModel {
  root: THREE.Group;
  runtime: CharacterRuntime;
  animator: CharacterAnimator;
  engine: QuadrixTetrisEngine;
  syncVisuals: (force?: boolean) => void;
  setOnStateChange: (cb: (snap: TetrisSnapshot) => void) => void;
}

/**
 * Builds the playable 3D Quadrix 10x20 Classic arcade board with pooled Lit Tech Glass
 * cells, 3D Hold & 3-Next wings, neon cyan cabinet rails, ghost piece, and line-clear flash.
 */
export function createQuadrixBoardModel(opts?: {
  initialPose?: PosePreset;
  wireframe?: boolean;
}): QuadrixBoardBuiltModel {
  const initialPose: PosePreset = opts?.initialPose ?? 'a-pose';
  const wireframe = Boolean(opts?.wireframe);
  let showGhost = true;
  let onStateChange: ((snap: TetrisSnapshot) => void) | null = null;

  const engine = new QuadrixTetrisEngine();
  const mats = createQuadrixMaterialSet(wireframe);
  const geos = createSharedUnitGeometries(CELL_SIZE, CELL_BEVEL);
  const extraGeos: THREE.BufferGeometry[] = [];
  const extraMats: THREE.Material[] = [];
  const extraTex: THREE.Texture[] = [];

  const root = new THREE.Group();
  root.name = 'quadrix-board-root';

  const boardRig = new THREE.Group();
  boardRig.name = 'quadrix-board-cabinet';
  boardRig.position.set(0, BOARD_CENTER_Y, 0);
  root.add(boardRig);

  // Quadrix Classic palette (`mode_skins.py`: outer_bg #040610, grid #2a4e80, border #00FFDD)
  const cabinetMat = new THREE.MeshStandardMaterial({
    name: 'quadrix-cabinet-slate',
    color: new THREE.Color('#101628'),
    roughness: 0.42,
    metalness: 0.35,
    wireframe,
  });
  const wellBackMat = new THREE.MeshStandardMaterial({
    name: 'quadrix-well-backdrop',
    color: new THREE.Color('#060a18'),
    emissive: new THREE.Color('#0a1233'),
    emissiveIntensity: 0.36,
    roughness: 0.88,
    metalness: 0.04,
    wireframe,
  });
  const neonTrimMat = new THREE.MeshStandardMaterial({
    name: 'quadrix-board-neon-cyan',
    color: new THREE.Color('#00FFDD'),
    emissive: new THREE.Color('#00FFDD'),
    emissiveIntensity: 1.55,
    roughness: 0.18,
    metalness: 0.1,
    wireframe,
  });
  const ghostMat = new THREE.MeshBasicMaterial({
    name: 'quadrix-ghost-wire',
    color: new THREE.Color('#9beeff'),
    transparent: true,
    opacity: 0.36,
    wireframe: true,
  });
  const clearFlashMat = new THREE.MeshStandardMaterial({
    name: 'quadrix-clear-flash',
    color: new THREE.Color('#ffffff'),
    emissive: new THREE.Color('#8fffe9'),
    emissiveIntensity: 2.6,
    roughness: 0.1,
    wireframe,
  });
  const gridLineMat = new THREE.LineBasicMaterial({
    name: 'quadrix-grid-lines',
    color: new THREE.Color('#2a4e80'),
    transparent: true,
    opacity: 0.72,
  });
  extraMats.push(cabinetMat, wellBackMat, neonTrimMat, ghostMat, clearFlashMat, gridLineMat);

  const nodes: Record<string, THREE.Object3D> = {
    'quadrix-board-root': root,
    'quadrix-board-cabinet': boardRig,
  };
  const meshes: Record<string, THREE.Mesh> = {};
  const sockets: Record<string, THREE.Object3D> = {};
  const colliders: Record<string, { type: string; scale: [number, number, number] }> = {
    'quadrix-board-cabinet': { type: 'box', scale: [BOARD_W + 0.34, BOARD_H + 0.08, 0.08] },
  };
  const destructionGroups: Record<string, THREE.Object3D[]> = {};
  const meshToHitMeta = new Map<THREE.Object3D, HitSelectionMeta>();

  const registerFrameMesh = (
    name: string,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    parent: THREE.Object3D,
    pos: [number, number, number],
    meta: HitSelectionMeta,
  ): THREE.Mesh => {
    extraGeos.push(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.position.set(...pos);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    meshes[name] = mesh;
    meshToHitMeta.set(mesh, meta);
    return mesh;
  };

  const boardMeta: HitSelectionMeta = {
    partName: 'Quadrix 10×20 Oyun Tahtası',
    jointId: 'quadrix-board-cabinet',
    materialName: 'QUADRIX_CLASSIC_FRAME (#00FFDD)',
  };

  // Recessed dark navy well backdrop
  registerFrameMesh(
    'quadrix-well-back',
    new THREE.BoxGeometry(BOARD_W + 0.008, BOARD_H + 0.008, 0.014),
    wellBackMat,
    boardRig,
    [0, 0, -BOARD_DEPTH * 0.5 + 0.004],
    boardMeta,
  );

  // Outer 3D arcade rails (left, right, bottom, top)
  const sideRailGeo = new THREE.BoxGeometry(RAIL_THICK, BOARD_H + RAIL_THICK * 2, BOARD_DEPTH);
  const topBotRailGeo = new THREE.BoxGeometry(BOARD_W + RAIL_THICK * 2, RAIL_THICK, BOARD_DEPTH);
  registerFrameMesh('quadrix-rail-left', sideRailGeo, cabinetMat, boardRig, [-(BOARD_W + RAIL_THICK) * 0.5, 0, 0], boardMeta);
  registerFrameMesh('quadrix-rail-right', sideRailGeo.clone(), cabinetMat, boardRig, [(BOARD_W + RAIL_THICK) * 0.5, 0, 0], boardMeta);
  registerFrameMesh('quadrix-rail-bottom', topBotRailGeo, cabinetMat, boardRig, [0, -(BOARD_H + RAIL_THICK) * 0.5, 0], boardMeta);
  registerFrameMesh('quadrix-rail-top', topBotRailGeo.clone(), cabinetMat, boardRig, [0, (BOARD_H + RAIL_THICK) * 0.5, 0], boardMeta);

  // Neon cyan front edge accents around the 10x20 perimeter
  const trimZ = BOARD_DEPTH * 0.5 + 0.0015;
  const vTrimGeo = new THREE.BoxGeometry(0.0055, BOARD_H + 0.012, 0.004);
  const hTrimGeo = new THREE.BoxGeometry(BOARD_W + 0.016, 0.0055, 0.004);
  registerFrameMesh('quadrix-trim-l', vTrimGeo, neonTrimMat, boardRig, [-(BOARD_W * 0.5 + 0.004), 0, trimZ], boardMeta);
  registerFrameMesh('quadrix-trim-r', vTrimGeo.clone(), neonTrimMat, boardRig, [BOARD_W * 0.5 + 0.004, 0, trimZ], boardMeta);
  registerFrameMesh('quadrix-trim-b', hTrimGeo, neonTrimMat, boardRig, [0, -(BOARD_H * 0.5 + 0.004), trimZ], boardMeta);
  registerFrameMesh('quadrix-trim-t', hTrimGeo.clone(), neonTrimMat, boardRig, [0, BOARD_H * 0.5 + 0.004, trimZ], boardMeta);

  // Top QUADRIX marquee plaque
  const titleTex = createPanelLabelTexture('QUADRIX', '#00FFDD');
  extraTex.push(titleTex);
  const titleMat = new THREE.MeshBasicMaterial({ map: titleTex, wireframe });
  extraMats.push(titleMat);
  registerFrameMesh(
    'quadrix-marquee',
    new THREE.PlaneGeometry(0.22, 0.055),
    titleMat,
    boardRig,
    [0, BOARD_H * 0.5 + RAIL_THICK + 0.036, 0.016],
    boardMeta,
  );

  // Internal 10x20 grid lines (#2a4e80)
  const gridVerts: number[] = [];
  const gridZ = -BOARD_DEPTH * 0.5 + 0.012;
  for (let c = 0; c <= BOARD_COLS; c++) {
    const x = -BOARD_W * 0.5 + c * CELL_PITCH;
    gridVerts.push(x, -BOARD_H * 0.5, gridZ, x, BOARD_H * 0.5, gridZ);
  }
  for (let r = 0; r <= BOARD_ROWS; r++) {
    const y = -BOARD_H * 0.5 + r * CELL_PITCH;
    gridVerts.push(-BOARD_W * 0.5, y, gridZ, BOARD_W * 0.5, y, gridZ);
  }
  const gridGeo = new THREE.BufferGeometry();
  gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(gridVerts, 3));
  extraGeos.push(gridGeo);
  const gridLines = new THREE.LineSegments(gridGeo, gridLineMat);
  gridLines.name = 'quadrix-board-grid';
  boardRig.add(gridLines);

  // Left 3D Hold wing
  const holdWing = new THREE.Group();
  holdWing.name = 'quadrix-hold-wing';
  holdWing.position.set(-(BOARD_W * 0.5 + RAIL_THICK + 0.115), BOARD_H * 0.5 - 0.115, 0);
  boardRig.add(holdWing);
  nodes['quadrix-hold-wing'] = holdWing;

  const holdMeta: HitSelectionMeta = {
    partName: 'Saklanan Parça (HOLD)',
    jointId: 'quadrix-hold-wing',
    materialName: 'QUADRIX_PANEL_HOLD (#00FFDD)',
  };
  registerFrameMesh('quadrix-hold-box', new THREE.BoxGeometry(0.175, 0.175, 0.038), cabinetMat, holdWing, [0, 0, -0.008], holdMeta);
  registerFrameMesh('quadrix-hold-well', new THREE.BoxGeometry(0.155, 0.155, 0.012), wellBackMat, holdWing, [0, 0, 0.008], holdMeta);
  const holdLabelTex = createPanelLabelTexture('HOLD', '#00FFDD');
  extraTex.push(holdLabelTex);
  const holdLabelMat = new THREE.MeshBasicMaterial({ map: holdLabelTex, wireframe });
  extraMats.push(holdLabelMat);
  registerFrameMesh('quadrix-hold-label', new THREE.PlaneGeometry(0.14, 0.036), holdLabelMat, holdWing, [0, 0.112, 0.014], holdMeta);

  // Right 3D 3-Next wing
  const nextWing = new THREE.Group();
  nextWing.name = 'quadrix-next-wing';
  nextWing.position.set(BOARD_W * 0.5 + RAIL_THICK + 0.115, BOARD_H * 0.5 - 0.255, 0);
  boardRig.add(nextWing);
  nodes['quadrix-next-wing'] = nextWing;

  const nextMeta: HitSelectionMeta = {
    partName: 'Sıradaki 3 Parça (NEXT)',
    jointId: 'quadrix-next-wing',
    materialName: 'QUADRIX_PANEL_NEXT (#00FFDD)',
  };
  registerFrameMesh('quadrix-next-box', new THREE.BoxGeometry(0.175, 0.455, 0.038), cabinetMat, nextWing, [0, 0, -0.008], nextMeta);
  registerFrameMesh('quadrix-next-well', new THREE.BoxGeometry(0.155, 0.435, 0.012), wellBackMat, nextWing, [0, 0, 0.008], nextMeta);
  const nextLabelTex = createPanelLabelTexture('NEXT', '#00FFDD');
  extraTex.push(nextLabelTex);
  const nextLabelMat = new THREE.MeshBasicMaterial({ map: nextLabelTex, wireframe });
  extraMats.push(nextLabelMat);
  registerFrameMesh('quadrix-next-label', new THREE.PlaneGeometry(0.14, 0.036), nextLabelMat, nextWing, [0, 0.252, 0.014], nextMeta);

  // Pre-allocated pooled 3D cells (zero per-frame allocations)
  const makePooledCell = (namePrefix: string, parent: THREE.Object3D, scale = 1): PooledCell => {
    const g = new THREE.Group();
    g.name = namePrefix;
    g.scale.setScalar(scale);
    g.visible = false;

    const defaultBundle = mats.pieces.i;
    const core = new THREE.Mesh(geos.smokedCore, defaultBundle.smokedCore);
    core.name = `${namePrefix}-core`;
    const rim = new THREE.Mesh(geos.neonFrameLoops, defaultBundle.neonRim);
    rim.name = `${namePrefix}-rim`;
    rim.renderOrder = 2;
    const glass = new THREE.Mesh(geos.glassShell, defaultBundle.outerShell);
    glass.name = `${namePrefix}-glass`;
    glass.renderOrder = 1;

    g.add(core, rim, glass);
    parent.add(g);
    meshToHitMeta.set(glass, boardMeta);
    return { group: g, core, rim, glass };
  };

  const cellToWorld = (col: number, row: number): [number, number] => [
    -BOARD_W * 0.5 + (col + 0.5) * CELL_PITCH,
    BOARD_H * 0.5 - (row + 0.5) * CELL_PITCH,
  ];

  // 200 board cells
  const gridPool: PooledCell[][] = [];
  for (let r = 0; r < BOARD_ROWS; r++) {
    const rowArr: PooledCell[] = [];
    for (let c = 0; c < BOARD_COLS; c++) {
      const cell = makePooledCell(`qcell-r${r}-c${c}`, boardRig, 1);
      const [wx, wy] = cellToWorld(c, r);
      cell.group.position.set(wx, wy, 0.004);
      rowArr.push(cell);
    }
    gridPool.push(rowArr);
  }

  // 4 active falling piece cells
  const activePool: PooledCell[] = [];
  for (let i = 0; i < 4; i++) {
    activePool.push(makePooledCell(`qactive-${i}`, boardRig, 1));
  }

  // 4 ghost piece cells
  const ghostGeo = new THREE.BoxGeometry(CELL_SIZE * 0.96, CELL_SIZE * 0.96, CELL_SIZE * 0.96);
  extraGeos.push(ghostGeo);
  const ghostPool: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(ghostGeo, ghostMat);
    m.name = `qghost-${i}`;
    m.visible = false;
    boardRig.add(m);
    ghostPool.push(m);
  }

  // Hold (4 mini cells) + 3-Next (3 * 4 mini cells)
  const holdPool: PooledCell[] = [];
  for (let i = 0; i < 4; i++) {
    holdPool.push(makePooledCell(`qhold-${i}`, holdWing, 0.72));
  }
  const nextPools: PooledCell[][] = [];
  for (let slot = 0; slot < 3; slot++) {
    const slotArr: PooledCell[] = [];
    for (let i = 0; i < 4; i++) {
      slotArr.push(makePooledCell(`qnext-${slot}-${i}`, nextWing, 0.68));
    }
    nextPools.push(slotArr);
  }

  const applyPieceMaterials = (cell: PooledCell, key: QuadrixTetrominoKey, flash: boolean) => {
    if (flash) {
      cell.core.material = clearFlashMat;
      cell.rim.material = clearFlashMat;
      cell.glass.material = clearFlashMat;
      return;
    }
    const bundle = mats.pieces[key];
    cell.core.material = bundle.smokedCore;
    cell.rim.material = bundle.neonRim;
    cell.glass.material = bundle.outerShell;
  };

  const layoutMiniPiece = (
    pool: PooledCell[],
    key: QuadrixTetrominoKey | null,
    centerY: number,
    miniPitch: number,
  ) => {
    if (!key) {
      for (const c of pool) c.group.visible = false;
      return;
    }
    const coords = getTetrominoPreviewCells(key);
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const [cx, cy] of coords) {
      minX = Math.min(minX, cx);
      maxX = Math.max(maxX, cx);
      minY = Math.min(minY, cy);
      maxY = Math.max(maxY, cy);
    }
    const midX = (minX + maxX) * 0.5;
    const midY = (minY + maxY) * 0.5;

    for (let i = 0; i < pool.length; i++) {
      const cell = pool[i];
      const pt = coords[i];
      if (!pt) {
        cell.group.visible = false;
        continue;
      }
      cell.group.visible = true;
      cell.group.position.set((pt[0] - midX) * miniPitch, centerY + (pt[1] - midY) * miniPitch, 0.024);
      applyPieceMaterials(cell, key, false);
    }
  };

  const syncVisuals = (force = false) => {
    if (!force && !engine.isDirty()) return;
    const snap = engine.getSnapshot();
    engine.clearDirty();

    const clearingSet = new Set(snap.clearingRows);
    const flashOn = snap.clearFlashProgress > 0;

    // 1. Update 20x10 locked cells
    for (let r = 0; r < BOARD_ROWS; r++) {
      const isClearing = flashOn && clearingSet.has(r);
      for (let c = 0; c < BOARD_COLS; c++) {
        const key = snap.grid[r][c];
        const cell = gridPool[r][c];
        if (!key) {
          cell.group.visible = false;
        } else {
          cell.group.visible = true;
          applyPieceMaterials(cell, key, isClearing);
        }
      }
    }

    // 2. Update active piece cells
    for (let i = 0; i < activePool.length; i++) {
      const cell = activePool[i];
      const pt = snap.activeCells[i];
      if (!pt) {
        cell.group.visible = false;
        continue;
      }
      const [wx, wy] = cellToWorld(pt.col, pt.row);
      cell.group.visible = true;
      cell.group.position.set(wx, wy, 0.006);
      applyPieceMaterials(cell, pt.key, false);
    }

    // 3. Update ghost piece outline
    const activeCoords = new Set(snap.activeCells.map((p) => `${p.col},${p.row}`));
    for (let i = 0; i < ghostPool.length; i++) {
      const m = ghostPool[i];
      const pt = snap.ghostCells[i];
      if (!showGhost || !pt || snap.status === 'gameover' || activeCoords.has(`${pt.col},${pt.row}`)) {
        m.visible = false;
        continue;
      }
      const [wx, wy] = cellToWorld(pt.col, pt.row);
      m.visible = true;
      m.position.set(wx, wy, 0.004);
      ghostMat.color.set(ALL_TETROMINO_SPECS[pt.key].hex);
    }

    // 4. Update Hold & 3-Next miniature 3D wings
    layoutMiniPiece(holdPool, snap.holdPiece, 0, CELL_PITCH * 0.74);
    const nextYs = [0.135, 0.0, -0.135];
    for (let s = 0; s < 3; s++) {
      layoutMiniPiece(nextPools[s], snap.nextQueue[s] ?? null, nextYs[s], CELL_PITCH * 0.70);
    }

    onStateChange?.(snap);
  };

  // Joints & Explode support for full studio integration
  const holdRest = holdWing.position.clone();
  const nextRest = nextWing.position.clone();
  const joints: Record<string, JointMeta> = {
    'quadrix-board-cabinet': {
      id: 'quadrix-board-cabinet',
      label: 'Oyun Tahtası (10×20)',
      node: boardRig,
      defaultA: [0, 0, 0],
      defaultSide: [0, 26, 0],
      minDeg: [-45, -180, -45],
      maxDeg: [45, 180, 45],
    },
    'quadrix-hold-wing': {
      id: 'quadrix-hold-wing',
      label: 'Hold Paneli (Sol)',
      node: holdWing,
      defaultA: [0, 0, 0],
      defaultSide: [0, 18, 0],
      minDeg: [-45, -90, -45],
      maxDeg: [45, 90, 45],
    },
    'quadrix-next-wing': {
      id: 'quadrix-next-wing',
      label: '3-Next Paneli (Sağ)',
      node: nextWing,
      defaultA: [0, 0, 0],
      defaultSide: [0, -18, 0],
      minDeg: [-45, -90, -45],
      maxDeg: [45, 90, 45],
    },
  };
  destructionGroups['quadrix-board-cabinet'] = [holdWing, nextWing];

  const applyPosePreset = (preset: PosePreset) => {
    boardRig.position.set(0, BOARD_CENTER_Y, 0);
    boardRig.rotation.set(0, preset === 'side-neutral' ? THREE.MathUtils.degToRad(26) : 0, 0);
    holdWing.rotation.set(0, 0, 0);
    nextWing.rotation.set(0, 0, 0);
  };

  const setExplodeFactor = (factor: number) => {
    const f = THREE.MathUtils.clamp(factor, 0, 1);
    holdWing.position.set(holdRest.x - f * 0.14, holdRest.y, holdRest.z + f * 0.05);
    nextWing.position.set(nextRest.x + f * 0.14, nextRest.y, nextRest.z + f * 0.05);
  };

  applyPosePreset(initialPose);
  syncVisuals(true);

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
      }
    },
    stopAll: () => {
      mixer.stopAllAction();
    },
    update: (deltaSec: number, elapsedSec?: number) => {
      engine.tick(deltaSec * 1000);
      syncVisuals(false);

      const t = elapsedSec ?? 0;
      neonTrimMat.emissiveIntensity = 1.35 + Math.sin(t * 2.6) * 0.28;

      if (activeClip === 'hover') {
        boardRig.position.y = BOARD_CENTER_Y + Math.sin(t * 2.0) * 0.018;
        boardRig.rotation.y = Math.sin(t * 0.7) * 0.16;
      } else if (activeClip === 'walk') {
        boardRig.rotation.y = Math.sin(t * 0.55) * 0.28;
      }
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
    materialsAll: [...mats.all, ...extraMats],
    applyPosePreset,
    setExplodeFactor,
    setSpecialOption: (key, value) => {
      if (key === 'ghost-piece') {
        showGhost = value;
        syncVisuals(true);
      }
    },
    resolveHitMeta: (hit: THREE.Intersection): HitSelectionMeta => {
      return meshToHitMeta.get(hit.object) ?? boardMeta;
    },
    dispose: () => {
      animator.dispose();
      geos.dispose();
      mats.dispose();
      for (const g of extraGeos) g.dispose();
      for (const m of extraMats) m.dispose();
      for (const t of extraTex) t.dispose();
    },
  };

  return {
    root,
    runtime,
    animator,
    engine,
    syncVisuals,
    setOnStateChange: (cb) => {
      onStateChange = cb;
      cb(engine.getSnapshot());
    },
  };
}
