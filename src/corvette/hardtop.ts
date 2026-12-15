import * as THREE from 'three';

export const ROOF_TRAVEL_SECONDS = 1.65;
export const HATCH_OPEN_ANGLE = THREE.MathUtils.degToRad(-44);

export function rearHatchLift(angle: number): number {
  const opening = Math.abs(angle / HATCH_OPEN_ANGLE);
  return 0.016 * THREE.MathUtils.smoothstep(opening, 0.09, 0.17);
}

interface HardtopPose {
  lift: number;
  setback: number;
  tilt: number;
  hatchAngle: number;
  windowExtension: number;
}

export function sampleHardtop(phase: number, pose: HardtopPose): void {
  const { smoothstep } = THREE.MathUtils;
  const lift = smoothstep(phase, 0.015, 0.30);
  const slide = smoothstep(phase, 0.35, 0.71);
  const lower = smoothstep(phase, 0.6, 0.83);
  pose.lift = 0.20 * lift - 0.54 * lower;
  pose.setback = -0.85 * slide;
  pose.tilt = -0.16 * lift * (1 - lower);
  pose.hatchAngle = HATCH_OPEN_ANGLE * smoothstep(phase, 0, 0.23) * (1 - smoothstep(phase, 0.81, 1));
  pose.windowExtension = 1 - smoothstep(phase, 0, 0.22);
}

export function createHardtopPose(): HardtopPose {
  return { lift: 0, setback: 0, tilt: 0, hatchAngle: 0, windowExtension: 1 };
}
