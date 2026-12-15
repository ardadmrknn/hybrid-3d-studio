import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createStaticShadowCache } from './staticShadowCache.ts';

export type LightingPreset = 'reference' | 'hangar' | 'grazing' | 'cinematic';
export type CameraPreset = 'front' | 'back' | 'right' | 'left' | 'hero';

export interface CameraFraming {
  targetY: number;
  dist: number;
  heroPos: [number, number, number];
}

export interface SceneRig {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  envTexture: THREE.Texture;
  keyLight: THREE.DirectionalLight;
  fillLight: THREE.DirectionalLight;
  rimLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  shadowPlane: THREE.Mesh;
  gridHelper: THREE.GridHelper;
  applyLightingPreset: (preset: LightingPreset) => void;
  applyCameraPreset: (
    preset: CameraPreset,
    controls?: { target: THREE.Vector3; update: () => void },
    framing?: CameraFraming,
    options?: { targetOffsetY?: number; distScale?: number },
  ) => void;
  setContactShadowLayout: (positions: [number, number, number][], size: [number, number]) => void;
  setGridVisible: (visible: boolean) => void;
  setShadowCacheEnabled: (enabled: boolean) => void;
  dispose: () => void;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(20, 20, 22, 0.36)');
  grad.addColorStop(0.55, 'rgba(20, 20, 22, 0.14)');
  grad.addColorStop(1.0, 'rgba(20, 20, 22, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createStudioScene(canvas: HTMLCanvasElement): SceneRig {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(canvas.clientWidth || window.innerWidth, canvas.clientHeight || window.innerHeight, false);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.00;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xc8c7c8);

  const createEnvironment = () => {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    try {
      return pmrem.fromScene(room, 0.04);
    } finally {
      room.dispose();
      pmrem.dispose();
    }
  };
  let environment = createEnvironment();
  scene.environment = environment.texture;
  scene.environmentIntensity = 0.72;

  // The GPU-generated environment has no source pixels to reupload after a loss.
  const restoreEnvironment = () => {
    const previous = environment;
    environment = createEnvironment();
    scene.environment = environment.texture;
    previous.dispose();
  };
  canvas.addEventListener('webglcontextrestored', restoreEnvironment);

  const aspect = (canvas.clientWidth || window.innerWidth) / Math.max(1, canvas.clientHeight || window.innerHeight);
  const camera = new THREE.PerspectiveCamera(32, aspect, 0.05, 50);

  // Studio Three-Point + Hemisphere Lighting
  const hemiLight = new THREE.HemisphereLight(0xf4f6fa, 0x7a7674, 0.95);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xfffdf8, 2.25);
  keyLight.position.set(-2.4, 4.2, 3.6);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.bias = -0.00025;
  keyLight.shadow.normalBias = 0.015;
  keyLight.shadow.radius = 5;
  keyLight.shadow.camera.near = 0.5;
  keyLight.shadow.camera.far = 14;
  keyLight.shadow.camera.left = -1.2;
  keyLight.shadow.camera.right = 1.2;
  keyLight.shadow.camera.top = 1.4;
  keyLight.shadow.camera.bottom = -1.2;
  keyLight.shadow.camera.updateProjectionMatrix();
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xe6eefc, 0.75);
  fillLight.position.set(3.2, 2.0, 2.8);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(0xffffff, 1.05);
  rimLight.position.set(0.5, 3.0, -4.0);
  scene.add(rimLight);

  // Keep real robot self-shadowing on, while floor uses soft under-boot studio contact shadows
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(4, 4),
    new THREE.ShadowMaterial({ opacity: 0.02 }),
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.0005;
  shadowPlane.receiveShadow = false;
  scene.add(shadowPlane);

  const contactTex = createContactShadowTexture();
  const contactBlobL = new THREE.Mesh(
    new THREE.PlaneGeometry(0.22, 0.28),
    new THREE.MeshBasicMaterial({ map: contactTex, transparent: true, depthWrite: false }),
  );
  contactBlobL.rotation.x = -Math.PI / 2;
  contactBlobL.position.set(0.095, 0.001, 0.015);
  scene.add(contactBlobL);

  const contactBlobR = new THREE.Mesh(
    new THREE.PlaneGeometry(0.22, 0.28),
    new THREE.MeshBasicMaterial({ map: contactTex, transparent: true, depthWrite: false }),
  );
  contactBlobR.rotation.x = -Math.PI / 2;
  contactBlobR.position.set(-0.095, 0.001, 0.015);
  scene.add(contactBlobR);

  const contactBlob = new THREE.Group();
  contactBlob.add(contactBlobL, contactBlobR);
  scene.add(contactBlob);

  const gridHelper = new THREE.GridHelper(2.4, 24, 0x8b8d94, 0xa8aab2);
  gridHelper.position.y = 0.0002;
  gridHelper.visible = false;
  scene.add(gridHelper);

  const applyLightingPreset = (preset: LightingPreset) => {
    if (preset === 'reference') {
      scene.background = new THREE.Color(0xc6c4c6);
      scene.environmentIntensity = 0.92;
      renderer.toneMappingExposure = 1.05;
      hemiLight.color.setHex(0xf8f9fc);
      hemiLight.groundColor.setHex(0xc4c8d0);
      hemiLight.intensity = 0.86;
      keyLight.color.setHex(0xffffff);
      keyLight.intensity = 2.35;
      keyLight.position.set(-2.4, 4.2, 3.6);
      fillLight.color.setHex(0xe6eefc);
      fillLight.intensity = 0.72;
      rimLight.color.setHex(0xecf4ff);
      rimLight.intensity = 2.15;
      rimLight.position.set(0.4, 2.3, -3.4);
      contactBlob.visible = true;
    } else if (preset === 'hangar') {
      scene.background = new THREE.Color(0x11151d);
      scene.environmentIntensity = 0.95;
      renderer.toneMappingExposure = 1.12;
      hemiLight.color.setHex(0x88b2ff);
      hemiLight.groundColor.setHex(0x1f222a);
      hemiLight.intensity = 0.65;
      keyLight.color.setHex(0xffeed8);
      keyLight.intensity = 2.8;
      keyLight.position.set(-2.2, 3.8, 3.2);
      fillLight.color.setHex(0xe6eefc);
      fillLight.intensity = 0.55;
      rimLight.color.setHex(0x56b6ff);
      rimLight.intensity = 1.85;
      rimLight.position.set(0.5, 3.0, -4.0);
      contactBlob.visible = true;
    } else if (preset === 'grazing') {
      // Grazing inspection light
      scene.background = new THREE.Color(0x282b30);
      scene.environmentIntensity = 0.25;
      renderer.toneMappingExposure = 1.05;
      hemiLight.color.setHex(0xf4f6fa);
      hemiLight.groundColor.setHex(0x7a7674);
      hemiLight.intensity = 0.22;
      keyLight.color.setHex(0xfff4e0);
      keyLight.intensity = 3.8;
      keyLight.position.set(4.5, 0.75, 1.8);
      fillLight.color.setHex(0xe6eefc);
      fillLight.intensity = 0.15;
      rimLight.color.setHex(0xdbe8ff);
      rimLight.intensity = 0.45;
      rimLight.position.set(0.5, 3.0, -4.0);
      contactBlob.visible = false;
    } else {
      // Controlled warm/cool contrast for deterministic showcase captures.
      scene.background = new THREE.Color(0x0d1524);
      scene.environmentIntensity = 0.48;
      renderer.toneMappingExposure = 1.14;
      hemiLight.color.setHex(0x9ab8e8);
      hemiLight.groundColor.setHex(0x101622);
      hemiLight.intensity = 0.34;
      keyLight.color.setHex(0xffd7b0);
      keyLight.intensity = 3.0;
      keyLight.position.set(-2.8, 3.6, 2.6);
      fillLight.color.setHex(0x78b7ff);
      fillLight.intensity = 0.46;
      fillLight.position.set(3.2, 1.8, 2.4);
      rimLight.color.setHex(0x8ddcff);
      rimLight.intensity = 2.4;
      rimLight.position.set(0.2, 2.8, -3.8);
      contactBlob.visible = true;
    }
  };

  const setContactShadowLayout = (
    positions: [number, number, number][],
    size: [number, number],
  ) => {
    const sx = size[0] / 0.22;
    const sy = size[1] / 0.28;
    if (positions[0]) {
      contactBlobL.position.set(positions[0][0], positions[0][1], positions[0][2]);
      contactBlobL.scale.set(sx, sy, 1);
      contactBlobL.visible = true;
    } else {
      contactBlobL.visible = false;
    }
    if (positions[1]) {
      contactBlobR.position.set(positions[1][0], positions[1][1], positions[1][2]);
      contactBlobR.scale.set(sx, sy, 1);
      contactBlobR.visible = true;
    } else {
      contactBlobR.visible = false;
    }
  };

  const applyCameraPreset = (
    preset: CameraPreset,
    controls?: { target: THREE.Vector3; update: () => void },
    framing: CameraFraming = { targetY: 0.50, dist: 1.86, heroPos: [1.15, 0.72, 1.48] },
    options?: { targetOffsetY?: number; distScale?: number },
  ) => {
    const { targetY, dist, heroPos } = framing;
    const offsetY = options?.targetOffsetY ?? 0;
    const extraScale = options?.distScale ?? 1;
    const basePortraitScale =
      camera.aspect < 0.92 ? THREE.MathUtils.clamp(0.86 / Math.max(0.32, camera.aspect), 1.0, 1.85) : 1.0;
    const portraitScale = basePortraitScale * extraScale;
    const effectiveDist = dist * portraitScale;
    const lookY = targetY + offsetY;
    const target = new THREE.Vector3(0, lookY, 0);
    if (preset === 'front') {
      camera.position.set(0, lookY, effectiveDist);
    } else if (preset === 'back') {
      camera.position.set(0, lookY, -effectiveDist);
    } else if (preset === 'right') {
      // Character/Model's own right side is -X
      camera.position.set(-effectiveDist, lookY, 0);
    } else if (preset === 'left') {
      // Character/Model's own left side is +X
      camera.position.set(effectiveDist, lookY, 0);
    } else {
      camera.position.set(
        heroPos[0] * portraitScale,
        lookY + (heroPos[1] - targetY) * portraitScale,
        heroPos[2] * portraitScale,
      );
    }
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    if (controls) {
      controls.target.copy(target);
      controls.update();
    }
  };

  applyLightingPreset('reference');
  applyCameraPreset('hero');
  const shadowCache = createStaticShadowCache(renderer, scene, keyLight);

  return {
    scene,
    camera,
    renderer,
    get envTexture() {
      return environment.texture;
    },
    keyLight,
    fillLight,
    rimLight,
    hemiLight,
    shadowPlane,
    gridHelper,
    applyLightingPreset,
    applyCameraPreset,
    setContactShadowLayout,
    setGridVisible: (v: boolean) => {
      gridHelper.visible = v;
    },
    setShadowCacheEnabled: shadowCache.setEnabled,
    dispose: () => {
      shadowCache.dispose();
      canvas.removeEventListener('webglcontextrestored', restoreEnvironment);
      environment.dispose();
      contactTex.dispose();
      shadowPlane.geometry.dispose();
      (shadowPlane.material as THREE.Material).dispose();
      contactBlob.traverse((child) => {
        const m = child as THREE.Mesh;
        if (m.isMesh) {
          m.geometry.dispose();
          (m.material as THREE.Material).dispose();
        }
      });
      gridHelper.dispose();
      renderer.dispose();
    },
  };
}
