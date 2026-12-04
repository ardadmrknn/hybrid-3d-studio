import * as THREE from 'three';

export interface LunaMaterialSet {
  skin: THREE.MeshStandardMaterial;
  hair: THREE.MeshStandardMaterial;
  hairShadow: THREE.MeshStandardMaterial;
  outfitDark: THREE.MeshStandardMaterial;
  ribbonTeal: THREE.MeshStandardMaterial;
  gloveDark: THREE.MeshStandardMaterial;
  stockingCharcoal: THREE.MeshStandardMaterial;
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
 * Generates a complete stylized anime eye texture (almond sclera, thick tapered upper lash
 * with outer wing, ocean-teal iris gradient, pupil, and bright catchlights) with transparent exterior.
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
  // Drawn from character's Left Eye view: left = inner nose bridge, right = outer temple wing
  const cx = w * 0.50;
  const cy = h * 0.53;
  const ew = w * 0.39;
  const eh = h * 0.31;

  // Almond eye interior path
  const traceEyeOpening = () => {
    ctx.beginPath();
    ctx.moveTo(cx - ew, cy + eh * 0.08);
    ctx.bezierCurveTo(cx - ew * 0.45, cy - eh * 1.02, cx + ew * 0.50, cy - eh * 1.05, cx + ew, cy - eh * 0.08);
    ctx.bezierCurveTo(cx + ew * 0.72, cy + eh * 0.92, cx - ew * 0.65, cy + eh * 0.96, cx - ew, cy + eh * 0.08);
    ctx.closePath();
  };

  // Clip & fill sclera + iris inside almond opening
  ctx.save();
  traceEyeOpening();
  ctx.clip();

  // Warm white sclera
  ctx.fillStyle = '#fcfdff';
  ctx.fillRect(0, 0, w, h);

  // Soft cool top eyelid cast shadow across sclera
  const scleraShadow = ctx.createLinearGradient(0, cy - eh, 0, cy - eh * 0.15);
  scleraShadow.addColorStop(0.0, 'rgba(130, 148, 175, 0.55)');
  scleraShadow.addColorStop(1.0, 'rgba(130, 148, 175, 0.0)');
  ctx.fillStyle = scleraShadow;
  ctx.fillRect(0, 0, w, cy);

  // Expressive teal-ocean anime iris
  const ix = cx - ew * 0.03;
  const iy = cy + eh * 0.03;
  const irx = ew * 0.58;
  const iry = eh * 0.92;

  ctx.beginPath();
  ctx.ellipse(ix, iy, irx, iry, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#143347';
  ctx.fill();

  const irisGrad = ctx.createLinearGradient(0, iy - iry, 0, iy + iry);
  irisGrad.addColorStop(0.0, '#0c2a3d');
  irisGrad.addColorStop(0.35, '#1f6180');
  irisGrad.addColorStop(0.68, '#3489aa');
  irisGrad.addColorStop(1.0, '#9bd6eb');
  ctx.beginPath();
  ctx.ellipse(ix, iy, irx * 0.90, iry * 0.91, 0, 0, Math.PI * 2);
  ctx.fillStyle = irisGrad;
  ctx.fill();

  // Soft upper eyelid shadow over top 28% of iris
  const upperIrisShade = ctx.createLinearGradient(0, iy - iry, 0, iy);
  upperIrisShade.addColorStop(0.0, 'rgba(12, 24, 38, 0.72)');
  upperIrisShade.addColorStop(1.0, 'rgba(12, 24, 38, 0.0)');
  ctx.fillStyle = upperIrisShade;
  ctx.fillRect(ix - irx, iy - iry, irx * 2, iry);

  // Deep navy pupil
  ctx.beginPath();
  ctx.ellipse(ix, iy + iry * 0.06, irx * 0.35, iry * 0.42, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#0e1d2e';
  ctx.fill();

  // Lower cyan glow crescent
  ctx.beginPath();
  ctx.ellipse(ix, iy + iry * 0.46, irx * 0.52, iry * 0.24, 0, 0.1 * Math.PI, 0.9 * Math.PI);
  ctx.strokeStyle = 'rgba(186, 242, 255, 0.75)';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.stroke();

  // Sharp anime white catchlights
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(ix - irx * 0.42, iy - iry * 0.36, irx * 0.22, iry * 0.18, -0.3, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.arc(ix + irx * 0.34, iy + iry * 0.34, irx * 0.10, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Bold tapered anime upper lash + winged outer corner
  ctx.beginPath();
  ctx.moveTo(cx - ew * 1.04, cy + eh * 0.10);
  ctx.bezierCurveTo(cx - ew * 0.45, cy - eh * 1.12, cx + ew * 0.52, cy - eh * 1.14, cx + ew * 1.09, cy - eh * 0.16);
  ctx.lineTo(cx + ew * 1.15, cy - eh * 0.25);
  ctx.strokeStyle = '#131d29';
  ctx.lineWidth = 18;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Subtle thin lower lash accent
  ctx.beginPath();
  ctx.moveTo(cx + ew * 0.20, cy + eh * 0.88);
  ctx.quadraticCurveTo(cx + ew * 0.75, cy + eh * 0.78, cx + ew * 0.96, cy + eh * 0.18);
  ctx.strokeStyle = 'rgba(24, 34, 46, 0.65)';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.stroke();

  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates clean stylized low-poly ocean-teal hair texture (#013e57 base with crisp subtle strand streaks).
 */
function createStylizedHairTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(4242);

  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0.0, '#013146');
  bg.addColorStop(0.45, '#013e57');
  bg.addColorStop(1.0, '#012a3b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle soft vertical strand variation (zero hard barcode lines)
  for (let x = 0; x < w; x += 4) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(18, 128, 165, 0.06)' : 'rgba(1, 20, 32, 0.07)';
    ctx.fillRect(x, 0, 4, h);
  }

  // Soft stylized anime crown highlight arc
  const halo = ctx.createLinearGradient(0, h * 0.24, 0, h * 0.46);
  halo.addColorStop(0.0, 'rgba(35, 165, 205, 0.0)');
  halo.addColorStop(0.5, 'rgba(40, 175, 215, 0.16)');
  halo.addColorStop(1.0, 'rgba(35, 165, 205, 0.0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, h * 0.24, w, h * 0.22);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates the right stocking's charcoal nylon + golden constellations & stars texture (without garter stripe).
 */
function createStockingConstellationTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(777);

  ctx.fillStyle = '#4c4d51';
  ctx.fillRect(0, 0, w, h);

  // Soft vertical nylon highlight down shin front
  const sheen = ctx.createLinearGradient(0, 0, w, 0);
  sheen.addColorStop(0.0, 'rgba(0,0,0,0.12)');
  sheen.addColorStop(0.25, 'rgba(255,255,255,0.08)');
  sheen.addColorStop(0.5, 'rgba(0,0,0,0.06)');
  sheen.addColorStop(0.75, 'rgba(255,255,255,0.08)');
  sheen.addColorStop(1.0, 'rgba(0,0,0,0.12)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, w, h);

  // Subtle gold star sprinkles and constellation lines
  ctx.strokeStyle = 'rgba(210, 178, 128, 0.42)';
  ctx.lineWidth = 1.5;
  let prevX = w * 0.35;
  let prevY = 60;
  for (let i = 0; i < 18; i++) {
    const sx = w * (0.15 + rand() * 0.70);
    const sy = 50 + i * 23 + (rand() - 0.5) * 10;
    if (i > 0 && rand() > 0.35) {
      ctx.beginPath();
      ctx.moveTo(prevX, prevY);
      ctx.lineTo(sx, sy);
      ctx.stroke();
    }
    ctx.fillStyle = rand() > 0.4 ? '#d4b282' : '#efe2ca';
    ctx.beginPath();
    ctx.arc(sx, sy, 1.5 + rand() * 1.8, 0, Math.PI * 2);
    ctx.fill();
    prevX = sx;
    prevY = sy;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createLunaMaterials(wireframe = false): LunaMaterialSet {
  const eyeTexL = createStylizedEyeTexture(1);
  const eyeTexR = createStylizedEyeTexture(-1);
  const hairTex = createStylizedHairTexture();
  const stockingTex = createStockingConstellationTexture();
  const textures: THREE.Texture[] = [eyeTexL, eyeTexR, hairTex, stockingTex];

  const skin = new THREE.MeshStandardMaterial({
    name: 'LUNA_SKIN',
    color: 0xffeada,
    roughness: 0.78,
    metalness: 0.0,
    envMapIntensity: 0.25,
    wireframe,
  });

  const hair = new THREE.MeshStandardMaterial({
    name: 'LUNA_HAIR',
    color: 0xffffff,
    map: hairTex,
    roughness: 0.58,
    metalness: 0.04,
    envMapIntensity: 0.35,
    wireframe,
  });

  const hairShadow = new THREE.MeshStandardMaterial({
    name: 'LUNA_HAIR_SHADOW',
    color: 0x012b3d,
    roughness: 0.72,
    metalness: 0.02,
    envMapIntensity: 0.25,
    wireframe,
  });

  const outfitDark = new THREE.MeshStandardMaterial({
    name: 'LUNA_OUTFIT',
    color: 0x2c2d31,
    roughness: 0.82,
    metalness: 0.02,
    envMapIntensity: 0.40,
    wireframe,
  });

  const ribbonTeal = new THREE.MeshStandardMaterial({
    name: 'LUNA_RIBBON',
    color: 0x2c607c,
    roughness: 0.52,
    metalness: 0.05,
    envMapIntensity: 0.55,
    wireframe,
  });

  const gloveDark = new THREE.MeshStandardMaterial({
    name: 'LUNA_GLOVE',
    color: 0x35363a,
    roughness: 0.65,
    metalness: 0.06,
    envMapIntensity: 0.50,
    wireframe,
  });

  const stockingCharcoal = new THREE.MeshStandardMaterial({
    name: 'LUNA_STOCKING',
    color: 0xffffff,
    map: stockingTex,
    roughness: 0.74,
    metalness: 0.04,
    envMapIntensity: 0.40,
    wireframe,
  });

  const stockingLace = new THREE.MeshStandardMaterial({
    name: 'LUNA_STOCKING_LACE',
    color: 0x1b1c20,
    roughness: 0.78,
    metalness: 0.02,
    wireframe,
  });

  const bootPatent = new THREE.MeshPhysicalMaterial({
    name: 'LUNA_BOOT',
    color: 0x07080a,
    roughness: 0.34,
    metalness: 0.05,
    clearcoat: 0.14,
    clearcoatRoughness: 0.35,
    envMapIntensity: 0.22,
    wireframe,
  });

  const goldTrim = new THREE.MeshStandardMaterial({
    name: 'LUNA_GOLD',
    color: 0xc9a87a,
    roughness: 0.28,
    metalness: 0.84,
    envMapIntensity: 1.15,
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

  const eyebrow = new THREE.MeshBasicMaterial({ name: 'LUNA_BROW', color: 0x0b2230, wireframe });
  const mouthLip = new THREE.MeshBasicMaterial({ name: 'LUNA_MOUTH', color: 0xc97b74, wireframe });
  const noseShadow = new THREE.MeshBasicMaterial({ name: 'LUNA_NOSE_SHADOW', color: 0xe2ae99, wireframe });
  const blush = new THREE.MeshBasicMaterial({
    name: 'LUNA_BLUSH',
    color: 0xf4a59e,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    wireframe,
  });

  const all = [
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
