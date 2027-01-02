import * as T from "three";
import { clamp } from "@gravelday/shared";
import {
  AUTO_COUPLE_CONFIG,
  BIKE_COUPLE_CONFIG,
  UNIVERSAL_CHEMISTRY,
  type CoupleVehicleKind,
  type Vec3,
} from "./couplePoseConfig";
import {
  alignFootToSurface,
  alignWristToTarget,
  applyFingerCurlPreset,
  resetMixamoRestPose,
  rotateBoneInRef,
  solveTwoBoneLimbIK,
  type FullMixamoBones,
} from "./mixamoIK";

export type CoupleCharacterRig = {
  holder: T.Group;
  scene: T.Group;
  bones: FullMixamoBones;
};

export type CoupleMotionInput = {
  vehicleKind: CoupleVehicleKind;
  speedMs: number;
  steerAngle: number;
  accelMs2: number; // + accelerating, - braking
  bodyRollRad: number;
  bodyPitchRad: number;
  dt: number;
  reducedMotion?: boolean;
  // Optional debug override for forcing idle micro-beat preview
  forceIdleSeconds?: number;
};

export type CoupleGizmoSnapshot = {
  driverLeftHand: T.Vector3;
  driverRightHand: T.Vector3;
  driverLeftFoot: T.Vector3;
  driverRightFoot: T.Vector3;
  passengerLeftHand: T.Vector3;
  passengerRightHand: T.Vector3;
  passengerLeftFoot: T.Vector3;
  passengerRightFoot: T.Vector3;
};

// Pre-allocated scratch vectors/quaternions (ZERO GC allocations per frame)
const _axX = new T.Vector3(1, 0, 0);
const _axY = new T.Vector3(0, 1, 0);
const _axZ = new T.Vector3(0, 0, 1);
const _qVeh = new T.Quaternion();
const _vDLH = new T.Vector3();
const _vDRH = new T.Vector3();
const _vDLF = new T.Vector3();
const _vDRF = new T.Vector3();
const _vPLH = new T.Vector3();
const _vPRH = new T.Vector3();
const _vPLF = new T.Vector3();
const _vPRF = new T.Vector3();
const _vPoleL = new T.Vector3();
const _vPoleR = new T.Vector3();
const _vFwd = new T.Vector3();
const _vUp = new T.Vector3();
const _vDown = new T.Vector3();
const _vHipWorld = new T.Vector3();
const _vHipLocal = new T.Vector3();
const _vTmp = new T.Vector3();
const _vTmp2 = new T.Vector3();

function barTarget(
  veh: T.Object3D,
  pt: Vec3,
  cx: number,
  cz: number,
  cos: number,
  sin: number,
  out: T.Vector3,
) {
  const dx = pt[0] - cx,
    dz = pt[2] - cz;
  return vehPointToWorld(
    veh,
    cx + dx * cos + dz * sin,
    pt[1],
    cz - dx * sin + dz * cos,
    out,
  );
}
function vehPointToWorld(
  vehRoot: T.Object3D,
  x: number,
  y: number,
  z: number,
  out: T.Vector3,
): T.Vector3 {
  return out.set(x, y, z).applyMatrix4(vehRoot.matrixWorld);
}

function vehDirToWorld(
  vehRoot: T.Object3D,
  x: number,
  y: number,
  z: number,
  out: T.Vector3,
): T.Vector3 {
  vehRoot.getWorldQuaternion(_qVeh);
  return out.set(x, y, z).applyQuaternion(_qVeh).normalize();
}

// Position character scene inside holder so Hips bone aligns cleanly to seatSurface + buttOffset
function anchorHipsToSeat(
  rig: CoupleCharacterRig,
  seatX: number,
  seatSurfaceY: number,
  seatZ: number,
  buttToHipsY: number,
  scale: number,
) {
  rig.holder.position.set(seatX, seatSurfaceY + buttToHipsY * scale, seatZ);
  rig.holder.rotation.set(0, 0, 0);
  rig.holder.scale.setScalar(1);
  rig.scene.position.set(0, 0, 0);
  rig.scene.rotation.set(0, Math.PI, 0);
  rig.scene.scale.setScalar(scale);
  rig.holder.updateWorldMatrix(true, true);

  if (rig.bones.hips) {
    _vHipWorld.setFromMatrixPosition(rig.bones.hips.matrixWorld);
    _vHipLocal.copy(_vHipWorld);
    rig.holder.worldToLocal(_vHipLocal);
    rig.scene.position.set(-_vHipLocal.x, -_vHipLocal.y, -_vHipLocal.z);
    rig.holder.updateWorldMatrix(true, true);
  }
}

function applySpineAndClavicle(
  bones: FullMixamoBones,
  refSpace: T.Object3D,
  forwardLeanRad: number,
  sideRollRad: number,
  yawRad: number,
  clavicleProtractRad: number,
) {
  // Note: in vehicle-local space (-Z forward, +X right), pitching forward around +X is NEGATIVE rad!
  const pitch = -forwardLeanRad;
  rotateBoneInRef(bones.spine, _axX, pitch * 0.45, refSpace);
  rotateBoneInRef(bones.spine1, _axX, pitch * 0.35, refSpace);
  rotateBoneInRef(bones.spine2, _axX, pitch * 0.2, refSpace);

  if (Math.abs(sideRollRad) > 1e-5) {
    rotateBoneInRef(bones.spine, _axZ, sideRollRad * 0.5, refSpace);
    rotateBoneInRef(bones.spine1, _axZ, sideRollRad * 0.5, refSpace);
  }
  if (Math.abs(yawRad) > 1e-5) {
    rotateBoneInRef(bones.spine, _axY, yawRad * 0.55, refSpace);
    rotateBoneInRef(bones.spine1, _axY, yawRad * 0.45, refSpace);
  }

  // Subtle clavicle protraction brings shoulders naturally forward toward grips / divider
  if (Math.abs(clavicleProtractRad) > 1e-5) {
    rotateBoneInRef(bones.leftShoulder, _axY, -clavicleProtractRad, refSpace);
    rotateBoneInRef(bones.rightShoulder, _axY, clavicleProtractRad, refSpace);
  }
}

function applyHeadGaze(
  bones: FullMixamoBones,
  refSpace: T.Object3D,
  pitchRad: number,
  yawRad: number,
  rollRad: number,
) {
  rotateBoneInRef(bones.neck, _axX, pitchRad * 0.45, refSpace);
  rotateBoneInRef(bones.head, _axX, pitchRad * 0.55, refSpace);
  rotateBoneInRef(bones.neck, _axY, yawRad * 0.42, refSpace);
  rotateBoneInRef(bones.head, _axY, yawRad * 0.58, refSpace);
  rotateBoneInRef(bones.head, _axZ, rollRad, refSpace);
}

export class CouplePoseSystem {
  private idleTimer = 0;
  private stopFootBlend = 0;
  private autoLeanBlend = 1;
  private glanceBlend = 0;
  private laggedRoll = 0;
  private laggedPitch = 0;
  private breathTime = 0;

  readonly gizmos: CoupleGizmoSnapshot = {
    driverLeftHand: new T.Vector3(),
    driverRightHand: new T.Vector3(),
    driverLeftFoot: new T.Vector3(),
    driverRightFoot: new T.Vector3(),
    passengerLeftHand: new T.Vector3(),
    passengerRightHand: new T.Vector3(),
    passengerLeftFoot: new T.Vector3(),
    passengerRightFoot: new T.Vector3(),
  };

  reset() {
    this.idleTimer = 0;
    this.stopFootBlend = 0;
    this.autoLeanBlend = 1;
    this.glanceBlend = 0;
    this.laggedRoll = 0;
    this.laggedPitch = 0;
    this.breathTime = 0;
  }

  get state() {
    return {
      idleTimer: this.idleTimer,
      stopFootBlend: this.stopFootBlend,
      autoLeanBlend: this.autoLeanBlend,
      glanceBlend: this.glanceBlend,
    };
  }

  // Strict 5-step evaluation order (zero 1-frame lag):
  // 1. Update vehicle root world matrix
  // 2. Pose Driver (spine/head/breath + Arm IK + Leg IK + finger curls)
  // 3. driver.holder.updateMatrixWorld(true)
  // 4. Read live Driver Spine1 anchors + vehicle seat/foot anchors
  // 5. Pose Passenger (lagged lean + waist-hug/divider Arm IK + Leg IK + finger curls)
  update(
    vehicleRoot: T.Object3D,
    driver: CoupleCharacterRig | undefined,
    passenger: CoupleCharacterRig | undefined,
    input: CoupleMotionInput,
  ) {
    const dt = clamp(input.dt || 1 / 60, 0.001, 0.05);
    const speed = Math.abs(input.speedMs);
    const reduced = !!input.reducedMotion;
    const chem = UNIVERSAL_CHEMISTRY;

    if (!reduced) this.breathTime += dt;

    // Idle timer & micro-beat glance state (> 2.5s stopped)
    if (input.forceIdleSeconds !== undefined) {
      this.idleTimer = input.forceIdleSeconds;
    } else if (speed < 0.35 && Math.abs(input.accelMs2) < 0.6) {
      this.idleTimer += dt;
    } else {
      this.idleTimer = 0;
    }
    const wantGlance =
      !reduced && this.idleTimer > chem.idleMicroBeatDelaySec ? 1 : 0;
    const glanceRate = wantGlance ? 3.2 : 8.5; // fast ~0.35s return on throttle
    this.glanceBlend +=
      (wantGlance - this.glanceBlend) * (1 - Math.exp(-dt * glanceRate));

    // Bike idle left-foot ground plant blend (speed < 1.0 m/s)
    const wantPlant =
      input.vehicleKind === "bike" &&
      speed < BIKE_COUPLE_CONFIG.idlePlantSpeedMs
        ? 1
        : 0;
    this.stopFootBlend +=
      (wantPlant - this.stopFootBlend) *
      (1 - Math.exp(-dt * (wantPlant ? 7 : 10)));

    // Auto passenger slow-cruise cozy lean-in (< 6 m/s) vs fast-cruise relaxed (>= 6 m/s)
    const wantAutoLean =
      input.vehicleKind === "auto"
        ? 1 -
          T.MathUtils.smoothstep(
            speed,
            4.5,
            AUTO_COUPLE_CONFIG.slowCruiseSpeedMs + 0.5,
          )
        : 0;
    this.autoLeanBlend +=
      (wantAutoLean - this.autoLeanBlend) * (1 - Math.exp(-dt * 3.8));

    // Smooth coupled cornering / braking lag (~100 ms) for passenger
    const lagAlpha = 1 - Math.exp(-dt / chem.passengerCornerLagTauSec);
    const clampedRoll = reduced ? 0 : clamp(input.bodyRollRad, -0.28, 0.28);
    const clampedPitch = reduced ? 0 : clamp(input.bodyPitchRad, -0.15, 0.15);
    this.laggedRoll += (clampedRoll - this.laggedRoll) * lagAlpha;
    this.laggedPitch += (clampedPitch - this.laggedPitch) * lagAlpha;

    // Step 1: Ensure vehicle root transform is up-to-date
    vehicleRoot.updateWorldMatrix(true, false);

    if (input.vehicleKind === "bike") {
      this.updateBike(
        vehicleRoot,
        driver,
        passenger,
        input,
        clampedRoll,
        clampedPitch,
      );
    } else {
      this.updateAuto(
        vehicleRoot,
        driver,
        passenger,
        input,
        clampedRoll,
        clampedPitch,
      );
    }
  }

  private updateBike(
    veh: T.Object3D,
    driver: CoupleCharacterRig | undefined,
    passenger: CoupleCharacterRig | undefined,
    input: CoupleMotionInput,
    roll: number,
    pitch: number,
  ) {
    const cfg = BIKE_COUPLE_CONFIG;
    const chem = UNIVERSAL_CHEMISTRY;
    const reduced = !!input.reducedMotion;
    const accelFactor = reduced ? 0 : clamp(input.accelMs2 / 8, -0.6, 0.8);
    const steer = clamp(input.steerAngle, -0.45, 0.45);
    const breathD = reduced
      ? 0
      : Math.sin(this.breathTime * Math.PI * 2 * chem.driverBreathHz) * 0.018;
    const breathP = reduced
      ? 0
      : Math.sin(this.breathTime * Math.PI * 2 * chem.passengerBreathHz + 1.1) *
        0.02;

    // === STEP 2: DRIVER (BF) ===
    if (driver && (driver.holder.visible || passenger?.holder.visible)) {
      resetMixamoRestPose(driver.bones);
      anchorHipsToSeat(
        driver,
        cfg.driverSaddle[0],
        cfg.driverSaddle[1],
        cfg.driverSaddle[2],
        cfg.buttToHipsY,
        cfg.driverScale,
      );

      // Lean subtly deeper under acceleration; upright slightly under gentle braking
      const lean =
        cfg.driverLeanRad + accelFactor * 0.065 + breathD - pitch * 0.4;
      applySpineAndClavicle(
        driver.bones,
        veh,
        lean,
        -roll * 0.55,
        -steer * 0.12,
        cfg.driverClavicleProtractRad,
      );

      // Head looks forward into corners, plus warm idle over-shoulder glance
      const headPitch = lean * 0.72;
      const headYaw =
        -steer * 0.36 + this.glanceBlend * chem.idleDriverGlanceYawRad;
      const headRoll = -roll * 0.35 + this.glanceBlend * 0.08;
      applyHeadGaze(driver.bones, veh, headPitch, headYaw, headRoll);

      // Handlebar wrist targets rotate subtly with front fork steerAngle
      const barYaw = -clamp(steer, -0.26, 0.26) * 0.28;
      const cosB = Math.cos(barYaw);
      const sinB = Math.sin(barYaw);
      barTarget(
        veh,
        cfg.leftWristTarget,
        cfg.handlebarCenter[0],
        cfg.handlebarCenter[2],
        cosB,
        sinB,
        _vDLH,
      );
      barTarget(
        veh,
        cfg.rightWristTarget,
        cfg.handlebarCenter[0],
        cfg.handlebarCenter[2],
        cosB,
        sinB,
        _vDRH,
      );
      this.gizmos.driverLeftHand.copy(_vDLH);
      this.gizmos.driverRightHand.copy(_vDRH);

      vehDirToWorld(veh, ...cfg.driverElbowPoleLeft, _vPoleL);
      vehDirToWorld(veh, ...cfg.driverElbowPoleRight, _vPoleR);
      solveTwoBoneLimbIK(
        driver.bones.leftArm,
        driver.bones.leftFore,
        driver.bones.leftHand,
        "arm_left",
        _vDLH,
        _vPoleL,
        1,
        2.15,
      );
      solveTwoBoneLimbIK(
        driver.bones.rightArm,
        driver.bones.rightFore,
        driver.bones.rightHand,
        "arm_right",
        _vDRH,
        _vPoleR,
        1,
        2.15,
      );

      // Align wrists onto grips & curl fingers tightly around handlebars
      vehDirToWorld(veh, 0, -0.15, -1, _vFwd);
      vehDirToWorld(veh, 0, -1, 0.15, _vDown);
      alignWristToTarget(
        driver.bones.leftHand,
        driver.bones.leftFingers.middle[0],
        _vFwd,
        _vDown,
      );
      alignWristToTarget(
        driver.bones.rightHand,
        driver.bones.rightFingers.middle[0],
        _vFwd,
        _vDown,
      );
      applyFingerCurlPreset(
        driver.bones.leftFingers,
        "left",
        cfg.driverFingerPreset,
        driver.bones.allRestPose,
      );
      applyFingerCurlPreset(
        driver.bones.rightFingers,
        "right",
        cfg.driverFingerPreset,
        driver.bones.allRestPose,
      );

      // Driver Leg IK: Right foot on brake/peg; Left foot blends smoothly to road (y=0) when stopped!
      const ankleOff = driver.bones.rawAnkleHeight * cfg.driverScale;
      const lx = T.MathUtils.lerp(
        cfg.frontLeftPegSurface[0],
        cfg.idleLeftGroundSurface[0],
        this.stopFootBlend,
      );
      const ly =
        T.MathUtils.lerp(
          cfg.frontLeftPegSurface[1],
          cfg.idleLeftGroundSurface[1],
          this.stopFootBlend,
        ) + ankleOff;
      const lz = T.MathUtils.lerp(
        cfg.frontLeftPegSurface[2],
        cfg.idleLeftGroundSurface[2],
        this.stopFootBlend,
      );
      vehPointToWorld(veh, lx, ly, lz, _vDLF);
      vehPointToWorld(
        veh,
        cfg.frontRightPegSurface[0],
        cfg.frontRightPegSurface[1] + ankleOff,
        cfg.frontRightPegSurface[2],
        _vDRF,
      );
      this.gizmos.driverLeftFoot.copy(_vDLF);
      this.gizmos.driverRightFoot.copy(_vDRF);

      vehDirToWorld(
        veh,
        cfg.driverKneePoleLeft[0] - this.stopFootBlend * 0.25,
        cfg.driverKneePoleLeft[1],
        cfg.driverKneePoleLeft[2],
        _vPoleL,
      );
      vehDirToWorld(veh, ...cfg.driverKneePoleRight, _vPoleR);
      solveTwoBoneLimbIK(
        driver.bones.leftUpLeg,
        driver.bones.leftLeg,
        driver.bones.leftFoot,
        "leg",
        _vDLF,
        _vPoleL,
        1,
        2.72,
      );
      solveTwoBoneLimbIK(
        driver.bones.rightUpLeg,
        driver.bones.rightLeg,
        driver.bones.rightFoot,
        "leg",
        _vDRF,
        _vPoleR,
        1,
        2.72,
      );
      vehDirToWorld(veh, 0, 0, -1, _vFwd);
      vehDirToWorld(veh, 0, 1, 0, _vUp);
      alignFootToSurface(
        driver.bones.leftFoot,
        driver.bones.leftToe,
        _vFwd,
        _vUp,
      );
      alignFootToSurface(
        driver.bones.rightFoot,
        driver.bones.rightToe,
        _vFwd,
        _vUp,
      );

      // === STEP 3: COMMIT LIVE DRIVER WORLD MATRICES BEFORE SOLVING PASSENGER ===
      driver.holder.updateMatrixWorld(true);
    }

    // === STEP 4 & 5: PASSENGER (GF) ===
    if (passenger && passenger.holder.visible) {
      resetMixamoRestPose(passenger.bones);
      // Tuck slightly closer on acceleration while maintaining clean spine clearance
      const tuckZ = Math.max(0, accelFactor) * -0.025;
      anchorHipsToSeat(
        passenger,
        cfg.passengerPillion[0],
        cfg.passengerPillion[1],
        cfg.passengerPillion[2] + tuckZ,
        cfg.buttToHipsY,
        cfg.passengerScale,
      );

      const pLean =
        cfg.passengerLeanRad +
        Math.max(0, accelFactor) * 0.06 +
        breathP -
        this.laggedPitch * 0.12;
      applySpineAndClavicle(
        passenger.bones,
        veh,
        pLean,
        -0.12 - this.laggedRoll * 0.36,
        0.04,
        0.12,
      );

      // Affectionate head tilt peeking comfortably past BF's right shoulder + warm idle tilt
      const pHeadPitch = pLean * 0.78 + this.glanceBlend * 0.05;
      const pHeadYaw =
        cfg.passengerHeadPeekYawRad -
        steer * 0.2 +
        this.glanceBlend * chem.idlePassengerGazeYawRad;
      const pHeadRoll =
        cfg.passengerHeadRollRad -
        this.laggedRoll * 0.35 +
        this.glanceBlend * chem.idlePassengerTiltRollRad;
      applyHeadGaze(passenger.bones, veh, pHeadPitch, pHeadYaw, pHeadRoll);

      // Live waist-hug hand targets parented directly to BF's live Spine1 bone!
      const anchorBone = driver?.bones.spine1 ?? driver?.bones.spine;
      if (anchorBone) {
        _vPLH
          .set(...cfg.waistLeftInDriverSpine1)
          .applyMatrix4(anchorBone.matrixWorld);
        _vPRH
          .set(...cfg.waistRightInDriverSpine1)
          .applyMatrix4(anchorBone.matrixWorld);
      } else {
        vehPointToWorld(veh, -0.16, 1.0, 0.08, _vPLH);
        vehPointToWorld(veh, 0.16, 1.0, 0.08, _vPRH);
      }
      this.gizmos.passengerLeftHand.copy(_vPLH);
      this.gizmos.passengerRightHand.copy(_vPRH);

      vehDirToWorld(veh, ...cfg.passengerElbowPoleLeft, _vPoleL);
      vehDirToWorld(veh, ...cfg.passengerElbowPoleRight, _vPoleR);
      solveTwoBoneLimbIK(
        passenger.bones.leftArm,
        passenger.bones.leftFore,
        passenger.bones.leftHand,
        "arm_left",
        _vPLH,
        _vPoleL,
        1,
        2.2,
      );
      solveTwoBoneLimbIK(
        passenger.bones.rightArm,
        passenger.bones.rightFore,
        passenger.bones.rightHand,
        "arm_right",
        _vPRH,
        _vPoleR,
        1,
        2.2,
      );

      // Soft curved hands resting flat against the sides/front of BF's jacket
      vehDirToWorld(veh, 0.68, -0.05, -0.74, _vFwd);
      vehDirToWorld(veh, 0.85, -0.35, 0.38, _vDown);
      alignWristToTarget(
        passenger.bones.leftHand,
        passenger.bones.leftFingers.middle[0],
        _vFwd,
        _vDown,
      );
      vehDirToWorld(veh, -0.68, -0.05, -0.74, _vFwd);
      vehDirToWorld(veh, -0.85, -0.35, 0.38, _vDown);
      alignWristToTarget(
        passenger.bones.rightHand,
        passenger.bones.rightFingers.middle[0],
        _vFwd,
        _vDown,
      );
      applyFingerCurlPreset(
        passenger.bones.leftFingers,
        "left",
        cfg.passengerFingerPreset,
        passenger.bones.allRestPose,
      );
      applyFingerCurlPreset(
        passenger.bones.rightFingers,
        "right",
        cfg.passengerFingerPreset,
        passenger.bones.allRestPose,
      );

      // Passenger rear pillion footpeg Leg IK (wider knee poles clear BF's hips cleanly)
      const pAnkleOff = passenger.bones.rawAnkleHeight * cfg.passengerScale;
      vehPointToWorld(
        veh,
        cfg.rearLeftPegSurface[0],
        cfg.rearLeftPegSurface[1] + pAnkleOff,
        cfg.rearLeftPegSurface[2],
        _vPLF,
      );
      vehPointToWorld(
        veh,
        cfg.rearRightPegSurface[0],
        cfg.rearRightPegSurface[1] + pAnkleOff,
        cfg.rearRightPegSurface[2],
        _vPRF,
      );
      this.gizmos.passengerLeftFoot.copy(_vPLF);
      this.gizmos.passengerRightFoot.copy(_vPRF);

      vehDirToWorld(veh, ...cfg.passengerKneePoleLeft, _vPoleL);
      vehDirToWorld(veh, ...cfg.passengerKneePoleRight, _vPoleR);
      solveTwoBoneLimbIK(
        passenger.bones.leftUpLeg,
        passenger.bones.leftLeg,
        passenger.bones.leftFoot,
        "leg",
        _vPLF,
        _vPoleL,
        1,
        2.4,
      );
      solveTwoBoneLimbIK(
        passenger.bones.rightUpLeg,
        passenger.bones.rightLeg,
        passenger.bones.rightFoot,
        "leg",
        _vPRF,
        _vPoleR,
        1,
        2.4,
      );
      vehDirToWorld(veh, 0, 0, -1, _vFwd);
      vehDirToWorld(veh, 0, 1, 0, _vUp);
      alignFootToSurface(
        passenger.bones.leftFoot,
        passenger.bones.leftToe,
        _vFwd,
        _vUp,
      );
      alignFootToSurface(
        passenger.bones.rightFoot,
        passenger.bones.rightToe,
        _vFwd,
        _vUp,
      );

      passenger.holder.updateMatrixWorld(true);
    }
  }

  private updateAuto(
    veh: T.Object3D,
    driver: CoupleCharacterRig | undefined,
    passenger: CoupleCharacterRig | undefined,
    input: CoupleMotionInput,
    roll: number,
    pitch: number,
  ) {
    const cfg = AUTO_COUPLE_CONFIG;
    const chem = UNIVERSAL_CHEMISTRY;
    const reduced = !!input.reducedMotion;
    const steer = clamp(input.steerAngle, -0.5, 0.5);
    const breathD = reduced
      ? 0
      : Math.sin(this.breathTime * Math.PI * 2 * chem.driverBreathHz) * 0.015;
    const breathP = reduced
      ? 0
      : Math.sin(this.breathTime * Math.PI * 2 * chem.passengerBreathHz + 1.4) *
        0.018;

    // === STEP 2: AUTO DRIVER (BF) ===
    if (driver && driver.holder.visible) {
      resetMixamoRestPose(driver.bones);
      anchorHipsToSeat(
        driver,
        cfg.driverSaddle[0],
        cfg.driverSaddle[1],
        cfg.driverSaddle[2],
        cfg.buttToHipsY,
        cfg.driverScale,
      );

      const dLean = cfg.driverLeanRad + breathD - pitch * 0.13;
      applySpineAndClavicle(
        driver.bones,
        veh,
        dLean,
        -roll * 0.4,
        -steer * 0.08,
        cfg.driverClavicleProtractRad,
      );
      applyHeadGaze(
        driver.bones,
        veh,
        dLean * 0.65,
        -steer * 0.3 + this.glanceBlend * chem.idleDriverGlanceYawRad,
        -roll * 0.25 + this.glanceBlend * 0.06,
      );

      // Interior auto handlebar grips (steer rotation around steering column)
      const barYaw = -clamp(steer, -0.3, 0.3) * 0.14;
      const cosB = Math.cos(barYaw);
      const sinB = Math.sin(barYaw);
      const colZ = -0.61;
      barTarget(veh, cfg.leftWristTarget, 0, colZ, cosB, sinB, _vDLH);
      barTarget(veh, cfg.rightWristTarget, 0, colZ, cosB, sinB, _vDRH);
      this.gizmos.driverLeftHand.copy(_vDLH);
      this.gizmos.driverRightHand.copy(_vDRH);

      vehDirToWorld(veh, ...cfg.driverElbowPoleLeft, _vPoleL);
      vehDirToWorld(veh, ...cfg.driverElbowPoleRight, _vPoleR);
      solveTwoBoneLimbIK(
        driver.bones.leftArm,
        driver.bones.leftFore,
        driver.bones.leftHand,
        "arm_left",
        _vDLH,
        _vPoleL,
        1,
        2.15,
      );
      solveTwoBoneLimbIK(
        driver.bones.rightArm,
        driver.bones.rightFore,
        driver.bones.rightHand,
        "arm_right",
        _vDRH,
        _vPoleR,
        1,
        2.15,
      );
      vehDirToWorld(veh, 0, -0.1, -1, _vFwd);
      vehDirToWorld(veh, 0, -1, 0.1, _vDown);
      alignWristToTarget(
        driver.bones.leftHand,
        driver.bones.leftFingers.middle[0],
        _vFwd,
        _vDown,
      );
      alignWristToTarget(
        driver.bones.rightHand,
        driver.bones.rightFingers.middle[0],
        _vFwd,
        _vDown,
      );
      applyFingerCurlPreset(
        driver.bones.leftFingers,
        "left",
        "grip_tight",
        driver.bones.allRestPose,
      );
      applyFingerCurlPreset(
        driver.bones.rightFingers,
        "right",
        "grip_tight",
        driver.bones.allRestPose,
      );

      // Driver Leg IK: Feet flat on front floorboard strictly behind bulkhead Z (-0.74)
      const ankleOff = driver.bones.rawAnkleHeight * cfg.driverScale;
      vehPointToWorld(
        veh,
        cfg.frontFloorLeftSurface[0],
        cfg.frontFloorLeftSurface[1] + ankleOff,
        cfg.frontFloorLeftSurface[2],
        _vDLF,
      );
      vehPointToWorld(
        veh,
        cfg.frontFloorRightSurface[0],
        cfg.frontFloorRightSurface[1] + ankleOff,
        cfg.frontFloorRightSurface[2],
        _vDRF,
      );
      this.gizmos.driverLeftFoot.copy(_vDLF);
      this.gizmos.driverRightFoot.copy(_vDRF);

      vehDirToWorld(veh, ...cfg.driverKneePoleLeft, _vPoleL);
      vehDirToWorld(veh, ...cfg.driverKneePoleRight, _vPoleR);
      solveTwoBoneLimbIK(
        driver.bones.leftUpLeg,
        driver.bones.leftLeg,
        driver.bones.leftFoot,
        "leg",
        _vDLF,
        _vPoleL,
        1,
        2.72,
      );
      solveTwoBoneLimbIK(
        driver.bones.rightUpLeg,
        driver.bones.rightLeg,
        driver.bones.rightFoot,
        "leg",
        _vDRF,
        _vPoleR,
        1,
        2.72,
      );
      vehDirToWorld(veh, 0, 0, -1, _vFwd);
      vehDirToWorld(veh, 0, 1, 0, _vUp);
      alignFootToSurface(
        driver.bones.leftFoot,
        driver.bones.leftToe,
        _vFwd,
        _vUp,
      );
      alignFootToSurface(
        driver.bones.rightFoot,
        driver.bones.rightToe,
        _vFwd,
        _vUp,
      );

      // === STEP 3: COMMIT LIVE DRIVER MATRICES ===
      driver.holder.updateMatrixWorld(true);
    }

    // === STEP 4 & 5: AUTO PASSENGER (GF) ===
    if (passenger && passenger.holder.visible) {
      resetMixamoRestPose(passenger.bones);
      const t = this.autoLeanBlend; // 1 = slow/stopped cozy lean-in, 0 = fast relaxed cruise

      // Smoothly slide GF's hips forward on the bench during slow-cruise lean-in (z: 0.74 -> 0.59)
      const px = T.MathUtils.lerp(
        cfg.passengerBenchFast[0],
        cfg.passengerBenchSlow[0],
        t,
      );
      const py = T.MathUtils.lerp(
        cfg.passengerBenchFast[1],
        cfg.passengerBenchSlow[1],
        t,
      );
      const pz = T.MathUtils.lerp(
        cfg.passengerBenchFast[2],
        cfg.passengerBenchSlow[2],
        t,
      );
      anchorHipsToSeat(
        passenger,
        px,
        py,
        pz,
        cfg.buttToHipsY,
        cfg.passengerScale,
      );

      // Blend warm ~32 deg forward lean + clavicle protraction (slow) <-> ~4 deg relaxed (fast)
      const pLean =
        T.MathUtils.lerp(
          cfg.passengerFastLeanRad,
          cfg.passengerSlowLeanRad,
          t,
        ) +
        breathP -
        this.laggedPitch * 0.15;
      const pClav = cfg.passengerSlowClavicleRad * t;
      applySpineAndClavicle(
        passenger.bones,
        veh,
        pLean,
        -this.laggedRoll * 0.27,
        0.08 * (1 - t),
        pClav,
      );

      // Head tilted warmly looking over BF's shoulder & toward him during idle micro-beat
      const pHeadPitch = pLean * 0.72 + this.glanceBlend * 0.04;
      const pHeadYaw =
        -0.08 * t +
        (1 - t) * (0.14 - steer * 0.15) +
        this.glanceBlend * chem.idlePassengerGazeYawRad;
      const pHeadRoll =
        0.14 * t -
        this.laggedRoll * 0.3 +
        this.glanceBlend * chem.idlePassengerTiltRollRad;
      applyHeadGaze(passenger.bones, veh, pHeadPitch, pHeadYaw, pHeadRoll);

      // Passenger Leg IK: Feet flat on rear floorboard strictly behind partition Z (+0.18)
      const pAnkleOff = passenger.bones.rawAnkleHeight * cfg.passengerScale;
      vehPointToWorld(
        veh,
        cfg.rearFloorLeftSurface[0],
        cfg.rearFloorLeftSurface[1] + pAnkleOff,
        cfg.rearFloorLeftSurface[2],
        _vPLF,
      );
      vehPointToWorld(
        veh,
        cfg.rearFloorRightSurface[0],
        cfg.rearFloorRightSurface[1] + pAnkleOff,
        cfg.rearFloorRightSurface[2],
        _vPRF,
      );
      this.gizmos.passengerLeftFoot.copy(_vPLF);
      this.gizmos.passengerRightFoot.copy(_vPRF);

      vehDirToWorld(veh, ...cfg.passengerKneePoleLeft, _vPoleL);
      vehDirToWorld(veh, ...cfg.passengerKneePoleRight, _vPoleR);
      solveTwoBoneLimbIK(
        passenger.bones.leftUpLeg,
        passenger.bones.leftLeg,
        passenger.bones.leftFoot,
        "leg",
        _vPLF,
        _vPoleL,
        1,
        2.72,
      );
      solveTwoBoneLimbIK(
        passenger.bones.rightUpLeg,
        passenger.bones.rightLeg,
        passenger.bones.rightFoot,
        "leg",
        _vPRF,
        _vPoleR,
        1,
        2.72,
      );
      vehDirToWorld(veh, 0, 0, -1, _vFwd);
      vehDirToWorld(veh, 0, 1, 0, _vUp);
      alignFootToSurface(
        passenger.bones.leftFoot,
        passenger.bones.leftToe,
        _vFwd,
        _vUp,
      );
      alignFootToSurface(
        passenger.bones.rightFoot,
        passenger.bones.rightToe,
        _vFwd,
        _vUp,
      );

      // Wrist supported by the live thigh. Move the contact point along
      // the femur as she leans in, without crossing empty space.
      const b = passenger.bones;
      if (!b.leftUpLeg || !b.leftLeg || !b.rightUpLeg || !b.rightLeg) return;
      const reach = 0.35 + 0.14 * t;
      _vPLH
        .setFromMatrixPosition(b.leftUpLeg.matrixWorld)
        .lerp(_vTmp.setFromMatrixPosition(b.leftLeg.matrixWorld), reach)
        .addScaledVector(_vUp, 0.093);
      _vPRH
        .setFromMatrixPosition(b.rightUpLeg.matrixWorld)
        .lerp(_vTmp.setFromMatrixPosition(b.rightLeg.matrixWorld), reach)
        .addScaledVector(_vUp, 0.093);
      this.gizmos.passengerLeftHand.copy(_vPLH);
      this.gizmos.passengerRightHand.copy(_vPRH);

      vehDirToWorld(veh, ...cfg.passengerElbowPoleLeft, _vPoleL);
      vehDirToWorld(veh, ...cfg.passengerElbowPoleRight, _vPoleR);
      solveTwoBoneLimbIK(
        passenger.bones.leftArm,
        passenger.bones.leftFore,
        passenger.bones.leftHand,
        "arm_left",
        _vPLH,
        _vPoleL,
        1,
        2.15,
      );
      solveTwoBoneLimbIK(
        passenger.bones.rightArm,
        passenger.bones.rightFore,
        passenger.bones.rightHand,
        "arm_right",
        _vPRH,
        _vPoleR,
        1,
        2.15,
      );

      vehDirToWorld(veh, 0.1, -0.15, -1, _vFwd);
      vehDirToWorld(veh, 0, -1, 0.1, _vDown);
      alignWristToTarget(
        passenger.bones.leftHand,
        passenger.bones.leftFingers.middle[0],
        _vFwd,
        _vDown,
      );
      vehDirToWorld(veh, -0.1, -0.15, -1, _vFwd);
      alignWristToTarget(
        passenger.bones.rightHand,
        passenger.bones.rightFingers.middle[0],
        _vFwd,
        _vDown,
      );
      const pFingerPreset = t > 0.4 ? "hold_soft" : "relaxed";
      applyFingerCurlPreset(
        passenger.bones.leftFingers,
        "left",
        pFingerPreset,
        passenger.bones.allRestPose,
      );
      applyFingerCurlPreset(
        passenger.bones.rightFingers,
        "right",
        pFingerPreset,
        passenger.bones.allRestPose,
      );

      passenger.holder.updateMatrixWorld(true);
    }
  }
}
