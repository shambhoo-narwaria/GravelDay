import {
  approach,
  axleScrub,
  gripCurve,
  catchSlide,
  handling,
  softLimit,
  spring,
  steerRack,
  substep as dt,
} from "./handling";
import { clamp, mix, round, angle } from "../prng";
import type { Point } from "../track/schema";
import type { Query } from "../track/query";
import type { Input } from "../types";
import type { Tuning } from "./tuning";
import {
  G,
  idleRpm,
  redline,
  ratios,
  reverseRatio,
  engineTorque,
  lockAngle,
  surfaces,
  official,
  tireRadius,
  rho,
  type VehicleSpec,
  type Surface,
} from "./vehicleSpecs";

const rad = Math.PI / 180;
const { steering, tires, suspension, shifts } = handling;
const four = (): [number, number, number, number] => [0, 0, 0, 0];
export const spawn = (p: Point) => ({
  x: p.x,
  y: p.y,
  z: p.z,
  yaw: p.h,
  vx: 0,
  vz: 0,
  yawRate: 0,
  steerAngle: 0,
  steer: 0,
  rack: 0,
  handbrake: 0,
  tireSlip: 0,
  rearScrub: 0,
  gear: 1,
  rpm: idleRpm,
  wheelSpin: 0,
  slipAngleDeg: 0,
  forwardSpeedKmh: 0,
  isGrounded: true,
  suspensionPitch: 0,
  suspensionRoll: p.bank,
  lift: 0,
  gas: 0,
  hit: false,
  scrape: 0,
  braking: false,
  pedal: 0,
  brakePedal: 0,
  shiftCut: 0,
  shiftDuration: 0,
  shiftDemand: 0,
  shiftHold: 0,
  reverseWait: 0,
  blip: 0,
  aLong: 0,
  aLat: 0,
  pitchRate: 0,
  rollRate: 0,
  compressionRate: four(),
  normalLoad: four(),
  speedKmh: 0,
  speedMs: 0,
  maxRpm: redline,
  idleRpm,
  topSpeedKmh: 185 as number,
  steerAngleRad: 0,
  wheelSpinRad: four(),
  longitudinalSlip: four(),
  lateralSlip: four(),
  bodyPitchRad: 0,
  bodyRollRad: 0,
  suspensionCompression: four().fill(0.42),
  heave: 0,
  isDrifting: false,
  driftIntensity: 0,
  isBraking: false,
  isHandbraking: false,
  isReversing: false,
  absActive: false,
  tcsActive: false,
  justShifted: null as "up" | "down" | null,
  offThrottleLift: false,
  surface: "asphalt_dry" as Surface,
  impactIntensity: 0,
  rumble: 0,
  phase: 0,
  boosted: false,
});
export type Vehicle = ReturnType<typeof spawn>;
// A read-only, allocation-free view valid until the next tick. Axle data is FL, FR, RL, RR.
type Channels =
  | "speedKmh"
  | "speedMs"
  | "rpm"
  | "maxRpm"
  | "idleRpm"
  | "gear"
  | "steerAngleRad"
  | "wheelSpinRad"
  | "slipAngleDeg"
  | "longitudinalSlip"
  | "lateralSlip"
  | "bodyPitchRad"
  | "bodyRollRad"
  | "suspensionCompression"
  | "isDrifting"
  | "driftIntensity"
  | "tireSlip"
  | "rearScrub"
  | "isBraking"
  | "isHandbraking"
  | "isReversing"
  | "absActive"
  | "tcsActive"
  | "justShifted"
  | "offThrottleLift"
  | "surface"
  | "impactIntensity"
  | "gas"
  | "boosted"
  | "rumble"
  | "topSpeedKmh";
export type CarTelemetry = {
  readonly [K in Channels]: Vehicle[K] extends number[]
    ? Readonly<Vehicle[K]>
    : Vehicle[K];
};
export const telemetry = (s: Vehicle): CarTelemetry => s;
export const gearLabel = (gear: number) =>
  gear < 0 ? "R" : gear === 0 ? "N" : String(gear);
export const frameDt = (elapsed: number) => clamp(elapsed, 0, 0.05);
export function vehicleSnapshot(s: Vehicle) {
  return { ...s, wheelSpinRad: [...s.wheelSpinRad] as Vehicle["wheelSpinRad"] };
}
export function interpolate(prev: Vehicle, s: Vehicle, t: number) {
  const car = vehicleSnapshot(s);
  for (const k of [
    "x",
    "y",
    "z",
    "suspensionPitch",
    "suspensionRoll",
    "wheelSpin",
    "steerAngle",
    "bodyPitchRad",
    "bodyRollRad",
    "heave",
    "rumble",
  ] as const)
    car[k] = mix(prev[k], s[k], t);
  car.yaw = prev.yaw + angle(s.yaw - prev.yaw) * t;
  for (let j = 0; j < 4; j++)
    car.wheelSpinRad[j] = mix(prev.wheelSpinRad[j], s.wheelSpinRad[j], t);
  return car;
}
const move = (a: number, b: number, d: number) => a + clamp(b - a, -d, d);
function shift(s: Vehicle, gear: number) {
  if (s.gear === gear) return;
  const up = gear > s.gear;
  s.justShifted = up ? "up" : "down";
  s.gear = gear;
  s.shiftCut = s.shiftDuration = up ? shifts.upTime : shifts.downTime;
  s.shiftHold = shifts.hold;
  if (!up) s.blip = 460;
}
function gearbox(
  s: Vehicle,
  i: Input,
  spec: VehicleSpec,
  f: number,
  first: boolean,
  downshift: number,
) {
  const speed = Math.abs(f),
    km = speed * 3.6;
  s.shiftCut = Math.max(0, s.shiftCut - dt);
  s.shiftHold = Math.max(0, s.shiftHold - dt);
  s.blip *= 0.89;
  const auto = spec.transmission === "Auto";
  if (auto) {
    if (s.gear === 0 || (s.gear < 0 && i.throttle > 0 && f > -0.41)) {
      s.gear = 1;
      s.reverseWait = 0;
    }
    if (
      s.gear > 0 &&
      i.brake > 0.15 &&
      !i.throttle &&
      !i.handbrake &&
      s.speedKmh < 1.5 &&
      km < 1.5
    ) {
      s.reverseWait += dt;
      if (s.reverseWait >= 0.15) {
        s.gear = -1;
        s.shiftCut = 0;
        s.shiftHold = 0;
      }
    } else s.reverseWait = 0;
    if (spec.cvt && s.gear > 0) s.gear=1;
    else if (s.gear > 0) {
      const perRatio = speed * spec.rpmPerMs,
        rpm = perRatio * ratios[s.gear];
      // Retain the power shift point across quick throttle lifts between bends.
      s.shiftDemand = Math.max(
        i.throttle,
        s.shiftDemand - dt / shifts.liftDecay,
      );
      const up = mix(
        shifts.cruiseRpm,
        shifts.powerRpm,
        clamp((s.shiftDemand - 0.38) / 0.62, 0, 1),
      );
      const down =
        mix(shifts.downRpm, shifts.kickdownRpm, s.pedal) +
        Math.min(550, Math.abs(s.slipAngleDeg) * 18) * 0.45 * downshift;
      if (s.gear < 6 && rpm > up && ((!s.shiftHold && !i.brake) || rpm > 7250))
        shift(s, s.gear + 1);
      else if (
        s.gear > 1 &&
        !s.shiftHold &&
        rpm < down &&
        perRatio * ratios[s.gear - 1] < up - shifts.bufferRpm
      )
        shift(s, s.gear - 1);
    }
  } else if (first && i.shift && !s.shiftCut) {
    const next = clamp(s.gear + i.shift, -1, 6);
    if (
      (next > 0 ? f > -0.45 : next === 0 || speed < 0.42) &&
      speed * spec.rpmPerMs * (ratios[next] ?? 0) < 7450
    )
      shift(s, next);
  }
  const reverse = s.gear < 0;
  const request = reverse && auto ? i.brake : i.throttle;
  const brake = reverse && auto ? i.throttle : i.brake;
  // A drag pad or tilt phone still has digital pedals. Shape both at 120 Hz.
  s.pedal =
    brake > 0.05 && request === 0
      ? 0
      : approach(s.pedal, request, tires.throttleApply);
  s.brakePedal = approach(
    s.brakePedal,
    brake,
    brake > s.brakePedal ? tires.brakeApply : tires.brakeRelease,
  );
  s.gas = s.pedal;
  const ratio = reverse ? reverseRatio : spec.cvt
    ? clamp((3100 + 3350*s.gas)/Math.max(1,speed*spec.rpmPerMs),ratios[6],ratios[1])
    : ratios[s.gear];
  const rpm = speed * spec.rpmPerMs * Math.abs(ratio);
  const target =
    s.gear === 0
      ? idleRpm + s.gas * 6650
      : Math.max(idleRpm + s.pedal * 1450, rpm + s.blip);
  const limiter =
    target >= 7460 ? 7480 - 95 * (1 + Math.sin(s.phase * 52)) : target;
  s.rpm = round(mix(s.rpm, limiter, dt * (s.shiftCut ? 26 : 17)));
  const normalized = speed / spec.vMax;
  // Light intervention inside the last 3.5%, then progressively cut excess
  // torque when a live setting puts the target below the current speed.
  const taper =
    1 -
    0.006 * clamp((normalized - 0.965) / 0.035, 0, 1) ** 2 -
    0.994 * clamp((normalized - 1) / 0.04, 0, 1);
  // Progressive mid-range torque assistance keeps tall gears responsive.
  // Fade near the configured maximum to preserve the natural speed limit.
  const gearPickup =
    1 +
    clamp((s.gear - 2) / 4, 0, 1) *
      0.42 *
      (1 - clamp((normalized - 0.76) / 0.24, 0, 1) ** 2);
  const engineForce =
    (spec.torqueNm *
      engineTorque(Math.max(rpm, s.rpm)) *
      ratio *
      spec.finalDriveRatio) /
    tireRadius;
  s.isReversing = reverse;
  s.isHandbraking = !!i.handbrake;
  s.braking = s.isBraking = !!(brake || i.handbrake || s.brakePedal > 0.08);
  // Unload the clutch quickly, then blend torque back in over the shift.
  const progress = s.shiftCut ? 1 - s.shiftCut / s.shiftDuration : 1;
  const engagement =
    Math.abs(progress - 0.25) / (progress < 0.25 ? 0.25 : 0.75);
  return (
    engineForce *
    gearPickup *
    s.pedal *
    taper *
    mix(shifts.torqueFloor, 1, engagement * engagement * (3 - 2 * engagement))
  );
}

// Outward unit normal. Remove inward momentum, retain the tangent, then
// orient shallow contacts along the wall in the current travel direction.
export function impact(s: Vehicle, nx: number, nz: number) {
  const incoming = -(s.vx * nx + s.vz * nz);
  if (incoming <= 0) return;
  const tx = s.vx + incoming * nx,
    tz = s.vz + incoming * nz;
  const severity = incoming / Math.max(0.01, Math.hypot(s.vx, s.vz));
  const skim = severity < 0.423;
  // A sustained scrape is one impact. Charging the entry loss on every
  // solver tick would pin the car to a long wall.
  const entering = s.scrape <= 0 || !skim;
  const tangent = entering
    ? 1 - (skim ? 0.08 + 0.2 * severity : 0.22) * Math.min(1, incoming / 1.2)
    : 0.999;
  s.scrape = 0.19;
  const rebound = incoming * (skim ? 0.045 : 0.14);
  s.vx = tx * tangent + nx * rebound;
  s.vz = tz * tangent + nz * rebound;
  if (skim && entering && incoming > 0.6) {
    const heading = Math.atan2(tx, -tz) + (s.gear < 0 ? Math.PI : 0);
    s.yaw += angle(heading - s.yaw) * 0.63;
  }
  s.yawRate *= 0.32;
  s.hit = true;
  s.impactIntensity = Math.max(s.impactIntensity, clamp(incoming / 26, 0, 1));
}

function integrate(
  s: Vehicle,
  i: Input,
  t: Tuning,
  v: VehicleSpec,
  first: boolean,
  bank: number,
  slope: number,
) {
  const sin = Math.sin(s.yaw),
    cos = Math.cos(s.yaw);
  const f = s.vx * sin - s.vz * cos,
    l = s.vx * cos + s.vz * sin,
    speed = Math.abs(f);
  const km = speed * 3.6,
    road = surfaces[s.surface],
    easy = v.handling === "Easy",
    pro = v.handling === "Pro";
  const slip = Math.atan2(l, Math.max(2, speed));
  const highway = clamp((km - 88) / 65, 0, 1);
  const hb = (s.handbrake = approach(
    s.handbrake,
    i.handbrake,
    i.handbrake ? tires.handbrakeApply : tires.handbrakeRelease,
  ));
  // Soften the first part of a thumb tap before the high-speed yaw assist starts.
  const precision = clamp((km - 35) / 85, 0, 1);
  s.rack = i.analog ? i.steer : steerRack(s.rack, i.steer, slip, precision);
  const softness = mix(
    steering.centerSoftness,
    steering.highwaySoftness,
    precision,
  );
  s.steer = i.analog ? s.rack : s.rack * (1 - softness * (1 - s.rack * s.rack));
  // A balanced rider requests curvature through bank. Keep full parking lock
  // and allow some front tyre slip as speed builds.
  const bankAccel = v.bankLimit
    ? G * Math.tan(v.bankLimit * (s.surface === "asphalt_wet" ? .82 : 1))
    : 0;
  const lock = v.bankLimit
    ? Math.min(lockAngle(km), Math.atan2(v.wheelbase * bankAccel, speed * speed) + .055)
    : lockAngle(km),
    correction =
      clamp(
        (Math.abs(slip) / rad - steering.assistStartDeg) /
          (steering.assistFullDeg - steering.assistStartDeg),
        0,
        1,
      ) *
      v.counterSteer *
      0.01 *
      t.correction *
      clamp(speed / 5, 0, 1);
  s.steerAngle = s.steerAngleRad = round(
    clamp(s.steer * lock + Math.sign(f) * slip * correction, -lock, lock),
  );
  let drive =
    gearbox(s, i, v, f, first, t.downshift) *
    t.engine *
    (1 + (t.torque - 1) * clamp(1 - km / 95, 0, 1));
  if(v.launchLimit!==undefined){
    // Limit wheel force before grip and load transfer, never clamp velocity.
    const limit=v.mass*v.launchLimit*s.pedal;
    drive=clamp(drive,-limit*.65,limit);
  }
  const a = v.wheelbase * (1 - v.front),
    b = v.wheelbase * v.front;
  const weight = v.mass * G;
  const frontLoad = clamp(
    v.front - (s.aLong * v.cgHeight) / (G * v.wheelbase),
    0.18,
    0.82,
  );
  const side = clamp((s.aLat * v.cgHeight) / (G * v.trackWidth), -0.38, 0.38);
  // Transfer slightly more lateral load through the front anti-roll bar.
  // The inside/outside pair always sums to the corresponding axle load.
  const rollShare = frontLoad + suspension.frontRollBias;
  const frontTransfer = clamp((side * rollShare) / frontLoad, -0.42, 0.42);
  const rearTransfer = clamp(
    (side * (1 - rollShare)) / (1 - frontLoad),
    -0.42,
    0.42,
  );
  const resistance =
    v.rolling * road.rollingRes + 0.5 * rho * v.cdA * speed * speed * (1-(t.draft??0));
  const engineDrag =
    s.gear !== 0 ? (1 - s.gas) * (0.24 + (0.99 * s.rpm) / redline) * v.mass : 0;
  const brakeForce =
    s.brakePedal * (t.brakePower??1) *
    (0.68 + 0.32 * s.brakePedal) *
    Math.max(weight * 0.96, weight * 1.19 - resistance - engineDrag);
  const brakeDir = clamp(f / (dt * 15), -1, 1);
  let forceX = 0,
    forceY = 0,
    moment = 0;
  const mu =
    tires.peakGrip *
    road.grip * (t.roadGrip??1) *
    (easy ? 1.12 : pro ? 0.96 : 1) *
    (1 + (t.grip - 1) * clamp(1 - km / 95, 0, 1));
  const baseSlip = Math.max(3.2, speed);
  const frontSlip =
    Math.atan2(l + a * s.yawRate, baseSlip) -
    s.steerAngle * clamp(f / 3.2, -1, 1);
  const rearSlip = Math.atan2(l - b * s.yawRate, baseSlip);
  const stiffness = s.surface === "asphalt_wet" ? tires.wetStiffness : 1;
  const trail = clamp(-s.aLong / G, 0, 0.5) * (1 - s.brakePedal);
  // Front drive trades some bite for pull on exit and regains it on lift.
  const bite =
    tires.frontBite +
    trail * tires.trailBite -
    (v.drivetrain === "FWD" ? 0.065 * s.gas : 0);
  const frontGrip = -gripCurve(frontSlip * stiffness) * bite,
    rearGrip = -gripCurve(rearSlip * stiffness);
  // Give the steering axle room to turn under power. Front scrub opposes
  // travel as the tyre slides across its rolling direction at large lock.
  // Side velocity forced by a wall is already resolved by impact().
  const turn = clamp(Math.abs(s.steer) * 4, 0, 1);
  const frontScrub =
    Math.min(0.5, Math.abs(frontSlip), Math.abs(s.steerAngle)) *
    tires.cornerScrub *
    clamp(speed / 8, 0, 1) *
    (1 - highway) *
    (1 - hb) *
    clamp(1 - Math.abs(slip) * 3, 0, 1);
  let compression = 0;
  for (let j = 0; j < 4; j++) {
    const front = j < 2,
      left = (j & 1) === 0;
    const transfer = front ? frontTransfer : rearTransfer;
    const load =
      weight *
      (front ? frontLoad : 1 - frontLoad) *
      (left ? 0.5 + transfer : 0.5 - transfer);
    s.normalLoad[j] = load;
    const limit =
      mu * load * (1 - tires.loadSensitivity * ((load * 4) / weight - 1));
    const share = (front ? v.driveFront : 1 - v.driveFront) * 0.5;
    const demand = drive * share;
    const driveRatio = Math.abs(demand) / limit;
    const excess = Math.max(0, driveRatio - tires.tcsStart);
    const traction = v.tcs && excess > 0;
    const brake = brakeForce * (front ? 0.62 : 0.38) * 0.5;
    const abs = v.abs && brake > limit * tires.absStart && speed > 1.6;
    s.absActive ||= abs;
    s.tcsActive ||= traction;
    const pedalForce = traction
      ? Math.sign(demand) * softLimit(Math.abs(demand), limit, tires.tcsStart)
      : demand;
    const service = abs
      ? softLimit(brake, limit, tires.absStart) *
        (1 -
          0.035 *
            clamp(brake / limit - tires.absStart, 0, 1) *
            (1 + Math.sin(s.phase * 92)))
      : brake;
    const lock = Math.max(
      front ? 0 : hb,
      !v.abs && speed > 1.6 ? clamp((brake / limit - 0.93) * 4, 0, 1) : 0,
    );
    let fx =
      pedalForce -
      brakeDir * (service + (front ? 0 : hb * weight * tires.handbrakeForce));
    let fy = (front ? frontGrip : rearGrip) * limit * (1 - 0.89 * lock);
    // Blend combined slip through the friction circle without abrupt
    // switches between forward traction, steering and locked wheels.
    if (!traction) fy /= 1 + Math.min(2, excess * 0.7);
    const reserve =
      (pro ? 0 : easy ? 0.45 : 0.32) +
      (front ? (pro ? 0.28 : 0.2) * turn * s.gas * (1 - s.brakePedal) : 0);
    fx *= 1 - ((1 - lock) * reserve * Math.abs(fy)) / limit;
    const scale = Math.min(
      1,
      limit / Math.max(1, Math.sqrt(fx * fx + fy * fy)),
    );
    fx *= scale;
    fy *= scale;
    const spin = traction
      ? (0.085 * excess) / (excess + 0.08)
      : excess * t.spin * 0.37;
    const brakeSlip =
      (service / limit) * 0.065 +
      (abs ? 0.055 * clamp((brake / limit - tires.absStart) * 5, 0, 1) : 0);
    const wheelSlip = mix(clamp(spin - brakeSlip, -0.94, 1.4), -1, lock);
    s.longitudinalSlip[j] = wheelSlip;
    s.lateralSlip[j] = front ? frontSlip : rearSlip;
    const wheelSpeed = f + s.yawRate * (left ? 1 : -1) * v.trackWidth * 0.5;
    s.wheelSpinRad[j] +=
      (dt *
        (wheelSpeed * (1 + wheelSlip) +
          Math.sign(demand) * Math.max(0, wheelSlip) * 3)) /
      tireRadius;
    forceX += fx - (front ? Math.sign(f) * frontScrub * Math.abs(fy) : 0);
    forceY += fy;
    moment += fy * (front ? a : -b) + fx * (left ? 1 : -1) * v.trackWidth * 0.5;
    const target = clamp(
      0.42 + 0.38 * ((load * 4) / weight - 1) + (left ? 0.19 : 0.09) * s.rumble,
      0,
      1,
    );
    s.compressionRate[j] = spring(
      s.suspensionCompression[j],
      s.compressionRate[j],
      target,
      suspension.wheel,
    );
    s.suspensionCompression[j] += s.compressionRate[j] * dt;
    compression += s.suspensionCompression[j];
  }
  s.heave = (compression * 0.25 - 0.42) * 0.11;
  // At highway speeds a full lock request can saturate the front tires
  // before the rear axle unloads. Dampen body yaw and reserve lateral
  // authority for fast transitions, respecting surface and braking load.
  const assist =
    highway * (1 - hb) * (pro ? 0.34 : easy ? 1 : 0.84) * clamp(f / 10, 0, 1);
  const command = i.analog
    ? s.steer
    : s.steer * (0.56 + 0.44 * Math.abs(s.steer));
  const cornerLimit =
    mu * G * Math.sqrt(Math.max(0.1, 1 - (forceX / (weight * mu)) ** 2));
  const targetLat = command * cornerLimit;
  forceY = mix(
    forceY,
    targetLat * v.mass,
    assist * (s.steer * forceY < 0 ? 0.78 : 0.37 + 0.34 * Math.abs(s.steer)),
  );
  // Balance constrains sustained lateral force and heading together.
  if (bankAccel) forceY = clamp(forceY, -v.mass*bankAccel, v.mass*bankAccel);
  const scrub =
    assist *
    Math.abs(forceY / v.mass) *
    Math.min(0.4, Math.abs(slip) * 1.6 + Math.abs(s.steerAngle) * 0.8);
  const drag = Math.min(speed / dt, (resistance + engineDrag) / v.mass + scrub);
  let longitudinal =
    f +
    dt *
      (forceX / v.mass - Math.sign(f) * drag - slope * G * Math.min(1, speed));
  if (f * longitudinal < 0 && Math.abs(drive) < brakeForce + 1)
    longitudinal = 0;
  let lateral = l + (dt * forceY) / v.mass;
  const stability = (easy ? 5.2 : pro ? 1.3 : 3.5) * (1 - hb) * t.correction;
  const yawLimit = (mu * G * 1.12) / Math.max(4.2, speed);
  const yawTarget = clamp(
    (f * Math.tan(s.steerAngle)) / v.wheelbase,
    -yawLimit,
    yawLimit,
  );
  const yawAcc = moment / (v.mass * v.wheelbase * v.wheelbase * 0.21);
  // Damp the extra yaw impulse from a constrained lateral velocity
  // along a wall. Steering away still has full authority.
  const wallDamping = s.scrape > 0 && Math.abs(s.steer) < 0.02 ? 0.16 : 1;
  const slipDamp = Math.abs(i.steer) < 0.05 ? 2.2 : 0.8;
  s.yawRate +=
    dt *
    wallDamping *
    (yawAcc +
      (yawTarget - s.yawRate) * stability +
      slip * stability * slipDamp);
  // Follow the requested curvature while aligning the body with the
  // travel vector. Relax this when the player initiates a drift.
  const desiredYaw = targetLat / Math.max(8, speed) + slip * 3.8;
  s.yawRate = mix(s.yawRate, desiredYaw, dt * 24 * assist);
  s.yawRate = catchSlide(
    s.yawRate,
    slip,
    f,
    forceY / v.mass,
    highway,
    pro,
    easy,
  );
  if (bankAccel) {
    const balancedYaw = Math.min(bankAccel, cornerLimit) / Math.max(3, speed);
    s.yawRate = clamp(s.yawRate, -balancedYaw, balancedYaw);
  }
  // Kinematic blend eliminates the singular low-speed slip angle, including reverse.
  const crawl = clamp(1 - speed / 5, 0, 1);
  s.yawRate = mix(s.yawRate, yawTarget, crawl * 0.36);
  lateral = mix(lateral, b * s.yawRate, crawl * 0.3);
  if (!i.throttle && !i.brake && speed < 0.3 && Math.abs(lateral) < 0.3) {
    longitudinal = move(longitudinal, 0, dt * 1.8);
    lateral = move(lateral, 0, dt * 1.8);
    if (!longitudinal && !lateral) s.yawRate = 0;
  }
  s.aLong = mix(
    s.aLong,
    clamp((longitudinal - f) / dt, -15, 15),
    suspension.loadResponse,
  );
  s.aLat = mix(
    s.aLat,
    clamp(forceY / v.mass, -15, 15),
    suspension.loadResponse,
  );
  s.pitchRate = spring(
    s.bodyPitchRad,
    s.pitchRate,
    s.aLong * suspension.pitchGain,
    suspension.pitch,
  );
  s.rollRate = spring(
    s.bodyRollRad,
    s.rollRate,
    (s.aLat * suspension.rollGain / (t.stability??1)) / (1 + suspension.antiRoll),
    suspension.roll,
  );
  s.bodyPitchRad += s.pitchRate * dt;
  s.bodyRollRad += s.rollRate * dt;
  const roughness =
    s.surface === "curb"
      ? 1
      : s.surface === "grass"
        ? 0.48
        : s.surface === "gravel"
          ? 0.3
          : 0;
  s.rumble =
    roughness *
    Math.min(1, speed / 6) *
    (Math.sin(s.wheelSpin * 0.42) * 0.7 + Math.sin(s.wheelSpin * 0.91) * 0.3);
  s.suspensionPitch = slope + s.bodyPitchRad;
  s.suspensionRoll = bank + s.bodyRollRad + 0.004 * s.rumble;
  s.wheelSpin =
    (s.wheelSpinRad[0] +
      s.wheelSpinRad[1] +
      s.wheelSpinRad[2] +
      s.wheelSpinRad[3]) *
    0.25;
  s.yawRate = round(s.yawRate);
  s.yaw = round(s.yaw + s.yawRate * dt);
  s.vx = round(longitudinal * sin + lateral * cos);
  s.vz = round(-longitudinal * cos + lateral * sin);
  s.x = round(s.x + s.vx * dt);
  s.z = round(s.z + s.vz * dt);
  s.scrape = Math.max(0, s.scrape - dt);
  s.phase = round(s.phase + dt);
}

// The network, replay and checkpoint clock stays at 60 Hz. Query each
// contact after both 1/120 s integrations, including city building contacts.
export function stepCar(
  s: Vehicle,
  i: Input,
  q: Query,
  t: Tuning,
  v: VehicleSpec = official,
  surface?: Surface,
  contacts?: () => void,
) {
  let road = q(s.x, s.z);
  s.justShifted = null;
  s.absActive = false;
  s.tcsActive = false;
  s.hit = false;
  s.impactIntensity = 0;
  s.offThrottleLift = s.gas > 0.56 && i.throttle < 0.08 && s.lift < 0.1;
  s.lift = Math.max(0, s.gas - i.throttle, s.lift - 0.05);
  s.topSpeedKmh = v.topSpeedKmh;
  s.boosted = v.mode === "Sport" || v.mode === "Rally";
  for (let step = 0; step < 2; step++) {
    s.surface =
      surface ??
      (road.surface === "dirt"
        ? "gravel"
        : road.surface === "shoulder"
          ? "curb"
          : "grass");
    integrate(s, i, t, v, step === 0, road.bank, road.slope);
    road = q(s.x, s.z);
    const limit = road.width + 4.5;
    if (Math.abs(road.d) > limit) {
      const side = Math.sign(road.d),
        nx = Math.cos(road.h) * side,
        nz = Math.sin(road.h) * side;
      s.x = round(road.cx + nx * (limit - 0.01));
      s.z = round(road.cz + nz * (limit - 0.01));
      impact(s, -nx, -nz);
    }
    contacts?.();
    s.y = round(road.y);
  }
  const sin = Math.sin(s.yaw),
    cos = Math.cos(s.yaw);
  const forward = s.vx * sin - s.vz * cos,
    lateral = s.vx * cos + s.vz * sin;
  s.forwardSpeedKmh = round(forward * 3.6);
  s.speedMs = round(Math.sqrt(s.vx * s.vx + s.vz * s.vz));
  s.speedKmh = round(s.speedMs * 3.6);
  s.slipAngleDeg = round(
    Math.atan2(lateral, Math.max(2, Math.abs(forward))) / rad,
  );
  s.driftIntensity =
    clamp((Math.abs(s.slipAngleDeg) - 4) / 23, 0, 1) *
    clamp((s.speedMs - 1) / 6, 0, 1);
  s.isDrifting = s.driftIntensity > 0.17;
  // Axle scrub also detects understeer and wheel lock without body drift.
  const rolling = clamp((s.speedMs - 2) / 8, 0, 1);
  const longitudinal = s.longitudinalSlip;
  s.rearScrub =
    rolling * axleScrub(s.lateralSlip[2], longitudinal[2], longitudinal[3]);
  s.tireSlip = Math.max(
    s.rearScrub,
    rolling * axleScrub(s.lateralSlip[0], longitudinal[0], longitudinal[1]),
  );
  return road;
}
