import { angle, height, mix, type TrackData } from "@gravelday/shared";
import { landmarkT, nightlife } from "./nightlifeCatalog";

export type Pose = {
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale: number;
};
export function sample(track: TrackData, t: number) {
  const p = track.points,
    f = (((t % 1) + 1) % 1) * p.length,
    i = Math.floor(f);
  const a = p[i],
    b = p[(i + 1) % p.length],
    u = f - i;
  return {
    x: mix(a.x, b.x, u),
    z: mix(a.z, b.z, u),
    y: mix(a.y, b.y, u),
    width: mix(a.width, b.width, u),
    bank: mix(a.bank, b.bank, u),
    h: a.h + angle(b.h - a.h) * u,
  };
}
export function roadside(
  track: TrackData,
  t: number,
  side: number,
  d: number,
  turn = 0,
): Pose {
  const a = sample(track, t);
  const offset = side * d;
  return {
    x: a.x + Math.cos(a.h) * offset,
    y: height(a, side * Math.min(d, 12)),
    z: a.z + Math.sin(a.h) * offset,
    yaw: -a.h - side * turn,
    scale: 1,
  };
}

export type Footprint = Pose & { w: number; d: number };
export function clearOfRoad(track: TrackData, lot: Footprint) {
  const c = Math.cos(lot.yaw),
    s = Math.sin(lot.yaw);
  // Half a sample's length covers the unseen part of the road between samples.
  const margin = 4.5 + 1.1 + track.length / (2 * track.points.length);
  for (const p of track.points) {
    const x = p.x - lot.x,
      z = p.z - lot.z;
    const dx = Math.max(0, Math.abs(c * x - s * z) - lot.w * lot.scale);
    const dz = Math.max(0, Math.abs(s * x + c * z) - lot.d * lot.scale);
    if (dx * dx + dz * dz < (p.width + margin) ** 2) return false;
  }
  return true;
}
export function separated(a: Footprint, b: Footprint) {
  for (const ref of [a, b]) {
    const c = Math.cos(ref.yaw),
      s = Math.sin(ref.yaw);
    const x = b.x - a.x,
      z = b.z - a.z;
    const other = ref === a ? b : a;
    const u = Math.abs(Math.cos(other.yaw - ref.yaw)),
      v = Math.abs(Math.sin(other.yaw - ref.yaw));
    if (
      Math.abs(c * x - s * z) >
        ref.w * ref.scale + (other.w * u + other.d * v) * other.scale + 0.15 ||
      Math.abs(s * x + c * z) >
        ref.d * ref.scale + (other.d * u + other.w * v) * other.scale + 0.15
    )
      return true;
  }
  return false;
}

export function planLots(track: TrackData) {
  const used: Footprint[] = [];
  const fit = (candidates: Pose[], w: number, d: number) => {
    const initial = Math.min(1, track.length / 880);
    for (let scale = initial; scale > 0.08; scale *= 0.9) {
      for (const pos of candidates) {
        const lot = { ...pos, scale, w, d };
        if (clearOfRoad(track, lot) && used.every((b) => separated(lot, b))) {
          used.push(lot);
          return lot;
        }
      }
    }
    throw new Error("No clear roadside space");
  };
  // Signs have priority. Keep each at its exact station, even on a hairpin.
  const signs = nightlife.map((_, i) => {
    const t = landmarkT(i),
      side = i % 2 ? 1 : -1;
    const sign = fit(
      [18.3, 19.5, 17, 16, 15].map((d) => roadside(track, t, side, d, 0.52)),
      4.6,
      0.24,
    );
    return { t, side, sign };
  });
  function building(t: number, side: number) {
    const candidates: Pose[] = [];
    for (const advance of [13, 16, 19, 10, -15, -19]) {
      const f = t + (advance * Math.min(1, track.length / 880)) / track.length;
      for (const d of [22, 24, 20, 26, 18])
        candidates.push(roadside(track, f, side, d, 1.31));
    }
    return fit(candidates, 11.5, 6);
  }
  const spots = signs.map((s) => ({ ...s, building: building(s.t, s.side) }));
  const start = fit(
    [0.016, 0.012, 0.009, 0.007, -0.006].flatMap((t) =>
      [22, 24, 20, 26].map((d) => roadside(track, t, 1, d, 1.45)),
    ),
    11.5,
    6,
  );
  const districtSign = fit(
    [0.021, 0.026, 0.013, -0.012].flatMap((t) =>
      [17.8, 19, 16].map((d) => roadside(track, t, -1, d, 0.56)),
    ),
    4.6,
    0.24,
  );
  const free = (lot: Footprint) =>
    clearOfRoad(track, lot) && used.every((o) => separated(o, lot));
  // Check both ends together so a pole or bridge footing cannot intrude
  // into a sign, a building, or the far side of a hairpin.
  function span(t: number, offset: number, w: number, d: number) {
    for (let step = 0; step <= 48; step++) {
      const u = t + (Math.ceil(step / 2) * (step % 2 ? 1 : -1)) / track.length;
      const ends = [-1, 1].map((s) => ({
        ...roadside(track, u, s, offset),
        w,
        d,
      }));
      if (ends.every(free)) {
        used.push(...ends);
        return roadside(track, u, 1, 0);
      }
    }
  }
  const bridge = span(
    spots[2].t + Math.min(0.024, 29 / track.length),
    15.25,
    0.86,
    2.34,
  );
  const arches = [0.022, 0.095, 0.378, 0.514, 0.67, 0.877, 0.983]
    .map((t) => span(t, 14.5, 0.12, 0.12))
    .filter((p): p is Pose => !!p);
  const lamps: (Footprint & { side: number })[] = [];
  for (let i = 0; i < 32; i++) {
    const side = i % 2 ? 1 : -1;
    const target = (i + 0.5) / 32;
    tryOffsets: for (const delta of [
      0, 3, -3, 6, -6, 9, -9, 12, -12, 15, -15,
    ]) {
      for (const d of [16.65, 17.95, 19.25]) {
        const lot = {
          ...roadside(track, target + delta / track.length, side, d, 0.37),
          w: 1.96,
          d: 0.35,
          side,
        };
        if (
          free(lot) &&
          signs.every((s) => Math.hypot(lot.x - s.sign.x, lot.z - s.sign.z) > 8)
        ) {
          lamps.push(lot);
          used.push(lot);
          break tryOffsets;
        }
      }
    }
  }
  return { spots, start, districtSign, used, bridge, arches, lamps, free };
}
