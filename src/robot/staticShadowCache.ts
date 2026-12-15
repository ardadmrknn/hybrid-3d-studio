import * as THREE from 'three';

/** Reuses the studio light's depth map while the rigid shadow casters are unchanged. */
export function createStaticShadowCache(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  keyLight: THREE.DirectionalLight,
) {
  const signature: unknown[] = [];
  const beforeRender = scene.onBeforeRender;
  let enabled = false;
  let index = 0;
  let changed = false;
  let unsupported = false;
  let viewLayers: THREE.Layers;

  function invalidate() {
    renderer.shadowMap.needsUpdate = true;
  }

  function record(value: unknown) {
    if (signature[index] !== value) {
      signature[index] = value;
      changed = true;
    }
    index++;
  }

  function recordMatrix(matrix: THREE.Matrix4) {
    const elements = matrix.elements;
    for (let i = 0; i < elements.length; i++) record(elements[i]);
  }

  function recordAttribute(attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | null) {
    record(attribute);
    if (attribute) {
      record(attribute instanceof THREE.InterleavedBufferAttribute ? attribute.data.version : attribute.version);
    }
  }

  function recordMaterial(material: THREE.Material) {
    record(material);
    record(material.version);
    record(material.visible);
    record(material.side);
    record(material.shadowSide);
    const depth = material as THREE.MeshStandardMaterial;
    record(depth.wireframe);
    record(depth.wireframeLinewidth);
    if (material.alphaTest > 0 || material.alphaToCoverage || material.alphaHash ||
        material.clippingPlanes?.length || depth.displacementMap || material instanceof THREE.ShaderMaterial) {
      unsupported = true;
    }
  }

  function recordCaster(object: THREE.Object3D) {
    if (!object.castShadow || !object.layers.test(viewLayers)) return;
    if (object === keyLight) {
      record(object);
      return;
    }
    if (!(object instanceof THREE.Mesh) || object instanceof THREE.SkinnedMesh || object instanceof THREE.BatchedMesh ||
        object.morphTargetInfluences || object.customDepthMaterial || object.customDistanceMaterial ||
        object.onBeforeShadow !== THREE.Object3D.prototype.onBeforeShadow ||
        object.onAfterShadow !== THREE.Object3D.prototype.onAfterShadow) {
      unsupported = true;
      return;
    }

    const geometry = object.geometry;
    record(object);
    record(object.frustumCulled);
    recordMatrix(object.matrixWorld);
    record(geometry);
    recordAttribute(geometry.index);
    recordAttribute(geometry.getAttribute('position'));
    record(geometry.drawRange.start);
    record(geometry.drawRange.count);
    const instances = object instanceof THREE.InstancedMesh ? object : null;
    const sphere = instances ? instances.boundingSphere : geometry.boundingSphere;
    record(sphere?.center.x);
    record(sphere?.center.y);
    record(sphere?.center.z);
    record(sphere?.radius);
    if (instances) {
      record(instances.count);
      recordAttribute(instances.instanceMatrix);
    }
    if (Array.isArray(object.material)) {
      for (const group of geometry.groups) {
        record(group.start);
        record(group.count);
        record(group.materialIndex);
        const material = object.material[group.materialIndex ?? 0];
        if (material) recordMaterial(material);
      }
    } else recordMaterial(object.material);
  }

  scene.onBeforeRender = function (activeRenderer, activeScene, camera, geometry, material, group) {
    beforeRender.call(this, activeRenderer, activeScene, camera, geometry, material, group);
    if (!enabled) return;

    const shadowMap = renderer.shadowMap;
    viewLayers = camera.layers;
    const shadow = keyLight.shadow;
    if (renderer.getRenderTarget() || !scene.matrixWorldAutoUpdate || renderer.clippingPlanes.length ||
        shadowMap.type !== THREE.PCFShadowMap || !shadow.autoUpdate) {
      signature.length = 0;
      shadowMap.autoUpdate = true;
      return;
    }

    index = 0;
    changed = shadowMap.needsUpdate || shadow.needsUpdate || !shadow.map;
    unsupported = false;
    record(shadowMap.enabled);
    record(shadow.map);
    record(viewLayers.mask);
    recordMatrix(keyLight.matrixWorld);
    keyLight.target.updateWorldMatrix(true, false);
    recordMatrix(keyLight.target.matrixWorld);
    recordMatrix(shadow.camera.projectionMatrix);
    record(shadow.mapSize.x);
    record(shadow.mapSize.y);
    record(shadow.radius);
    // Three updates the world matrices before this hook, including children moved by a gizmo.
    scene.traverseVisible(recordCaster);
    if (unsupported) {
      signature.length = 0;
      shadowMap.autoUpdate = true;
      return;
    }
    if (index !== signature.length) {
      signature.length = index;
      changed = true;
    }
    shadowMap.autoUpdate = false;
    shadowMap.needsUpdate = changed;
  };

  renderer.domElement.addEventListener('webglcontextrestored', invalidate);
  return {
    setEnabled(value: boolean) {
      if (enabled === value) return;
      enabled = value;
      signature.length = 0;
      renderer.shadowMap.autoUpdate = true;
      invalidate();
    },
    dispose() {
      renderer.domElement.removeEventListener('webglcontextrestored', invalidate);
      scene.onBeforeRender = beforeRender;
      renderer.shadowMap.autoUpdate = true;
      invalidate();
    },
  };
}
