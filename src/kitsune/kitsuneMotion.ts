import type { AnimationClipId } from '../types/character.ts';

const WALK_ANGULAR_RATE = 4.4;

export const KITSUNE_CLIP_DURATIONS = {
  idle: Math.PI * 20,
  walk: Math.PI * 2 / WALK_ANGULAR_RATE,
  wave: Math.PI * 2 / 5.2,
  hover: Math.PI * 20,
} as const;

type SetBodyAxis = (x: number, y: number, z: number) => void;
type SetBoneDegrees = (name: string, x: number, y: number, z: number) => void;

// Body offsets from the lowest skinned boot vertex with 1.8 mm of floor clearance.
// The samples span one cycle at the studio's 0.96 m model height.
const WALK_BODY_HEIGHT_MM = [
  -0.42, 3.58, 4.09, 0.03, -1.35, -3.36, -5.83, -8.31, -10.39, -11.78,
  -12.26, -11.78, -10.39, -8.31, -5.83, -3.36, -1.35, 0.03, 4.09, 3.58,
  -0.42, 3.62, 4.47, 0.44, -1.45, -3.62, -6.20, -8.75, -10.87, -12.25,
  -12.74, -12.25, -10.87, -8.75, -6.20, -3.62, -1.45, 0.44, 4.47, 3.62,
];

function sampleWalkBodyHeight(t: number): number {
  const count = WALK_BODY_HEIGHT_MM.length;
  const cycles = t / KITSUNE_CLIP_DURATIONS.walk;
  const sample = (cycles - Math.floor(cycles)) * count;
  const index = Math.floor(sample);
  const phase = sample - index;
  const before = WALK_BODY_HEIGHT_MM[(index + count - 1) % count];
  const start = WALK_BODY_HEIGHT_MM[index];
  const end = WALK_BODY_HEIGHT_MM[(index + 1) % count];
  const after = WALK_BODY_HEIGHT_MM[(index + 2) % count];
  // Periodic Catmull-Rom interpolation keeps the body's vertical velocity continuous.
  const startSlope = (end - before) * 0.5;
  const endSlope = (after - start) * 0.5;
  const span = end - start;
  const height = start + phase * (startSlope + phase *
    (3 * span - 2 * startSlope - endSlope + phase * (startSlope + endSlope - 2 * span)));
  return height * 0.001;
}

/** Sample the same bone and body motion in the studio and portable GLB. */
export function applyKitsuneMotion(
  id: AnimationClipId,
  t: number,
  baseY: number,
  turntableEnabled: boolean,
  setBodyPosition: SetBodyAxis,
  setBodyRotation: SetBodyAxis,
  setBoneDeg: SetBoneDegrees,
) {
  if (id === 'idle') {
    const breath = Math.sin(t * 2.1);
    setBodyPosition(0, baseY, 0);
    setBodyRotation(0, turntableEnabled ? t * 0.45 : 0, 0);
    setBoneDeg('chest', breath * 2.2, Math.sin(t * 0.8) * 4, 0);
    setBoneDeg('head', -2 + breath * 1.8, Math.sin(t * 0.7) * 12, Math.sin(t * 0.5) * 2.5);
    setBoneDeg('upper_arm_l', breath * 2.5, 0, -10 + breath * 2);
    setBoneDeg('upper_arm_r', -breath * 2.0, 0, 10 - breath * 2);
    setBoneDeg('forearm_l', -12 - breath * 2, 0, 0);
    setBoneDeg('forearm_r', -12 - breath * 2, 0, 0);
    return;
  }
  if (id === 'walk') {
    const w = t * WALK_ANGULAR_RATE;
    const s = Math.sin(w);
    const liftL = Math.max(0, -s);
    const liftR = Math.max(0, s);
    const kneeL = 6 + liftL * liftL * 34;
    const kneeR = 6 + liftR * liftR * 34;
    const thighL = -s * 24;
    const thighR = s * 24;
    setBodyPosition(0, baseY + sampleWalkBodyHeight(t), 0);
    setBodyRotation(0, turntableEnabled ? t * 0.48 : 0, 0);
    setBoneDeg('hips', 0, s * 6, s * 2.5);
    setBoneDeg('chest', 4, -s * 8, -s * 2);
    setBoneDeg('head', -3, s * 4, 0);
    setBoneDeg('thigh_l', thighL, 0, 2);
    setBoneDeg('shin_l', kneeL, 0, 0);
    // Cancel the leg pitch, then roll the stance boot and point the lifted boot.
    setBoneDeg('foot_l', -thighL - kneeL - s * 7 + liftL * 23, 0, 0);
    setBoneDeg('thigh_r', thighR, 0, -2);
    setBoneDeg('shin_r', kneeR, 0, 0);
    setBoneDeg('foot_r', -thighR - kneeR + s * 7 + liftR * 23, 0, 0);
    setBoneDeg('upper_arm_l', s * 24, 0, -8);
    setBoneDeg('forearm_l', -16 - Math.max(0, -s) * 16, 0, 0);
    setBoneDeg('upper_arm_r', -s * 24, 0, 8);
    setBoneDeg('forearm_r', -16 - Math.max(0, s) * 16, 0, 0);
    return;
  }
  if (id === 'wave') {
    const wv = Math.sin(t * 5.2);
    setBodyPosition(0, baseY, 0);
    setBodyRotation(0, turntableEnabled ? t * 0.45 : -0.1, 0);
    setBoneDeg('chest', -3, -6, -4);
    setBoneDeg('head', 4, -14, 12);
    // Split lift across clavicle + upper_arm with zero Y twist to prevent sleeve candy-wrapper pinch
    setBoneDeg('shoulder_l', -6, 0, 22);
    setBoneDeg('upper_arm_l', -24, 0, 68);
    setBoneDeg('forearm_l', -56 + wv * 8, 0, wv * 18);
    setBoneDeg('hand_l', 0, 0, wv * 14);
    setBoneDeg('upper_arm_r', 6, 0, 10);
    setBoneDeg('forearm_r', -16, 0, 0);
    return;
  }
  // hover
  const h = Math.sin(t * 2.5);
  setBodyPosition(0, 0.075 + baseY + h * 0.024, 0);
  setBodyRotation(0, turntableEnabled ? t * 0.72 : Math.sin(t * 0.9) * 0.16, 0);
  setBoneDeg('spine', 6 + h * 2, 0, 0);
  setBoneDeg('head', -6, Math.sin(t * 1.1) * 10, 0);
  setBoneDeg('thigh_l', -24 + h * 4, 0, 6);
  setBoneDeg('shin_l', 38 + h * 6, 0, 0);
  setBoneDeg('foot_l', 18, 0, 0);
  setBoneDeg('thigh_r', -14 - h * 4, 0, -6);
  setBoneDeg('shin_r', 26 - h * 6, 0, 0);
  setBoneDeg('foot_r', 16, 0, 0);
  setBoneDeg('upper_arm_l', -18, 0, 26 + h * 5);
  setBoneDeg('forearm_l', -28, 0, 0);
  setBoneDeg('upper_arm_r', -18, 0, -26 - h * 5);
  setBoneDeg('forearm_r', -28, 0, 0);
}
