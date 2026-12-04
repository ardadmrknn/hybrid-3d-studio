import * as THREE from 'three';

export interface RobotMaterialSet {
  whiteShell: THREE.MeshPhysicalMaterial;
  orangeAccent: THREE.MeshPhysicalMaterial;
  darkJoint: THREE.MeshStandardMaterial;
  visorGlass: THREE.MeshPhysicalMaterial;
  silverBuckle: THREE.MeshStandardMaterial;
  coreEmissive: THREE.MeshStandardMaterial;
  seamRecess: THREE.MeshStandardMaterial;
  all: THREE.Material[];
  textures: THREE.Texture[];
  dispose: () => void;
}

/** Deterministic PRNG for repeatable micro-surface procedural maps. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates an independent micro-roughness / micro-bump CanvasTexture.
 * Kept strictly separate from albedo so roughness & bump never alias color.
 */
function createMicroGrainTexture(
  size: number,
  seed: number,
  baseByte: number,
  spreadByte: number,
  directionalStreak = false,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const rand = mulberry32(seed);

  for (let y = 0; y < size; y++) {
    const rowBias = directionalStreak ? (rand() - 0.5) * spreadByte * 0.65 : 0;
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const n = (rand() - 0.5) * spreadByte + rowBias;
      const v = Math.max(0, Math.min(255, Math.round(baseByte + n)));
      img.data[idx] = v;
      img.data[idx + 1] = v;
      img.data[idx + 2] = v;
      img.data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a subtle sRGB albedo micro-variation texture around a sampled hex color.
 */
function createAlbedoVariationTexture(
  baseHex: string,
  size: number,
  seed: number,
  delta: number,
): THREE.CanvasTexture {
  const c = new THREE.Color(baseHex);
  const srgb = { r: 0, g: 0, b: 0 };
  c.getRGB(srgb, THREE.SRGBColorSpace);
  const r0 = Math.round(srgb.r * 255);
  const g0 = Math.round(srgb.g * 255);
  const b0 = Math.round(srgb.b * 255);

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const rand = mulberry32(seed);

  for (let i = 0; i < size * size; i++) {
    const off = (rand() - 0.5) * delta;
    const idx = i * 4;
    img.data[idx] = Math.max(0, Math.min(255, Math.round(r0 + off)));
    img.data[idx + 1] = Math.max(0, Math.min(255, Math.round(g0 + off)));
    img.data[idx + 2] = Math.max(0, Math.min(255, Math.round(b0 + off)));
    img.data[idx + 3] = 255;
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createScoutRobotMaterials(wireframe = false): RobotMaterialSet {
  const textures: THREE.Texture[] = [];

  const whiteAlbedo = createAlbedoVariationTexture('#EAE9E6', 256, 101, 4);
  const whiteRough = createMicroGrainTexture(256, 202, 225, 22);
  const whiteBump = createMicroGrainTexture(256, 303, 128, 14);

  const orangeAlbedo = createAlbedoVariationTexture('#EB8226', 256, 404, 4);
  const orangeRough = createMicroGrainTexture(256, 505, 220, 20);
  const orangeBump = createMicroGrainTexture(256, 606, 128, 12);

  const darkRough = createMicroGrainTexture(256, 707, 215, 28);
  const darkBump = createMicroGrainTexture(256, 808, 128, 22);

  const silverRough = createMicroGrainTexture(256, 909, 200, 26, true);
  const silverBump = createMicroGrainTexture(256, 1010, 128, 18, true);

  textures.push(
    whiteAlbedo,
    whiteRough,
    whiteBump,
    orangeAlbedo,
    orangeRough,
    orangeBump,
    darkRough,
    darkBump,
    silverRough,
    silverBump,
  );

  // 1. Primary Satin Alabaster Composite Shell (#ECEAE7)
  const whiteShell = new THREE.MeshPhysicalMaterial({
    name: 'MAT_WHITE_SHELL',
    color: 0xf4f3f0,
    map: whiteAlbedo,
    roughness: 0.44,
    roughnessMap: whiteRough,
    bumpMap: whiteBump,
    bumpScale: 0.0006,
    metalness: 0.03,
    clearcoat: 0.14,
    clearcoatRoughness: 0.30,
    envMapIntensity: 0.78,
    wireframe,
  });
  whiteShell.userData.referenceMaterialId = 'coating.painted-metal';

  // 2. Warm Safety Tangerine Accent Panels (#EC8024)
  const orangeAccent = new THREE.MeshPhysicalMaterial({
    name: 'MAT_ORANGE_ACCENT',
    color: 0xffffff,
    map: orangeAlbedo,
    roughness: 0.36,
    roughnessMap: orangeRough,
    bumpMap: orangeBump,
    bumpScale: 0.0006,
    metalness: 0.04,
    clearcoat: 0.22,
    clearcoatRoughness: 0.24,
    envMapIntensity: 0.85,
    wireframe,
  });
  orangeAccent.userData.referenceMaterialId = 'coating.painted-metal';

  // 3. Matte Charcoal Mechanical Frame / Joints / Soles (#4A4B4E)
  const darkJoint = new THREE.MeshStandardMaterial({
    name: 'MAT_DARK_JOINT',
    color: 0x46484b,
    roughness: 0.64,
    roughnessMap: darkRough,
    bumpMap: darkBump,
    bumpScale: 0.0010,
    metalness: 0.18,
    envMapIntensity: 0.68,
    wireframe,
  });
  darkJoint.userData.referenceMaterialId = 'rubber.matte';

  // 4. Deep Recessed Crevices / Vent Slots / Panel Lines (#25272A)
  const seamRecess = new THREE.MeshStandardMaterial({
    name: 'MAT_SEAM_RECESS',
    color: 0x26282b,
    roughness: 0.78,
    metalness: 0.10,
    envMapIntensity: 0.45,
    wireframe,
  });
  seamRecess.userData.referenceMaterialId = 'rubber.matte';

  // 5. Glossy Obsidian Bubble Visor (#0D0E10) with broad soft studio reflection
  const visorGlass = new THREE.MeshPhysicalMaterial({
    name: 'MAT_VISOR_GLASS',
    color: 0x0a0b0d,
    roughness: 0.12,
    metalness: 0.08,
    clearcoat: 0.9,
    clearcoatRoughness: 0.11,
    ior: 1.52,
    reflectivity: 0.85,
    envMapIntensity: 0.95,
    wireframe,
  });
  visorGlass.userData.referenceMaterialId = 'glass.clear';

  // 6. Brushed Satin Aluminum Buckles (#A4A7AC)
  const silverBuckle = new THREE.MeshStandardMaterial({
    name: 'MAT_SILVER_BUCKLE',
    color: 0xb8bbc0,
    roughness: 0.28,
    roughnessMap: silverRough,
    bumpMap: silverBump,
    bumpScale: 0.0010,
    metalness: 0.86,
    envMapIntensity: 1.05,
    wireframe,
  });
  silverBuckle.userData.referenceMaterialId = 'metal.aluminum';

  // 7. Illuminated Warm Tangerine Power Core Ring (matches #EB8226 cleanly)
  const coreEmissive = new THREE.MeshStandardMaterial({
    name: 'MAT_CORE_EMISSIVE',
    color: 0xeb8226,
    emissive: new THREE.Color(0xd96f18),
    emissiveIntensity: 0.36,
    roughness: 0.28,
    metalness: 0.06,
    wireframe,
  });
  coreEmissive.userData.referenceMaterialId = 'coating.painted-metal';

  const all = [
    whiteShell,
    orangeAccent,
    darkJoint,
    seamRecess,
    visorGlass,
    silverBuckle,
    coreEmissive,
  ];

  return {
    whiteShell,
    orangeAccent,
    darkJoint,
    visorGlass,
    silverBuckle,
    coreEmissive,
    seamRecess,
    all,
    textures,
    dispose: () => {
      for (const m of all) m.dispose();
      for (const t of textures) t.dispose();
    },
  };
}
