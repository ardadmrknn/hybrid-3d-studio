import * as THREE from 'three';

export type QuadrixPieceKey = 't' | 'j' | 'l' | 'o' | 'i';
export type QuadrixTetrominoKey = QuadrixPieceKey | 's' | 'z';
export type QuadrixFilterId = 'all' | QuadrixPieceKey;

export interface QuadrixPieceColorSpec {
  key: QuadrixTetrominoKey;
  label: string;
  titleTr: string;
  hex: string;
  edgeHex: string;
  coreHex: string;
  rimHex: string;
  gridCells: readonly [number, number][];
}

/**
 * Canonical SRS tetromino colors and layouts sourced from Quadrix (`constants.py`).
 * Deep smoked cores paired with crisp Lit Tech Glass edge frames.
 */
export const QUADRIX_PIECE_SPECS: Record<QuadrixPieceKey, QuadrixPieceColorSpec> = {
  t: {
    key: 't',
    label: 'T',
    titleTr: 'T Parçası (Mor Neon)',
    hex: '#BE50FF',
    edgeHex: '#9d32e8',
    coreHex: '#180d29',
    rimHex: '#f0c7ff',
    gridCells: [
      [-1, 0],
      [0, 0],
      [1, 0],
      [0, 1],
    ],
  },
  j: {
    key: 'j',
    label: 'J',
    titleTr: 'J Parçası (Mavi Neon)',
    hex: '#5c92ff',
    edgeHex: '#3c74f0',
    coreHex: '#0d1833',
    rimHex: '#cfe2ff',
    gridCells: [
      [-1, 0],
      [0, 0],
      [1, 0],
      [-1, 1],
    ],
  },
  l: {
    key: 'l',
    label: 'L',
    titleTr: 'L Parçası (Turuncu Neon)',
    hex: '#FF9500',
    edgeHex: '#e07200',
    coreHex: '#261408',
    rimHex: '#ffe0ad',
    gridCells: [
      [-1, 0],
      [0, 0],
      [1, 0],
      [1, 1],
    ],
  },
  o: {
    key: 'o',
    label: 'O',
    titleTr: 'O Parçası (Altın Sarı)',
    hex: '#F5B400',
    edgeHex: '#c98600',
    coreHex: '#241a06',
    rimHex: '#ffdf6b',
    gridCells: [
      [-0.5, -0.5],
      [0.5, -0.5],
      [-0.5, 0.5],
      [0.5, 0.5],
    ],
  },
  i: {
    key: 'i',
    label: 'I',
    titleTr: 'I Parçası (Cyan Neon)',
    hex: '#00E8C6',
    edgeHex: '#00b89e',
    coreHex: '#072426',
    rimHex: '#bafff5',
    gridCells: [
      [-1.5, 0],
      [-0.5, 0],
      [0.5, 0],
      [1.5, 0],
    ],
  },
};

export const QUADRIX_EXTRA_PLAYABLE_SPECS: Record<'s' | 'z', QuadrixPieceColorSpec> = {
  s: {
    key: 's',
    label: 'S',
    titleTr: 'S Parçası (Yeşil Neon)',
    hex: '#50FF64',
    edgeHex: '#24cf3c',
    coreHex: '#0a2610',
    rimHex: '#c6ffcb',
    gridCells: [
      [-1, 0],
      [0, 0],
      [0, 1],
      [1, 1],
    ],
  },
  z: {
    key: 'z',
    label: 'Z',
    titleTr: 'Z Parçası (Kırmızı Neon)',
    hex: '#FF3250',
    edgeHex: '#d61c3a',
    coreHex: '#2b0910',
    rimHex: '#ffb8c4',
    gridCells: [
      [-1, 1],
      [0, 1],
      [0, 0],
      [1, 0],
    ],
  },
};

export const ALL_TETROMINO_SPECS: Record<QuadrixTetrominoKey, QuadrixPieceColorSpec> = {
  ...QUADRIX_PIECE_SPECS,
  ...QUADRIX_EXTRA_PLAYABLE_SPECS,
};

export interface QuadrixPieceMaterialBundle {
  outerShell: THREE.MeshPhysicalMaterial;
  smokedCore: THREE.MeshPhysicalMaterial;
  neonRim: THREE.MeshStandardMaterial;
  materials: THREE.Material[];
}

export interface QuadrixMaterialSet {
  seamCollar: THREE.MeshStandardMaterial;
  pieces: Record<QuadrixTetrominoKey, QuadrixPieceMaterialBundle>;
  all: THREE.Material[];
  textures: THREE.Texture[];
  dispose: () => void;
}

/**
 * Generates a high-contrast smoked-glass Lit Tech CanvasTexture:
 * deep charcoal center so internal neon loops pop, bordered by saturated
 * piece-colored bevel frames and a restrained diagonal specular sheen.
 */
function createLitTechFaceTexture(edgeHex: string, coreHex: string): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const edgeCol = new THREE.Color(edgeHex);
  const coreCol = new THREE.Color(coreHex);
  const eRgb = { r: 0, g: 0, b: 0 };
  const cRgb = { r: 0, g: 0, b: 0 };
  edgeCol.getRGB(eRgb, THREE.SRGBColorSpace);
  coreCol.getRGB(cRgb, THREE.SRGBColorSpace);
  const b = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));

  // Saturated piece-colored outer chamfer perimeter + subtle inner neon aura halo
  ctx.fillStyle = `rgb(${b(eRgb.r)}, ${b(eRgb.g)}, ${b(eRgb.b)})`;
  ctx.fillRect(0, 0, size, size);

  // Subtle dark crisp chamfer lip accent at extreme boundary for studio gray separation
  ctx.strokeStyle = 'rgba(8, 12, 20, 0.62)';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, size - 4, size - 4);

  // Deep smoked charcoal inner face window (~74% center) with subtle vertical depth gradient
  const inset = Math.round(size * 0.125);
  const grad = ctx.createLinearGradient(0, inset, 0, size - inset);
  grad.addColorStop(0, `rgb(${Math.min(255, b(cRgb.r) + 14)}, ${Math.min(255, b(cRgb.g) + 14)}, ${Math.min(255, b(cRgb.b) + 18)})`);
  grad.addColorStop(1, `rgb(${Math.max(4, b(cRgb.r) - 6)}, ${Math.max(4, b(cRgb.g) - 6)}, ${Math.max(6, b(cRgb.b) - 6)})`);
  ctx.fillStyle = grad;
  ctx.fillRect(inset, inset, size - inset * 2, size - inset * 2);

  // Tinted neon halo spilling softly onto the smoked glass interior around the rim loop
  ctx.strokeStyle = `rgba(${b(eRgb.r)}, ${b(eRgb.g)}, ${b(eRgb.b)}, 0.42)`;
  ctx.lineWidth = 10;
  ctx.strokeRect(inset + 3, inset + 3, size - (inset + 3) * 2, size - (inset + 3) * 2);

  // Diagonal restrained glass reflection sheen across upper-left corner
  ctx.save();
  ctx.beginPath();
  ctx.rect(inset, inset, size - inset * 2, size - inset * 2);
  ctx.clip();
  const reflection = ctx.createLinearGradient(0, 0, size * 0.61, size * 0.40);
  reflection.addColorStop(0.0, 'rgba(231,248,255,0)');
  reflection.addColorStop(0.28, 'rgba(231,248,255,0.05)');
  reflection.addColorStop(0.45, 'rgba(231,248,255,0.31)');
  reflection.addColorStop(0.52, 'rgba(231,248,255,0.16)');
  reflection.addColorStop(0.72, 'rgba(231,248,255,0)');
  ctx.fillStyle = reflection;
  ctx.fillRect(inset, inset, size - inset * 2, size - inset * 2);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createGlassRoughnessTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#343434';
  ctx.fillRect(0, 0, size, size);
  const inset = Math.round(size * 0.125);
  ctx.fillStyle = '#1e1e1e';
  ctx.fillRect(inset, inset, size - inset * 2, size - inset * 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Creates the complete PBR + Emissive material library for all 5 Quadrix tetrominoes. */
export function createQuadrixMaterialSet(wireframe = false): QuadrixMaterialSet {
  const textures: THREE.Texture[] = [];
  const all: THREE.Material[] = [];

  const roughnessMap = createGlassRoughnessTexture();
  textures.push(roughnessMap);

  const seamCollar = new THREE.MeshStandardMaterial({
    name: 'quadrix-seam-collar',
    color: new THREE.Color('#0d101b'),
    roughness: 0.72,
    metalness: 0.18,
    wireframe,
  });
  all.push(seamCollar);

  const pieces = {} as Record<QuadrixTetrominoKey, QuadrixPieceMaterialBundle>;
  (Object.keys(ALL_TETROMINO_SPECS) as QuadrixTetrominoKey[]).forEach((key) => {
    const spec = ALL_TETROMINO_SPECS[key];
    const faceMap = createLitTechFaceTexture(spec.edgeHex, spec.coreHex);
    textures.push(faceMap);

    // Opaque deep smoked core blocks cross-wall bleed & contrasts luminous neon rim
    const smokedCore = new THREE.MeshPhysicalMaterial({
      name: `quadrix-${key}-core`,
      color: new THREE.Color(spec.coreHex),
      emissive: new THREE.Color(spec.hex),
      emissiveIntensity: 0.14,
      roughness: 0.34,
      metalness: 0.12,
      clearcoat: 0.35,
      clearcoatRoughness: 0.25,
      wireframe,
    });

    const outerShell = new THREE.MeshPhysicalMaterial({
      name: `quadrix-${key}-glass`,
      map: faceMap,
      roughnessMap,
      color: new THREE.Color('#ffffff'),
      emissive: new THREE.Color(spec.edgeHex),
      emissiveIntensity: 0.14,
      roughness: 0.26,
      metalness: 0.04,
      clearcoat: 0.28,
      clearcoatRoughness: 0.28,
      ior: 1.46,
      reflectivity: 0.48,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
      wireframe,
    });

    const neonRim = new THREE.MeshStandardMaterial({
      name: `quadrix-${key}-neon-rim`,
      color: new THREE.Color(spec.hex),
      emissive: new THREE.Color(spec.hex),
      emissiveIntensity: 1.85,
      roughness: 0.16,
      metalness: 0.05,
      wireframe,
    });

    all.push(smokedCore, outerShell, neonRim);
    pieces[key] = {
      outerShell,
      smokedCore,
      neonRim,
      materials: [smokedCore, outerShell, neonRim],
    };
  });

  return {
    seamCollar,
    pieces,
    all,
    textures,
    dispose: () => {
      for (const m of all) m.dispose();
      for (const t of textures) t.dispose();
    },
  };
}
