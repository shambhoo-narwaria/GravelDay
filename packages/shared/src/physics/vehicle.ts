import { FIXED_DT as dt } from "../constants";
import { clamp, mix, round, angle } from "../prng";
import type { Point } from "../track/schema";
import type { Query } from "../track/query";
import type { Input } from "../types";
import type { Tuning } from "./tuning";
export const spawn = (p: Point) => ({
  x: p.x,
  y: p.y,
  z: p.z,
  yaw: p.h,
  vx: 0,
  vz: 0,
  yawRate: 0,
  steerAngle: 0,
  gear: 1,
  rpm: 950,
  wheelSpin: 0,
  slipAngleDeg: 0,
  forwardSpeedKmh: 0,
  isGrounded: true,
  suspensionPitch: 0,
  suspensionRoll: p.bank,
  lift: 0,
  gas: 0,
  hit: false,
  braking: false,
});
export type Vehicle = ReturnType<typeof spawn>;
export type PerformanceLimits = {
  engineScale?: number;
  dragScale?: number;
  maxForwardSpeedMps?: number;
};
export function stepCar(
  s: Vehicle,
  i: Input,
  q: Query,
  t: Tuning,
  performance: PerformanceLimits = {},
) {
  const road = q(s.x, s.z),
    sin = Math.sin(s.yaw),
    cos = Math.cos(s.yaw);
  let f = s.vx * sin - s.vz * cos,
    l = s.vx * cos + s.vz * sin;
  const speed = Math.abs(f),
    km = speed * 3.6,
    hb = i.handbrake;
  const [grip, drag] =
    road.surface === "dirt"
      ? [1, 0.018]
      : road.surface === "shoulder"
        ? [0.82, 0.09]
        : [0.58, 0.35];
  s.lift = round(Math.max(0, s.gas - i.throttle, s.lift - 0.035));
  s.gas = i.throttle;
  const weight = Math.max(s.lift, i.brake) * Math.min(speed / 10, 1);
  s.steerAngle = round(mix(s.steerAngle, i.steer * 0.5, 0.24));
  const sliding = clamp(Math.abs(l) / 5, 0, 1),
    low = clamp(1 - km / 95, 0, 1) * sliding;
  const launch = clamp(1 - km / 35, 0, 1);
  const drive =
    i.throttle *
    (f < -0.5
      ? 17
      : (11.4 - 0.092 * speed) *
        t.engine *
        (performance.engineScale ?? 1) *
        (1 + low * (t.torque - 1)) *
        (1 + low * (t.grip - 1)) *
        (1 - launch * t.spin * 0.06));
  const brake = i.brake * (f > 0.25 ? 18 : 6 * clamp(1 + f / 11, 0, 1));
  const accel =
    (drive - brake) * grip -
    f *
      ((drag + 0.0042 * speed + hb * 1.6) *
        (performance.dragScale ?? 1)) -
    road.slope * 6 * Math.min(1, speed);
  f = clamp(
    f + accel * dt,
    -12,
    performance.maxForwardSpeedMps ?? 52,
  );
  const target =
    s.steerAngle *
    2 *
    clamp(f / 8, -1, 1) *
    (1.54 - 0.014 * speed) *
    (1 + weight * 0.22 + hb * 0.56);
  // The axles see opposite lateral velocities as the body rotates.
  const front =
    -13 *
    grip *
    Math.tanh((l + 1.25 * (s.yawRate - target)) / 3.8) *
    (1 + 0.16 * weight);
  const rear =
    -14 *
    grip *
    Math.tanh((l - 1.25 * s.yawRate) / 3.8) *
    (1 - 0.32 * weight - 0.88 * hb);
  const stability = t.correction * i.throttle * sliding * (1 - hb);
  s.yawRate = round(
    s.yawRate +
      dt *
        ((target - s.yawRate) * (8 + grip * 4) +
          (front - rear) * 0.085 +
          stability * l * 0.32),
  );
  l += (front + rear - l * (1 + stability * 1.4)) * dt;
  s.yaw = round(s.yaw + dt * s.yawRate);
  s.vx = f * sin + l * cos;
  s.vz = -f * cos + l * sin;
  s.x += s.vx * dt;
  s.z += s.vz * dt;
  const next = q(s.x, s.z),
    limit = next.width + 4.5;
  s.hit = Math.abs(next.d) > limit;
  if (s.hit) {
    const side = Math.sign(next.d),
      nx = Math.cos(next.h),
      nz = Math.sin(next.h);
    const cross = s.vx * nx + s.vz * nz,
      along = (s.vx * nz - s.vz * nx) * 0.78;
    s.x = next.cx + nx * limit * side;
    s.z = next.cz + nz * limit * side;
    s.vx = along * nz - cross * 0.22 * nx;
    s.vz = -along * nx - cross * 0.22 * nz;
    s.yaw = round(s.yaw + angle(next.h - s.yaw) * 0.32 - side * 0.075);
  }
  s.x = round(s.x);
  s.z = round(s.z);
  s.vx = round(s.vx);
  s.vz = round(s.vz);
  s.y = round(next.y);
  s.forwardSpeedKmh = round(f * 3.6);
  s.slipAngleDeg = round((Math.atan2(l, Math.max(2, speed)) * 180) / Math.PI);
  const shifts = [35, 39, 67, 96, 125, 152, 189];
  if (f < -0.25) s.gear = 0;
  else if (s.gear === 0) s.gear = 1;
  else if (km > shifts[s.gear] && s.gear < 6) s.gear++;
  else if (
    s.gear > 1 &&
    km <
      shifts[s.gear - 1] *
        (0.77 + (Math.abs(s.slipAngleDeg) > 12 ? 0.095 * t.downshift : 0))
  )
    s.gear--;
  s.rpm = round(
    mix(
      s.rpm,
      clamp(
        950 +
          (km / shifts[s.gear]) * 6400 +
          launch * i.throttle * t.spin * 2200,
        950,
        8000,
      ),
      0.24,
    ),
  );
  s.wheelSpin = round(
    s.wheelSpin + ((f + launch * i.throttle * t.spin * 5) * dt) / 0.34,
  );
  s.suspensionPitch = round(
    mix(s.suspensionPitch, next.slope + accel * 0.002, 0.13),
  );
  s.suspensionRoll = round(
    mix(s.suspensionRoll, next.bank + s.yawRate * f * 0.003, 0.12),
  );
  s.braking = !!(i.brake || hb);
  return next;
}
