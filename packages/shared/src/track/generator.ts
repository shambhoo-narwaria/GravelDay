import { angle, clamp, mix, random, round } from "../prng";
import { stage, type Stage } from "./archive";
import type { TrackData, Position } from "./schema";
const tau = Math.PI * 2;
export const distance = (a: Position, b: Position) =>
  Math.hypot(a.x - b.x, a.z - b.z);
function cubic(a: number, b: number, c: number, d: number, t: number) {
  return (
    b +
    0.5 *
      t *
      (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
  );
}
export function spline(
  meta: Stage,
  nodes: Position[],
  rolling = false,
): TrackData {
  const m = nodes.length,
    n = 512,
    dense: Position[] = [],
    arc = [0];
  for (let i = 0; i < m; i++) {
    const [a, b, c, d] = [-1, 0, 1, 2].map((j) => nodes[(i + j + m) % m]);
    for (let k = 0; k < 32; k++) {
      const f = (axis: keyof Position) =>
        cubic(a[axis], b[axis], c[axis], d[axis], k / 32);
      dense.push({ x: f("x"), y: f("y"), z: f("z") });
    }
  }
  dense.push(dense[0]);
  for (let i = 1; i < dense.length; i++)
    arc.push(arc[i - 1] + distance(dense[i], dense[i - 1]));
  const length = round(arc[arc.length - 1]),
    ds = length / n;
  let j = 1;
  const points = Array.from({ length: n }, (_, i) => {
    const t = i * ds;
    while (arc[j] < t) j++;
    const f = (k: keyof Position) =>
      round(
        mix(
          dense[j - 1][k],
          dense[j][k],
          (t - arc[j - 1]) / (arc[j] - arc[j - 1] || 1),
        ),
      );
    const a = (i * tau) / n;
    return {
      x: f("x"),
      z: f("z"),
      y: rolling
        ? round(22 + 11 * Math.sin(a + (meta.seed % 13)) + 4 * Math.cos(2 * a))
        : f("y"),
      width: round(6.3 + 0.6 * Math.sin(3 * a)),
      h: 0,
      curve: 0,
      bank: 0,
    };
  });
  points.forEach((p, i) => {
    const a = points[(i + n - 1) % n],
      b = points[(i + 1) % n];
    p.h = round(Math.atan2(b.x - a.x, a.z - b.z));
  });
  points.forEach((p, i) => {
    p.curve = round(
      angle(points[(i + 1) % n].h - points[(i + n - 1) % n].h) / (2 * ds),
    );
    p.bank = round(clamp(-p.curve * 3.5, -0.104, 0.104));
  });
  return { ...meta, length, points };
}
// With uniform samples, the half-step safety margin also protects the space between samples.
export function validateTrack(track: TrackData, daily = true) {
  const { points: p, length } = track,
    n = p.length,
    ds = length / n;
  if (
    !Number.isFinite(ds) ||
    ds <= 0 ||
    (daily && (length < 1100 || length > 1700))
  )
    throw Error("Invalid length");
  for (let i = 0; i < n; i++) {
    const a = p[i],
      b = p[(i + 1) % n],
      c = p[(i + n - 1) % n];
    if (Math.abs(b.y - a.y) > 0.12 * distance(a, b))
      throw Error("Slope over 12%");
    if (
      Math.abs(
        angle(
          Math.atan2(b.x - a.x, a.z - b.z) - Math.atan2(a.x - c.x, c.z - a.z),
        ),
      ) >
      ds / 18
    )
      throw Error("Turn radius under 18 m");
    for (let j = i + 1; j < n; j++) {
      if (Math.min(j - i, n - j + i) * ds < 70) continue;
      const dx = a.x - p[j].x,
        dz = a.z - p[j].z;
      if (dx * dx + dz * dz < (45 + ds) ** 2)
        throw Error("Insufficient clearance");
    }
  }
}
export function generate(meta: Stage = stage()): TrackData {
  const r = random(meta.seed),
    n = 14 + Math.floor(r() * 9),
    base = 178 + r() * 44;
  const noise = Array.from({ length: n }, () => r() - 0.5);
  for (let tries = 0; tries < 24; tries++) {
    const nodes = noise.map((v, i) => {
      const a = (i / n) * tau,
        amount = tries < 12 ? 1 : (24 - tries) / 12;
      const radius = clamp(
        base +
          amount *
            (v * 96 +
              noise[(i + n - 1) % n] * 32 +
              noise[(i + 1) % n] * 32 +
              18 * Math.sin(a * 3) +
              16 * (r() - 0.5)),
        140,
        340,
      );
      return { x: Math.cos(a) * radius, z: -Math.sin(a) * radius, y: 0 };
    });
    const track = spline(meta, nodes, true);
    try {
      validateTrack(track);
      return track;
    } catch {
      continue;
    }
  }
  throw Error("Track generation failed");
}
