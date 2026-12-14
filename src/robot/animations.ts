import * as THREE from 'three';
import type { ScoutRobotRuntime } from './buildScoutRobot.ts';

export type AnimationClipId = 'a-pose' | 'side-neutral' | 'idle' | 'walk' | 'wave' | 'hover';

function quatTrack(
  nodeName: string,
  times: number[],
  eulersDeg: [number, number, number][],
): THREE.QuaternionKeyframeTrack {
  const values: number[] = [];
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  for (const [dx, dy, dz] of eulersDeg) {
    e.set(
      THREE.MathUtils.degToRad(dx),
      THREE.MathUtils.degToRad(dy),
      THREE.MathUtils.degToRad(dz),
      'XYZ',
    );
    q.setFromEuler(e);
    values.push(q.x, q.y, q.z, q.w);
  }
  return new THREE.QuaternionKeyframeTrack(`${nodeName}.quaternion`, times, values);
}

function rootHeightTrack(times: number[], heights: number[]): THREE.VectorKeyframeTrack {
  return new THREE.VectorKeyframeTrack('.position', times, heights.flatMap((height) => [0, height, 0]));
}

export interface RobotAnimator {
  mixer: THREE.AnimationMixer;
  clips: Record<AnimationClipId, THREE.AnimationClip>;
  actions: Record<AnimationClipId, THREE.AnimationAction>;
  activeId: AnimationClipId;
  playClip: (id: AnimationClipId, fadeSec?: number) => void;
  stopAll: () => void;
  update: (deltaSec: number) => void;
  dispose: () => void;
}

export function createScoutRobotAnimator(
  root: THREE.Group,
  runtime: ScoutRobotRuntime,
): RobotAnimator {
  const mixer = new THREE.AnimationMixer(root);

  const aPoseClip = new THREE.AnimationClip('a-pose', 1, [
    quatTrack('shoulder-l', [0, 1], [[0, 0, 25.0], [0, 0, 25.0]]),
    quatTrack('shoulder-r', [0, 1], [[0, 0, -25.0], [0, 0, -25.0]]),
    quatTrack('elbow-l', [0, 1], [[-14, 0, 0], [-14, 0, 0]]),
    quatTrack('elbow-r', [0, 1], [[-14, 0, 0], [-14, 0, 0]]),
    quatTrack('thigh-l', [0, 1], [[0, 0, 4.2], [0, 0, 4.2]]),
    quatTrack('thigh-r', [0, 1], [[0, 0, -4.2], [0, 0, -4.2]]),
    quatTrack('ankle-l', [0, 1], [[0, 0, -4.2], [0, 0, -4.2]]),
    quatTrack('ankle-r', [0, 1], [[0, 0, 4.2], [0, 0, 4.2]]),
    quatTrack('helmet', [0, 1], [[0, 0, 0], [0, 0, 0]]),
    quatTrack('torso-chest', [0, 1], [[0, 0, 0], [0, 0, 0]]),
    rootHeightTrack([0, 1], [0, 0]),
  ]);

  const sideNeutralClip = new THREE.AnimationClip('side-neutral', 1, [
    quatTrack('shoulder-l', [0, 1], [[0, 0, 3.5], [0, 0, 3.5]]),
    quatTrack('shoulder-r', [0, 1], [[0, 0, -3.5], [0, 0, -3.5]]),
    quatTrack('elbow-l', [0, 1], [[-5, 0, 0], [-5, 0, 0]]),
    quatTrack('elbow-r', [0, 1], [[-5, 0, 0], [-5, 0, 0]]),
    quatTrack('thigh-l', [0, 1], [[0, 0, 4.2], [0, 0, 4.2]]),
    quatTrack('thigh-r', [0, 1], [[0, 0, -4.2], [0, 0, -4.2]]),
    quatTrack('ankle-l', [0, 1], [[0, 0, -4.2], [0, 0, -4.2]]),
    quatTrack('ankle-r', [0, 1], [[0, 0, 4.2], [0, 0, 4.2]]),
    quatTrack('helmet', [0, 1], [[0, 0, 0], [0, 0, 0]]),
    quatTrack('torso-chest', [0, 1], [[0, 0, 0], [0, 0, 0]]),
    rootHeightTrack([0, 1], [0, 0]),
  ]);

  const idleClip = new THREE.AnimationClip('idle', 4, [
    quatTrack('torso-chest', [0, 2, 4], [[0, 0, 0], [2.5, 0, 0], [0, 0, 0]]),
    quatTrack('abdomen', [0, 2, 4], [[0, 0, 0], [-1.5, 0, 0], [0, 0, 0]]),
    quatTrack('helmet', [0, 1, 2, 3, 4], [[0, 0, 0], [-2, 12, 2], [0, 0, 0], [-2, -12, -2], [0, 0, 0]]),
    quatTrack('shoulder-l', [0, 2, 4], [[0, 0, 18], [2, 0, 21], [0, 0, 18]]),
    quatTrack('shoulder-r', [0, 2, 4], [[0, 0, -18], [2, 0, -21], [0, 0, -18]]),
    quatTrack('elbow-l', [0, 2, 4], [[-12, 0, 0], [-16, 0, 0], [-12, 0, 0]]),
    quatTrack('elbow-r', [0, 2, 4], [[-12, 0, 0], [-16, 0, 0], [-12, 0, 0]]),
    rootHeightTrack([0, 2, 4], [0, 0.008, 0]),
  ]);

  const walkClip = new THREE.AnimationClip('walk', 1.2, [
    rootHeightTrack([0, 0.3, 0.6, 0.9, 1.2], [0, 0.018, 0, 0.018, 0]),
    quatTrack('pelvis', [0, 0.3, 0.6, 0.9, 1.2], [[3, -5, 1.5], [3, 0, 0], [3, 5, -1.5], [3, 0, 0], [3, -5, 1.5]]),
    quatTrack('torso-chest', [0, 0.3, 0.6, 0.9, 1.2], [[4, 6, -1], [4, 0, 0], [4, -6, 1], [4, 0, 0], [4, 6, -1]]),
    quatTrack('helmet', [0, 0.6, 1.2], [[-3, -3, 0], [-3, 3, 0], [-3, -3, 0]]),
    quatTrack('thigh-l', [0, 0.3, 0.6, 0.9, 1.2], [[-28, 0, 3], [0, 0, 3], [24, 0, 3], [-12, 0, 3], [-28, 0, 3]]),
    quatTrack('knee-l', [0, 0.3, 0.6, 0.9, 1.2], [[8, 0, 0], [16, 0, 0], [10, 0, 0], [52, 0, 0], [8, 0, 0]]),
    quatTrack('ankle-l', [0, 0.3, 0.6, 0.9, 1.2], [[12, 0, -3], [-6, 0, -3], [-18, 0, -3], [5, 0, -3], [12, 0, -3]]),
    quatTrack('thigh-r', [0, 0.3, 0.6, 0.9, 1.2], [[24, 0, -3], [-12, 0, -3], [-28, 0, -3], [0, 0, -3], [24, 0, -3]]),
    quatTrack('knee-r', [0, 0.3, 0.6, 0.9, 1.2], [[10, 0, 0], [52, 0, 0], [8, 0, 0], [16, 0, 0], [10, 0, 0]]),
    quatTrack('ankle-r', [0, 0.3, 0.6, 0.9, 1.2], [[-18, 0, 3], [5, 0, 3], [12, 0, 3], [-6, 0, 3], [-18, 0, 3]]),
    quatTrack('shoulder-l', [0, 0.3, 0.6, 0.9, 1.2], [[24, 0, 8], [0, 0, 8], [-26, 0, 8], [0, 0, 8], [24, 0, 8]]),
    quatTrack('elbow-l', [0, 0.6, 1.2], [[-18, 0, 0], [-36, 0, 0], [-18, 0, 0]]),
    quatTrack('shoulder-r', [0, 0.3, 0.6, 0.9, 1.2], [[-26, 0, -8], [0, 0, -8], [24, 0, -8], [0, 0, -8], [-26, 0, -8]]),
    quatTrack('elbow-r', [0, 0.6, 1.2], [[-36, 0, 0], [-18, 0, 0], [-36, 0, 0]]),
  ]);

  const waveClip = new THREE.AnimationClip('wave', 2.4, [
    quatTrack('torso-chest', [0, 1.2, 2.4], [[0, -6, 4], [0, -8, 6], [0, -6, 4]]),
    quatTrack('helmet', [0, 0.6, 1.2, 1.8, 2.4], [[-4, -10, -6], [-6, -12, -10], [-4, -10, -6], [-6, -12, -10], [-4, -10, -6]]),
    quatTrack('shoulder-r', [0, 0.5, 1.9, 2.4], [[-15, 0, -125], [-15, 0, -132], [-15, 0, -128], [-15, 0, -125]]),
    quatTrack('elbow-r', [0, 0.4, 0.8, 1.2, 1.6, 2.0, 2.4], [[-85, 0, 0], [-52, 0, 0], [-92, 0, 0], [-52, 0, 0], [-92, 0, 0], [-52, 0, 0], [-85, 0, 0]]),
    quatTrack('hand-r', [0, 0.4, 0.8, 1.2, 1.6, 2.0, 2.4], [[0, 0, -15], [0, 0, 15], [0, 0, -15], [0, 0, 15], [0, 0, -15], [0, 0, 15], [0, 0, -15]]),
    quatTrack('shoulder-l', [0, 1.2, 2.4], [[5, 0, 16], [8, 0, 18], [5, 0, 16]]),
    quatTrack('elbow-l', [0, 2.4], [[-18, 0, 0], [-18, 0, 0]]),
  ]);

  const hoverClip = new THREE.AnimationClip('hover', 2.6, [
    rootHeightTrack([0, 1.3, 2.6], [0.10, 0.16, 0.10]),
    quatTrack('pelvis', [0, 1.3, 2.6], [[8, 0, 0], [12, 0, 0], [8, 0, 0]]),
    quatTrack('torso-chest', [0, 1.3, 2.6], [[10, 0, 0], [6, 0, 0], [10, 0, 0]]),
    quatTrack('helmet', [0, 1.3, 2.6], [[-14, 0, 0], [-10, 0, 0], [-14, 0, 0]]),
    quatTrack('shoulder-l', [0, 1.3, 2.6], [[14, 0, 32], [20, 0, 38], [14, 0, 32]]),
    quatTrack('shoulder-r', [0, 1.3, 2.6], [[14, 0, -32], [20, 0, -38], [14, 0, -32]]),
    quatTrack('elbow-l', [0, 2.6], [[-30, 0, 0], [-30, 0, 0]]),
    quatTrack('elbow-r', [0, 2.6], [[-30, 0, 0], [-30, 0, 0]]),
    quatTrack('thigh-l', [0, 1.3, 2.6], [[-22, 0, 6], [-18, 0, 7], [-22, 0, 6]]),
    quatTrack('knee-l', [0, 1.3, 2.6], [[38, 0, 0], [32, 0, 0], [38, 0, 0]]),
    quatTrack('ankle-l', [0, 1.3, 2.6], [[28, 0, -6], [24, 0, -7], [28, 0, -6]]),
    quatTrack('thigh-r', [0, 1.3, 2.6], [[-10, 0, -6], [-6, 0, -7], [-10, 0, -6]]),
    quatTrack('knee-r', [0, 1.3, 2.6], [[16, 0, 0], [12, 0, 0], [16, 0, 0]]),
    quatTrack('ankle-r', [0, 1.3, 2.6], [[32, 0, 6], [28, 0, 7], [32, 0, 6]]),
  ]);

  const clips: Record<AnimationClipId, THREE.AnimationClip> = {
    'a-pose': aPoseClip,
    'side-neutral': sideNeutralClip,
    idle: idleClip,
    walk: walkClip,
    wave: waveClip,
    hover: hoverClip,
  };

  const actions: Record<AnimationClipId, THREE.AnimationAction> = {
    'a-pose': mixer.clipAction(aPoseClip),
    'side-neutral': mixer.clipAction(sideNeutralClip),
    idle: mixer.clipAction(idleClip),
    walk: mixer.clipAction(walkClip),
    wave: mixer.clipAction(waveClip),
    hover: mixer.clipAction(hoverClip),
  };

  let activeId: AnimationClipId = 'a-pose';
  actions['a-pose'].play();

  const playClip = (id: AnimationClipId, fadeSec = 0.35) => {
    const prev = actions[activeId];
    const next = actions[id];
    if (!next) return;
    if (prev === next && next.isRunning()) return;

    // Reset root height & base pose cleanly before crossfading
    if (id === 'a-pose' || id === 'side-neutral') {
      mixer.stopAllAction();
      runtime.applyPosePreset(id);
      next.reset().setEffectiveWeight(1).play();
    } else {
      next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();
      if (prev && prev !== next) {
        prev.crossFadeTo(next, fadeSec, false);
      }
    }
    activeId = id;
  };

  const stopAll = () => {
    mixer.stopAllAction();
  };

  return {
    mixer,
    clips,
    actions,
    get activeId() {
      return activeId;
    },
    playClip,
    stopAll,
    update: (deltaSec: number) => {
      mixer.update(deltaSec);
    },
    dispose: () => {
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
    },
  };
}
