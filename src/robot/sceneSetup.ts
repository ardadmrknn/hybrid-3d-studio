import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createStaticShadowCache } from './staticShadowCache.ts';

export type LightingPreset = 'reference' | 'hangar' | 'grazing' | 'cinematic';
export type CameraPreset = 'front' | 'back' | 'right' | 'left' | 'hero' | 'underbody';

export interface CameraFraming {
  targetY: number;
  dist: number;
  heroPos: [number, number, number];
}

export function cameraPresetOffset(preset: CameraPreset, { targetY, dist, heroPos }: CameraFraming) {
  switch (preset) {
    case 'front': return new THREE.Vector3(0, 0, dist);
    case 'back': return new THREE.Vector3(0, 0, -dist);
    case 'left': return new THREE.Vector3(dist, 0, 0);
    case 'right': return new THREE.Vector3(-dist, 0, 0);
    case 'underbody': return new THREE.Vector3(0.0, -1.0, -0.32).normalize().multiplyScalar(dist);
    case 'hero': return new THREE.Vector3(heroPos[0], heroPos[1] - targetY, heroPos[2]);
  }
}

export interface FootContactAnchor {
  node: THREE.Object3D;
  heel: THREE.Vector3;
  toe: THREE.Vector3;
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
  setContactShadowLayout: (
    positions: [number, number, number][],
    size: [number, number],
    feet?: readonly FootContactAnchor[],
  ) => void;
  setGridVisible: (visible: boolean) => void;
  setUnderbodyLighting: (enabled: boolean) => void;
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
  const releaseEnvironment = () => environment.dispose();
  const restoreEnvironment = () => {
    environment = createEnvironment();
    scene.environment = environment.texture;
  };
  canvas.addEventListener('webglcontextlost', releaseEnvironment);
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

  const underbodyLight = new THREE.DirectionalLight(0xe9efff, 0.9);
  underbodyLight.position.set(1.3, -2.0, -1.8);
  underbodyLight.visible = false;
  scene.add(underbodyLight);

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
  const contactPlanes = [contactBlobL, contactBlobR];
  const floorRotation = contactBlobL.quaternion.clone();
  const floorNormal = new THREE.Vector3(0, 1, 0);
  const heelPoint = new THREE.Vector3();
  const toePoint = new THREE.Vector3();
  let contactFeet: readonly FootContactAnchor[] | undefined;
  let contactPlaneScaleX = 1;
  let contactPlaneScaleY = 1;
  contactPlanes.forEach((plane, index) => {
    plane.onBeforeRender = () => {
      const foot = contactFeet?.[index];
      if (!foot) return;
      // The renderer has updated the rig's world matrices before drawing the floor.
      heelPoint.copy(foot.heel).applyMatrix4(foot.node.matrixWorld);
      toePoint.copy(foot.toe).applyMatrix4(foot.node.matrixWorld);
      const clearance = Math.min(heelPoint.y, toePoint.y) - plane.position.y;
      const fade = THREE.MathUtils.smoothstep(clearance, 0.008, 0.145);
      const spread = 1 + 0.55 * fade;
      plane.position.x = (heelPoint.x + toePoint.x) / 2;
      plane.position.z = (heelPoint.z + toePoint.z) / 2;
      const yaw = Math.atan2(toePoint.x - heelPoint.x, toePoint.z - heelPoint.z);
      plane.quaternion.setFromAxisAngle(floorNormal, yaw).multiply(floorRotation);
      plane.scale.set(contactPlaneScaleX * spread, contactPlaneScaleY * spread, 1);
      plane.material.opacity = 1 - 0.9 * fade;
      plane.updateMatrixWorld();
    };
  });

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
    feet?: readonly FootContactAnchor[],
  ) => {
    contactFeet = feet;
    contactPlaneScaleX = size[0] / 0.22;
    contactPlaneScaleY = size[1] / 0.28;
    for (let index = 0; index < contactPlanes.length; index++) {
      const plane = contactPlanes[index];
      const position = positions[index];
      plane.visible = Boolean(position);
      plane.frustumCulled = !feet?.[index];
      if (!position) continue;
      plane.position.fromArray(position);
      plane.quaternion.copy(floorRotation);
      plane.scale.set(contactPlaneScaleX, contactPlaneScaleY, 1);
      plane.material.opacity = 1;
    }
  };

  const applyCameraPreset = (
    preset: CameraPreset,
    controls?: { target: THREE.Vector3; update: () => void },
    framing: CameraFraming = { targetY: 0.50, dist: 1.86, heroPos: [1.15, 0.72, 1.48] },
    options?: { targetOffsetY?: number; distScale?: number },
  ) => {
    const offsetY = options?.targetOffsetY ?? 0;
    const extraScale = options?.distScale ?? 1;
    const basePortraitScale =
      camera.aspect < 0.92 ? THREE.MathUtils.clamp(0.86 / Math.max(0.32, camera.aspect), 1.0, 1.85) : 1.0;
    const portraitScale = basePortraitScale * extraScale;
    const target = new THREE.Vector3(0, framing.targetY + offsetY, 0);
    camera.position.copy(cameraPresetOffset(preset, framing)).multiplyScalar(portraitScale).add(target);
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
    setUnderbodyLighting: (enabled: boolean) => {
      underbodyLight.visible = enabled;
      shadowPlane.visible = !enabled;
      contactBlob.visible = !enabled;
    },
    setShadowCacheEnabled: shadowCache.setEnabled,
    dispose: () => {
      shadowCache.dispose();
      canvas.removeEventListener('webglcontextlost', releaseEnvironment);
      canvas.removeEventListener('webglcontextrestored', restoreEnvironment);
      releaseEnvironment();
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
