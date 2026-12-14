import type { AnimationClipId } from '../types/character.ts';

export const KITSUNE_CLIP_DURATIONS = {
  idle: Math.PI * 20,
  walk: Math.PI * 2 / 4.4,
  wave: Math.PI * 2 / 5.2,
  hover: Math.PI * 20,
} as const;

type SetBodyAxis = (x: number, y: number, z: number) => void;
type SetBoneDegrees = (name: string, x: number, y: number, z: number) => void;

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
    const w = t * 4.4;
    const s = Math.sin(w);
    const liftL = Math.max(0, -s);
    const liftR = Math.max(0, s);
    setBodyPosition(0, baseY + Math.abs(Math.sin(w)) * 0.014, 0);
    setBodyRotation(0, turntableEnabled ? t * 0.48 : 0, 0);
    setBoneDeg('hips', 0, s * 6, s * 2.5);
    setBoneDeg('chest', 4, -s * 8, -s * 2);
    setBoneDeg('head', -3, s * 4, 0);
    setBoneDeg('thigh_l', -s * 28, 0, 2);
    setBoneDeg('shin_l', 8 + liftL * 42, 0, 0);
    setBoneDeg('foot_l', -s * 12 - liftL * 10, 0, 0);
    setBoneDeg('thigh_r', s * 28, 0, -2);
    setBoneDeg('shin_r', 8 + liftR * 42, 0, 0);
    setBoneDeg('foot_r', s * 12 - liftR * 10, 0, 0);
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
