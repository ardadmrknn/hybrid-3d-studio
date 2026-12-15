import * as THREE from 'three';

/** Snapshot Scout's assembled A-pose before the studio adds controls or poses it. */
export function createScoutExportSnapshot(root: THREE.Group, liveRail: THREE.Group) {
  const assembled = root.clone(true);
  const materials = new Map<THREE.Material, THREE.Material>();
  const copyMaterial = (material: THREE.Material) => {
    let copy = materials.get(material);
    if (!copy) {
      copy = material.clone();
      materials.set(material, copy);
    }
    return copy;
  };
  assembled.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(copyMaterial) : copyMaterial(mesh.material);
  });

  return () => {
    const target = assembled.clone(true);
    const rail = target.getObjectByName(liveRail.name);
    if (!rail) throw new Error('Scout export snapshot is missing the backpack rail');
    rail.visible = liveRail.visible;
    return target;
  };
}
