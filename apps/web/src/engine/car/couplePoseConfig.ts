import type { FingerPreset } from "./mixamoIK";

export type CoupleVehicleKind = "bike" | "auto";
export type Vec3 = readonly [number, number, number];

export type BikeCoupleConfig = {
  driverScale: number;
  passengerScale: number;
  buttToHipsY: number;
  driverSaddle: Vec3; // saddle surface contact point (x, y, z) in vehicle space
  passengerPillion: Vec3; // pillion surface contact point (x, y, z) in vehicle space
  // Exact wrist targets offset ~6.8 cm back from measured handlebar grip center (±0.324, 1.153, -0.300)
  leftWristTarget: Vec3;
  rightWristTarget: Vec3;
  handlebarCenter: Vec3;
  frontLeftPegSurface: Vec3;
  frontRightPegSurface: Vec3;
  rearLeftPegSurface: Vec3;
  rearRightPegSurface: Vec3;
  // Idle left foot plant on road surface (y = 0) when stopped (< 1.0 m/s)
  idleLeftGroundSurface: Vec3;
  idlePlantSpeedMs: number;
  driverLeanRad: number; // ~16 deg forward distributed across spine
  driverClavicleProtractRad: number; // ~12 deg forward shoulder reach
  passengerLeanRad: number; // ~21 deg warm forward lean behind BF
  passengerHeadRollRad: number; // ~12 deg affectionate head tilt
  passengerHeadPeekYawRad: number; // gentle peek past BF's right shoulder
  // GF's live waist-hug targets in BF's Spine1 bone-local space (raw Mixamo bone axes:
  // +X = BF's left, +Y = up spine, +Z = BF's front). Keeps hands resting ON his jacket.
  waistLeftInDriverSpine1: Vec3;
  waistRightInDriverSpine1: Vec3;
  driverKneePoleLeft: Vec3;
  driverKneePoleRight: Vec3;
  passengerKneePoleLeft: Vec3;
  passengerKneePoleRight: Vec3;
  driverElbowPoleLeft: Vec3;
  driverElbowPoleRight: Vec3;
  passengerElbowPoleLeft: Vec3;
  passengerElbowPoleRight: Vec3;
  driverFingerPreset: FingerPreset;
  passengerFingerPreset: FingerPreset;
};

export type AutoCoupleConfig = {
  driverScale: number;
  passengerScale: number;
  buttToHipsY: number;
  driverSaddle: Vec3;
  // GF slides smoothly forward on the bench during slow-cruise lean-in (staying inside 0.50..0.87 bench)
  passengerBenchFast: Vec3;
  passengerBenchSlow: Vec3;
  // Exact wrist targets offset back from interior handlebar (±0.21, 0.89, -0.61)
  leftWristTarget: Vec3;
  rightWristTarget: Vec3;
  frontFloorLeftSurface: Vec3;
  frontFloorRightSurface: Vec3;
  rearFloorLeftSurface: Vec3;
  rearFloorRightSurface: Vec3;
  // Hard measured Z/Y safety bounds from traffic-auto.glb
  frontBulkheadMinZ: number; // -0.78 (toes must stay > -0.78)
  rearPartitionMinZ: number; // +0.16 (toes must stay > +0.16)
  canopyCeilingMaxY: number; // +1.62 (head crowns must stay < +1.62)
  // Slow-cruise cozy lean-in (< 6 m/s) vs fast-cruise relaxed (>= 6 m/s)
  slowCruiseSpeedMs: number;
  passengerSlowLeanRad: number; // ~31 deg forward lean so both hands comfortably reach divider
  passengerSlowClavicleRad: number; // ~12 deg protraction
  passengerFastLeanRad: number; // ~4 deg relaxed against backrest
  // Both hands rest on top of the divider edge beside the center pole (|x| >= 0.20 clears pole |x|<=0.12)
  dividerLeftHandTarget: Vec3;
  dividerRightHandTarget: Vec3;
  // Fast cruise relaxed hand targets (left near seatback/lap, right on side rail/cushion)
  fastLeftHandTarget: Vec3;
  fastRightHandTarget: Vec3;
  driverLeanRad: number;
  driverClavicleProtractRad: number;
  driverKneePoleLeft: Vec3;
  driverKneePoleRight: Vec3;
  passengerKneePoleLeft: Vec3;
  passengerKneePoleRight: Vec3;
  driverElbowPoleLeft: Vec3;
  driverElbowPoleRight: Vec3;
  passengerElbowPoleLeft: Vec3;
  passengerElbowPoleRight: Vec3;
};

export type UniversalChemistryConfig = {
  idleMicroBeatDelaySec: number;
  driverBreathHz: number;
  passengerBreathHz: number;
  passengerCornerLagTauSec: number;
  idleDriverGlanceYawRad: number;
  idlePassengerTiltRollRad: number;
  idlePassengerGazeYawRad: number;
};

export const UNIVERSAL_CHEMISTRY: UniversalChemistryConfig = {
  idleMicroBeatDelaySec: 2.5,
  driverBreathHz: 0.27,
  passengerBreathHz: 0.31,
  passengerCornerLagTauSec: 0.1, // ~100 ms natural coupled lag
  idleDriverGlanceYawRad: -0.52, // ~30 deg warm over-shoulder glance toward GF
  idlePassengerTiltRollRad: 0.16, // ~9 deg warm head tilt
  idlePassengerGazeYawRad: 0.24, // soft glance toward BF
};

// Measured directly from apps/web/public/models/cars/ride-bike.glb (0.787 x 1.185 x 2.049 m)
export const BIKE_COUPLE_CONFIG: BikeCoupleConfig = {
  driverScale: 0.98,
  passengerScale: 0.9,
  buttToHipsY: 0.095,
  driverSaddle: [0, 0.735, 0.155],
  passengerPillion: [0, 0.76, 0.435],
  // Measured grip centers: (-0.326, 1.154, -0.298) & (+0.322, 1.152, -0.303)
  // Offset wrist ~6.8 cm back along forearm so palm + curled fingers wrap directly around grips
  leftWristTarget: [-0.312, 1.136, -0.232],
  rightWristTarget: [0.31, 1.134, -0.235],
  handlebarCenter: [0, 1.153, -0.3],
  frontLeftPegSurface: [-0.242, 0.285, 0.015],
  frontRightPegSurface: [0.242, 0.285, 0.015],
  rearLeftPegSurface: [-0.252, 0.31, 0.435],
  rearRightPegSurface: [0.252, 0.31, 0.435],
  idleLeftGroundSurface: [-0.34, 0.0, 0.06],
  idlePlantSpeedMs: 1.0,
  driverLeanRad: 0.28, // ~16 deg natural athletic lean into bars
  driverClavicleProtractRad: 0.21, // ~12 deg forward reach so elbows bend ~38 deg
  passengerLeanRad: 0.36, // ~20.6 deg warm close lean behind BF
  passengerHeadRollRad: 0.21, // ~12 deg affectionate head tilt
  passengerHeadPeekYawRad: -0.18, // peeks comfortably past BF's right shoulder
  // BF Spine1 bone local axes: +X = BF's left, +Y = up spine, +Z = BF's front
  // Radius ~0.165 m wraps right onto the outside of BF's leather jacket (zero rib clipping)
  waistLeftInDriverSpine1: [0.168, -0.025, 0.132],
  waistRightInDriverSpine1: [-0.168, -0.025, 0.132],
  driverKneePoleLeft: [-0.46, 0.28, -0.84],
  driverKneePoleRight: [0.46, 0.28, -0.84],
  // Wider outward knee poles for GF so her thighs cleanly clear BF's hips & saddle
  passengerKneePoleLeft: [-0.72, 0.24, -0.65],
  passengerKneePoleRight: [0.72, 0.24, -0.65],
  driverElbowPoleLeft: [-0.62, -0.74, 0.26],
  driverElbowPoleRight: [0.62, -0.74, 0.26],
  passengerElbowPoleLeft: [-0.78, -0.42, 0.46],
  passengerElbowPoleRight: [0.78, -0.42, 0.46],
  driverFingerPreset: "grip_tight",
  passengerFingerPreset: "hold_soft",
};

// Measured directly from apps/web/public/models/cars/traffic-auto.glb (1.234 x 1.849 x 2.517 m)
export const AUTO_COUPLE_CONFIG: AutoCoupleConfig = {
  driverScale: 0.86,
  passengerScale: 0.84,
  buttToHipsY: 0.09,
  driverSaddle: [0, 0.65, -0.215],
  // Rear bench spans z in [0.50, 0.87] (backrest at z = 0.88).
  // Fast cruise sits squarely back against backrest (z = 0.74); slow-cruise slides forward to 0.59.
  passengerBenchFast: [0.06, 0.725, 0.74],
  passengerBenchSlow: [0.02, 0.725, 0.59],
  // Interior auto handlebar ~ (±0.21, 0.89, -0.61); wrist offset ~6 cm back -> z = -0.55
  leftWristTarget: [-0.205, 0.882, -0.55],
  rightWristTarget: [0.205, 0.882, -0.55],
  // Front floorboard y = 0.33, bulkhead limit z = -0.78 -> ankles at z = -0.51 keep toes > -0.68
  frontFloorLeftSurface: [-0.155, 0.33, -0.51],
  frontFloorRightSurface: [0.155, 0.33, -0.51],
  // Rear floorboard y = 0.355, center partition ends at z = +0.132 -> ankles at z = 0.38 keep toes > +0.23
  rearFloorLeftSurface: [-0.145, 0.355, 0.38],
  rearFloorRightSurface: [0.145, 0.355, 0.38],
  frontBulkheadMinZ: -0.74,
  rearPartitionMinZ: 0.18,
  canopyCeilingMaxY: 1.62,
  slowCruiseSpeedMs: 6.0,
  passengerSlowLeanRad: 0.56, // ~32 deg warm forward lean so elbows stay naturally bent at divider
  passengerSlowClavicleRad: 0.22, // ~12.5 deg clavicle protraction
  passengerFastLeanRad: 0.06, // relaxed comfortable upright posture against bench backrest
  // Both hands rest on top of the divider edge beside center pole (|x| >= 0.21 clears pole |x| <= 0.12)
  dividerLeftHandTarget: [-0.22, 1.135, 0.145],
  dividerRightHandTarget: [0.22, 1.135, 0.145],
  // Relaxed fast-cruise targets: left hand on thigh/lap, right hand on side cushion/rail
  fastLeftHandTarget: [-0.11, 0.84, 0.52],
  fastRightHandTarget: [0.34, 0.87, 0.62],
  driverLeanRad: 0.14, // ~8 deg upright Bengaluru auto driver posture
  driverClavicleProtractRad: 0.16,
  driverKneePoleLeft: [-0.26, 0.35, -0.9],
  driverKneePoleRight: [0.26, 0.35, -0.9],
  passengerKneePoleLeft: [-0.18, 0.35, -0.92],
  passengerKneePoleRight: [0.18, 0.35, -0.92],
  driverElbowPoleLeft: [-0.58, -0.76, 0.28],
  driverElbowPoleRight: [0.58, -0.76, 0.28],
  passengerElbowPoleLeft: [-0.66, -0.62, 0.42],
  passengerElbowPoleRight: [0.66, -0.62, 0.42],
};
