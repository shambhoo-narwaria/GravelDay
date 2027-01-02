import { angle, clamp, type Vehicle } from "@gravelday/shared";
import type { Driver } from "./TrafficFlow";

// Loaded mass (kg), contact radius (m), acceleration and braking (m/s²).
export const feel = {
  impactCooldown: 0.16,
  glass: 0.46,
  hitstop: 0.033,
  heavy: 0.72,
  spinLimit: 0.55,
  passGap: 1.12,
  passMin: 13,
  comboTime: 3.4,
  drafting: true,
  draftDrag: 0.08,
  wetGrip: 0.77,
  paintGrip: 0.84,
  shoulderGrip: 0.78,
  curbKick: 0.16,
  haptic: 1,
  trauma: 1,
  sparksMobile: 42,
  sparksDesktop: 94,
};
export type Strike = {
  x: number;
  z: number;
  nx: number;
  nz: number;
  power: number;
  slide: number;
  target: Driver;
  kind: Driver["kind"];
};
export type ContactHook = (strike: Strike) => void;
export const dynamics = {
  bike: { mass: 235, radius: 0.37, accel: 3.4, brake: 5.7, corner: 4.2 },
  auto: { mass: 540, radius: 0.68, accel: 2.2, brake: 4.6, corner: 2.7 },
  car: { mass: 1380, radius: 0.86, accel: 2.75, brake: 6.1, corner: 3.6 },
  bus: { mass: 11500, radius: 1.16, accel: 1.45, brake: 4.2, corner: 2.2 },
};
export function motion() {
  return {
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
    turn: 0,
    spin: 0,
    lean: 0,
    lane: 0,
    hold: 0,
    accel: 0,
    cooldown: 0,
    fall: 0,
  };
}
function state(v: Driver) {
  return (v.motion ??= motion());
}

// Keep route progress separate from the sprung displacement after a shunt.
export function recover(v: Driver, previousYaw: number, dt: number) {
  const m = state(v);
  m.hold = Math.max(0, m.hold - dt);
  const rate = angle(v.yaw - (previousYaw - m.turn)) / Math.max(dt, 0.001);
  const target =
    clamp((rate * v.speed) / 9.81, -0.42, 0.42) *
    (v.kind === "bike" ? -1 : 0.055);
  m.lean += (target - m.lean) * Math.min(1, dt * 8);
  m.vx -= dt * (15 * m.x + 7 * m.vx);
  m.vz -= dt * (15 * m.z + 7 * m.vz);
  m.spin -= dt * (19 * m.turn + 7 * m.spin);
  m.x += m.vx * dt;
  m.z += m.vz * dt;
  m.turn += m.spin * dt;
  v.x += m.x;
  v.z += m.z;
  v.yaw += m.turn;
}
function displace(v: Driver, x: number, z: number) {
  const m = state(v);
  v.x += x;
  v.z += z;
  // Fold a forward push into route distance instead of springing back into
  // the following car. Keep side deflection and backward motion temporary.
  if (v.role) {
    m.x += x;
    m.z += z;
    return;
  }
  if (v.parked) {
    v.detach?.();
    v.detach = undefined;
    return;
  }
  const heading = v.path[v.index].yaw;
  const along = Math.max(0, x * Math.sin(heading) - z * Math.cos(heading));
  v.at += along;
  m.x += x - along * Math.sin(heading);
  m.z += z + along * Math.cos(heading);
}
function kick(v: Driver, x: number, z: number, spin: number, closing: number) {
  const m = state(v);
  if (v.parked) {
    m.vx = clamp(m.vx + x, -11, 11);
    m.vz = clamp(m.vz + z, -11, 11);
    m.spin = clamp(m.spin + spin, -3, 3);
    return;
  }
  if (v.kind === "bike" && closing > 4)
    m.fall = Math.sign(spin || x || 1) * Math.min(1.12, closing * 0.053);
  const along = x * Math.sin(v.yaw) - z * Math.cos(v.yaw);
  const speed = clamp(v.speed + along, 0, Math.max(v.speed, v.cruise + 7));
  const delta = speed - v.speed;
  v.speed = speed;
  m.vx = clamp(m.vx + x - delta * Math.sin(v.yaw), -8, 8);
  m.vz = clamp(m.vz + z + delta * Math.cos(v.yaw), -8, 8);
  m.spin = clamp(m.spin + spin, -2, 2);
  if (closing > 0.8) {
    m.hold = Math.max(m.hold, Math.min(0.85, closing * 0.055));
    v.brake = true;
  }
}

// Closest points on two oriented capsules. Clamp the unconstrained line
// solution to each segment, then reproject for parallel / end contacts.
export function collide(
  a: Vehicle | Driver,
  b: Driver,
  ma: number,
  lengthA: number,
  lengthB: number,
  hook?: ContactHook,
  playerRadius = 0.92,
) {
  if (Math.abs((a.y ?? 0) - (b.y ?? 0)) > 2.5) return;
  const x = a.x - b.x,
    z = a.z - b.z;
  const reach = (lengthA + lengthB) * 0.5;
  if (x * x + z * z > reach * reach) return;
  const player = "yawRate" in a;
  const ra = player ? playerRadius : dynamics[a.kind].radius,
    rb = dynamics[b.kind].radius;
  const ax = Math.sin(a.yaw),
    az = -Math.cos(a.yaw),
    bx = Math.sin(b.yaw),
    bz = -Math.cos(b.yaw);
  const ha = lengthA / 2 - ra,
    hb = lengthB / 2 - rb;
  const dot = ax * bx + az * bz,
    pa = x * ax + z * az,
    pb = x * bx + z * bz;
  const det = 1 - dot * dot;
  let sa = det > 1e-6 ? clamp((dot * pb - pa) / det, -ha, ha) : 0;
  const sb = clamp(pb + dot * sa, -hb, hb);
  sa = clamp(dot * sb - pa, -ha, ha);
  const dx = x + ax * sa - bx * sb,
    dz = z + az * sa - bz * sb;
  const distance = Math.hypot(dx, dz);
  if (distance >= ra + rb) return;
  const fallback = Math.hypot(x, z);
  const nx = distance > 1e-6 ? dx / distance : fallback ? x / fallback : -ax;
  const nz = distance > 1e-6 ? dz / distance : fallback ? z / fallback : -az;
  const mb = dynamics[b.kind].mass,
    share = mb / (ma + mb);
  const depth = ra + rb - distance + 0.002;
  if (player) {
    a.x += nx * depth * share;
    a.z += nz * depth * share;
  } else displace(a, nx * depth * share, nz * depth * share);
  displace(b, -nx * depth * (1 - share), -nz * depth * (1 - share));
  const bm = state(b);
  const vx =
    (player ? a.vx : a.speed * ax + state(a).vx) - b.speed * bx - bm.vx;
  const vz =
    (player ? a.vz : a.speed * az + state(a).vz) - b.speed * bz - bm.vz;
  const closing = -(vx * nx + vz * nz);
  const slide = Math.abs(vx * nz - vz * nx);
  const power = clamp(((closing - 0.8) * Math.sqrt(share)) / 17, 0, 1);
  const px = b.x + bx * sb + nx * rb,
    pz = b.z + bz * sb + nz * rb;
  if (closing >= 0 && (power > 0.025 || slide > 3) && bm.cooldown <= 0) {
    bm.cooldown = feel.impactCooldown;
    record(b, px, pz, power);
    if (!player) record(a, px, pz, power);
    else
      hook?.({ x: px, z: pz, nx, nz, power, slide, target: b, kind: b.kind });
  }
  if (closing <= 0) return;
  // Very little rebound at parking speed. Limit tangential losses on scrapes.
  const impulse = closing * (1 + clamp((closing - 1) * 0.012, 0, 0.13));
  const friction = clamp(vx * nz - vz * nx, -0.16 * closing, 0.16 * closing);
  const ix = nx * impulse - nz * friction,
    iz = nz * impulse + nx * friction;
  const spinA = (sa * (ax * iz - az * ix) * share * 1.6) / (lengthA * lengthA);
  const spinB =
    (sb * (bz * ix - bx * iz) * (1 - share) * 1.6) / (lengthB * lengthB);
  kick(b, -ix * (1 - share), -iz * (1 - share), spinB, closing);
  if (player) {
    a.vx += ix * share;
    a.vz += iz * share;
    a.yawRate += clamp(spinA, -feel.spinLimit, feel.spinLimit);
    const severity = clamp((closing * share - 0.35) / 19, 0, 1);
    if (severity > 0) {
      a.hit = true;
      a.impactIntensity = Math.max(a.impactIntensity, severity);
      a.pitchRate += clamp((ix * ax + iz * az) * share * 0.03, -0.58, 0.58);
      a.rollRate += clamp((ax * iz - az * ix) * share * 0.035, -0.6, 0.6);
    }
  } else kick(a, ix * share, iz * share, spinA, closing);
}

function record(v: Driver, x: number, z: number, power: number) {
  const dx = x - v.x,
    dz = z - v.z;
  const level = Math.min(1, power * (v.kind === "bus" ? 0.68 : 1.22));
  if (level < 0.045 || level < (v.dent?.level ?? 0) * 0.8) return;
  v.dent = {
    x: dx * Math.cos(v.yaw) + dz * Math.sin(v.yaw),
    z: dz * Math.cos(v.yaw) - dx * Math.sin(v.yaw),
    level: Math.min(1, level + 0.22 * (v.dent?.level ?? 0)),
  };
}
export function moveParked(v: Driver, dt: number) {
  const m = v.motion;
  if (!m) return;
  m.cooldown = Math.max(0, m.cooldown - dt);
  const drag = Math.max(0, 1 - dt * 2.65);
  m.vx *= drag;
  m.vz *= drag;
  m.spin *= drag;
  v.x += m.vx * dt;
  v.z += m.vz * dt;
  v.yaw += m.spin * dt;
}
