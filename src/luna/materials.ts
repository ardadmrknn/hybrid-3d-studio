import * as THREE from 'three';

export interface LunaMaterialSet {
  skin: THREE.MeshPhysicalMaterial;
  hair: THREE.MeshPhysicalMaterial;
  hairShadow: THREE.MeshStandardMaterial;
  outfitDark: THREE.MeshPhysicalMaterial;
  ribbonTeal: THREE.MeshPhysicalMaterial;
  gloveDark: THREE.MeshPhysicalMaterial;
  stockingCharcoal: THREE.MeshPhysicalMaterial;
  stockingLace: THREE.MeshStandardMaterial;
  bootPatent: THREE.MeshPhysicalMaterial;
  goldTrim: THREE.MeshStandardMaterial;
  eyeLeft: THREE.MeshBasicMaterial;
  eyeRight: THREE.MeshBasicMaterial;
  eyebrow: THREE.MeshBasicMaterial;
  mouthLip: THREE.MeshBasicMaterial;
  noseShadow: THREE.MeshBasicMaterial;
  blush: THREE.MeshBasicMaterial;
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

/**
 * Generates an expressive sapphire-cerulean anime eye texture with deep upper lid shadow,
 * radiant lower iris arc, dual crisp catchlights, and bold winged upper eyelashes.
 */
function createStylizedEyeTexture(mirrorOuterSide: 1 | -1): THREE.CanvasTexture {
  const w = 512;
  const h = 384;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  ctx.save();
  if (mirrorOuterSide < 0) {
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
  }
  const cx = w * 0.49;
  const cy = h * 0.54;
  const ew = w * 0.41;
  const eh = h * 0.34;

  const traceEyeOpening = () => {
    ctx.beginPath();
    ctx.moveTo(cx - ew, cy + eh * 0.10);
    ctx.bezierCurveTo(cx - ew * 0.44, cy - eh * 1.06, cx + ew * 0.52, cy - eh * 1.08, cx + ew, cy - eh * 0.06);
    ctx.bezierCurveTo(cx + ew * 0.72, cy + eh * 0.94, cx - ew * 0.68, cy + eh * 0.96, cx - ew, cy + eh * 0.10);
    ctx.closePath();
  };

  ctx.save();
  traceEyeOpening();
  ctx.clip();

  ctx.fillStyle = '#fcfdff';
  ctx.fillRect(0, 0, w, h);

  // Cool lavender-grey upper lid cast shadow over sclera
  const scleraShadow = ctx.createLinearGradient(0, cy - eh, 0, cy - eh * 0.05);
  scleraShadow.addColorStop(0.0, 'rgba(118, 134, 166, 0.62)');
  scleraShadow.addColorStop(1.0, 'rgba(118, 134, 166, 0.0)');
  ctx.fillStyle = scleraShadow;
  ctx.fillRect(0, 0, w, cy + 12);

  // Large tall anime iris with rich sapphire-to-cerulean depth
  const ix = cx - ew * 0.02;
  const iy = cy + eh * 0.04;
  const irx = ew * 0.60;
  const iry = eh * 0.95;

  ctx.beginPath();
  ctx.ellipse(ix, iy, irx, iry, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#091f34';
  ctx.fill();

  const irisGrad = ctx.createLinearGradient(0, iy - iry, 0, iy + iry);
  irisGrad.addColorStop(0.0, '#071b30');
  irisGrad.addColorStop(0.32, '#134a72');
  irisGrad.addColorStop(0.64, '#2983b2');
  irisGrad.addColorStop(0.88, '#66bee0');
  irisGrad.addColorStop(1.0, '#b5eafa');
  ctx.beginPath();
  ctx.ellipse(ix, iy, irx * 0.90, iry * 0.92, 0, 0, Math.PI * 2);
  ctx.fillStyle = irisGrad;
  ctx.fill();

  // Deep upper iris shadow crescent
  const upperIrisShade = ctx.createLinearGradient(0, iy - iry, 0, iy + iry * 0.12);
  upperIrisShade.addColorStop(0.0, 'rgba(7, 15, 28, 0.85)');
  upperIrisShade.addColorStop(0.65, 'rgba(7, 15, 28, 0.25)');
  upperIrisShade.addColorStop(1.0, 'rgba(7, 15, 28, 0.0)');
  ctx.fillStyle = upperIrisShade;
  ctx.fillRect(ix - irx, iy - iry, irx * 2, iry * 1.12);

  // Deep navy-indigo pupil
  ctx.beginPath();
  ctx.ellipse(ix, iy + iry * 0.04, irx * 0.36, iry * 0.44, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#0a1628';
  ctx.fill();

  // Luminous lower cyan reflection arc
  ctx.beginPath();
  ctx.ellipse(ix, iy + iry * 0.47, irx * 0.54, iry * 0.25, 0, 0.12 * Math.PI, 0.88 * Math.PI);
  ctx.strokeStyle = 'rgba(205, 246, 255, 0.88)';
  ctx.lineWidth = 11;
  ctx.lineCap = 'round';
  ctx.stroke();

  // Crisp primary upper-left & secondary lower-right catchlights
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(ix - irx * 0.44, iy - iry * 0.36, irx * 0.24, iry * 0.20, -0.32, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.arc(ix + irx * 0.36, iy + iry * 0.34, irx * 0.11, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.beginPath();
  ctx.arc(ix + irx * 0.30, iy - iry * 0.38, irx * 0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Bold tapered upper eyelash + swept outer corner flick
  ctx.beginPath();
  ctx.moveTo(cx - ew * 1.05, cy + eh * 0.12);
  ctx.bezierCurveTo(cx - ew * 0.45, cy - eh * 1.15, cx + ew * 0.54, cy - eh * 1.17, cx + ew * 1.10, cy - eh * 0.16);
  ctx.lineTo(cx + ew * 1.20, cy - eh * 0.28);
  ctx.strokeStyle = '#0f1722';
  ctx.lineWidth = 20;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Subtle lower lid & outer corner crease
  ctx.beginPath();
  ctx.moveTo(cx + ew * 0.14, cy + eh * 0.90);
  ctx.quadraticCurveTo(cx + ew * 0.74, cy + eh * 0.80, cx + ew * 0.98, cy + eh * 0.18);
  ctx.strokeStyle = 'rgba(20, 30, 42, 0.72)';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.stroke();

  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates radial peach blush texture so cheek highlights blend gently with zero hard oval edge.
 */
function createSoftBlushTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(242, 146, 138, 0.42)');
  grad.addColorStop(0.48, 'rgba(242, 146, 138, 0.18)');
  grad.addColorStop(1.0, 'rgba(242, 146, 138, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates rich ocean-teal stylized hair albedo + matching crown gloss roughness map.
 */
function createStylizedHairTextures(): { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const w = 256;
  const h = 256;
  const aCan = document.createElement('canvas');
  aCan.width = w;
  aCan.height = h;
  const aCtx = aCan.getContext('2d')!;
  const rand = mulberry32(4242);

  const bg = aCtx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0.0, '#063f57');
  bg.addColorStop(0.35, '#084b66');
  bg.addColorStop(0.75, '#053a4f');
  bg.addColorStop(1.0, '#022230');
  aCtx.fillStyle = bg;
  aCtx.fillRect(0, 0, w, h);

  // Subtle silky vertical strand luminance + gentle crown halo (no dark root stripe)
  for (let x = 0; x < w; x += 3) {
    const shade = rand();
    aCtx.fillStyle = shade > 0.55 ? 'rgba(42, 168, 204, 0.08)' : 'rgba(2, 20, 32, 0.06)';
    aCtx.fillRect(x, 0, 3, h);
  }

  const halo = aCtx.createLinearGradient(0, h * 0.28, 0, h * 0.48);
  halo.addColorStop(0.0, 'rgba(56, 198, 236, 0.0)');
  halo.addColorStop(0.5, 'rgba(64, 204, 240, 0.22)');
  halo.addColorStop(1.0, 'rgba(56, 198, 236, 0.0)');
  aCtx.fillStyle = halo;
  aCtx.fillRect(0, h * 0.28, w, h * 0.20);

  // Higher matte-silk baseline roughness prevents shiny plastic ball reflection
  const rCan = document.createElement('canvas');
  rCan.width = w;
  rCan.height = h;
  const rCtx = rCan.getContext('2d')!;
  rCtx.fillStyle = '#c4c4c4';
  rCtx.fillRect(0, 0, w, h);
  const rHalo = rCtx.createLinearGradient(0, h * 0.25, 0, h * 0.45);
  rHalo.addColorStop(0.0, 'rgba(95, 95, 95, 0.0)');
  rHalo.addColorStop(0.5, 'rgba(90, 90, 90, 0.55)');
  rHalo.addColorStop(1.0, 'rgba(95, 95, 95, 0.0)');
  rCtx.fillStyle = rHalo;
  rCtx.fillRect(0, h * 0.25, w, h * 0.20);

  const map = new THREE.CanvasTexture(aCan);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.colorSpace = THREE.SRGBColorSpace;

  const roughnessMap = new THREE.CanvasTexture(rCan);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.ClampToEdgeWrapping;
  roughnessMap.colorSpace = THREE.NoColorSpace;

  return { map, roughnessMap };
}

/**
 * Generates sheer-centered charcoal nylon texture with luminous gold constellations & stars,
 * paired with a matching roughnessMap so gold constellations sparkle against matte nylon.
 */
function createStockingTextures(): { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const w = 512;
  const h = 1024;
  const aCan = document.createElement('canvas');
  aCan.width = w;
  aCan.height = h;
  const aCtx = aCan.getContext('2d')!;

  const rCan = document.createElement('canvas');
  rCan.width = w;
  rCan.height = h;
  const rCtx = rCan.getContext('2d')!;
  rCtx.fillStyle = '#c4c4c4';
  rCtx.fillRect(0, 0, w, h);

  const rand = mulberry32(777);

  // Cylindrical UV wrap: sheer center shin (u~0.25) & gentler calf translucency (u~0.75)
  const nylonGrad = aCtx.createLinearGradient(0, 0, w, 0);
  nylonGrad.addColorStop(0.0, '#272930');
  nylonGrad.addColorStop(0.25, '#5d4d4b');
  nylonGrad.addColorStop(0.5, '#26282e');
  nylonGrad.addColorStop(0.75, '#474044');
  nylonGrad.addColorStop(1.0, '#272930');
  aCtx.fillStyle = nylonGrad;
  aCtx.fillRect(0, 0, w, h);

  // Subtle garter transition shadow at top
  const topAO = aCtx.createLinearGradient(0, h * 0.86, 0, h);
  topAO.addColorStop(0.0, 'rgba(10, 10, 14, 0.0)');
  topAO.addColorStop(1.0, 'rgba(10, 10, 14, 0.45)');
  aCtx.fillStyle = topAO;
  aCtx.fillRect(0, h * 0.86, w, h * 0.14);

  // Crisp 4-point star constellation arcs across upper/mid stocking
  const drawStar4 = (x: number, y: number, r: number, col: string) => {
    aCtx.fillStyle = col;
    aCtx.beginPath();
    aCtx.moveTo(x, y - r);
    aCtx.lineTo(x + r * 0.25, y - r * 0.25);
    aCtx.lineTo(x + r, y);
    aCtx.lineTo(x + r * 0.25, y + r * 0.25);
    aCtx.lineTo(x, y + r);
    aCtx.lineTo(x - r * 0.25, y + r * 0.25);
    aCtx.lineTo(x - r, y);
    aCtx.lineTo(x - r * 0.25, y - r * 0.25);
    aCtx.closePath();
    aCtx.fill();
  };

  const pts: Array<[number, number]> = [];
  for (let i = 0; i < 24; i++) {
    const sx = w * (0.10 + rand() * 0.80);
    const sy = 90 + i * 36 + (rand() - 0.5) * 18;
    pts.push([sx, sy]);
  }

  aCtx.strokeStyle = 'rgba(235, 202, 142, 0.78)';
  aCtx.lineWidth = 2.6;
  rCtx.strokeStyle = '#383838';
  rCtx.lineWidth = 3.2;

  for (let i = 1; i < pts.length; i++) {
    if (rand() > 0.28) {
      aCtx.beginPath();
      aCtx.moveTo(pts[i - 1][0], pts[i - 1][1]);
      aCtx.lineTo(pts[i][0], pts[i][1]);
      aCtx.stroke();

      rCtx.beginPath();
      rCtx.moveTo(pts[i - 1][0], pts[i - 1][1]);
      rCtx.lineTo(pts[i][0], pts[i][1]);
      rCtx.stroke();
    }
  }

  // Flowing gold botanical vine stem down lower shin & calf
  aCtx.strokeStyle = 'rgba(232, 198, 134, 0.85)';
  aCtx.lineWidth = 3.4;
  aCtx.beginPath();
  aCtx.moveTo(w * 0.28, h * 0.96);
  aCtx.bezierCurveTo(w * 0.14, h * 0.76, w * 0.42, h * 0.58, w * 0.24, h * 0.36);
  aCtx.stroke();

  for (let i = 0; i < pts.length; i++) {
    const [sx, sy] = pts[i];
    if (i % 3 === 0) {
      drawStar4(sx, sy, 8.5, '#f6e1b8');
      rCtx.fillStyle = '#2e2e2e';
      rCtx.fillRect(sx - 5, sy - 5, 10, 10);
    } else {
      aCtx.fillStyle = '#e2bf85';
      aCtx.beginPath();
      aCtx.arc(sx, sy, 3.2, 0, Math.PI * 2);
      aCtx.fill();
    }
  }

  const map = new THREE.CanvasTexture(aCan);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const roughnessMap = new THREE.CanvasTexture(rCan);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.ClampToEdgeWrapping;
  roughnessMap.colorSpace = THREE.NoColorSpace;

  return { map, roughnessMap };
}

/**
 * Generates clean high-res alpha-cutout black lace garter with rounded scallops and solid borders
 * so edges stay crisp without pixel-tearing.
 */
function createLaceGarterTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  // Solid base border + smooth rounded lace arches (clean opacity transition avoids ragged alphaTest speckles)
  ctx.fillStyle = '#15171d';
  const scallops = 12;
  const step = w / scallops;
  ctx.beginPath();
  ctx.moveTo(0, h);
  for (let i = 0; i < scallops; i++) {
    const x0 = i * step;
    ctx.quadraticCurveTo(x0 + step * 0.5, 10, x0 + step, 34);
  }
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();

  ctx.fillRect(0, h - 26, w, 26);

  // Punch crisp diamond eyelets cleanly in upper-middle zone
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < scallops; i++) {
    const cx = (i + 0.5) * step;
    const cy = h * 0.52;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 14);
    ctx.lineTo(cx + 9, cy);
    ctx.lineTo(cx, cy + 14);
    ctx.lineTo(cx - 9, cy);
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Subtle fine fabric / metallic micro-grain bump/roughness texture (NoColorSpace).
 */
function createMicroGrainTexture(seed: number, minVal: number, maxVal: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const rand = mulberry32(seed);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.round(minVal + rand() * (maxVal - minVal));
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

/**
 * Generates subtle warm porcelain skin micro-shading texture (soft rose warmth, avoids chalky flat skin).
 */
function createSoftSkinTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, size, 0);
  grad.addColorStop(0.0, '#fce4d4');
  grad.addColorStop(0.25, '#fff0e4');
  grad.addColorStop(0.5, '#fad9c8');
  grad.addColorStop(0.75, '#f6d2c0');
  grad.addColorStop(1.0, '#fce4d4');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createLunaMaterials(wireframe = false): LunaMaterialSet {
  const eyeTexL = createStylizedEyeTexture(1);
  const eyeTexR = createStylizedEyeTexture(-1);
  const blushTex = createSoftBlushTexture();
  const skinTex = createSoftSkinTexture();
  const hairTexs = createStylizedHairTextures();
  const stockingTexs = createStockingTextures();
  const laceTex = createLaceGarterTexture();
  const fabricBump = createMicroGrainTexture(101, 110, 146);

  const textures: THREE.Texture[] = [
    eyeTexL,
    eyeTexR,
    blushTex,
    skinTex,
    hairTexs.map,
    hairTexs.roughnessMap,
    stockingTexs.map,
    stockingTexs.roughnessMap,
    laceTex,
    fabricBump,
  ];

  const skin = new THREE.MeshPhysicalMaterial({
    name: 'LUNA_SKIN',
    color: 0xffffff,
    map: skinTex,
    roughness: 0.64,
    metalness: 0.0,
    sheen: 0.30,
    sheenColor: new THREE.Color(0xffcabd),
    sheenRoughness: 0.65,
    envMapIntensity: 0.42,
    wireframe,
  });

  const hair = new THREE.MeshPhysicalMaterial({
    name: 'LUNA_HAIR',
    color: 0xffffff,
    map: hairTexs.map,
    roughnessMap: hairTexs.roughnessMap,
    roughness: 0.78,
    metalness: 0.02,
    sheen: 0.28,
    sheenColor: new THREE.Color(0x28a4c8),
    sheenRoughness: 0.45,
    envMapIntensity: 0.36,
    side: THREE.DoubleSide,
    wireframe,
  });

  const hairShadow = new THREE.MeshStandardMaterial({
    name: 'LUNA_HAIR_SHADOW',
    color: 0x022130,
    roughness: 0.78,
    metalness: 0.02,
    envMapIntensity: 0.22,
    wireframe,
  });

  const outfitDark = new THREE.MeshPhysicalMaterial({
    name: 'LUNA_OUTFIT',
    color: 0x1d1f24,
    roughness: 0.86,
    metalness: 0.02,
    sheen: 0.48,
    sheenColor: new THREE.Color(0x525a6a),
    sheenRoughness: 0.72,
    bumpMap: fabricBump,
    bumpScale: 0.0012,
    envMapIntensity: 0.42,
    wireframe,
  });

  const ribbonTeal = new THREE.MeshPhysicalMaterial({
    name: 'LUNA_RIBBON',
    color: 0x09374f,
    roughness: 0.50,
    metalness: 0.04,
    sheen: 0.30,
    sheenColor: new THREE.Color(0x256d8f),
    sheenRoughness: 0.48,
    envMapIntensity: 0.48,
    wireframe,
  });

  const gloveDark = new THREE.MeshPhysicalMaterial({
    name: 'LUNA_GLOVE',
    color: 0x1f2127,
    roughness: 0.48,
    metalness: 0.05,
    clearcoat: 0.14,
    clearcoatRoughness: 0.32,
    sheen: 0.32,
    sheenColor: new THREE.Color(0x5a606e),
    envMapIntensity: 0.55,
    wireframe,
  });

  const stockingCharcoal = new THREE.MeshPhysicalMaterial({
    name: 'LUNA_STOCKING',
    color: 0xffffff,
    map: stockingTexs.map,
    roughnessMap: stockingTexs.roughnessMap,
    roughness: 0.78,
    metalness: 0.06,
    sheen: 0.32,
    sheenColor: new THREE.Color(0x88848c),
    envMapIntensity: 0.55,
    wireframe,
  });

  const stockingLace = new THREE.MeshStandardMaterial({
    name: 'LUNA_STOCKING_LACE',
    color: 0xffffff,
    map: laceTex,
    transparent: true,
    alphaTest: 0.25,
    side: THREE.DoubleSide,
    roughness: 0.72,
    metalness: 0.02,
    wireframe,
  });

  const bootPatent = new THREE.MeshPhysicalMaterial({
    name: 'LUNA_BOOT',
    color: 0x090a0d,
    roughness: 0.14,
    metalness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.07,
    envMapIntensity: 1.38,
    wireframe,
  });

  const goldTrim = new THREE.MeshStandardMaterial({
    name: 'LUNA_GOLD',
    color: 0xf2d396,
    emissive: new THREE.Color(0x463312),
    emissiveIntensity: 0.18,
    roughness: 0.34,
    metalness: 0.72,
    envMapIntensity: 1.20,
    wireframe,
  });

  const eyeLeft = new THREE.MeshBasicMaterial({
    name: 'LUNA_EYE_L',
    map: eyeTexL,
    transparent: true,
    alphaTest: 0.35,
    wireframe,
  });

  const eyeRight = new THREE.MeshBasicMaterial({
    name: 'LUNA_EYE_R',
    map: eyeTexR,
    transparent: true,
    alphaTest: 0.35,
    wireframe,
  });

  const eyebrow = new THREE.MeshBasicMaterial({ name: 'LUNA_BROW', color: 0x092030, wireframe });
  const mouthLip = new THREE.MeshBasicMaterial({ name: 'LUNA_MOUTH', color: 0xca7972, wireframe });
  const noseShadow = new THREE.MeshBasicMaterial({ name: 'LUNA_NOSE_SHADOW', color: 0xdfb2a0, wireframe });
  const blush = new THREE.MeshBasicMaterial({
    name: 'LUNA_BLUSH',
    map: blushTex,
    transparent: true,
    depthWrite: false,
    wireframe,
  });

  const all: THREE.Material[] = [
    skin,
    hair,
    hairShadow,
    outfitDark,
    ribbonTeal,
    gloveDark,
    stockingCharcoal,
    stockingLace,
    bootPatent,
    goldTrim,
    eyeLeft,
    eyeRight,
    eyebrow,
    mouthLip,
    noseShadow,
    blush,
  ];

  return {
    skin,
    hair,
    hairShadow,
    outfitDark,
    ribbonTeal,
    gloveDark,
    stockingCharcoal,
    stockingLace,
    bootPatent,
    goldTrim,
    eyeLeft,
    eyeRight,
    eyebrow,
    mouthLip,
    noseShadow,
    blush,
    all,
    textures,
    dispose: () => {
      for (const m of all) m.dispose();
      for (const t of textures) t.dispose();
    },
  };
}
