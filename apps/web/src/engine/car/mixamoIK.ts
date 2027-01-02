import * as T from "three";
import { clamp } from "@gravelday/shared";
import { findMixamoBone } from "../freeRoam/CharacterActor";

export type FingerPreset = "grip_tight" | "hold_soft" | "relaxed";

export type FingerBones = {
  index: T.Object3D[];
  middle: T.Object3D[];
  ring: T.Object3D[];
  pinky: T.Object3D[];
  thumb: T.Object3D[];
};

export type FullMixamoBones = {
  hips?: T.Object3D;
  spine?: T.Object3D;
  spine1?: T.Object3D;
  spine2?: T.Object3D;
  neck?: T.Object3D;
  head?: T.Object3D;
  leftShoulder?: T.Object3D;
  rightShoulder?: T.Object3D;
  leftArm?: T.Object3D;
  leftFore?: T.Object3D;
  leftHand?: T.Object3D;
  rightArm?: T.Object3D;
  rightFore?: T.Object3D;
  rightHand?: T.Object3D;
  leftUpLeg?: T.Object3D;
  leftLeg?: T.Object3D;
  leftFoot?: T.Object3D;
  leftToe?: T.Object3D;
  rightUpLeg?: T.Object3D;
  rightLeg?: T.Object3D;
  rightFoot?: T.Object3D;
  rightToe?: T.Object3D;
  leftFingers: FingerBones;
  rightFingers: FingerBones;
  allRestPose: Map<T.Object3D, T.Quaternion>;
  rawAnkleHeight: number;
};

// Module-level pre-allocated scratch objects — ZERO GC allocations per frame.
const _s = new T.Vector3();
const _m = new T.Vector3();
const _e = new T.Vector3();
const _toT = new T.Vector3();
const _curSE = new T.Vector3();
const _wantSE = new T.Vector3();
const _curPole = new T.Vector3();
const _wantPole = new T.Vector3();
const _cross = new T.Vector3();
const _vA = new T.Vector3();
const _vB = new T.Vector3();
const _vC = new T.Vector3();
const _vD = new T.Vector3();
const _axisX = new T.Vector3(1, 0, 0);
const _axisZ = new T.Vector3(0, 0, 1);
const _qDelta = new T.Quaternion();
const _qParent = new T.Quaternion();
const _qParentInv = new T.Quaternion();
const _qWorld = new T.Quaternion();
const _qRef = new T.Quaternion();
const _qOrigA = new T.Quaternion();
const _qOrigB = new T.Quaternion();

function collectFingers(
  scene: T.Object3D,
  side: "Left" | "Right",
): FingerBones {
  const grab = (finger: string) => {
    const out: T.Object3D[] = [];
    for (const seg of ["1", "2", "3"]) {
      const b = findMixamoBone(scene, `${side}Hand${finger}${seg}`);
      if (b) out.push(b);
    }
    return out;
  };
  return {
    index: grab("Index"),
    middle: grab("Middle"),
    ring: grab("Ring"),
    pinky: grab("Pinky"),
    thumb: grab("Thumb"),
  };
}

const basis = new WeakMap<T.Object3D, T.Quaternion>();
const curls = new WeakMap<T.Object3D, T.Vector3>();
const frame = new T.Matrix4(),
  lateral = new T.Vector3(),
  normal = new T.Vector3();
function orientation(f: T.Vector3, up: T.Vector3, out: T.Quaternion) {
  lateral.crossVectors(f, up).normalize();
  normal.crossVectors(lateral, f).normalize();
  return out.setFromRotationMatrix(frame.makeBasis(lateral, f, normal));
}
function calibrate(
  scene: T.Object3D,
  foot: T.Object3D | undefined,
  toe: T.Object3D | undefined,
  hand: T.Object3D | undefined,
  f: FingerBones,
  side: number,
) {
  const pos = (o: T.Object3D) => o.getWorldPosition(new T.Vector3());
  const up = new T.Vector3(0, 1, 0).applyQuaternion(
    scene.getWorldQuaternion(new T.Quaternion()),
  );
  function cache(b: T.Object3D, dir: T.Vector3, n: T.Vector3) {
    const inv = b.getWorldQuaternion(new T.Quaternion()).invert();
    basis.set(
      b,
      orientation(
        dir.normalize().applyQuaternion(inv),
        n.clone().applyQuaternion(inv),
        new T.Quaternion(),
      ).invert(),
    );
  }
  if (foot && toe) cache(foot, pos(toe).sub(pos(foot)).projectOnPlane(up), up);
  if (!hand || !f.index[0] || !f.middle[0] || !f.pinky[0]) return;
  const forward = pos(f.middle[0]).sub(pos(hand)).normalize();
  const palm = pos(f.pinky[0])
    .sub(pos(f.index[0]))
    .cross(forward)
    .normalize()
    .multiplyScalar(side);
  cache(hand, forward, palm);
  for (const chain of [f.index, f.middle, f.ring, f.pinky, f.thumb]) {
    for (const joint of chain) {
      const dir = joint.children.length
        ? pos(joint.children[0]).sub(pos(joint))
        : new T.Vector3(0, 1, 0).applyQuaternion(
            joint.getWorldQuaternion(new T.Quaternion()),
          );
      const toward =
        chain === f.thumb
          ? pos(f.middle[0])
              .sub(pos(joint))
              .normalize()
              .addScaledVector(palm, 0.65)
          : palm;
      curls.set(
        joint,
        dir
          .cross(toward)
          .normalize()
          .applyQuaternion(
            joint.getWorldQuaternion(new T.Quaternion()).invert(),
          ),
      );
    }
  }
}

export function collectMixamoBones(
  scene: T.Object3D,
  fallbackAnkleHeight = 0.11,
): FullMixamoBones {
  const byName = (n: string) => findMixamoBone(scene, n);
  const leftFingers = collectFingers(scene, "Left");
  const rightFingers = collectFingers(scene, "Right");

  const bones: FullMixamoBones = {
    hips: byName("Hips"),
    spine: byName("Spine"),
    spine1: byName("Spine1"),
    spine2: byName("Spine2"),
    neck: byName("Neck"),
    head: byName("Head"),
    leftShoulder: byName("LeftShoulder"),
    rightShoulder: byName("RightShoulder"),
    leftArm: byName("LeftArm"),
    leftFore: byName("LeftForeArm"),
    leftHand: byName("LeftHand"),
    rightArm: byName("RightArm"),
    rightFore: byName("RightForeArm"),
    rightHand: byName("RightHand"),
    leftUpLeg: byName("LeftUpLeg"),
    leftLeg: byName("LeftLeg"),
    leftFoot: byName("LeftFoot"),
    leftToe: byName("LeftToeBase"),
    rightUpLeg: byName("RightUpLeg"),
    rightLeg: byName("RightLeg"),
    rightFoot: byName("RightFoot"),
    rightToe: byName("RightToeBase"),
    leftFingers,
    rightFingers,
    allRestPose: new Map(),
    rawAnkleHeight: fallbackAnkleHeight,
  };

  // Capture clean rest quaternions for every driven bone (including all 30 fingers)
  const tracked: (T.Object3D | undefined)[] = [
    bones.hips,
    bones.spine,
    bones.spine1,
    bones.spine2,
    bones.neck,
    bones.head,
    bones.leftShoulder,
    bones.rightShoulder,
    bones.leftArm,
    bones.leftFore,
    bones.leftHand,
    bones.rightArm,
    bones.rightFore,
    bones.rightHand,
    bones.leftUpLeg,
    bones.leftLeg,
    bones.leftFoot,
    bones.leftToe,
    bones.rightUpLeg,
    bones.rightLeg,
    bones.rightFoot,
    bones.rightToe,
    ...leftFingers.index,
    ...leftFingers.middle,
    ...leftFingers.ring,
    ...leftFingers.pinky,
    ...leftFingers.thumb,
    ...rightFingers.index,
    ...rightFingers.middle,
    ...rightFingers.ring,
    ...rightFingers.pinky,
    ...rightFingers.thumb,
  ];
  for (const b of tracked) {
    if (b) bones.allRestPose.set(b, b.quaternion.clone());
  }

  // Measure actual raw ankle height above feet if possible
  if (bones.leftFoot) {
    scene.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(scene);
    if (Number.isFinite(box.min.y)) {
      _vA.setFromMatrixPosition(bones.leftFoot.matrixWorld);
      const h = _vA.y - box.min.y;
      if (h > 0.04 && h < 0.2) bones.rawAnkleHeight = h;
    }
  }
  scene.updateWorldMatrix(true, true);
  calibrate(
    scene,
    bones.leftFoot,
    bones.leftToe,
    bones.leftHand,
    leftFingers,
    1,
  );
  calibrate(
    scene,
    bones.rightFoot,
    bones.rightToe,
    bones.rightHand,
    rightFingers,
    -1,
  );
  return bones;
}

export function resetMixamoRestPose(bones: FullMixamoBones) {
  for (const [b, q] of bones.allRestPose) b.quaternion.copy(q);
}

// Rotate a bone in a reference Object3D's coordinate space (zero allocations).
export function rotateBoneInRef(
  bone: T.Object3D | undefined,
  axisInRef: T.Vector3,
  rad: number,
  refSpace: T.Object3D,
) {
  if (!bone?.parent || Math.abs(rad) < 1e-6) return;
  bone.updateWorldMatrix(true, false);
  refSpace.getWorldQuaternion(_qRef);
  _vA.copy(axisInRef).applyQuaternion(_qRef).normalize();
  bone.parent.getWorldQuaternion(_qParent);
  bone.getWorldQuaternion(_qWorld);
  _qDelta.setFromAxisAngle(_vA, rad);
  _qWorld.premultiply(_qDelta);
  bone.quaternion.copy(_qParentInv.copy(_qParent).invert().multiply(_qWorld));
  bone.updateMatrixWorld(true);
}

// Analytical 2-bone IK solver with 0.985 max-reach soft clamp & pole-vector roll.
// Uses pure 1-axis anatomical hinge on Mixamo elbows (local Z) and knees (local X).
const reach = new WeakMap<
  T.Object3D,
  { reached: boolean; reachRatio: number }
>();
export function solveTwoBoneLimbIK(
  upper: T.Object3D | undefined,
  mid: T.Object3D | undefined,
  end: T.Object3D | undefined,
  hingeAxis: "arm_left" | "arm_right" | "leg",
  targetWorld: T.Vector3,
  poleDirWorld: T.Vector3,
  blend = 1,
  maxBend = 2.25,
) {
  if (!upper || !mid || !end || !upper.parent || blend <= 0.001) return;
  upper.updateWorldMatrix(true, true);
  _qOrigA.copy(upper.quaternion);
  _qOrigB.copy(mid.quaternion);

  _s.setFromMatrixPosition(upper.matrixWorld);
  _m.setFromMatrixPosition(mid.matrixWorld);
  _e.setFromMatrixPosition(end.matrixWorld);

  const l1 = _s.distanceTo(_m);
  const l2 = _m.distanceTo(_e);
  if (l1 < 0.02 || l2 < 0.02) return;

  _toT.subVectors(targetWorld, _s);
  const rawD = _toT.length();
  if (rawD < 1e-5) return;

  let result = reach.get(end);
  if (!result) {
    result = { reached: false, reachRatio: 0 };
    reach.set(end, result);
  }
  result.reachRatio = rawD / (l1 + l2);
  // Soft clamp at 0.985 * (l1 + l2) to prevent straight-limb popping / NaNs
  const d = clamp(rawD, Math.abs(l1 - l2) + 0.03, (l1 + l2) * 0.985);
  const cosMid = clamp((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2), -1, 1);
  const bendAngle = clamp(Math.PI - Math.acos(cosMid), 0.14, maxBend);

  // 1. Pure 1-axis anatomical hinge on mid joint (elbow around local Z, knee around local -X)
  if (hingeAxis === "leg") {
    mid.quaternion.setFromAxisAngle(_axisX, -bendAngle);
  } else {
    mid.quaternion.setFromAxisAngle(
      _axisZ,
      hingeAxis === "arm_right" ? -bendAngle : bendAngle,
    );
  }
  upper.updateMatrixWorld(true);

  // 2. Swing upper bone so start->end chord aims directly at targetWorld
  _e.setFromMatrixPosition(end.matrixWorld);
  _curSE.subVectors(_e, _s);
  if (_curSE.lengthSq() < 1e-8) return;
  _curSE.normalize();
  _wantSE.copy(_toT).divideScalar(rawD);

  _qDelta.setFromUnitVectors(_curSE, _wantSE);
  upper.parent.getWorldQuaternion(_qParent);
  _qParentInv.copy(_qParent).invert();
  upper.getWorldQuaternion(_qWorld);
  _qWorld.premultiply(_qDelta);
  upper.quaternion.copy(_qParentInv).multiply(_qWorld);
  upper.updateMatrixWorld(true);

  // 3. Roll upper bone around wantSE so bent elbow/knee points cleanly along poleDirWorld
  _m.setFromMatrixPosition(mid.matrixWorld);
  _curPole.subVectors(_m, _s);
  _curPole.addScaledVector(_wantSE, -_curPole.dot(_wantSE));
  _wantPole
    .copy(poleDirWorld)
    .addScaledVector(_wantSE, -poleDirWorld.dot(_wantSE));
  if (_curPole.lengthSq() > 1e-6 && _wantPole.lengthSq() > 1e-6) {
    _curPole.normalize();
    _wantPole.normalize();
    const dot = clamp(_curPole.dot(_wantPole), -1, 1);
    _cross.crossVectors(_curPole, _wantPole);
    const rollAngle = Math.atan2(_cross.dot(_wantSE), dot);
    _qDelta.setFromAxisAngle(_wantSE, rollAngle);
    upper.getWorldQuaternion(_qWorld);
    _qWorld.premultiply(_qDelta);
    upper.quaternion.copy(_qParentInv).multiply(_qWorld);
  }

  if (blend < 0.999) {
    upper.quaternion.slerpQuaternions(_qOrigA, upper.quaternion, blend);
    mid.quaternion.slerpQuaternions(_qOrigB, mid.quaternion, blend);
  }
  upper.updateMatrixWorld(true);
  result.reached =
    _e.setFromMatrixPosition(end.matrixWorld).distanceToSquared(targetWorld) <
    0.000025;
  return result;
}

// Desired world frame * inverse local rest frame preserves the anatomical
// ankle-to-toe slope and the mirrored palm normals of the two hands.
function align(b: T.Object3D | undefined, f: T.Vector3, n: T.Vector3) {
  if (!b?.parent) return;
  const inverse = basis.get(b);
  if (
    !inverse ||
    f.lengthSq() < 1e-8 ||
    _cross.crossVectors(f, n).lengthSq() < 1e-8
  )
    return;
  orientation(_vD.copy(f).normalize(), n, _qWorld).multiply(inverse);
  b.parent.getWorldQuaternion(_qParent);
  b.quaternion.copy(_qParent.invert()).multiply(_qWorld).normalize();
  b.updateMatrixWorld(true);
}
export function alignFootToSurface(
  foot: T.Object3D | undefined,
  toe: T.Object3D | undefined,
  f: T.Vector3,
  up: T.Vector3,
) {
  if (toe) align(foot, f, up);
}
export function alignWristToTarget(
  hand: T.Object3D | undefined,
  ref: T.Object3D | undefined,
  f: T.Vector3,
  palm: T.Vector3,
) {
  if (ref) align(hand, f, palm);
}
export const alignWristToGrip = alignWristToTarget;

const fingerKeys = ["index", "middle", "ring", "pinky"] as const;
const FINGER_CURLS: Record<
  FingerPreset,
  {
    segs: readonly [number, number, number];
    thumb: readonly [number, number, number];
  }
> = {
  grip_tight: {
    segs: [1.045, 1.305, 0.96],
    thumb: [0.42, 0.55, 0.45],
  },
  hold_soft: {
    segs: [0.49, 0.66, 0.42],
    thumb: [0.2, 0.25, 0.18],
  },
  relaxed: {
    segs: [0.314, 0.42, 0.28],
    thumb: [0.12, 0.16, 0.1],
  },
};

export function applyFingerCurlPreset(
  fingers: FingerBones,
  side: "left" | "right",
  preset: FingerPreset,
  restPose: Map<T.Object3D, T.Quaternion>,
) {
  const cfg = FINGER_CURLS[preset];
  const groups = fingerKeys;
  for (let g = 0; g < groups.length; g++) {
    const chain = fingers[groups[g]];
    // Slight natural cascade: pinky curls slightly deeper than index
    const cascade = 1 + g * 0.05;
    for (let i = 0; i < chain.length; i++) {
      const b = chain[i];
      const base = restPose.get(b);
      if (base) b.quaternion.copy(base);
      const rad = (cfg.segs[i] ?? 0.3) * cascade;
      _qDelta.setFromAxisAngle(curls.get(b) ?? _axisX, rad);
      b.quaternion.multiply(_qDelta);
    }
  }

  for (let i = 0; i < fingers.thumb.length; i++) {
    const b = fingers.thumb[i];
    const base = restPose.get(b);
    if (base) b.quaternion.copy(base);
    _qDelta.setFromAxisAngle(curls.get(b) ?? _axisZ, cfg.thumb[i] ?? 0.2);
    b.quaternion.multiply(_qDelta);
  }
}
