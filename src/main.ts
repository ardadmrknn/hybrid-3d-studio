import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { createScoutExplorerRobotModel } from './robot/buildScoutRobot.ts';
import { createScoutRobotAnimator } from './robot/animations.ts';
import { createScoutExportSnapshot } from './robot/exportScout.ts';
import { createLocalMeshLunaModel, lunaModelPath } from './luna/buildLocalMeshLuna.ts';
import { createLocalMeshKitsuneModel, kitsuneModelPath } from './kitsune/buildLocalMeshKitsune.ts';
import { modelAssetPaths } from './shared/modelAssetPaths.ts';
import { createAureliaModel, type AureliaInteractiveState, type AureliaPartToggle } from './aurelia/buildAurelia.ts';
import { createQuadrixPiecesModel } from './quadrix/buildQuadrixPieces.ts';
import { createQuadrixBoardModel } from './quadrix/buildQuadrixBoard.ts';
import {
  createCorvetteERayModel,
  type CorvetteInteractiveState,
  type CorvettePartToggle,
} from './corvette/buildCorvetteERay.ts';
import { ROOF_TRAVEL_SECONDS } from './corvette/hardtop.ts';
import type { QuadrixFilterId } from './quadrix/materials.ts';
import type { TetrisSnapshot } from './quadrix/tetrisEngine.ts';
import { cameraPresetOffset, createStudioScene, type CameraPreset, type FootContactAnchor, type LightingPreset } from './robot/sceneSetup.ts';
import type {
  AnimationClipId,
  CharacterEntry,
  CharacterId,
  CharacterRuntime,
  PosePreset,
} from './types/character.ts';

const params = new URLSearchParams(window.location.search);
const evalMode = params.get('mode') === 'eval';
if (evalMode) {
  document.body.classList.add('eval-mode');
}

const rawCharParam = params.get('char');
const validCharIds: readonly CharacterId[] = ['robot', 'luna', 'kitsune', 'quadrix', 'quadrix-board', 'corvette', 'aurelia'];
const initialCharParam: CharacterId = validCharIds.includes(rawCharParam as CharacterId)
  ? (rawCharParam as CharacterId)
  : 'robot';
const rawPieceParam = params.get('piece');
const validQuadrixFilters: readonly QuadrixFilterId[] = ['all', 't', 'j', 'l', 'o', 'i'];
const initialQuadrixPiece: QuadrixFilterId = validQuadrixFilters.includes(rawPieceParam as QuadrixFilterId)
  ? (rawPieceParam as QuadrixFilterId)
  : 'all';
const initialPoseParam: PosePreset = params.get('pose') === 'side-neutral' ? 'side-neutral' : 'a-pose';
const rawViewParam = params.get('view');
const validCameraPresets: readonly CameraPreset[] = ['hero', 'front', 'back', 'left', 'right'];
function resolveCameraPreset(view: string | null, id: CharacterId): CameraPreset {
  if (view === 'underbody') return id === 'corvette' || id === 'aurelia' ? view : 'hero';
  return validCameraPresets.includes(view as CameraPreset) ? view as CameraPreset : 'hero';
}
const initialViewParam = resolveCameraPreset(rawViewParam, initialCharParam);

const canvas = document.getElementById('viewport') as HTMLCanvasElement;
const studio = createStudioScene(canvas);
const { scene, camera, renderer } = studio;

// Shared pivot visualization markers geometry/material
const pivotGeo = new THREE.SphereGeometry(0.010, 12, 8);
const pivotMat = new THREE.MeshBasicMaterial({
  color: 0x00e5ff,
  depthTest: false,
  transparent: true,
  opacity: 0.9,
});

function attachPivotMarkers(entry: CharacterEntry) {
  for (const j of Object.values(entry.runtime.joints)) {
    if (j.node.getObjectByName(`pivot-marker-${j.id}`)) continue;
    const marker = new THREE.Mesh(pivotGeo, pivotMat);
    marker.name = `pivot-marker-${j.id}`;
    marker.renderOrder = 999;
    marker.visible = false;
    j.node.add(marker);
  }
}

// ==================== BUILD SCOUT ROBOT (SYNC) ====================
const footContactAnchors = new WeakMap<CharacterEntry, FootContactAnchor[]>();
let scout: ReturnType<typeof createScoutEntry> | undefined;

function createScoutEntry() {
  const { root: robotRoot, runtime: robotNative } = createScoutExplorerRobotModel({
    initialPose: 'a-pose',
    showAsymmetricBackpackRail: true,
  });
  const createScoutExportRoot = createScoutExportSnapshot(robotRoot, robotNative.backpackRailGroup);
  const robotAnimator = createScoutRobotAnimator(robotRoot, robotNative);

  const robotRuntime: CharacterRuntime = {
    nodes: robotNative.nodes,
    meshes: robotNative.meshes,
    sockets: robotNative.sockets,
    colliders: robotNative.colliders,
    destructionGroups: robotNative.destructionGroups,
    joints: robotNative.joints,
    materialsAll: robotNative.materials.all,
    applyPosePreset: (p) => robotNative.applyPosePreset(p),
    setExplodeFactor: (f) => robotNative.setExplodeFactor(f),
    setSpecialOption: (k, v) => {
      if (k === 'backpack-rail') robotNative.setBackpackRailVisible(v);
    },
    dispose: () => robotNative.dispose(),
  };

  const robotEntry: CharacterEntry = {
    id: 'robot',
    label: 'Scout Explorer Robot 3B',
    badge: 'Scout Explorer Robot 3B',
    root: robotRoot,
    runtime: robotRuntime,
    animator: robotAnimator,
    cameraFraming: { targetY: 0.5, dist: 2.04, heroPos: [1.27, 0.75, 1.63] },
    contactShadowConfig: {
      positions: [
        [0.095, 0.001, 0.015],
        [-0.095, 0.001, 0.015],
      ],
      size: [0.22, 0.28],
    },
    specialToggle: {
      key: 'backpack-rail',
      label: 'Asimetrik Sırt Rayı (-X)',
      defaultChecked: true,
    },
  };
  attachPivotMarkers(robotEntry);
  prepareFootContactAnchors(robotEntry);
  return {
    entry: robotEntry,
    animator: robotAnimator,
    createExportRoot: createScoutExportRoot,
    coreEmissive: robotNative.materials.coreEmissive,
  };
}

function getScout() {
  return scout ??= createScoutEntry();
}

const lunaBuilt = createLocalMeshLunaModel({
  initialPose: initialPoseParam,
});

const lunaEntry: CharacterEntry = {
  id: 'luna',
  label: 'Luna 3D',
  badge: 'Luna 3D',
  root: lunaBuilt.root,
  runtime: lunaBuilt.runtime,
  animator: lunaBuilt.animator,
  cameraFraming: { targetY: 0.55, dist: 2.60, heroPos: [1.56, 0.82, 2.02] },
  contactShadowConfig: {
    positions: [
      [0.034, 0.001, 0.005],
      [-0.034, 0.001, 0.005],
    ],
    size: [0.13, 0.17],
  },
  specialToggle: {
    key: 'turntable',
    label: 'Yumuşak Turntable Dönüşü',
    defaultChecked: false,
  },
};
attachPivotMarkers(lunaEntry);

const kitsuneBuilt = createLocalMeshKitsuneModel({
  initialPose: initialPoseParam,
});

const kitsuneEntry: CharacterEntry = {
  id: 'kitsune',
  label: 'Kitsune-09 — Flow + LocalMesh 3B',
  badge: 'Kitsune-09 Cyber-Ronin 3B',
  root: kitsuneBuilt.root,
  runtime: kitsuneBuilt.runtime,
  animator: kitsuneBuilt.animator,
  cameraFraming: { targetY: 0.54, dist: 2.24, heroPos: [1.32, 0.78, 1.72] },
  contactShadowConfig: {
    positions: [
      [0.038, 0.001, 0.005],
      [-0.038, 0.001, 0.005],
    ],
    size: [0.14, 0.18],
  },
  specialToggle: {
    key: 'turntable',
    label: 'Yumuşak Turntable Dönüşü',
    defaultChecked: false,
  },
};
attachPivotMarkers(kitsuneEntry);

const quadrixBuilt = createQuadrixPiecesModel({
  initialPose: initialPoseParam,
  initialFilter: initialQuadrixPiece,
});

function getQuadrixFraming(filter: QuadrixFilterId): CharacterEntry['cameraFraming'] {
  if (filter === 'all') {
    return { targetY: 0.49, dist: 2.56, heroPos: [1.55, 0.96, 2.02] };
  }
  if (filter === 'i') {
    return { targetY: 0.48, dist: 2.05, heroPos: [1.18, 0.78, 1.56] };
  }
  if (filter === 'o') {
    return { targetY: 0.48, dist: 1.62, heroPos: [0.95, 0.70, 1.32] };
  }
  return { targetY: 0.48, dist: 1.78, heroPos: [1.04, 0.74, 1.42] };
}

const quadrixEntry: CharacterEntry = {
  id: 'quadrix',
  label: 'Quadrix — T / J / L / O / I Parçaları',
  badge: 'Quadrix Lit Tech Glass 3B',
  root: quadrixBuilt.root,
  runtime: quadrixBuilt.runtime,
  animator: quadrixBuilt.animator,
  cameraFraming: getQuadrixFraming(initialQuadrixPiece),
  contactShadowConfig: {
    positions: [
      [0.24, 0.001, 0.04],
      [-0.24, 0.001, 0.04],
    ],
    size: [0.34, 0.24],
  },
  specialToggle: {
    key: 'neon-pulse',
    label: 'Neon Işık Nabzı',
    defaultChecked: true,
  },
};
attachPivotMarkers(quadrixEntry);

const quadrixBoardBuilt = createQuadrixBoardModel({
  initialPose: initialPoseParam,
});

const quadrixBoardEntry: CharacterEntry = {
  id: 'quadrix-board',
  label: 'Quadrix 3B — Oynanabilir Tahta',
  badge: 'Quadrix 10×20 Playable 3B',
  root: quadrixBoardBuilt.root,
  runtime: quadrixBoardBuilt.runtime,
  animator: quadrixBoardBuilt.animator,
  cameraFraming: { targetY: 0.64, dist: 3.04, heroPos: [0.88, 0.88, 2.78] },
  contactShadowConfig: {
    positions: [[0, 0.001, 0]],
    size: [0.46, 0.16],
  },
  specialToggle: {
    key: 'ghost-piece',
    label: 'Gölge Parça (Ghost)',
    defaultChecked: true,
  },
};
attachPivotMarkers(quadrixBoardEntry);

const corvetteBuilt = createCorvetteERayModel({
  initialPose: initialPoseParam,
});

const corvetteEntry: CharacterEntry = {
  id: 'corvette',
  label: '2024 Chevrolet Corvette E-Ray (Riptide Blue)',
  badge: 'Corvette E-Ray C8 HTC 3B',
  root: corvetteBuilt.root,
  runtime: corvetteBuilt.runtime,
  animator: corvetteBuilt.animator,
  cameraFraming: { targetY: 0.32, dist: 2.95, heroPos: [1.80, 1.16, 1.98] },
  contactShadowConfig: {
    positions: [
      [0, 0.001, 0.34],
      [0, 0.001, -0.34],
    ],
    size: [0.95, 1.05],
  },
  specialToggle: {
    key: 'corvette-lights',
    label: 'LED Farlar & Stoplar',
    defaultChecked: true,
  },
};
attachPivotMarkers(corvetteEntry);

const aureliaBuilt = createAureliaModel({ initialPose: initialPoseParam });

const aureliaEntry: CharacterEntry = {
  id: 'aurelia', label: 'Aurelia — Class-A Electric GT', badge: 'Aurelia Electric GT 3B', root: aureliaBuilt.root, runtime: aureliaBuilt.runtime, animator: aureliaBuilt.animator,
  cameraFraming: { targetY: 0.28, dist: 2.82, heroPos: [1.74, 0.92, 1.92] }, contactShadowConfig: { positions: [[0, 0.001, 0.36], [0, 0.001, -0.36]], size: [0.96, 1.16] },
  specialToggle: { key: 'aurelia-lights', label: 'LED Farlar & Stoplar / LED Lights', defaultChecked: true },
};
attachPivotMarkers(aureliaEntry);

const characters: Record<CharacterId, CharacterEntry> = {
  get robot() {
    return getScout().entry;
  },
  luna: lunaEntry,
  kitsune: kitsuneEntry,
  quadrix: quadrixEntry,
  'quadrix-board': quadrixBoardEntry,
  corvette: corvetteEntry,
  aurelia: aureliaEntry,
};

const deferredModels: Partial<Record<CharacterId, { readonly ready: Promise<void> }>> = {
  luna: lunaBuilt,
  kitsune: kitsuneBuilt,
  corvette: corvetteBuilt,
  aurelia: aureliaBuilt,
};
const readyModels = new Set<CharacterId>();

const specialOptionState: Record<CharacterId, boolean> = {
  robot: true,
  luna: false,
  kitsune: false,
  quadrix: true,
  'quadrix-board': true,
  corvette: true,
  aurelia: true,
};

let activeChar: CharacterEntry = characters[initialCharParam];
studio.setShadowCacheEnabled(activeChar.id === 'corvette' || activeChar.id === 'aurelia');
let activeView: CameraPreset = initialViewParam;
let activeClip: AnimationClipId = initialPoseParam;
scene.add(activeChar.root);
activeChar.animator.playClip(activeClip);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.minDistance = 0.55;
const defaultCameraMaxDistance = 12;
controls.maxDistance = defaultCameraMaxDistance;

const shortTouchViewport = window.matchMedia('(max-height: 500px) and (pointer: coarse)');
const isMobileViewport = () => window.innerWidth <= 768 || shortTouchViewport.matches;

// TransformControls rotation gizmo for direct joint posing
const transformControls = new TransformControls(camera, renderer.domElement);
transformControls.setMode('rotate');
transformControls.setSpace('local');
transformControls.setSize(isMobileViewport() ? 0.78 : 0.52);
const gizmoHelper = transformControls.getHelper();
gizmoHelper.visible = false;
scene.add(gizmoHelper);

let gizmoEnabled = false;
let manualMode = false;

transformControls.addEventListener('dragging-changed', (ev) => {
  controls.enabled = !ev.value;
});

transformControls.addEventListener('objectChange', () => {
  if (selectedJointId) syncJointSliders(selectedJointId);
});

// ==================== UI REFERENCES ====================
const charTitleEl = document.getElementById('char-title')!;
const charButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-char]'));
const quadrixSubbar = document.getElementById('quadrix-subbar')!;
const qpieceButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-qpiece]'));
const tetrisHud = document.getElementById('tetris-hud')!;
const tetrisTouchPad = document.getElementById('tetris-touch-pad')!;
const tetrisToggleBtn = document.getElementById('tetris-toggle-btn') as HTMLButtonElement;
const tetrisRestartBtn = document.getElementById('tetris-restart-btn') as HTMLButtonElement;
const tetrisSeedInput = document.getElementById('tetris-seed') as HTMLInputElement;
const tetrisSeedApplyBtn = document.getElementById('tetris-seed-apply') as HTMLButtonElement;
const tetrisScoreEl = document.getElementById('tetris-score')!;
const tetrisLevelEl = document.getElementById('tetris-level')!;
const tetrisLinesEl = document.getElementById('tetris-lines')!;
const tetrisStatusEl = document.getElementById('tetris-status')!;
const tpadButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-tact]'));
const corvetteHud = document.getElementById('corvette-hud')!;
const corvetteActionBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-cact]'));
let activeQuadrixPiece: QuadrixFilterId = initialQuadrixPiece;
const panel = document.getElementById('control-panel')!;
const topbarEl = document.getElementById('topbar')!;
const mobileDock = document.getElementById('mobile-dock')!;
const cameraBounds = new Map<string, THREE.Box3>();
const cameraDragOffset = new THREE.Vector3();
const fittedCameraPosition = new THREE.Vector3();
const fittedCameraTarget = new THREE.Vector3();
let corvettePanelsExtended = false;
let corvetteClosingTime = 0;
let appliedCameraFit = { targetOffsetY: 0, distanceScale: 1 };
if (!evalMode && isMobileViewport()) {
  panel.classList.add('collapsed');
}

function getCameraViewport() {
  const width = Math.max(1, window.innerWidth);
  const height = Math.max(1, window.innerHeight);
  const top = topbarEl.getBoundingClientRect().bottom;
  const drawer = panel.getBoundingClientRect();
  const open = !panel.classList.contains('collapsed');
  const side = open && drawer.left > width / 2;
  const dock = activeChar.id === 'quadrix-board' ? tetrisTouchPad : mobileDock;
  const dockBounds = dock.getBoundingClientRect();
  const corvette = corvetteHud.getBoundingClientRect();
  const lowerHud = corvette.top > height / 2 && corvette.height > 0 ? corvette.top : height;
  const bottom = open && !side ? drawer.top : Math.min(height, dockBounds.height ? dockBounds.top : height, lowerHud);
  return { width, height, left: 0, top, right: side ? drawer.left : width, bottom };
}

function getCameraFrameLimits({ height, left, right, top, bottom } = getCameraViewport()) {
  const tangent = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  return {
    horizontal: tangent * Math.max(32, right - left - 20) / height,
    vertical: tangent * Math.max(32, bottom - top - 20) / height,
  };
}

function getCameraBounds() {
  const key = activeChar.id === 'quadrix' ? `quadrix-${activeQuadrixPiece}` : activeChar.id;
  let bounds = cameraBounds.get(key);
  if (!bounds) {
    bounds = new THREE.Box3();
    activeChar.root.updateWorldMatrix(true, true);
    for (const mesh of Object.values(activeChar.runtime.meshes)) {
      if (mesh.geometry !== pivotGeo && isObjectChainVisible(mesh)) bounds.expandByObject(mesh);
    }
    if (bounds.isEmpty()) return undefined;
    // Reserve room for the gait around the neutral pose without inspecting animated meshes each frame.
    if (activeChar.id === 'robot') bounds.expandByVector(new THREE.Vector3(0.05, 0.045, 0.21));
    // Hover lifts Kitsune's body by up to 0.099 before the head and spine tilt.
    if (activeChar.id === 'kitsune') bounds.max.y += 0.13;
    cameraBounds.set(key, bounds);
  }
  if ((key === 'corvette' || key === 'aurelia') && corvettePanelsExtended) {
    const extendedKey = `${key}-extended`;
    let extended = cameraBounds.get(extendedKey);
    if (!extended) {
      // The doors reach ±0.86 and the hardtop reaches 1.02 during a full motion cycle.
      extended = bounds.clone();
      extended.min.x = Math.min(extended.min.x, -0.88);
      extended.max.x = Math.max(extended.max.x, 0.88);
      extended.max.y = Math.max(extended.max.y, key === 'aurelia' ? 0.82 : 1.04);
      cameraBounds.set(extendedKey, extended);
    }
    return extended;
  }
  return bounds;
}

function getCameraFramingOpts(view = activeView) {
  const { targetY } = activeChar.cameraFraming;
  const viewport = getCameraViewport();
  const { width, height } = viewport;
  const portraitScale = camera.aspect < 0.92
    ? THREE.MathUtils.clamp(0.86 / Math.max(0.32, camera.aspect), 1, 1.85)
    : 1;
  const baseline = activeChar.id === 'aurelia'
    ? Math.max(1.05, height * 1.08 / width)
    : activeChar.id === 'corvette'
      ? Math.max(1.23, height * 1.38 / width)
      : 1;
  const direction = cameraPresetOffset(view, activeChar.cameraFraming);
  const baseDistance = direction.length();
  const bounds = evalMode ? undefined : getCameraBounds();
  if (!bounds) {
    const distanceScale = baseline * portraitScale;
    return { targetOffsetY: 0, distScale: baseline, distanceScale, distance: baseDistance * distanceScale };
  }

  const centerY = (bounds.min.y + bounds.max.y) / 2;
  direction.normalize();
  const horizontal = new THREE.Vector3(0, 1, 0).cross(direction).normalize();
  const vertical = new THREE.Vector3().crossVectors(direction, horizontal);
  const limits = getCameraFrameLimits(viewport);
  const relative = new THREE.Vector3();
  let fitDistance = 0;
  for (const x of [bounds.min.x, bounds.max.x]) {
    for (const y of [bounds.min.y, bounds.max.y]) {
      for (const z of [bounds.min.z, bounds.max.z]) {
        relative.set(x, y - centerY, z);
        fitDistance = Math.max(fitDistance, relative.dot(direction) + Math.max(
          Math.abs(relative.dot(horizontal)) / limits.horizontal,
          Math.abs(relative.dot(vertical)) / limits.vertical,
        ));
      }
    }
  }
  const authoredScale = activeChar.id === 'luna' && isMobileViewport() && panel.classList.contains('collapsed') ? 0.92 : baseline;
  const distanceScale = Math.max(authoredScale * portraitScale, fitDistance / baseDistance);
  return { targetOffsetY: centerY - targetY, distScale: distanceScale / portraitScale, distanceScale, distance: baseDistance * distanceScale };
}

function updateCameraProjection() {
  if (evalMode) {
    camera.clearViewOffset();
    return;
  }
  const { width, height, left, right, top, bottom } = getCameraViewport();
  camera.setViewOffset(width, height, (width - left - right) / 2, (height - top - bottom) / 2, width, height);
}

function applyStudioCameraPreset(view = activeView) {
  updateCameraProjection();
  studio.setUnderbodyLighting(view === 'underbody');
  const framing = getCameraFramingOpts(view);
  controls.maxDistance = Math.max(defaultCameraMaxDistance, Math.min(camera.far - 5, framing.distance * 1.2));
  studio.applyCameraPreset(view, controls, activeChar.cameraFraming, framing);
  appliedCameraFit = framing;
  fittedCameraPosition.copy(camera.position);
  fittedCameraTarget.copy(controls.target);
}

function refreshCameraLayout(keepUserCamera = false) {
  if (evalMode) return;
  const prev = appliedCameraFit;
  updateCameraProjection();
  const next = getCameraFramingOpts();
  const deltaY = next.targetOffsetY - prev.targetOffsetY;
  const ratio = next.distanceScale / prev.distanceScale;
  const atFit = camera.position.distanceToSquared(fittedCameraPosition) < 1e-8
    && controls.target.distanceToSquared(fittedCameraTarget) < 1e-8;
  appliedCameraFit = next;
  if (keepUserCamera && !atFit) return;
  controls.maxDistance = Math.max(defaultCameraMaxDistance, Math.min(camera.far - 5, next.distance * 1.2));
  if (!cinematicActive && (Math.abs(deltaY) > 1e-4 || Math.abs(ratio - 1) > 1e-4)) {
    cameraDragOffset.copy(camera.position).sub(controls.target).multiplyScalar(ratio);
    controls.target.y += deltaY;
    camera.position.copy(controls.target).add(cameraDragOffset);
    controls.update();
    if (atFit) {
      fittedCameraPosition.copy(camera.position);
      fittedCameraTarget.copy(controls.target);
    }
  }
}

function setMobilePanelOpen(open: boolean) {
  panel.classList.toggle('collapsed', !open);
  refreshCameraLayout();
}

document.getElementById('toggle-panel')!.addEventListener('click', () => {
  setMobilePanelOpen(panel.classList.contains('collapsed'));
});
document.getElementById('mobile-open-panel')!.addEventListener('click', () => {
  setMobilePanelOpen(true);
});
document.getElementById('close-panel-mobile')!.addEventListener('click', () => {
  setMobilePanelOpen(false);
});

// ==================== ABOUT / SHOWCASE MODAL ====================
const aboutModal = document.getElementById('about-modal') as HTMLDialogElement;
const aboutTrigger = document.getElementById('open-about') as HTMLButtonElement;
const refImgRobot = document.getElementById('ref-img-robot') as HTMLImageElement;
const refImgLuna = document.getElementById('ref-img-luna') as HTMLImageElement;
const refImgKitsune = document.getElementById('ref-img-kitsune') as HTMLImageElement;
const refImgQuadrix = document.getElementById('ref-img-quadrix') as HTMLImageElement;
const refImgCorvette = document.getElementById('ref-img-corvette') as HTMLImageElement;
const refImgAurelia = document.getElementById('ref-img-aurelia') as HTMLImageElement;
let refsLoaded = false;

function openAboutModal() {
  if (aboutModal.open) return;
  if (activeChar.id === 'quadrix-board' && quadrixBoardBuilt.engine.getStatus() === 'playing') {
    quadrixBoardBuilt.engine.pause();
    quadrixBoardBuilt.syncVisuals(true);
  }
  if (!refsLoaded) {
    const baseUrl = import.meta.env.BASE_URL.endsWith('/')
      ? import.meta.env.BASE_URL
      : `${import.meta.env.BASE_URL}/`;
    refImgRobot.src = `${baseUrl}refs/robot-views.webp`;
    refImgLuna.src = `${baseUrl}refs/luna-views.webp`;
    refImgKitsune.src = `${baseUrl}refs/kitsune-views.webp`;
    refImgQuadrix.src = `${baseUrl}refs/quadrix-views.webp`;
    refImgCorvette.src = `${baseUrl}refs/corvette-views.webp`;
    refImgAurelia.src = `${baseUrl}refs/aurelia-views.webp`;
    refsLoaded = true;
  }
  aboutModal.showModal();
}

function closeAboutModal() {
  aboutModal.close();
}

aboutTrigger.addEventListener('click', openAboutModal);
document.getElementById('close-about')!.addEventListener('click', closeAboutModal);
document.getElementById('about-backdrop')!.addEventListener('click', closeAboutModal);
aboutModal.addEventListener('close', () => aboutTrigger.focus({ preventScroll: true }));
document.querySelectorAll<HTMLButtonElement>('.ref-jump').forEach((btn) => {
  btn.addEventListener('click', () => {
    const charId = btn.dataset.jumpChar as CharacterId;
    switchCharacter(charId);
    closeAboutModal();
  });
});

const camButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-cam]'));
const underbodyCameraButton = document.querySelector<HTMLButtonElement>('[data-cam="underbody"]')!;
const cinematicToggleBtn = document.getElementById('cinematic-toggle') as HTMLButtonElement;
const setActiveCamButton = (cam: string) => {
  camButtons.forEach((b) => b.classList.toggle('active', b.dataset.cam === cam));
};

let cinematicActive = false;
let cinematicElapsed = 0;
const cinematicDuration = 8;
const cinematicLift = 0.08;
let cinematicStartAngle = 0;
let cinematicRadius = 1;
let cinematicHeight = 0;
let cinematicTargetY = 0;
let cinematicControlsWereEnabled = true;
const cinematicTarget = new THREE.Vector3();

function setCinematicButtonState(active: boolean) {
  cinematicToggleBtn.classList.toggle('active', active);
  cinematicToggleBtn.textContent = active
    ? 'Durdur / Stop Cinematic'
    : 'Sinematik Tur / Cinematic Orbit';
  cinematicToggleBtn.setAttribute(
    'aria-label',
    active ? 'Sinematik turu durdur / Stop cinematic orbit' : 'Sinematik turu başlat / Start cinematic orbit',
  );
  cinematicToggleBtn.setAttribute('aria-pressed', String(active));
}

function stopCinematic(resetCamera = true) {
  if (!cinematicActive) return;
  cinematicActive = false;
  cinematicElapsed = 0;
  controls.enabled = cinematicControlsWereEnabled;
  setCinematicButtonState(false);
  if (resetCamera) {
    applyStudioCameraPreset();
  }
  const joint = activeChar.runtime.joints[selectedJointId];
  if (gizmoEnabled && joint && isObjectChainVisible(joint.node)) {
    transformControls.attach(joint.node);
    gizmoHelper.visible = true;
  }
}

function startCinematic() {
  if (cinematicActive) {
    stopCinematic();
    return;
  }
  const { heroPos, targetY, dist } = activeChar.cameraFraming;
  const framing = getCameraFramingOpts('hero');
  const initialRadius = Math.max(0.55, dist * framing.distanceScale);
  const initialHeight = (heroPos[1] - targetY) * framing.distanceScale;
  cinematicTargetY = targetY + framing.targetOffsetY;
  cinematicRadius = initialRadius;
  const bounds = evalMode ? undefined : getCameraBounds();
  if (bounds) {
    // Enclose the model in a vertical cylinder so every orbit heading has the same clearance.
    const modelRadius = Math.hypot(
      Math.max(Math.abs(bounds.min.x), Math.abs(bounds.max.x)),
      Math.max(Math.abs(bounds.min.z), Math.abs(bounds.max.z)),
    );
    const halfHeight = Math.max(cinematicTargetY - bounds.min.y, bounds.max.y - cinematicTargetY);
    const maxTiltSine = Math.sin(Math.atan((Math.abs(initialHeight) + cinematicLift) / initialRadius));
    const nearDepth = modelRadius + halfHeight * maxTiltSine;
    const limits = getCameraFrameLimits();
    cinematicRadius = Math.max(cinematicRadius, nearDepth + Math.max(
      modelRadius / limits.horizontal,
      (halfHeight + modelRadius * maxTiltSine) / limits.vertical,
    ));
  }
  cinematicHeight = cinematicTargetY + initialHeight * (cinematicRadius / initialRadius);
  studio.setUnderbodyLighting(false);
  cinematicActive = true;
  cinematicElapsed = 0;
  cinematicStartAngle = Math.atan2(heroPos[0], heroPos[2]);
  cinematicTarget.set(0, cinematicTargetY, 0);
  cinematicControlsWereEnabled = controls.enabled;
  controls.enabled = false;
  transformControls.detach();
  gizmoHelper.visible = false;
  setCinematicButtonState(true);
}

function updateCinematic(deltaSec: number) {
  if (!cinematicActive) return;
  cinematicElapsed = Math.min(cinematicDuration, cinematicElapsed + Math.max(0, deltaSec));
  const linearProgress = cinematicElapsed / cinematicDuration;
  const progress = linearProgress * linearProgress * (3 - 2 * linearProgress);
  const angle = cinematicStartAngle + progress * Math.PI * 2;
  const height = cinematicHeight + Math.sin(progress * Math.PI) * cinematicLift;
  camera.position.set(Math.sin(angle) * cinematicRadius, height, Math.cos(angle) * cinematicRadius);
  cinematicTarget.y = cinematicTargetY;
  camera.lookAt(cinematicTarget);
  controls.target.copy(cinematicTarget);
  if (cinematicElapsed >= cinematicDuration) stopCinematic();
}

setActiveCamButton(initialViewParam);
camButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    stopCinematic();
    const cam = resolveCameraPreset(btn.dataset.cam ?? null, activeChar.id);
    activeView = cam;
    applyStudioCameraPreset(cam);
    setActiveCamButton(cam);
  });
});
cinematicToggleBtn.addEventListener('click', startCinematic);

const mobileQuickAnimBtn = document.getElementById('mobile-quick-anim') as HTMLButtonElement;
const animButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-anim]'));
const syncMobileQuickAnim = () => {
  const isWalking = !manualMode && activeClip === 'walk';
  mobileQuickAnimBtn.textContent = activeChar.id === 'corvette' || activeChar.id === 'aurelia'
    ? isWalking ? 'Durdur / Stop' : 'Tekerlekleri Döndür / Spin Wheels'
    : isWalking ? '⏹ A-Poz' : '▶ Yürüyüş';
  mobileQuickAnimBtn.classList.toggle('active', isWalking);
};
const setActiveAnimButton = (id: string) => {
  animButtons.forEach((b) => b.classList.toggle('active', b.dataset.anim === id));
  syncMobileQuickAnim();
};
setActiveAnimButton(initialPoseParam);
animButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const id = btn.dataset.anim as AnimationClipId;
    activeClip = id;
    manualMode = false;
    activeChar.animator.playClip(id);
    setActiveAnimButton(id);
    if (selectedJointId) syncJointSliders(selectedJointId);
  });
});
mobileQuickAnimBtn.addEventListener('click', () => {
  const nextId: AnimationClipId = !manualMode && activeClip === 'walk' ? 'a-pose' : 'walk';
  activeClip = nextId;
  manualMode = false;
  activeChar.animator.playClip(nextId);
  setActiveAnimButton(nextId);
  if (selectedJointId) syncJointSliders(selectedJointId);
});

const speedInput = document.getElementById('anim-speed') as HTMLInputElement;
const speedVal = document.getElementById('anim-speed-val')!;
let animSpeed = 1.0;
speedInput.addEventListener('input', () => {
  animSpeed = parseFloat(speedInput.value);
  speedVal.textContent = `${animSpeed.toFixed(1)}×`;
});

// Joint selector & sliders
const jointSelect = document.getElementById('joint-select') as HTMLSelectElement;
const jx = document.getElementById('jx') as HTMLInputElement;
const jy = document.getElementById('jy') as HTMLInputElement;
const jz = document.getElementById('jz') as HTMLInputElement;
const jxVal = document.getElementById('jx-val')!;
const jyVal = document.getElementById('jy-val')!;
const jzVal = document.getElementById('jz-val')!;
const selectedInfo = document.getElementById('selected-info')!;

let selectedJointId = '';

function populateJointSelect() {
  jointSelect.innerHTML = '';
  const jointList = Object.values(activeChar.runtime.joints).filter((j) => isObjectChainVisible(j.node));
  for (const j of jointList) {
    const opt = document.createElement('option');
    opt.value = j.id;
    opt.textContent = j.label;
    jointSelect.appendChild(opt);
  }
  const preferred =
    activeChar.id === 'luna'
      ? 'luna-head'
      : activeChar.id === 'kitsune'
        ? 'kitsune-head'
        : activeChar.id === 'quadrix'
          ? activeQuadrixPiece === 'all'
            ? 'quadrix-piece-t'
            : `quadrix-piece-${activeQuadrixPiece}`
          : activeChar.id === 'quadrix-board'
            ? 'quadrix-board-cabinet'
            : activeChar.id === 'corvette' || activeChar.id === 'aurelia'
              ? 'corvette-door-l'
              : 'helmet';
  selectedJointId = jointList.some((j) => j.id === preferred) ? preferred : (jointList[0]?.id ?? '');
  jointSelect.value = selectedJointId;
}

function syncJointSliders(jointId: string) {
  const j = activeChar.runtime.joints[jointId];
  if (!j) return;
  const rx = Math.round(THREE.MathUtils.radToDeg(j.node.rotation.x));
  const ry = Math.round(THREE.MathUtils.radToDeg(j.node.rotation.y));
  const rz = Math.round(THREE.MathUtils.radToDeg(j.node.rotation.z));
  jx.min = String(j.minDeg[0]);
  jx.max = String(j.maxDeg[0]);
  jy.min = String(j.minDeg[1]);
  jy.max = String(j.maxDeg[1]);
  jz.min = String(j.minDeg[2]);
  jz.max = String(j.maxDeg[2]);
  jx.value = String(THREE.MathUtils.clamp(rx, j.minDeg[0], j.maxDeg[0]));
  jy.value = String(THREE.MathUtils.clamp(ry, j.minDeg[1], j.maxDeg[1]));
  jz.value = String(THREE.MathUtils.clamp(rz, j.minDeg[2], j.maxDeg[2]));
  jxVal.textContent = `${jx.value}°`;
  jyVal.textContent = `${jy.value}°`;
  jzVal.textContent = `${jz.value}°`;
}

function selectJoint(jointId: string) {
  const j = activeChar.runtime.joints[jointId];
  if (!j) return;
  selectedJointId = jointId;
  jointSelect.value = jointId;
  syncJointSliders(jointId);
  if (gizmoEnabled) {
    transformControls.attach(j.node);
    gizmoHelper.visible = true;
  }
}

jointSelect.addEventListener('change', () => selectJoint(jointSelect.value));

function applySliderRotation() {
  const j = activeChar.runtime.joints[selectedJointId];
  if (!j) return;
  if (!manualMode) {
    manualMode = true;
    activeChar.animator.stopAll();
    setActiveAnimButton('');
  }
  j.node.rotation.set(
    THREE.MathUtils.degToRad(parseFloat(jx.value)),
    THREE.MathUtils.degToRad(parseFloat(jy.value)),
    THREE.MathUtils.degToRad(parseFloat(jz.value)),
  );
  jxVal.textContent = `${jx.value}°`;
  jyVal.textContent = `${jy.value}°`;
  jzVal.textContent = `${jz.value}°`;
}
[jx, jy, jz].forEach((s) => s.addEventListener('input', applySliderRotation));

const toggleGizmoBtn = document.getElementById('toggle-gizmo')!;
toggleGizmoBtn.addEventListener('click', () => {
  gizmoEnabled = !gizmoEnabled;
  toggleGizmoBtn.textContent = gizmoEnabled ? 'Gizmo: Açık' : 'Gizmo: Kapalı';
  toggleGizmoBtn.classList.toggle('active', gizmoEnabled);
  if (gizmoEnabled) {
    manualMode = true;
    activeChar.animator.stopAll();
    setActiveAnimButton('');
    const j = activeChar.runtime.joints[selectedJointId];
    if (j) {
      transformControls.attach(j.node);
      gizmoHelper.visible = true;
    }
  } else {
    transformControls.detach();
    gizmoHelper.visible = false;
  }
});

document.getElementById('reset-pose')!.addEventListener('click', () => {
  manualMode = false;
  activeClip = 'a-pose';
  activeChar.runtime.applyPosePreset('a-pose');
  activeChar.animator.playClip('a-pose');
  setActiveAnimButton('a-pose');
  syncJointSliders(selectedJointId);
});

// Explode slider
const explodeRange = document.getElementById('explode-range') as HTMLInputElement;
const explodeVal = document.getElementById('explode-val')!;
explodeRange.addEventListener('input', () => {
  const pct = parseFloat(explodeRange.value);
  explodeVal.textContent = `${pct}%`;
  activeChar.runtime.setExplodeFactor(pct / 100);
});

// Lighting presets
const lightButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-light]'));
lightButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const preset = btn.dataset.light as LightingPreset;
    studio.applyLightingPreset(preset);
    lightButtons.forEach((b) => b.classList.toggle('active', b.dataset.light === preset));
  });
});

// Toggles
const optSpecial = document.getElementById('opt-special') as HTMLInputElement;
const optSpecialLabel = document.getElementById('opt-special-label')!;
const optPivots = document.getElementById('opt-pivots') as HTMLInputElement;
const optWire = document.getElementById('opt-wire') as HTMLInputElement;
const modelLoad = document.getElementById('model-load')!;
const modelLoadStatus = document.getElementById('model-load-status')!;
const modelLoadRetry = document.getElementById('model-load-retry') as HTMLButtonElement;
const rendererStatus = document.getElementById('renderer-status')!;
const exportGlbBtn = document.getElementById('export-glb') as HTMLButtonElement;
const exportManifestBtn = document.getElementById('export-manifest') as HTMLButtonElement;

async function loadSelectedModel(id: CharacterId) {
  const model = deferredModels[id];
  const waiting = Boolean(model && !readyModels.has(id));
  modelLoad.hidden = !waiting;
  exportGlbBtn.disabled = waiting;
  exportManifestBtn.disabled = waiting;
  if (!model || !waiting) return;

  modelLoadStatus.textContent = 'Model yükleniyor / Loading model';
  modelLoadRetry.hidden = true;
  try {
    await model.ready;
    readyModels.add(id);
    if (activeChar.id !== id) return;
    modelLoad.hidden = true;
    exportGlbBtn.disabled = false;
    exportManifestBtn.disabled = false;
  } catch {
    if (activeChar.id !== id) return;
    modelLoadStatus.textContent = 'Model yüklenemedi / Model could not load';
    modelLoadRetry.hidden = false;
  }
}

modelLoadRetry.addEventListener('click', () => void loadSelectedModel(activeChar.id));

canvas.addEventListener('webglcontextlost', () => {
  rendererStatus.hidden = false;
  if (activeChar.id === 'quadrix-board' && quadrixBoardBuilt.engine.getStatus() === 'playing') {
    quadrixBoardBuilt.engine.pause();
    quadrixBoardBuilt.syncVisuals(true);
  }
});

canvas.addEventListener('webglcontextrestored', () => {
  rendererStatus.hidden = true;
  renderer.render(scene, camera);
});

optSpecial.addEventListener('change', () => {
  const checked = optSpecial.checked;
  specialOptionState[activeChar.id] = checked;
  activeChar.runtime.setSpecialOption?.(activeChar.specialToggle.key, checked);
});

(document.getElementById('opt-grid') as HTMLInputElement).addEventListener('change', (e) => {
  studio.setGridVisible((e.target as HTMLInputElement).checked);
});

function applyPivotVisibility(show: boolean) {
  activeChar.root.traverse((obj) => {
    if ((obj as THREE.Mesh).geometry === pivotGeo) {
      obj.visible = show;
    }
  });
}

optPivots.addEventListener('change', () => {
  applyPivotVisibility(optPivots.checked);
});

function applyWireframeState(wf: boolean) {
  for (const m of activeChar.runtime.materialsAll) {
    if ('wireframe' in m) {
      (m as THREE.MeshStandardMaterial).wireframe = wf;
    }
  }
}

optWire.addEventListener('change', () => {
  applyWireframeState(optWire.checked);
});

// ==================== RAYCASTING PICKER ====================
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const hoverTag = document.getElementById('hover-tag')!;
let pickableMeshes: THREE.Mesh[] = Object.values(activeChar.runtime.meshes);
let hoveredMesh: THREE.Mesh | null = null;
let pendingHover: PointerEvent | null = null;
let hoverFrame = 0;
let lastHoverTime = -Infinity;

function resolveParentJointId(obj: THREE.Object3D): string | null {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur.name && activeChar.runtime.joints[cur.name]) return cur.name;
    cur = cur.parent;
  }
  return null;
}

function resolvePartNodeName(obj: THREE.Object3D): string {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur.name && activeChar.runtime.nodes[cur.name]) return cur.name;
    cur = cur.parent;
  }
  return obj.name;
}

function resolveIntersectionInfo(hit: THREE.Intersection) {
  if (activeChar.runtime.resolveHitMeta) {
    return activeChar.runtime.resolveHitMeta(hit);
  }
  const mesh = hit.object as THREE.Mesh;
  return {
    partName: resolvePartNodeName(mesh),
    jointId: resolveParentJointId(mesh),
    materialName: (mesh.material as THREE.Material).name || 'Material',
  };
}

function setPointer(ev: PointerEvent) {
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.set(
    ((ev.clientX - rect.left) / rect.width) * 2 - 1,
    -((ev.clientY - rect.top) / rect.height) * 2 + 1,
  );
}

const pointerPresses = new Map<number, { x: number; y: number; touch: boolean; canPick: boolean }>();
renderer.domElement.addEventListener('touchmove', (event) => {
  // OrbitControls handles the drag. Cancel the browser gesture so the next HUD tap can emit a click.
  if (!evalMode && (activeChar.id === 'corvette' || activeChar.id === 'aurelia') && event.cancelable) event.preventDefault();
}, { passive: false });

renderer.domElement.addEventListener('pointerdown', (ev) => {
  if (evalMode) return;
  const press = { x: ev.clientX, y: ev.clientY, touch: ev.pointerType === 'touch', canPick: true };
  if (press.touch) {
    for (const other of pointerPresses.values()) {
      if (!other.touch) continue;
      other.canPick = false;
      press.canPick = false;
    }
  }
  pointerPresses.set(ev.pointerId, press);
});

renderer.domElement.addEventListener('pointermove', (ev) => {
  const press = pointerPresses.get(ev.pointerId);
  if (press?.canPick && Math.hypot(ev.clientX - press.x, ev.clientY - press.y) > 5) press.canPick = false;
  if (evalMode || ev.pointerType === 'touch') return;
  pendingHover = ev;
  if (!hoverFrame) hoverFrame = requestAnimationFrame(updateHover);
});

renderer.domElement.addEventListener('pointerleave', () => {
  pendingHover = null;
  hoveredMesh = null;
  hoverTag.hidden = true;
  document.body.style.cursor = 'default';
});

function updateHover(timestamp: number) {
  hoverFrame = 0;
  const ev = pendingHover;
  if (!ev) return;
  if (timestamp - lastHoverTime < 1000 / 60) {
    hoverFrame = requestAnimationFrame(updateHover);
    return;
  }
  pendingHover = null;
  lastHoverTime = timestamp;
  setPointer(ev);
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(pickableMeshes, false);
  const firstHit = hits.find((hit) => isObjectChainVisible(hit.object));
  hoveredMesh = (firstHit?.object as THREE.Mesh | undefined) ?? null;

  if (hoveredMesh && firstHit) {
    document.body.style.cursor = 'pointer';
    const info = resolveIntersectionInfo(firstHit);
    hoverTag.textContent = `${info.partName} · ${hoveredMesh.name}`;
    hoverTag.style.left = `${ev.clientX + 14}px`;
    hoverTag.style.top = `${ev.clientY + 14}px`;
    hoverTag.hidden = false;
  } else {
    document.body.style.cursor = 'default';
    hoverTag.hidden = true;
  }
}

renderer.domElement.addEventListener('pointercancel', (ev) => {
  pointerPresses.delete(ev.pointerId);
});

renderer.domElement.addEventListener('pointerup', (ev) => {
  const press = pointerPresses.get(ev.pointerId);
  pointerPresses.delete(ev.pointerId);
  if (!press?.canPick || Math.hypot(ev.clientX - press.x, ev.clientY - press.y) > 5) return;

  setPointer(ev);
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(pickableMeshes, false);
  const firstHit = hits.find((hit) => isObjectChainVisible(hit.object));
  if (!firstHit) return;

  const hitMesh = firstHit.object as THREE.Mesh;
  if (activeChar.runtime.handleClickHit?.(firstHit)) {
    manualMode = false;
    syncMobileQuickAnim();
  }
  const info = resolveIntersectionInfo(firstHit);
  selectedInfo.innerHTML = `<strong>Parça:</strong> <code>${info.partName}</code> (mesh: <code>${hitMesh.name}</code>)<br/><strong>Malzeme:</strong> <code>${info.materialName}</code>${info.jointId ? ` · <strong>Eklem:</strong> <code>${info.jointId}</code>` : ''}`;
  if (info.jointId) selectJoint(info.jointId);
});

// ==================== STATS & MANIFEST ====================
const modelStatsEl = document.getElementById('model-stats')!;

function isObjectChainVisible(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (!cur.visible) return false;
    cur = cur.parent;
  }
  return true;
}

function getActivePickables(): THREE.Mesh[] {
  const meshes = Object.values(activeChar.runtime.meshes);
  return activeChar.id === 'corvette' || activeChar.id === 'aurelia' ? meshes : meshes.filter((m) => isObjectChainVisible(m));
}

function countMeshInstances(mesh: THREE.Mesh): number {
  return mesh instanceof THREE.InstancedMesh ? mesh.count : 1;
}

function countMeshTriangles(mesh: THREE.Mesh): number {
  const geometry = mesh.geometry;
  return (geometry.index?.count ?? geometry.attributes.position.count) * countMeshInstances(mesh) / 3;
}

function computeStats() {
  let tris = 0;
  let meshCount = 0;
  activeChar.root.traverse((c) => {
    const m = c as THREE.Mesh;
    if (m.isMesh && m.geometry !== pivotGeo && isObjectChainVisible(m)) {
      meshCount += countMeshInstances(m);
      tris += countMeshTriangles(m);
    }
  });
  const activeNodesCount = Object.values(activeChar.runtime.nodes).filter((n) => isObjectChainVisible(n)).length;
  return {
    tris: Math.round(tris),
    meshCount,
    nodeCount: activeNodesCount,
  };
}

let shownModelStats: (ReturnType<typeof computeStats> & { jointCount: number }) | undefined;

function updateStatsUI() {
  const st = computeStats();
  const visibleJoints = Object.values(activeChar.runtime.joints).filter((j) => isObjectChainVisible(j.node)).length;
  if (shownModelStats?.tris === st.tris
      && shownModelStats.meshCount === st.meshCount
      && shownModelStats.nodeCount === st.nodeCount
      && shownModelStats.jointCount === visibleJoints) return;
  shownModelStats = { ...st, jointCount: visibleJoints };
  modelStatsEl.innerHTML = `Üçgen: <strong>${st.tris.toLocaleString('tr-TR')}</strong> · Mesh: <strong>${st.meshCount}</strong> · Bileşen: <strong>${st.nodeCount}</strong> · Eklem: <strong>${visibleJoints}</strong>`;
}

function countBoardPartTriangles(part: THREE.Object3D): number {
  let triangles = 0;
  const visit = (object: THREE.Object3D) => {
    if (!object.visible || (object !== part && activeChar.runtime.nodes[object.name] === object)) return;
    const mesh = object as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry !== pivotGeo) triangles += countMeshTriangles(mesh);
    for (const child of object.children) visit(child);
  };
  visit(part);
  return triangles;
}

function buildPartsManifest() {
  const st = computeStats();
  const rootKeyByChar: Record<CharacterId, string> = {
    robot: 'root',
    luna: 'luna-root',
    kitsune: 'kitsune-root',
    quadrix: 'quadrix-root',
    'quadrix-board': 'quadrix-board-root',
    corvette: 'corvette-root',
    aurelia: 'aurelia-root',
  };
  const rootKey = rootKeyByChar[activeChar.id];
  const parts = Object.entries(activeChar.runtime.nodes)
    .filter(([id, node]) => id !== rootKey && isObjectChainVisible(node))
    .map(([id, node]) => {
      if (activeChar.id === 'quadrix-board') {
        return { name: id, kind: 'part', module: id, triangles: Math.round(countBoardPartTriangles(node)) };
      }
      let triangles = 0;
      node.traverse((c) => {
        const m = c as THREE.Mesh;
        if (
          m.isMesh &&
          m.geometry !== pivotGeo &&
          (c === node || c.userData.explodeWithParent || !activeChar.runtime.nodes[c.name])
        ) {
          triangles += m.geometry.index ? m.geometry.index.count / 3 : m.geometry.attributes.position.count / 3;
        }
      });
      return { name: id, kind: 'part', module: id, triangles: Math.round(triangles) };
    });
  const modelSlugByChar: Record<CharacterId, string> = {
    robot: 'scout-explorer-robot',
    luna: 'luna-character',
    kitsune: 'kitsune-09-cyber-ronin',
    quadrix: activeQuadrixPiece === 'all' ? 'quadrix-tetromino-set' : `quadrix-piece-${activeQuadrixPiece}`,
    'quadrix-board': 'quadrix-playable-board',
    corvette: 'corvette-eray-2024',
    aurelia: 'aurelia-electric-gt',
  };
  return {
    model: modelSlugByChar[activeChar.id],
    parts,
    unnamedMeshes: 0,
    integralMeshes: st.meshCount,
    triangles: st.tris,
  };
}

function getExportTargetObject(): { target: THREE.Object3D; slug: string } {
  if (activeChar.id === 'quadrix' && activeQuadrixPiece !== 'all') {
    const pieceNode = activeChar.runtime.nodes[`quadrix-piece-${activeQuadrixPiece}`];
    if (pieceNode) {
      return { target: pieceNode, slug: `quadrix-${activeQuadrixPiece}` };
    }
  }
  return { target: activeChar.root, slug: activeChar.id };
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  // Give the browser time to open the URL before releasing the file.
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

exportManifestBtn.addEventListener('click', () => {
  const { slug } = getExportTargetObject();
  const blob = new Blob([JSON.stringify(buildPartsManifest(), null, 2)], { type: 'application/json' });
  downloadBlob(blob, `${slug}-parts-manifest.json`);
});

exportGlbBtn.addEventListener('click', () => {
  const assetPath = activeChar.id === 'luna' ? lunaModelPath : activeChar.id === 'kitsune' ? kitsuneModelPath : activeChar.id === 'aurelia' ? modelAssetPaths.aurelia : null;
  if (assetPath) {
    const link = document.createElement('a');
    link.href = `${import.meta.env.BASE_URL}${assetPath}`;
    link.download = `${activeChar.id}-3d.glb`;
    link.click();
    return;
  }
  const selection = getExportTargetObject();
  let animations: THREE.AnimationClip[] = [];
  if (activeChar.id === 'corvette') {
    const model = corvetteBuilt.createAnimatedExport();
    selection.target = model.target;
    animations = model.animations;
  } else if (activeChar.id === 'quadrix-board') {
    selection.target = quadrixBoardBuilt.createExportRoot();
    selection.slug = 'quadrix-board';
  } else if (activeChar.id === 'robot') {
    const robot = getScout();
    selection.target = robot.createExportRoot();
    animations = Object.values(robot.animator.clips);
  }
  const exporter = new GLTFExporter();
  exporter.parse(
    selection.target,
    (result) => {
      const blob = new Blob([result as ArrayBuffer], { type: 'model/gltf-binary' });
      downloadBlob(blob, `${selection.slug}-3d.glb`);
    },
    (err) => console.error('GLB export error:', err),
    { binary: true, animations },
  );
});

// ==================== CHARACTER SWITCHER ====================
const shownTetrisHud: { score?: number; level?: number; lines?: number; status?: TetrisSnapshot['status'] } = {};

function syncTetrisHudFromSnapshot(snap: TetrisSnapshot) {
  if (shownTetrisHud.score !== snap.score) {
    shownTetrisHud.score = snap.score;
    tetrisScoreEl.textContent = snap.score.toLocaleString('tr-TR');
  }
  if (shownTetrisHud.level !== snap.level) {
    shownTetrisHud.level = snap.level;
    tetrisLevelEl.textContent = String(snap.level);
  }
  if (shownTetrisHud.lines !== snap.lines) {
    shownTetrisHud.lines = snap.lines;
    tetrisLinesEl.textContent = String(snap.lines);
  }
  if (shownTetrisHud.status === snap.status) return;
  shownTetrisHud.status = snap.status;
  tetrisStatusEl.dataset.state = snap.status;
  if (snap.status === 'playing') {
    tetrisStatusEl.textContent = 'Oynanıyor';
    tetrisToggleBtn.textContent = '⏸ Duraklat';
  } else if (snap.status === 'paused') {
    tetrisStatusEl.textContent = 'Duraklatıldı';
    tetrisToggleBtn.textContent = '▶ Devam Et';
  } else if (snap.status === 'gameover') {
    tetrisStatusEl.textContent = 'Oyun Bitti';
    tetrisToggleBtn.textContent = '▶ Tekrar Oyna';
  } else {
    tetrisStatusEl.textContent = 'Hazır';
    tetrisToggleBtn.textContent = '▶ Başlat';
  }
}

quadrixBoardBuilt.setOnStateChange((snap, meshVisibilityChanged) => {
  syncTetrisHudFromSnapshot(snap);
  if (meshVisibilityChanged && activeChar.id === 'quadrix-board') updateStatsUI();
});

function syncCorvetteHudFromState(st: CorvetteInteractiveState | AureliaInteractiveState) {
  const isAurelia = activeChar.id === 'aurelia';
  const aureliaState = isAurelia ? st as AureliaInteractiveState : undefined;
  const corvetteState = isAurelia ? undefined : st as CorvetteInteractiveState;
  const allOpen = aureliaState
    ? aureliaState.doorL && aureliaState.doorR && aureliaState.hood && aureliaState.hatch && aureliaState.spoilerRaised
    : Boolean(corvetteState?.doorL && corvetteState.doorR && corvetteState.hood && corvetteState.rearHatch && !corvetteState.roofClosed);
  corvetteActionBtns.forEach((btn) => {
    const act = btn.dataset.cact;
    if (act === 'doorL') btn.classList.toggle('active', st.doorL);
    else if (act === 'doorR') btn.classList.toggle('active', st.doorR);
    else if (act === 'hood') btn.classList.toggle('active', st.hood);
    else if (act === 'rearHatch') btn.classList.toggle('active', Boolean(aureliaState ? aureliaState.hatch : corvetteState?.rearHatch));
    else if (act === 'spoiler') {
      btn.hidden = !isAurelia;
      btn.classList.toggle('active', Boolean(aureliaState?.spoilerRaised));
    }
    else if (act === 'roof') {
      btn.hidden = isAurelia;
      if (isAurelia) return;
      btn.classList.toggle('active', st.roofClosed);
      btn.textContent = st.roofClosed ? 'Tavan: Kapalı' : 'Tavan: Açık';
    } else if (act === 'lights') {
      btn.classList.toggle('active', st.lightsOn);
    } else if (act === 'steer') {
      btn.hidden = isAurelia;
      if (isAurelia) return;
      const steerDeg = 'steerDeg' in st ? st.steerDeg : 0;
      btn.classList.toggle('active', steerDeg !== 0);
      btn.textContent = `Direksiyon: ${steerDeg}°`;
    } else if (act === 'all') {
      btn.textContent = allOpen ? 'Hepsini Kapat' : 'Hepsini Aç';
    }
  });
  if (activeChar.id === 'corvette' || activeChar.id === 'aurelia') {
    optSpecial.checked = st.lightsOn;
    specialOptionState[activeChar.id] = st.lightsOn;
  }
  if (evalMode) return;
  if (st.doorL || st.doorR || st.hood || ('rearHatch' in st ? st.rearHatch : st.hatch) || !st.roofClosed) {
    corvetteClosingTime = 0;
    if (corvettePanelsExtended) return;
    corvettePanelsExtended = true;
    if (activeChar.id === 'corvette' || activeChar.id === 'aurelia') refreshCameraLayout(true);
  } else if (corvettePanelsExtended && corvetteClosingTime === 0) {
    corvetteClosingTime = ROOF_TRAVEL_SECONDS;
  }
}

corvetteBuilt.setOnStateChange(syncCorvetteHudFromState);
aureliaBuilt.setOnStateChange(syncCorvetteHudFromState);

const steerCycle = [0, 24, -24];
corvetteActionBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    const act = btn.dataset.cact;
    if (!act) return;
    manualMode = false;
    syncMobileQuickAnim();
    if (activeChar.id === 'aurelia') {
      if (act === 'all') {
        const st = aureliaBuilt.getInteractiveState();
        aureliaBuilt.setAllOpen(!(st.doorL && st.doorR && st.hood && st.hatch && st.spoilerRaised));
      } else if (act === 'rearHatch') aureliaBuilt.togglePart('hatch');
      else if (act === 'spoiler') aureliaBuilt.togglePart('spoiler');
      else if (act === 'steer') return;
      else aureliaBuilt.togglePart(act as AureliaPartToggle);
    } else if (act === 'all') {
      const st = corvetteBuilt.getInteractiveState();
      const allOpen = st.doorL && st.doorR && st.hood && st.rearHatch && !st.roofClosed;
      corvetteBuilt.setAllOpen(!allOpen);
    } else if (act === 'steer') {
      const cur = corvetteBuilt.getInteractiveState().steerDeg;
      const idx = steerCycle.indexOf(cur);
      corvetteBuilt.setSteerDeg(steerCycle[(idx + 1) % steerCycle.length]);
    } else {
      corvetteBuilt.togglePart(act as CorvettePartToggle);
    }
  });
});

function syncQuadrixSubbarUI() {
  const isQuadrix = activeChar.id === 'quadrix';
  const isBoard = activeChar.id === 'quadrix-board';
  const isCorvette = activeChar.id === 'corvette' || activeChar.id === 'aurelia';
  quadrixSubbar.hidden = !isQuadrix;
  tetrisHud.hidden = !isBoard;
  tetrisTouchPad.hidden = !isBoard;
  corvetteHud.hidden = !isCorvette;
  qpieceButtons.forEach((b) => b.classList.toggle('active', b.dataset.qpiece === activeQuadrixPiece));
  if (isQuadrix) {
    charTitleEl.textContent =
      activeQuadrixPiece === 'all'
        ? 'Quadrix — T / J / L / O / I Parçaları'
        : `Quadrix — ${activeQuadrixPiece.toUpperCase()} Parçası 3B`;
    quadrixEntry.cameraFraming = getQuadrixFraming(activeQuadrixPiece);
    quadrixEntry.contactShadowConfig =
      activeQuadrixPiece === 'all'
        ? { positions: [[0.24, 0.001, 0.04], [-0.24, 0.001, 0.04]], size: [0.34, 0.24] }
        : { positions: [[0, 0.001, 0]], size: [0.28, 0.16] };
  }
}

function selectQuadrixPiece(pieceId: QuadrixFilterId) {
  stopCinematic();
  activeQuadrixPiece = pieceId;
  quadrixBuilt.setPieceFilter(pieceId);
  if (activeChar.id !== 'quadrix') {
    switchCharacter('quadrix');
    return;
  }
  syncQuadrixSubbarUI();
  pickableMeshes = getActivePickables();
  hoveredMesh = null;
  hoverTag.hidden = true;
  populateJointSelect();
  if (gizmoEnabled && activeChar.runtime.joints[selectedJointId]) {
    transformControls.attach(activeChar.runtime.joints[selectedJointId].node);
    gizmoHelper.visible = true;
  }
  syncJointSliders(selectedJointId);
  studio.setContactShadowLayout(
    quadrixEntry.contactShadowConfig.positions,
    quadrixEntry.contactShadowConfig.size,
  );
  applyStudioCameraPreset();
  updateStatsUI();
}

function prepareFootContactAnchors(entry: CharacterEntry) {
  const { id, runtime, root, contactShadowConfig } = entry;
  const left = runtime.nodes[id === 'robot' ? 'boot-l' : `${id}-foot_l`];
  const right = runtime.nodes[id === 'robot' ? 'boot-r' : `${id}-foot_r`];
  if (!left || !right) return;

  // Capture neutral local anchors without changing the selected pose or animation.
  const nodes = new Set([root, ...Object.values(runtime.joints).map(joint => joint.node)]);
  const liveTransforms = Array.from(nodes, node => ({ node, position: node.position.clone(), rotation: node.quaternion.clone() }));
  runtime.applyPosePreset('a-pose');
  const body = runtime.nodes[`${id}-body`];
  if (body) body.position.y = 0;
  const halfFootLength = contactShadowConfig.size[1] / 4;
  footContactAnchors.set(entry, [left, right].map((node, index) => {
    const [x, y, z] = contactShadowConfig.positions[index];
    return {
      node,
      heel: node.worldToLocal(new THREE.Vector3(x, y, z - halfFootLength)),
      toe: node.worldToLocal(new THREE.Vector3(x, y, z + halfFootLength)),
    };
  }));
  for (const { node, position, rotation } of liveTransforms) {
    node.position.copy(position);
    node.quaternion.copy(rotation);
  }
}

function syncCharacterUI(opts?: { pose?: PosePreset; keepExplode?: boolean }) {
  document.body.dataset.theme = activeChar.id;
  charTitleEl.textContent = activeChar.label;
  exportGlbBtn.textContent = activeChar.id === 'corvette' ? 'Animasyonlu GLB / Animated GLB' : activeChar.id === 'aurelia' ? 'Aurelia GLB / Download GLB' : 'GLB İndir';
  charButtons.forEach((b) => b.classList.toggle('active', b.dataset.char === activeChar.id));
  underbodyCameraButton.hidden = activeChar.id !== 'corvette' && activeChar.id !== 'aurelia';
  activeView = resolveCameraPreset(activeView, activeChar.id);
  setActiveCamButton(activeView);
  syncQuadrixSubbarUI();
  syncMobileQuickAnim();

  // Special toggle
  optSpecialLabel.textContent = activeChar.specialToggle.label;
  optSpecial.checked = specialOptionState[activeChar.id];
  activeChar.runtime.setSpecialOption?.(activeChar.specialToggle.key, optSpecial.checked);

  // Explode
  const explodePct = opts?.keepExplode ? parseFloat(explodeRange.value) : 0;
  if (!opts?.keepExplode) {
    explodeRange.value = '0';
    explodeVal.textContent = '0%';
  }
  activeChar.runtime.setExplodeFactor(explodePct / 100);

  // Joints & Picker
  pickableMeshes = getActivePickables();
  hoveredMesh = null;
  hoverTag.hidden = true;
  selectedInfo.innerHTML =
    'Model üzerinde herhangi bir parçaya tıkla — otomatik eklem gizmosu ve <code>img2threejs</code> bilgisi açılır.';

  populateJointSelect();
  if (gizmoEnabled && activeChar.runtime.joints[selectedJointId]) {
    transformControls.attach(activeChar.runtime.joints[selectedJointId].node);
    gizmoHelper.visible = true;
  } else {
    transformControls.detach();
    gizmoHelper.visible = false;
  }
  syncJointSliders(selectedJointId);

  // Visual toggles & camera
  applyPivotVisibility(optPivots.checked);
  applyWireframeState(optWire.checked);
  studio.setContactShadowLayout(
    activeChar.contactShadowConfig.positions,
    activeChar.contactShadowConfig.size,
    footContactAnchors.get(activeChar),
  );
  applyStudioCameraPreset();

  if (opts?.pose) {
    manualMode = false;
    activeClip = opts.pose;
    activeChar.runtime.applyPosePreset(opts.pose);
    activeChar.animator.playClip(opts.pose);
    setActiveAnimButton(opts.pose);
  } else if (!manualMode) {
    activeChar.animator.playClip(activeClip);
    setActiveAnimButton(activeClip);
  }

  updateStatsUI();
}

function switchCharacter(id: CharacterId, opts?: { pose?: PosePreset }) {
  const nextEntry = characters[id];
  stopCinematic();
  if (nextEntry.id === activeChar.id && scene.children.includes(activeChar.root)) {
    if (opts?.pose) syncCharacterUI({ pose: opts.pose });
    return;
  }
  if (activeChar.id === 'quadrix-board' && quadrixBoardBuilt.engine.getStatus() === 'playing') {
    quadrixBoardBuilt.engine.pause();
    quadrixBoardBuilt.syncVisuals(true);
  }
  transformControls.detach();
  gizmoHelper.visible = false;
  pendingHover = null;
  scene.remove(activeChar.root);
  activeChar = nextEntry;
  studio.setShadowCacheEnabled(activeChar.id === 'corvette' || activeChar.id === 'aurelia');
  scene.add(activeChar.root);
  if (activeChar.id === 'quadrix-board' && !evalMode) {
    activeView = 'front';
    setActiveCamButton('front');
  }
  syncCharacterUI({ pose: opts?.pose });
  void loadSelectedModel(id);
}

// ==================== TETRIS PLAYABLE CONTROLS ====================
function triggerTetrisAction(act: string) {
  const eng = quadrixBoardBuilt.engine;
  if (eng.getStatus() === 'ready' && act !== 'pause') {
    eng.start();
  }
  if (act === 'left') eng.move(-1);
  else if (act === 'right') eng.move(1);
  else if (act === 'soft') eng.softDrop();
  else if (act === 'drop') eng.hardDrop();
  else if (act === 'rotcw') eng.rotate(1);
  else if (act === 'rotccw') eng.rotate(-1);
  else if (act === 'hold') eng.hold();
  quadrixBoardBuilt.syncVisuals(true);
}

function focusTetrisFromPointer(event: MouseEvent) {
  if (event.detail > 0) renderer.domElement.focus({ preventScroll: true });
}

tetrisToggleBtn.addEventListener('click', (event) => {
  quadrixBoardBuilt.engine.toggleStartPause();
  quadrixBoardBuilt.syncVisuals(true);
  focusTetrisFromPointer(event);
});

tetrisRestartBtn.addEventListener('click', (event) => {
  quadrixBoardBuilt.engine.restart();
  quadrixBoardBuilt.syncVisuals(true);
  focusTetrisFromPointer(event);
});

function readTetrisSeed(): number | undefined {
  const raw = tetrisSeedInput.value.trim();
  if (!raw) return undefined;
  const seed = Number(raw);
  if (!Number.isSafeInteger(seed)) {
    shownTetrisHud.status = undefined;
    tetrisStatusEl.textContent = 'Geçersiz seed / Invalid seed';
    return undefined;
  }
  return seed;
}

tetrisSeedApplyBtn.addEventListener('click', (event) => {
  const seed = readTetrisSeed();
  if (tetrisSeedInput.value.trim() && seed === undefined) return;
  quadrixBoardBuilt.engine.restart(seed ?? null);
  quadrixBoardBuilt.syncVisuals(true);
  focusTetrisFromPointer(event);
});

tpadButtons.forEach((btn) => {
  btn.addEventListener('click', (event) => {
    const act = btn.dataset.tact;
    if (act) triggerTetrisAction(act);
    focusTetrisFromPointer(event);
  });
});

window.addEventListener('keydown', (ev) => {
  if (activeChar.id !== 'quadrix-board' || aboutModal.open) return;
  const tag = (ev.target as HTMLElement | null)?.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

  const code = ev.code;
  if (code === 'Space' && tag === 'BUTTON') return;
  if (code === 'ArrowLeft' || code === 'KeyA') {
    ev.preventDefault();
    triggerTetrisAction('left');
  } else if (code === 'ArrowRight' || code === 'KeyD') {
    ev.preventDefault();
    triggerTetrisAction('right');
  } else if (code === 'ArrowDown' || code === 'KeyS') {
    ev.preventDefault();
    triggerTetrisAction('soft');
  } else if (code === 'ArrowUp' || code === 'KeyX' || code === 'KeyW') {
    ev.preventDefault();
    triggerTetrisAction('rotcw');
  } else if (code === 'KeyZ') {
    ev.preventDefault();
    triggerTetrisAction('rotccw');
  } else if (code === 'Space') {
    ev.preventDefault();
    if (quadrixBoardBuilt.engine.getStatus() === 'ready') {
      quadrixBoardBuilt.engine.start();
      quadrixBoardBuilt.syncVisuals(true);
    } else {
      triggerTetrisAction('drop');
    }
  } else if (code === 'KeyC' || code === 'ShiftLeft' || code === 'ShiftRight') {
    ev.preventDefault();
    triggerTetrisAction('hold');
  } else if (code === 'KeyP') {
    ev.preventDefault();
    quadrixBoardBuilt.engine.toggleStartPause();
    quadrixBoardBuilt.syncVisuals(true);
  } else if (code === 'KeyR') {
    ev.preventDefault();
    quadrixBoardBuilt.engine.restart();
    quadrixBoardBuilt.syncVisuals(true);
  }
});

charButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const id = btn.dataset.char as CharacterId;
    switchCharacter(id);
  });
});

qpieceButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const pieceId = btn.dataset.qpiece as QuadrixFilterId;
    selectQuadrixPiece(pieceId);
  });
});

corvetteBuilt.setOnModelLoaded(() => {
  attachPivotMarkers(corvetteEntry);
  if (activeChar.id === 'corvette') {
    pickableMeshes = getActivePickables();
    applyPivotVisibility(optPivots.checked);
    applyWireframeState(optWire.checked);
    populateJointSelect();
    selectJoint(selectedJointId);
    refreshCameraLayout();
    updateStatsUI();
    renderer.render(scene, camera);
  }
  syncCorvetteHudFromState(corvetteBuilt.getInteractiveState());
});

aureliaBuilt.setOnModelLoaded(() => refreshOnGlbReady(aureliaEntry));

const refreshOnGlbReady = (entry: CharacterEntry) => {
  prepareFootContactAnchors(entry);
  attachPivotMarkers(entry);
  if (activeChar.id === entry.id) {
    studio.setContactShadowLayout(entry.contactShadowConfig.positions, entry.contactShadowConfig.size, footContactAnchors.get(entry));
    pickableMeshes = getActivePickables();
    applyPivotVisibility(optPivots.checked);
    applyWireframeState(optWire.checked);
    populateJointSelect();
    selectJoint(selectedJointId);
    refreshCameraLayout();
    updateStatsUI();
    renderer.render(scene, camera);
  }
};

lunaBuilt.setOnModelLoaded(() => refreshOnGlbReady(lunaEntry));
kitsuneBuilt.setOnModelLoaded(() => refreshOnGlbReady(kitsuneEntry));

// Initialize the interface before fetching the selected model.
syncCharacterUI({ pose: initialPoseParam });
void loadSelectedModel(initialCharParam);

// Expose deterministic inspection API
(window as unknown as Record<string, unknown>).__SCOUT_ROBOT_API__ = {
  setCharacter: (id: CharacterId, pose?: PosePreset) => {
    switchCharacter(id, pose ? { pose } : undefined);
    renderer.render(scene, camera);
  },
  getActiveCharacter: () => activeChar.id,
  setQuadrixPiece: (piece: QuadrixFilterId) => {
    selectQuadrixPiece(piece);
    renderer.render(scene, camera);
  },
  getQuadrixPiece: () => activeQuadrixPiece,
  setView: (view: CameraPreset, pose?: PosePreset, charId?: CharacterId, quadrixPiece?: QuadrixFilterId) => {
    stopCinematic();
    if (charId && charId !== activeChar.id) {
      switchCharacter(charId, pose ? { pose } : undefined);
    } else if (pose) {
      manualMode = false;
      activeClip = pose;
      activeChar.animator.playClip(pose);
      activeChar.animator.update(0.016);
      setActiveAnimButton(pose);
    }
    if (activeChar.id === 'quadrix' && quadrixPiece) {
      selectQuadrixPiece(quadrixPiece);
    }
    activeView = resolveCameraPreset(view, activeChar.id);
    setActiveCamButton(activeView);
    applyStudioCameraPreset();
    renderer.render(scene, camera);
  },
  playCinematic: () => {
    if (cinematicActive) stopCinematic();
    startCinematic();
    renderer.render(scene, camera);
  },
  stopCinematic: () => {
    stopCinematic();
    renderer.render(scene, camera);
  },
  getCinematicState: () => ({ active: cinematicActive, elapsed: cinematicElapsed, duration: cinematicDuration }),
  setLighting: (preset: LightingPreset) => {
    studio.applyLightingPreset(preset);
    lightButtons.forEach((b) => b.classList.toggle('active', b.dataset.light === preset));
    renderer.render(scene, camera);
  },
  exportPartsManifest: buildPartsManifest,
  getStats: computeStats,
  getJointNames: () => Object.keys(activeChar.runtime.joints),
  tetris: {
    start: () => {
      quadrixBoardBuilt.engine.start();
      quadrixBoardBuilt.syncVisuals(true);
    },
    pause: () => {
      quadrixBoardBuilt.engine.pause();
      quadrixBoardBuilt.syncVisuals(true);
    },
    restart: (seed?: number | null) => {
      quadrixBoardBuilt.engine.restart(seed);
      quadrixBoardBuilt.syncVisuals(true);
    },
    move: (dx: -1 | 1) => {
      quadrixBoardBuilt.engine.move(dx);
      quadrixBoardBuilt.syncVisuals(true);
    },
    rotate: (dir: 1 | -1) => {
      quadrixBoardBuilt.engine.rotate(dir);
      quadrixBoardBuilt.syncVisuals(true);
    },
    hardDrop: () => {
      quadrixBoardBuilt.engine.hardDrop();
      quadrixBoardBuilt.syncVisuals(true);
    },
    hold: () => {
      quadrixBoardBuilt.engine.hold();
      quadrixBoardBuilt.syncVisuals(true);
    },
    getState: () => quadrixBoardBuilt.engine.getSnapshot(),
  },
  corvette: {
    waitForReady: () => corvetteBuilt.ready,
    toggle: (part: CorvettePartToggle) => {
      corvetteBuilt.togglePart(part);
      for (let i = 0; i < 40; i++) corvetteBuilt.animator.update(0.05, i * 0.05);
      renderer.render(scene, camera);
    },
    setAllOpen: (open: boolean) => {
      corvetteBuilt.setAllOpen(open);
      for (let i = 0; i < 40; i++) corvetteBuilt.animator.update(0.05, i * 0.05);
      renderer.render(scene, camera);
    },
    setSteerDeg: (deg: number) => {
      corvetteBuilt.setSteerDeg(deg);
      for (let i = 0; i < 40; i++) corvetteBuilt.animator.update(0.05, i * 0.05);
      renderer.render(scene, camera);
    },
    getState: () => corvetteBuilt.getInteractiveState(),
  },
  luna: {
    waitForReady: () => lunaBuilt.ready,
  },
  kitsune: {
    waitForReady: () => kitsuneBuilt.ready,
  },
  previewClipAt: (clip: AnimationClipId, timeSec: number) => {
    manualMode = false;
    activeClip = clip;
    activeChar.animator.playClip(clip);
    activeChar.animator.update(timeSec, timeSec);
    setActiveAnimButton(clip);
    renderer.render(scene, camera);
  },
  setAnimationPaused: (paused: boolean) => {
    renderer.setAnimationLoop(paused ? null : animate);
    if (paused) renderer.render(scene, camera);
  },
};

// Render loop using THREE.Timer (r186 standard)
const timer = new THREE.Timer();
timer.connect(document);

function animate() {
  timer.update();
  const delta = timer.getDelta();
  const elapsed = timer.getElapsed();

  if (activeChar.id === 'quadrix-board') quadrixBoardBuilt.updateGame(delta);
  if (!manualMode) {
    const motionDelta = delta * animSpeed;
    if (activeChar.id === 'corvette' || activeChar.id === 'aurelia') {
      if (activeChar.id === 'corvette') corvetteBuilt.animator.update(motionDelta, elapsed, delta);
      else aureliaBuilt.animator.update(motionDelta, elapsed, delta);
      if (corvetteClosingTime > 0) {
        corvetteClosingTime = Math.max(0, corvetteClosingTime - delta);
        if (corvetteClosingTime === 0) {
          corvettePanelsExtended = false;
          cameraBounds.delete(activeChar.id);
          refreshCameraLayout(true);
        }
      }
    } else activeChar.animator.update(motionDelta, elapsed);
  }
  if (activeChar.id === 'robot') {
    getScout().coreEmissive.emissiveIntensity = 0.45 + Math.sin(elapsed * 2.8) * 0.12;
  }

  controls.update(delta);
  updateCinematic(delta);
  renderer.render(scene, camera);
}

renderer.setAnimationLoop(animate);

const syncPanelTop = () => {
  const bottom = Math.ceil(topbarEl.getBoundingClientRect().bottom + 10);
  document.documentElement.style.setProperty('--panel-top', `${Math.max(68, bottom)}px`);
  refreshCameraLayout();
};
syncPanelTop();
if (topbarEl && typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(syncPanelTop).observe(topbarEl);
}

let lastMobileMode = isMobileViewport();

window.addEventListener('resize', () => {
  const mobileNow = isMobileViewport();
  if (!evalMode && mobileNow !== lastMobileMode) panel.classList.toggle('collapsed', mobileNow);
  lastMobileMode = mobileNow;
  camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  transformControls.setSize(mobileNow ? 0.78 : 0.52);
  syncPanelTop();
});
