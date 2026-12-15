import * as THREE from 'three';
import {
  createHardtopPose,
  createRearHatchPose,
  REAR_HATCH_CLOSE_SECONDS,
  REAR_HATCH_OPEN_SECONDS,
  ROOF_TRAVEL_SECONDS,
  sampleHardtop,
  sampleRearHatch,
  type RearHatchPose,
} from './hardtop.ts';
import { frontWheelYaw } from './steering.ts';

const doorL = 'corvette-door-l';
const doorR = 'corvette-door-r';
const hood = 'corvette-hood';
const hatch = 'corvette-rear-hatch';
const roof = 'corvette-roof';
const steerL = 'corvette-steer-fl';
const steerR = 'corvette-steer-fr';
const glassNames = ['corvette-door-glass-l', 'corvette-door-glass-r'];

export const corvetteExportNodes = [
  doorL, doorR, hood, hatch, roof, steerL, steerR, ...glassNames,
  'corvette-steer-fl-spin', 'corvette-steer-fr-spin', 'corvette-wheel-rl-spin', 'corvette-wheel-rr-spin',
];

export interface CorvetteRestTransform {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  scale: THREE.Vector3;
}

const motionKeyTolerance = 0.00002;
const minimumMotionKeyInterval = 1 / 1920;
const motionProbeFractions = [0.25, 0.5, 0.75];

function refineMotionTimes(baseTimes: number[], sample: (time: number) => number[]): number[] {
  const times = [baseTimes[0]];
  function refine(start: number, end: number, first: number[], last: number[]) {
    const interval = end - start;
    // Testing both sides of the midpoint catches curvature across a smoothstep inflection.
    const needsKeys = interval > minimumMotionKeyInterval && motionProbeFractions.some((fraction) =>
      sample(start + interval * fraction).some((value, index) =>
        Math.abs(value - THREE.MathUtils.lerp(first[index], last[index], fraction)) > motionKeyTolerance,
      ),
    );
    if (needsKeys) {
      const middle = start + interval / 2;
      const middleSample = sample(middle);
      refine(start, middle, first, middleSample);
      refine(middle, end, middleSample, last);
    } else {
      times.push(end);
    }
  }

  let previous = sample(baseTimes[0]);
  for (let index = 1; index < baseTimes.length; index += 1) {
    const next = sample(baseTimes[index]);
    refine(baseTimes[index - 1], baseTimes[index], previous, next);
    previous = next;
  }
  return times;
}

export function createCorvetteExport(
  chassis: THREE.Object3D,
  restTransforms: ReadonlyMap<string, CorvetteRestTransform>,
) {
  const target = chassis.clone(true);
  target.position.set(0, 0, 0);
  target.quaternion.identity();
  target.scale.setScalar(1);
  const markers: THREE.Object3D[] = [];
  target.traverse((node) => {
    if (node.name.startsWith('pivot-marker-')) markers.push(node);
    const rest = restTransforms.get(node.name);
    if (!rest) return;
    node.position.copy(rest.position);
    node.quaternion.copy(rest.quaternion);
    node.scale.copy(rest.scale);
    node.visible = true;
  });
  for (const marker of markers) marker.removeFromParent();

  const clips: THREE.AnimationClip[] = [];
  const angles = new THREE.Euler();
  const rotation = new THREE.Quaternion();
  function rotationTrack(name: string, times: number[], samples: number[], axis: 'x' | 'y') {
    const rest = restTransforms.get(name);
    if (!rest) return [];
    angles.setFromQuaternion(rest.quaternion);
    const originalAngle = angles[axis];
    const quaternions = samples.flatMap((angle) => {
      angles[axis] = originalAngle + angle;
      return rotation.setFromEuler(angles).toArray();
    });
    return [new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, times, quaternions)];
  }

  function rearHatchTracks(times: number[], samples: RearHatchPose[]): THREE.KeyframeTrack[] {
    const rest = restTransforms.get(hatch);
    if (!rest) return [];
    return [
      ...rotationTrack(hatch, times, samples.map((sample) => sample.angle), 'x'),
      new THREE.VectorKeyframeTrack(`${hatch}.position`, times, samples.flatMap((sample) => [
        rest.position.x, rest.position.y + sample.lift, rest.position.z + sample.forward,
      ])),
    ];
  }

  const panelTimes = Array.from({ length: 60 }, (_, frame) => frame / 30);
  function panelClip(label: string, name: string, degrees: number, axis: 'x' | 'y') {
    const open = THREE.MathUtils.degToRad(degrees);
    const samples = panelTimes.map((time) => open * THREE.MathUtils.smoothstep(time, 0, 0.62)
      * (1 - THREE.MathUtils.smoothstep(time, 1.32, 1.96)));
    const tracks = rotationTrack(name, panelTimes, samples, axis);
    if (tracks.length) clips.push(new THREE.AnimationClip(label, -1, tracks));
  }

  panelClip('Left Door', doorL, -58, 'y');
  panelClip('Right Door', doorR, 58, 'y');
  panelClip('Frunk', hood, -42, 'x');

  const hatchPose = createRearHatchPose();
  const rearDeckCloseAt = 1.32;
  function sampleRearDeckAtTime(time: number) {
    const opening = time / REAR_HATCH_OPEN_SECONDS;
    const closing = 1 - (time - rearDeckCloseAt) / REAR_HATCH_CLOSE_SECONDS;
    sampleRearHatch(THREE.MathUtils.clamp(Math.min(opening, closing), 0, 1), hatchPose);
    return hatchPose;
  }
  const rearDeckTimes = refineMotionTimes(panelTimes, (time) => {
    const { angle, lift, forward } = sampleRearDeckAtTime(time);
    return [angle, lift, forward];
  });
  const rearDeckTracks = rearHatchTracks(rearDeckTimes, rearDeckTimes.map((time) => ({ ...sampleRearDeckAtTime(time) })));
  if (rearDeckTracks.length) clips.push(new THREE.AnimationClip('Rear Deck', -1, rearDeckTracks));

  const hardtopBaseTimes = Array.from({ length: 61 }, (_, frame) => frame / 30);
  const hardtopPose = createHardtopPose();
  function sampleHardtopAtTime(time: number) {
    const phase = THREE.MathUtils.clamp(time / ROOF_TRAVEL_SECONDS, 0, 1);
    sampleHardtop(phase, hardtopPose);
    sampleRearHatch(hardtopPose.hatchStroke, hatchPose);
  }
  const hardtopTimes = refineMotionTimes(hardtopBaseTimes, (time) => {
    sampleHardtopAtTime(time);
    // Compare angles in radians and window extension as a fraction of full travel.
    return [hatchPose.angle, hatchPose.lift, hatchPose.forward, hardtopPose.lift, hardtopPose.setback,
      hardtopPose.tilt, hardtopPose.windowExtension];
  });
  const hardtopSamples = hardtopTimes.map((time) => {
    sampleHardtopAtTime(time);
    return { ...hardtopPose, hatch: { ...hatchPose } };
  });
  const hardtopTracks = rearHatchTracks(hardtopTimes, hardtopSamples.map((sample) => sample.hatch));
  const roofRest = restTransforms.get(roof);
  if (roofRest) {
    hardtopTracks.push(
      ...rotationTrack(roof, hardtopTimes, hardtopSamples.map((sample) => sample.tilt), 'x'),
      new THREE.VectorKeyframeTrack(`${roof}.position`, hardtopTimes, hardtopSamples.flatMap((sample) => [
        roofRest.position.x, roofRest.position.y + sample.lift, roofRest.position.z + sample.setback,
      ])),
    );
  }
  for (const name of glassNames) {
    const rest = restTransforms.get(name);
    const mesh = target.getObjectByName(name);
    if (!rest || !(mesh instanceof THREE.Mesh)) continue;
    const sillY = mesh.geometry.boundingBox?.min.y ?? 0;
    hardtopTracks.push(
      new THREE.VectorKeyframeTrack(`${name}.position`, hardtopTimes, hardtopSamples.flatMap((sample) => [
        rest.position.x, rest.position.y + sillY * rest.scale.y * (1 - sample.windowExtension), rest.position.z,
      ])),
      new THREE.VectorKeyframeTrack(`${name}.scale`, hardtopTimes, hardtopSamples.flatMap((sample) => [
        rest.scale.x, rest.scale.y * Math.max(sample.windowExtension, 0.001), rest.scale.z,
      ])),
    );
  }
  if (hardtopTracks.length) {
    const lastFrame = hardtopTimes.length - 1;
    const hardtopDuration = hardtopTimes[lastFrame];
    const reopen = hardtopTracks.map((track) => {
      const reversed = track.clone();
      const stride = track.getValueSize();
      for (let frame = 0; frame < track.times.length; frame += 1) {
        const source = lastFrame - frame;
        const from = source * stride;
        reversed.times[frame] = hardtopDuration - hardtopTimes[source];
        reversed.values.set(track.values.subarray(from, from + stride), frame * stride);
      }
      return reversed;
    });
    clips.push(new THREE.AnimationClip('Hardtop Stow', -1, hardtopTracks));
    clips.push(new THREE.AnimationClip('Hardtop Deploy', -1, reopen));
  }

  const framesPerSteeringLeg = 18;
  const steeringKeys = [0, 1, 0, -1, 0];
  const totalSteeringFrames = (steeringKeys.length - 1) * framesPerSteeringLeg;
  const steeringTimes = Array.from({ length: totalSteeringFrames + 1 }, (_, frame) => frame / 30);
  const maxSteerAngle = THREE.MathUtils.degToRad(24);
  const steeringSamples = steeringTimes.map((_, frame) => {
    const leg = Math.min(Math.floor(frame / framesPerSteeringLeg), steeringKeys.length - 2);
    const phase = frame / framesPerSteeringLeg - leg;
    return maxSteerAngle * THREE.MathUtils.lerp(steeringKeys[leg], steeringKeys[leg + 1], phase);
  });
  const steering = [
    ...rotationTrack(steerL, steeringTimes, steeringSamples.map((sample) => frontWheelYaw(sample, 1)), 'y'),
    ...rotationTrack(steerR, steeringTimes, steeringSamples.map((sample) => frontWheelYaw(sample, -1)), 'y'),
  ];
  if (steering.length) clips.push(new THREE.AnimationClip('Steering', -1, steering));
  return { target, animations: clips };
}
