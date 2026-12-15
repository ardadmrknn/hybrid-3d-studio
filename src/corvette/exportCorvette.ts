import * as THREE from 'three';
import { createHardtopPose, HATCH_OPEN_ANGLE, ROOF_TRAVEL_SECONDS, sampleHardtop } from './hardtop.ts';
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

  function panelClip(label: string, name: string, degrees: number, axis: 'x' | 'y') {
    const open = THREE.MathUtils.degToRad(degrees);
    const times = Array.from({ length: 60 }, (_, frame) => frame / 30);
    const samples = times.map((t) => open *
      THREE.MathUtils.smoothstep(t, 0, 0.62) * (1 - THREE.MathUtils.smoothstep(t, 1.32, 1.96)));
    const tracks = rotationTrack(name, times, samples, axis);
    if (tracks.length) clips.push(new THREE.AnimationClip(label, -1, tracks));
  }

  panelClip('Left Door', doorL, -58, 'y');
  panelClip('Right Door', doorR, 58, 'y');
  panelClip('Frunk', hood, -42, 'x');
  panelClip('Rear Deck', hatch, THREE.MathUtils.radToDeg(HATCH_OPEN_ANGLE), 'x');

  const hardtopTimes = Array.from({ length: 61 }, (_, frame) => frame / 30);
  const hardtopPose = createHardtopPose();
  const hardtopSamples = hardtopTimes.map((time) => {
    const phase = THREE.MathUtils.clamp(time / ROOF_TRAVEL_SECONDS, 0, 1);
    sampleHardtop(phase, hardtopPose);
    return { ...hardtopPose };
  });
  const hardtopTracks: THREE.KeyframeTrack[] = rotationTrack(
    hatch, hardtopTimes, hardtopSamples.map((sample) => sample.hatchAngle), 'x',
  );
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
    const reopen = hardtopTracks.map((track) => {
      const reversed = track.clone();
      const stride = track.getValueSize();
      for (let frame = 0; frame < track.times.length; frame += 1) {
        const from = (track.times.length - 1 - frame) * stride;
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
