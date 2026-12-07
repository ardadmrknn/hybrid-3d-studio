import * as THREE from 'three';

export interface CorvetteGlbMaterialHandles {
  materialsAll: THREE.Material[];
  paintMaterial: THREE.MeshPhysicalMaterial | null;
  headlightLeds: THREE.MeshStandardMaterial[];
  taillightRubies: THREE.MeshStandardMaterial[];
  taillightClears: THREE.MeshStandardMaterial[];
  dashClusters: THREE.MeshStandardMaterial[];
  setWireframe: (wireframe: boolean) => void;
  setLightsOn: (on: boolean) => void;
  dispose: () => void;
}

const DOUBLE_SIDED_MESHES = new Set([
  'corvette-windshield',
  'corvette-roof-rear-glass',
  'corvette-cabin-rear-glass',
]);

/**
 * Enhances PBR materials imported from Blender (`corvette-eray.glb`) with
 * Three.js Physical clearcoat, smoked transparent cockpit glass, forged alloy metals,
 * and toggleable LED headlamp / ruby taillight emissive handles.
 */
export function upgradeCorvetteGlbMaterials(
  root: THREE.Object3D,
  wireframe = false,
): CorvetteGlbMaterialHandles {
  const matCache = new Map<THREE.Material, THREE.Material>();
  const materialsAll: THREE.Material[] = [];
  const headlightLeds: THREE.MeshStandardMaterial[] = [];
  const taillightRubies: THREE.MeshStandardMaterial[] = [];
  const taillightClears: THREE.MeshStandardMaterial[] = [];
  const dashClusters: THREE.MeshStandardMaterial[] = [];
  let paintMaterial: THREE.MeshPhysicalMaterial | null = null;

  const tuneMaterial = (src: THREE.Material, meshName: string): THREE.Material => {
    const cached = matCache.get(src);
    if (cached) return cached;

    const std = src as THREE.MeshStandardMaterial;
    const name = std.name || '';
    let out: THREE.Material = src;

    if (name === 'corvette-riptide-blue-metallic') {
      const phys = new THREE.MeshPhysicalMaterial({
        name,
        color: new THREE.Color('#0c5ed6'),
        metalness: 0.78,
        roughness: 0.20,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        envMapIntensity: 1.25,
      });
      paintMaterial = phys;
      out = phys;
    } else if (name === 'corvette-carbon-flash-black') {
      out = new THREE.MeshPhysicalMaterial({
        name,
        color: new THREE.Color('#181b22'),
        metalness: 0.62,
        roughness: 0.22,
        clearcoat: 0.80,
        clearcoatRoughness: 0.14,
        envMapIntensity: 1.0,
      });
    } else if (name === 'corvette-tinted-glass') {
      out = new THREE.MeshPhysicalMaterial({
        name,
        color: new THREE.Color('#182433'),
        metalness: 0.12,
        roughness: 0.06,
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        envMapIntensity: 1.35,
        side: DOUBLE_SIDED_MESHES.has(meshName) ? THREE.DoubleSide : THREE.FrontSide,
      });
    } else if (name === 'corvette-led-drl') {
      const led = std.clone();
      led.color.set('#ffffff');
      led.emissive.set('#e8f4ff');
      led.emissiveIntensity = 2.4;
      led.roughness = 0.14;
      headlightLeds.push(led);
      out = led;
    } else if (name === 'corvette-taillight-ruby') {
      const ruby = std.clone();
      ruby.color.set('#8f0715');
      ruby.emissive.set('#e01022');
      ruby.emissiveIntensity = 1.85;
      ruby.roughness = 0.16;
      taillightRubies.push(ruby);
      out = ruby;
    } else if (name === 'corvette-taillight-clear') {
      const clr = std.clone();
      clr.color.set('#f4f6fa');
      clr.emissive.set('#ffe2b8');
      clr.emissiveIntensity = 0.55;
      taillightClears.push(clr);
      out = clr;
    } else if (name === 'corvette-digital-cluster') {
      const dash = std.clone();
      dash.emissive.set('#1888ff');
      dash.emissiveIntensity = 1.15;
      dashClusters.push(dash);
      out = dash;
    } else if (name === 'corvette-caliper-red') {
      out = new THREE.MeshPhysicalMaterial({
        name,
        color: new THREE.Color('#b00b18'),
        metalness: 0.42,
        roughness: 0.22,
        clearcoat: 0.90,
        clearcoatRoughness: 0.10,
      });
    } else if (name === 'corvette-eray-forged-silver') {
      const alloy = std.clone();
      alloy.color.set('#d2dae6');
      alloy.metalness = 0.94;
      alloy.roughness = 0.14;
      alloy.envMapIntensity = 1.30;
      out = alloy;
    } else if (name === 'corvette-headlight-smoked') {
      out = new THREE.MeshPhysicalMaterial({
        name,
        color: new THREE.Color('#0c1018'),
        metalness: 0.35,
        roughness: 0.08,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        envMapIntensity: 1.15,
      });
    } else if (name === 'corvette-tension-blue-leather') {
      const lthr = std.clone();
      lthr.color.set('#1456c8');
      lthr.metalness = 0.05;
      lthr.roughness = 0.46;
      lthr.envMapIntensity = 0.85;
      out = lthr;
    } else {
      const cloned = std.clone();
      if (DOUBLE_SIDED_MESHES.has(meshName)) {
        cloned.side = THREE.DoubleSide;
      }
      out = cloned;
    }

    if ('wireframe' in out) {
      (out as THREE.MeshStandardMaterial).wireframe = wireframe;
    }
    matCache.set(src, out);
    materialsAll.push(out);
    if (src !== out) src.dispose();
    return out;
  };

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const isGlass =
      obj.material instanceof THREE.Material &&
      obj.material.name === 'corvette-tinted-glass';
    obj.castShadow = !isGlass;
    obj.receiveShadow = !isGlass;

    if (Array.isArray(obj.material)) {
      obj.material = obj.material.map((m) => tuneMaterial(m, obj.name));
    } else if (obj.material) {
      obj.material = tuneMaterial(obj.material, obj.name);
    }
  });

  return {
    materialsAll,
    paintMaterial,
    headlightLeds,
    taillightRubies,
    taillightClears,
    dashClusters,
    setWireframe: (wf: boolean) => {
      for (const mat of materialsAll) {
        if ('wireframe' in mat) {
          (mat as THREE.MeshStandardMaterial).wireframe = wf;
        }
      }
    },
    setLightsOn: (on: boolean) => {
      for (const m of headlightLeds) m.emissiveIntensity = on ? 2.4 : 0.06;
      for (const m of taillightRubies) m.emissiveIntensity = on ? 1.85 : 0.08;
      for (const m of taillightClears) m.emissiveIntensity = on ? 0.55 : 0.04;
      for (const m of dashClusters) m.emissiveIntensity = on ? 1.15 : 0.15;
    },
    dispose: () => {
      for (const mat of materialsAll) mat.dispose();
    },
  };
}
