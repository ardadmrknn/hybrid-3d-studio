import * as THREE from 'three';

export interface CorvetteMaterialSet {
  riptideBlue: THREE.MeshPhysicalMaterial;
  carbonBlack: THREE.MeshPhysicalMaterial;
  matteBlack: THREE.MeshStandardMaterial;
  grilleMesh: THREE.MeshStandardMaterial;
  windshieldGlass: THREE.MeshPhysicalMaterial;
  silverWheel: THREE.MeshStandardMaterial;
  tireRubber: THREE.MeshStandardMaterial;
  brakeRotor: THREE.MeshStandardMaterial;
  brakeCaliper: THREE.MeshStandardMaterial;
  chromeExhaust: THREE.MeshStandardMaterial;
  tensionBlueLeather: THREE.MeshStandardMaterial;
  interiorCharcoal: THREE.MeshStandardMaterial;
  dashCluster: THREE.MeshStandardMaterial;
  engineRed: THREE.MeshStandardMaterial;
  engineAlloy: THREE.MeshStandardMaterial;
  headlightHousing: THREE.MeshStandardMaterial;
  headlightLed: THREE.MeshStandardMaterial;
  taillightRed: THREE.MeshStandardMaterial;
  taillightClear: THREE.MeshStandardMaterial;
  emblemBadge: THREE.MeshStandardMaterial;
  rearScriptBadge: THREE.MeshStandardMaterial;
  all: THREE.Material[];
  textures: THREE.Texture[];
  dispose: () => void;
}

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

/** Subtle metallic flake roughness micro-map for Riptide Blue clearcoat paint. */
function createMetallicFlakeRoughness(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const rand = mulberry32(2024);
  for (let i = 0; i < size * size; i++) {
    const v = Math.round(44 + (rand() - 0.5) * 18);
    const idx = i * 4;
    img.data[idx] = v;
    img.data[idx + 1] = v;
    img.data[idx + 2] = v;
    img.data[idx + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Cross-drilled carbon-ceramic brake rotor procedural texture. */
function createBrakeRotorTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  ctx.fillStyle = '#4e535c';
  ctx.fillRect(0, 0, size, size);

  // Subtle concentric brushed grooves
  for (let r = 36; r < 122; r += 4) {
    ctx.strokeStyle = r % 8 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.12)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Dark center hat
  ctx.fillStyle = '#20242c';
  ctx.beginPath();
  ctx.arc(cx, cy, 42, 0, Math.PI * 2);
  ctx.fill();

  // Cross-drilled cooling holes along swept arcs
  ctx.fillStyle = '#15181f';
  for (let i = 0; i < 12; i++) {
    const baseAngle = (i / 12) * Math.PI * 2;
    for (let k = 0; k < 3; k++) {
      const rr = 60 + k * 21;
      const aa = baseAngle + k * 0.14;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(aa) * rr, cy + Math.sin(aa) * rr, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Black honeycomb front/rear grille texture. */
function createHoneycombTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#080a0e';
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = '#202632';
  ctx.lineWidth = 2.2;
  const step = 16;
  for (let y = -step; y <= size + step; y += step) {
    for (let x = -step; x <= size + step; x += step) {
      const ox = (Math.floor(y / step) % 2) * (step / 2);
      ctx.beginPath();
      ctx.moveTo(x + ox, y);
      ctx.lineTo(x + ox + step * 0.5, y + step * 0.5);
      ctx.lineTo(x + ox, y + step);
      ctx.lineTo(x + ox - step * 0.5, y + step * 0.5);
      ctx.closePath();
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Digital C8 E-Ray instrument cluster CanvasTexture. */
function createDashClusterTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#070b14';
  ctx.fillRect(0, 0, 256, 96);

  // Tachometer arc
  ctx.strokeStyle = '#1898ff';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(92, 60, 34, Math.PI * 0.85, Math.PI * 2.15);
  ctx.stroke();

  ctx.strokeStyle = '#ff384c';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(92, 60, 34, Math.PI * 1.9, Math.PI * 2.15);
  ctx.stroke();

  ctx.fillStyle = '#e8f5ff';
  ctx.font = '700 24px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('E-RAY', 92, 66);

  // Infotainment telemetry blocks
  ctx.fillStyle = '#0e2848';
  ctx.fillRect(156, 16, 86, 64);
  ctx.strokeStyle = '#20a4f3';
  ctx.lineWidth = 2;
  ctx.strokeRect(156, 16, 86, 64);
  ctx.fillStyle = '#62d4ff';
  ctx.font = '700 13px "Segoe UI", sans-serif';
  ctx.fillText('AWD 655HP', 199, 44);
  ctx.fillStyle = '#b4e4ff';
  ctx.font = '600 11px "Segoe UI", sans-serif';
  ctx.fillText('TRACK MODE', 199, 64);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Crossed-flags Corvette emblem texture for front nose & center caps. */
function createCrossedFlagsTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#10141c';
  ctx.fillRect(0, 0, size, size);

  // Left checkered flag wing
  ctx.fillStyle = '#e6ebf2';
  ctx.beginPath();
  ctx.moveTo(64, 88);
  ctx.lineTo(14, 34);
  ctx.lineTo(44, 24);
  ctx.lineTo(64, 62);
  ctx.closePath();
  ctx.fill();

  // Right red flag wing
  ctx.fillStyle = '#d81b28';
  ctx.beginPath();
  ctx.moveTo(64, 88);
  ctx.lineTo(114, 34);
  ctx.lineTo(84, 24);
  ctx.lineTo(64, 62);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#cfd6e0';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(64, 92);
  ctx.lineTo(14, 34);
  ctx.moveTo(64, 92);
  ctx.lineTo(114, 34);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Rear glossy black CORVETTE lettering badge texture. */
function createCorvetteScriptTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0e63db';
  ctx.fillRect(0, 0, 512, 64);
  ctx.font = '800 34px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#11141a';
  ctx.fillText('C O R V E T T E', 256, 34);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Creates the 2024 Corvette E-Ray Riptide Blue Metallic PBR material library. */
export function createCorvetteMaterialSet(wireframe = false): CorvetteMaterialSet {
  const textures: THREE.Texture[] = [];
  const flakeRough = createMetallicFlakeRoughness();
  const rotorTex = createBrakeRotorTexture();
  const grilleTex = createHoneycombTexture();
  const dashTex = createDashClusterTexture();
  const badgeTex = createCrossedFlagsTexture();
  const scriptTex = createCorvetteScriptTexture();
  textures.push(flakeRough, rotorTex, grilleTex, dashTex, badgeTex, scriptTex);

  const riptideBlue = new THREE.MeshPhysicalMaterial({
    name: 'corvette-riptide-blue-metallic',
    color: new THREE.Color('#0c5ed4'),
    roughnessMap: flakeRough,
    metalness: 0.58,
    roughness: 0.22,
    clearcoat: 0.88,
    clearcoatRoughness: 0.12,
    reflectivity: 0.85,
    wireframe,
  });

  const carbonBlack = new THREE.MeshPhysicalMaterial({
    name: 'corvette-carbon-flash-black',
    color: new THREE.Color('#13161c'),
    metalness: 0.28,
    roughness: 0.22,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
    wireframe,
  });

  const matteBlack = new THREE.MeshStandardMaterial({
    name: 'corvette-underbody-matte',
    color: new THREE.Color('#121418'),
    metalness: 0.12,
    roughness: 0.78,
    wireframe,
  });

  const grilleMesh = new THREE.MeshStandardMaterial({
    name: 'corvette-honeycomb-grille',
    map: grilleTex,
    metalness: 0.35,
    roughness: 0.55,
    wireframe,
  });

  const windshieldGlass = new THREE.MeshPhysicalMaterial({
    name: 'corvette-tinted-glass',
    color: new THREE.Color('#162230'),
    metalness: 0.1,
    roughness: 0.06,
    clearcoat: 1.0,
    ior: 1.52,
    transparent: true,
    opacity: 0.52,
    wireframe,
  });

  const silverWheel = new THREE.MeshStandardMaterial({
    name: 'corvette-eray-forged-silver',
    color: new THREE.Color('#d6dce4'),
    metalness: 0.88,
    roughness: 0.18,
    wireframe,
  });

  const tireRubber = new THREE.MeshStandardMaterial({
    name: 'corvette-michelin-rubber',
    color: new THREE.Color('#1c1e22'),
    metalness: 0.04,
    roughness: 0.84,
    wireframe,
  });

  const brakeRotor = new THREE.MeshStandardMaterial({
    name: 'corvette-ceramic-rotor',
    map: rotorTex,
    metalness: 0.55,
    roughness: 0.42,
    wireframe,
  });

  const brakeCaliper = new THREE.MeshStandardMaterial({
    name: 'corvette-caliper-charcoal',
    color: new THREE.Color('#22262e'),
    metalness: 0.45,
    roughness: 0.34,
    wireframe,
  });

  const chromeExhaust = new THREE.MeshStandardMaterial({
    name: 'corvette-stainless-exhaust',
    color: new THREE.Color('#dfe4ea'),
    metalness: 0.95,
    roughness: 0.12,
    wireframe,
  });

  const tensionBlueLeather = new THREE.MeshStandardMaterial({
    name: 'corvette-tension-blue-leather',
    color: new THREE.Color('#20a4f3'),
    metalness: 0.04,
    roughness: 0.54,
    wireframe,
  });

  const interiorCharcoal = new THREE.MeshStandardMaterial({
    name: 'corvette-interior-charcoal',
    color: new THREE.Color('#1a1d24'),
    metalness: 0.08,
    roughness: 0.68,
    wireframe,
  });

  const dashCluster = new THREE.MeshStandardMaterial({
    name: 'corvette-digital-cluster',
    map: dashTex,
    emissive: new THREE.Color('#1c8eff'),
    emissiveMap: dashTex,
    emissiveIntensity: 0.85,
    roughness: 0.22,
    wireframe,
  });

  const engineRed = new THREE.MeshStandardMaterial({
    name: 'corvette-lt2-red-manifold',
    color: new THREE.Color('#c81c28'),
    metalness: 0.32,
    roughness: 0.36,
    wireframe,
  });

  const engineAlloy = new THREE.MeshStandardMaterial({
    name: 'corvette-lt2-alloy',
    color: new THREE.Color('#8e96a3'),
    metalness: 0.78,
    roughness: 0.30,
    wireframe,
  });

  const headlightHousing = new THREE.MeshStandardMaterial({
    name: 'corvette-headlight-smoked',
    color: new THREE.Color('#12151c'),
    metalness: 0.35,
    roughness: 0.16,
    wireframe,
  });

  const headlightLed = new THREE.MeshStandardMaterial({
    name: 'corvette-led-drl',
    color: new THREE.Color('#eef6ff'),
    emissive: new THREE.Color('#e8f4ff'),
    emissiveIntensity: 2.2,
    roughness: 0.12,
    wireframe,
  });

  const taillightRed = new THREE.MeshStandardMaterial({
    name: 'corvette-taillight-ruby',
    color: new THREE.Color('#c2101d'),
    emissive: new THREE.Color('#ff1e2d'),
    emissiveIntensity: 1.75,
    roughness: 0.15,
    wireframe,
  });

  const taillightClear = new THREE.MeshStandardMaterial({
    name: 'corvette-taillight-clear',
    color: new THREE.Color('#dce4ef'),
    emissive: new THREE.Color('#ffffff'),
    emissiveIntensity: 0.45,
    roughness: 0.15,
    wireframe,
  });

  const emblemBadge = new THREE.MeshStandardMaterial({
    name: 'corvette-crossed-flags',
    map: badgeTex,
    metalness: 0.55,
    roughness: 0.25,
    wireframe,
  });

  const rearScriptBadge = new THREE.MeshStandardMaterial({
    name: 'corvette-rear-script',
    map: scriptTex,
    metalness: 0.52,
    roughness: 0.22,
    wireframe,
  });

  const all: THREE.Material[] = [
    riptideBlue,
    carbonBlack,
    matteBlack,
    grilleMesh,
    windshieldGlass,
    silverWheel,
    tireRubber,
    brakeRotor,
    brakeCaliper,
    chromeExhaust,
    tensionBlueLeather,
    interiorCharcoal,
    dashCluster,
    engineRed,
    engineAlloy,
    headlightHousing,
    headlightLed,
    taillightRed,
    taillightClear,
    emblemBadge,
    rearScriptBadge,
  ];

  return {
    riptideBlue,
    carbonBlack,
    matteBlack,
    grilleMesh,
    windshieldGlass,
    silverWheel,
    tireRubber,
    brakeRotor,
    brakeCaliper,
    chromeExhaust,
    tensionBlueLeather,
    interiorCharcoal,
    dashCluster,
    engineRed,
    engineAlloy,
    headlightHousing,
    headlightLed,
    taillightRed,
    taillightClear,
    emblemBadge,
    rearScriptBadge,
    all,
    textures,
    dispose: () => {
      for (const m of all) m.dispose();
      for (const t of textures) t.dispose();
    },
  };
}
