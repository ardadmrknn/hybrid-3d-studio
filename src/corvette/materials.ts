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
const TINTED_GLASS = 'corvette-tinted-glass';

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
  const doubleSidedMatCache = new Map<THREE.Material, THREE.Material>();
  const sourceMaterials = new Set<THREE.Material>();
  const materialsAll: THREE.Material[] = [];
  const headlightLeds: THREE.MeshStandardMaterial[] = [];
  const taillightRubies: THREE.MeshStandardMaterial[] = [];
  const taillightClears: THREE.MeshStandardMaterial[] = [];
  const dashClusters: THREE.MeshStandardMaterial[] = [];
  let paintMaterial: THREE.MeshPhysicalMaterial | null = null;

  const tuneMaterial = (src: THREE.Material, meshName: string): THREE.Material => {
    const doubleSided = DOUBLE_SIDED_MESHES.has(meshName);
    const cache = doubleSided ? doubleSidedMatCache : matCache;
    const cached = cache.get(src);
    if (cached) return cached;

    const std = src as THREE.MeshStandardMaterial;
    const { name } = src;
    let out: THREE.Material;

    if (name === 'corvette-riptide-blue-metallic') {
      const phys = new THREE.MeshPhysicalMaterial({
        name,
        color: '#0b69d1',
        metalness: 0.64,
        roughness: 0.29,
        clearcoat: 0.82,
        clearcoatRoughness: 0.20,
      });
      paintMaterial = phys;
      out = phys;
    } else if (name === 'corvette-carbon-flash-black') {
      out = new THREE.MeshPhysicalMaterial({
        name,
        color: '#181b22',
        metalness: 0.50,
        roughness: 0.30,
        clearcoat: 0.72,
        clearcoatRoughness: 0.21,
      });
    } else if (name === TINTED_GLASS) {
      out = new THREE.MeshStandardMaterial({
        name,
        color: '#263342',
        metalness: 0,
        roughness: 0.15,
        transparent: true,
        // The fixed glass has two faces across its thickness.
        opacity: doubleSided ? 0.29 : 0.46,
        depthWrite: false,
        side: doubleSided ? THREE.DoubleSide : THREE.FrontSide,
        forceSinglePass: true,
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
      alloy.metalness = 0.86;
      alloy.roughness = 0.23;
      out = alloy;
    } else if (name === 'corvette-headlight-smoked') {
      out = new THREE.MeshPhysicalMaterial({
        name,
        color: '#0c1018',
        metalness: 0.26,
        roughness: 0.23,
        clearcoat: 0.45,
        clearcoatRoughness: 0.20,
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
      if (doubleSided) {
        cloned.side = THREE.DoubleSide;
      }
      out = cloned;
    }

    if ('wireframe' in out) {
      (out as THREE.MeshStandardMaterial).wireframe = wireframe;
    }
    cache.set(src, out);
    sourceMaterials.add(src);
    materialsAll.push(out);
    return out;
  };

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const isGlass = Array.isArray(obj.material)
      ? obj.material.length > 0 && obj.material.every((mat) => mat.name === TINTED_GLASS)
      : obj.material?.name === TINTED_GLASS;
    obj.castShadow = !isGlass;
    obj.receiveShadow = !isGlass;

    if (Array.isArray(obj.material)) {
      obj.material = obj.material.map((m) => tuneMaterial(m, obj.name));
    } else if (obj.material) {
      obj.material = tuneMaterial(obj.material, obj.name);
    }
  });

  for (const src of sourceMaterials) src.dispose();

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
