import {
  ranked,
  spawn,
  stepCar,
  type Query,
  type Input,
} from "@gravelday/shared";
import {
  extent,
  nearest,
  pointIn,
  type CityTile,
  type Bounds,
  type Line,
  type XY,
} from "./mapData";

// The vehicle solver can run on an infinite flat surface. No rally state,
// spline query, checkpoint, replay or fixed-distance finish is involved.
const flat: ReturnType<Query> = {
  index: 0,
  t: 0,
  cx: 0,
  cz: 0,
  h: 0,
  y: 0,
  d: 0,
  width: Infinity,
  bank: 0,
  slope: 0,
  curve: 0,
  normal: { x: 0, y: 1, z: 0 },
  surface: "dirt",
};
const plane: Query = () => flat;
const cell = (v: number) => Math.floor(v / 32);
const key = (x: number, z: number) => x * 1048576 + z;
const radius = 1.34;
export class Blocks {
  cells = new Map<number, Line[]>();
  constructor(polygons: Line[]) {
    for (const p of polygons) {
      const b = extent(p);
      for (let x = cell(b.minX - radius); x <= cell(b.maxX + radius); x++)
        for (let z = cell(b.minZ - radius); z <= cell(b.maxZ + radius); z++) {
          const k = key(x, z);
          if (!this.cells.has(k)) this.cells.set(k, []);
          this.cells.get(k)!.push(p);
        }
    }
  }
  contains(p: XY) {
    return this.at(p)?.some((poly) => pointIn(poly, p.x, p.z)) ?? false;
  }
  at(p: XY) {
    return this.cells.get(key(cell(p.x), cell(p.z)));
  }
}
export type Loaded = { data: CityTile; blocks: Blocks };
export class FreeRoamPhysics {
  car = spawn({ x: 0, z: 0, y: 0, h: 0, bank: 0, width: 1, curve: 0 });
  distance = 0;
  boundary = false;
  constructor(public bounds: Bounds) {}
  reset(q: XY & { yaw: number }) {
    Object.assign(
      this.car,
      spawn({ x: q.x, z: q.z, y: 0, h: q.yaw, bank: 0, width: 1, curve: 0 }),
    );
    this.boundary = false;
  }
  private resolve(blocks: Blocks) {
    const c = this.car;
    const nearby = blocks.at(c);
    if (!nearby) return;
    for (const p of nearby) {
      const q = nearest(p, c, true),
        inside = pointIn(p, c.x, c.z);
      if (!inside && q.distance >= radius) continue;
      const s = (inside ? -1 : 1) / (q.distance || 1);
      const nx = q.distance ? (c.x - q.x) * s : Math.cos(q.yaw),
        nz = q.distance ? (c.z - q.z) * s : Math.sin(q.yaw);
      c.x = q.x + nx * (radius + 0.01);
      c.z = q.z + nz * (radius + 0.01);
      const dot = Math.min(0, c.vx * nx + c.vz * nz);
      c.vx -= dot * nx * 1.06;
      c.vz -= dot * nz * 1.06;
      c.hit = true;
    }
  }
  step(input: Input, loaded: Map<string, Loaded>, extra: Blocks) {
    const c = this.car,
      { x, z } = c;
    stepCar(c, input, plane, ranked, {
      engineScale: 4.3,
      dragScale: 1,
      maxForwardSpeedMps: 250 / 3.6,
    });
    for (let pass = 0; pass < 2; pass++) {
      for (const tile of loaded.values()) this.resolve(tile.blocks);
      this.resolve(extra);
      if (!c.hit) break;
    }
    const b = this.bounds;
    this.boundary =
      Math.min(c.x - b.minX, b.maxX - c.x, c.z - b.minZ, b.maxZ - c.z) < 42;
    for (const [axis, v, min, max] of [
      ["x", "vx", b.minX, b.maxX],
      ["z", "vz", b.minZ, b.maxZ],
    ] as const) {
      if (c[axis] < min + 2) {
        c[axis] = min + 2;
        c[v] = Math.abs(c[v]) * 0.42 + 1.4;
      }
      if (c[axis] > max - 2) {
        c[axis] = max - 2;
        c[v] = -Math.abs(c[v]) * 0.42 - 1.4;
      }
    }
    const travel = Math.hypot(c.x - x, c.z - z);
    if (travel > 1e-6 && travel < 1) this.distance += travel;
    c.forwardSpeedKmh = (c.vx * Math.sin(c.yaw) - c.vz * Math.cos(c.yaw)) * 3.6;
  }
}
