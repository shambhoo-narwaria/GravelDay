import { clamp, mix, angle } from "../prng";
import type { Point, TrackData } from "./schema";
export const height = (p: Pick<Point, "y" | "bank" | "width">, d: number) =>
  p.y + p.bank * d - 0.11 * Math.min(1, (d / p.width) ** 2);
export function trackQuery(t: TrackData) {
  const grid = new Map<number, number[]>(),
    p = t.points,
    n = p.length,
    cell = 24;
  const key = (x: number, z: number) =>
    Math.floor(x / cell) * 65536 + Math.floor(z / cell);
  p.forEach((a, i) => {
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++) {
        const k = key(a.x + cell * dx, a.z + cell * dz);
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k)!.push(i);
      }
  });
  const all = p.map((_, i) => i);
  return (x: number, z: number) => {
    let best = Infinity,
      index = 0,
      u = 0;
    for (const i of grid.get(key(x, z)) ?? all) {
      const a = p[i],
        b = p[(i + 1) % n],
        dx = b.x - a.x,
        dz = b.z - a.z;
      const f = clamp(
        ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz),
        0,
        1,
      );
      const dist = (x - a.x - f * dx) ** 2 + (z - a.z - f * dz) ** 2;
      if (dist < best) {
        best = dist;
        index = i;
        u = f;
      }
    }
    const a = p[index],
      b = p[(index + 1) % n],
      h = a.h + angle(b.h - a.h) * u;
    const cx = mix(a.x, b.x, u),
      cz = mix(a.z, b.z, u),
      d = (x - cx) * Math.cos(h) + (z - cz) * Math.sin(h);
    const width = mix(a.width, b.width, u),
      bank = mix(a.bank, b.bank, u),
      slope = ((b.y - a.y) * n) / t.length;
    const y = height({ width, bank, y: mix(a.y, b.y, u) }, d);
    const side = bank - (Math.abs(d) < width ? (0.22 * d) / width ** 2 : 0),
      len = Math.hypot(1, side, slope);
    return {
      index,
      t: (index + u) / n,
      cx,
      cz,
      h,
      y,
      d,
      width,
      bank,
      slope,
      curve: mix(a.curve, b.curve, u),
      normal: {
        x: (-Math.cos(h) * side - Math.sin(h) * slope) / len,
        y: 1 / len,
        z: (Math.cos(h) * slope - Math.sin(h) * side) / len,
      },
      surface:
        Math.abs(d) <= width
          ? ("dirt" as const)
          : Math.abs(d) <= width + 2
            ? ("shoulder" as const)
            : ("offtrack" as const),
    };
  };
}
export type Query = ReturnType<typeof trackQuery>;
