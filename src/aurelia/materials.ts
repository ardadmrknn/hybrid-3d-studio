import * as THREE from 'three';

export interface AureliaGlbMaterialHandles {
  materialsAll: THREE.Material[];
  setWireframe: (enabled: boolean) => void;
  setLightsOn: (enabled: boolean) => void;
  dispose: () => void;
}

function physical(name: string, color: string, metalness: number, roughness: number, clearcoat = 0.0) {
  return new THREE.MeshPhysicalMaterial({
    name,
    color,
    metalness,
    roughness,
    clearcoat,
    clearcoatRoughness: 0.18,
    side: THREE.DoubleSide,
  });
}

export function upgradeAureliaGlbMaterials(root: THREE.Object3D, wireframe = false): AureliaGlbMaterialHandles {
  const materialsAll: THREE.Material[] = [];
  const headlights: THREE.MeshStandardMaterial[] = [];
  const taillights: THREE.MeshStandardMaterial[] = [];
  const sourceMaterials = new Set<THREE.Material>();
  const cache = new Map<THREE.Material, THREE.Material>();

  const tune = (source: THREE.Material): THREE.Material => {
    const cached = cache.get(source);
    if (cached) return cached;
    const name = source.name;
    const standard = source as THREE.MeshStandardMaterial;
    let output: THREE.Material;
    if (name === 'aurelia-deep-forest-green') {
      output = physical(name, '#0f5e3b', 0.68, 0.22, 0.86);
    } else if (name === 'aurelia-green-shadow') {
      output = physical(name, '#082c22', 0.52, 0.30, 0.45);
    } else if (name === 'aurelia-forged-carbon') {
      output = physical(name, '#11171b', 0.58, 0.29, 0.60);
    } else if (name === 'aurelia-smoked-glass') {
      output = new THREE.MeshPhysicalMaterial({
        name,
        color: '#102021',
        metalness: 0.02,
        roughness: 0.12,
        transparent: true,
        opacity: 0.56,
        depthWrite: false,
        transmission: 0.16,
        ior: 1.45,
        thickness: 0.012,
        clearcoat: 0.35,
        clearcoatRoughness: 0.08,
        side: THREE.DoubleSide,
      });
    } else if (name === 'aurelia-cockpit-display-glass') {
      output = physical(name, '#6d3d13', 0.10, 0.30, 0.20);
    } else if (name === 'aurelia-digital-cluster') {
      const cluster = standard.clone();
      cluster.color.set('#d17b24');
      cluster.emissive.set('#9b4b12');
      cluster.emissiveIntensity = 0.85;
      cluster.roughness = 0.28;
      output = cluster;
    } else if (name === 'aurelia-led-lamp') {
      const led = standard.clone();
      led.color.set('#e7f6ff');
      led.emissive.set('#8edbff');
      led.emissiveIntensity = 2.4;
      led.roughness = 0.14;
      headlights.push(led);
      output = led;
    } else if (name === 'aurelia-tail-lamp') {
      const tail = standard.clone();
      tail.color.set('#a50b18');
      tail.emissive.set('#ff1025');
      tail.emissiveIntensity = 1.8;
      tail.roughness = 0.16;
      taillights.push(tail);
      output = tail;
    } else if (name === 'aurelia-machined-aluminum') {
      output = physical(name, '#c6ced1', 0.88, 0.22, 0.48);
    } else if (name === 'aurelia-brake-copper') {
      output = physical(name, '#a8472a', 0.72, 0.22, 0.64);
    } else if (name === 'aurelia-seat-leather') {
      output = physical(name, '#272b30', 0.08, 0.48, 0.20);
    } else if (name === 'aurelia-cabin-graphite') {
      output = physical(name, '#1b2025', 0.16, 0.58, 0.16);
    } else if (name === 'aurelia-copper-accent') {
      output = physical(name, '#bc6e2d', 0.70, 0.25, 0.50);
    } else if (name === 'aurelia-performance-rubber') {
      output = physical(name, '#080a0c', 0.02, 0.82, 0.02);
    } else {
      const cloned = standard.clone();
      cloned.side = THREE.DoubleSide;
      cloned.wireframe = wireframe;
      output = cloned;
    }
    if ('wireframe' in output) (output as THREE.MeshStandardMaterial).wireframe = wireframe;
    cache.set(source, output);
    sourceMaterials.add(source);
    materialsAll.push(output);
    return output;
  };

  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const source = Array.isArray(object.material) ? object.material : [object.material];
    object.material = Array.isArray(object.material) ? source.map(tune) : tune(source[0]);
    const isGlass = source.every((material) => material.name === 'aurelia-smoked-glass');
    object.castShadow = !isGlass;
    object.receiveShadow = !isGlass;
  });
  for (const source of sourceMaterials) source.dispose();

  return {
    materialsAll,
    setWireframe: (enabled) => {
      for (const material of materialsAll) if ('wireframe' in material) (material as THREE.MeshStandardMaterial).wireframe = enabled;
    },
    setLightsOn: (enabled) => {
      for (const material of headlights) material.emissiveIntensity = enabled ? 2.4 : 0.06;
      for (const material of taillights) material.emissiveIntensity = enabled ? 1.8 : 0.08;
    },
    dispose: () => {
      for (const material of materialsAll) material.dispose();
    },
  };
}
