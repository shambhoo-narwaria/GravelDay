import type { Hub } from "./heroLandmarks";
export type XY = { x: number; z: number; y?: number };
export type Bounds = { minX: number; maxX: number; minZ: number; maxZ: number };
export type Line = number[];
export const widths = {
  motorway: 18,
  trunk: 18,
  primary: 14,
  secondary: 11,
  tertiary: 9,
  unclassified: 7,
  residential: 6.5,
  service: 4.5,
  motorway_link: 8,
  trunk_link: 8,
  primary_link: 7,
};
export type Road = {
  heights?: number[];
  p: Line;
  highway: keyof typeof widths;
  widthM: number;
  name: string;
  oneway: number;
};
export type Facade =
  | "glass_tower"
  | "mall_commercial"
  | "apartment"
  | "heritage"
  | "residential";
export type Building = {
  p: Line;
  height: number;
  facade: Facade;
  name?: string;
};
export type Label = XY & { name: string };
export type CityTile = {
  roads: Road[];
  buildings: Building[];
  water: Line[];
  parks: Line[];
  metro: Line[];
  pois: (Label & { kind: "pub" | "cafe" | "mall" })[];
};
export type Overview = {
  roads: Line[];
  lakes: Line[];
  labels: Label[];
  heroes: Hub[];
};
export type Manifest = {
  originLat: number;
  originLon: number;
  tileSize: number;
  boundsM: Bounds;
  availableTiles: string[];
  heroes: Hub[];
  region: string;
};
// Decimetre coordinate pairs. Each way holds [width, street name index, one-way, ...node indices].
export type Network = {
  elevations?: Record<number, number>;
  coords: number[];
  ways: number[][];
  names: string[];
  islands: number[];
  parks: Line[];
};
export type Atlas = {
  manifest: Manifest;
  overview: Overview;
  streets?: import("./Navigation").Streets;
};
export const base = "/maps/bengaluru/";
export const tileKey = (p: XY, size: number) =>
  Math.floor(p.x / size) + "_" + Math.floor(p.z / size);
export const dist = (a: XY, b: XY) => Math.hypot(a.x - b.x, a.z - b.z);
export const inside = (p: XY, b: Bounds, margin = 0) =>
  p.x >= b.minX + margin &&
  p.x <= b.maxX - margin &&
  p.z >= b.minZ + margin &&
  p.z <= b.maxZ - margin;
export function extent(p: Line): Bounds {
  let minX = Infinity,
    minZ = Infinity,
    maxX = -Infinity,
    maxZ = -Infinity;
  for (let i = 0; i < p.length; i += 2) {
    minX = Math.min(minX, p[i]);
    maxX = Math.max(maxX, p[i]);
    minZ = Math.min(minZ, p[i + 1]);
    maxZ = Math.max(maxZ, p[i + 1]);
  }
  return { minX, maxX, minZ, maxZ };
}
export function pointIn(p: Line, x: number, z: number) {
  let hit = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    if (
      p[i + 1] > z !== p[j + 1] > z &&
      x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]
    )
      hit = !hit;
  }
  return hit;
}
export function nearest(p: Line, at: XY, closed = false) {
  let best = Infinity,
    segment = 0,
    fraction = 0,
    x = 0,
    z = 0,
    yaw = 0;
  for (let i = closed ? 0 : 2; i < p.length; i += 2) {
    const j = i ? i - 2 : p.length - 2;
    const dx = p[i] - p[j],
      dz = p[i + 1] - p[j + 1],
      d = dx * dx + dz * dz;
    if (!d) continue;
    const t = Math.min(
      1,
      Math.max(0, ((at.x - p[j]) * dx + (at.z - p[j + 1]) * dz) / d),
    );
    const a = p[j] + t * dx,
      b = p[j + 1] + t * dz,
      ds = (a - at.x) ** 2 + (b - at.z) ** 2;
    if (ds < best) {
      best = ds;
      segment = j / 2;
      fraction = t;
      x = a;
      z = b;
      yaw = Math.atan2(dx, -dz);
    }
  }
  return { x, z, yaw, segment, fraction, distance: Math.sqrt(best) };
}
export function deckHeight(r: Road, q: { segment: number; fraction: number }) {
  const h = r.heights;
  if (!h) return 0;
  const a = h[q.segment] ?? 0;
  return a + ((h[q.segment + 1] ?? a) - a) * q.fraction;
}
export function roadAt(roads: Iterable<Road>, pos: XY) {
  let best;
  for (const road of roads) {
    const q = nearest(road.p, pos);
    const y = deckHeight(road, q);
    const cost = q.distance + Math.abs((pos.y ?? y) - y) * 4;
    if (!best || cost < best.cost)
      best = {
        ...q,
        y,
        cost,
        road,
        yaw: q.yaw + (road.oneway === -1 ? Math.PI : 0),
      };
  }
  return best;
}
