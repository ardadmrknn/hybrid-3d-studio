import * as THREE from 'three';

export const ROOF_TRAVEL_SECONDS = 1.65;
export const REAR_HATCH_OPEN_SECONDS = 0.62;
export const REAR_HATCH_CLOSE_SECONDS = 0.64;
export const HATCH_OPEN_ANGLE = THREE.MathUtils.degToRad(-44);

export interface RearHatchPose {
  angle: number;
  lift: number;
  forward: number;
}

export function createRearHatchPose(): RearHatchPose {
  return { angle: 0, lift: 0, forward: 0 };
}

export function sampleRearHatch(stroke: number, pose: RearHatchPose): void {
  const { smoothstep } = THREE.MathUtils;
  // Release the seated edge up and forward, then retract before it rotates past the glass.
  const release = smoothstep(stroke, 0, 0.14);
  const rotation = smoothstep(stroke, 0.31, 1);
  pose.angle = HATCH_OPEN_ANGLE * rotation;
  pose.lift = 0.0086 * release + 0.0129 * smoothstep(stroke, 0.12, 0.245)
    - 0.0055 * smoothstep(rotation, 3.8 / 44, 9 / 44);
  pose.forward = 0.0095 * release ** 1.6 * (1 - smoothstep(stroke, 0.21, 0.33))
    - 0.0033 * smoothstep(stroke, 0.245, 0.35) * (1 - smoothstep(stroke, 0.38, 0.48));
}

interface HardtopPose {
  lift: number;
  setback: number;
  tilt: number;
  hatchStroke: number;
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
  pose.hatchStroke = THREE.MathUtils.clamp(Math.min(phase / 0.23, (1 - phase) / 0.19), 0, 1);
  pose.windowExtension = 1 - smoothstep(phase, 0, 0.22);
}

export function createHardtopPose(): HardtopPose {
  return { lift: 0, setback: 0, tilt: 0, hatchStroke: 0, windowExtension: 1 };
}
