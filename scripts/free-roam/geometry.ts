import {
  extent,
  nearest,
  pointIn,
  type Bounds,
  type Line,
  type XY,
} from "../../apps/web/src/engine/freeRoam/mapData";
export const round = (v: number) => Math.round(v * 10) / 10;
export const originLat = 13.04,
  originLon = 77.6;
export const project = (lat: number, lon: number) => ({
  x: round(
    (lon - originLon) * 111319.49 * Math.cos((originLat * Math.PI) / 180),
  ),
  z: round((originLat - lat) * 110631),
});
export function simplify(p: Line, tol: number) {
  if (p.length < 6) return p;
  const out = [p[0], p[1]];
  function split(i: number, j: number) {
    let k = 0,
      max = tol * tol;
    const dx = p[j] - p[i],
      dz = p[j + 1] - p[i + 1],
      len = dx * dx + dz * dz || 1;
    for (let u = i + 2; u < j; u += 2) {
      const x = p[u] - p[i],
        z = p[u + 1] - p[i + 1],
        v = Math.max(0, Math.min(1, (x * dx + z * dz) / len)),
        d = (x - v * dx) ** 2 + (z - v * dz) ** 2;
      if (d > max) {
        max = d;
        k = u;
      }
    }
    if (k) {
      split(i, k);
      out.push(p[k], p[k + 1]);
      split(k, j);
    }
  }
  split(0, p.length - 2);
  out.push(...p.slice(-2));
  return out;
}
export function centroid(p: Line) {
  let twice = 0,
    x = 0,
    z = 0;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const a = p[j] * p[i + 1] - p[j + 1] * p[i];
    twice += a;
    x += a * (p[i] + p[j]);
    z += a * (p[i + 1] + p[j + 1]);
  }
  return {
    x: twice ? round(x / (3 * twice)) : p[0],
    z: twice ? round(z / (3 * twice)) : p[1],
    area: Math.abs(twice) * 0.5,
  };
}
// Sutherland–Hodgman for areas, Liang–Barsky for individual road segments.
export function clipRing(p: Line, b: Bounds) {
  for (const [axis, value, sign] of [
    [0, b.minX, 1],
    [0, b.maxX, -1],
    [1, b.minZ, 1],
    [1, b.maxZ, -1],
  ]) {
    const out: Line[] = [];
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
      const a = p[j + axis] - value,
        c = p[i + axis] - value;
      if (a * sign >= 0 !== c * sign >= 0) {
        const v = a / (a - c);
        out.push([
          round(p[j] + (p[i] - p[j]) * v),
          round(p[j + 1] + (p[i + 1] - p[j + 1]) * v),
        ]);
      }
      if (c * sign >= 0) out.push([p[i], p[i + 1]]);
    }
    p = out.flat();
  }
  return p;
}
export function clipLine(p: Line, b: Bounds) {
  const lines: Line[] = [];
  for (let i = 2; i < p.length; i += 2) {
    const x = p[i - 2],
      z = p[i - 1],
      dx = p[i] - x,
      dz = p[i + 1] - z;
    let lo = 0,
      hi = 1;
    for (const [s, t] of [
      [-dx, x - b.minX],
      [dx, b.maxX - x],
      [-dz, z - b.minZ],
      [dz, b.maxZ - z],
    ]) {
      if (!s) {
        if (t < 0) hi = -1;
      } else if (s < 0) lo = Math.max(lo, t / s);
      else hi = Math.min(hi, t / s);
    }
    if (lo >= hi) continue;
    const a = round(x + dx * lo),
      c = round(z + dz * lo),
      d = round(x + dx * hi),
      e = round(z + dz * hi);
    if (a === d && c === e) continue;
    const last = lines.at(-1);
    if (last && last.at(-2) === a && last.at(-1) === c) last.push(d, e);
    else lines.push([a, c, d, e]);
  }
  return lines;
}
export function overlaps(p: Line, line: Line, r: number) {
  if (
    pointIn(p, line[0], line[1]) ||
    nearest(p, { x: line[0], z: line[1] }, true).distance < r ||
    nearest(p, { x: line[2], z: line[3] }, true).distance < r
  )
    return true;
  const [x, z, u, v] = line,
    dx = u - x,
    dz = v - z;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    if (nearest(line, { x: p[i], z: p[i + 1] }).distance < r) return true;
    const ax = p[i] - p[j],
      az = p[i + 1] - p[j + 1],
      den = dx * az - dz * ax;
    if (!den) continue;
    const t = ((p[j] - x) * az - (p[j + 1] - z) * ax) / den,
      s = ((p[j] - x) * dz - (p[j + 1] - z) * dx) / den;
    if (t >= 0 && t <= 1 && s >= 0 && s <= 1) return true;
  }
  return false;
}
export function eachCell(
  b: Bounds,
  size: number,
  cb: (k: string) => void,
  pad = 0,
) {
  for (
    let x = Math.floor((b.minX - pad) / size);
    x <= Math.floor((b.maxX + pad) / size);
    x++
  )
    for (
      let z = Math.floor((b.minZ - pad) / size);
      z <= Math.floor((b.maxZ + pad) / size);
      z++
    )
      cb(x + "_" + z);
}
export function bboxOf(at: XY, r: number) {
  return extent([at.x - r, at.z - r, at.x + r, at.z + r]);
}
