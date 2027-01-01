import {
  ranked,
  impact,
  vehicleSpec,
  telemetry,
  vehicleSnapshot,
  type VehicleSpec,
  type Surface,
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
  previous = vehicleSnapshot(this.car);
  spec: VehicleSpec = vehicleSpec();
  get telemetry() {
    return telemetry(this.car);
  }
  distance = 0;
  boundary = false;
  constructor(public bounds: Bounds) {}
  reset(q: XY & { yaw: number }) {
    Object.assign(
      this.car,
      spawn({ x: q.x, z: q.z, y: 0, h: q.yaw, bank: 0, width: 1, curve: 0 }),
    );
    this.previous = vehicleSnapshot(this.car);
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
      impact(c, nx, nz);
    }
  }

  // Cache only the features touching this 32 m cell. Streamed tiles remain
  // independently collectible, and intersections use the widest paved area.
  private near = new WeakMap<
    CityTile,
    { id: number; roads: CityTile["roads"]; parks: Line[] }
  >();
  cobbles = false;
  private surface(loaded: Map<string, Loaded>, rain: boolean): Surface {
    const c = this.car,
      x = cell(c.x),
      z = cell(c.z),
      id = key(x, z);
    this.cobbles = false;
    const paved = rain && this.spec.monsoon ? "asphalt_wet" : "asphalt_dry";
    let edge = Infinity,
      park = false;
    const overlaps = (p: Line, pad: number) => {
      const b = extent(p);
      return (
        b.minX <= (x + 1) * 32 + pad &&
        b.maxX >= x * 32 - pad &&
        b.minZ <= (z + 1) * 32 + pad &&
        b.maxZ >= z * 32 - pad
      );
    };
    for (const { data } of loaded.values()) {
      let features = this.near.get(data);
      if (features?.id !== id) {
        features = {
          id,
          roads: data.roads.filter((r) => overlaps(r.p, r.widthM / 2 + 1)),
          parks: data.parks.filter((p) => overlaps(p, 0)),
        };
        this.near.set(data, features);
      }
      for (const r of features.roads) {
        edge = Math.min(edge, nearest(r.p, c).distance - r.widthM / 2);
        if (edge < -0.15) {
          this.cobbles = r.name === "Church Street";
          return paved;
        }
      }
      park ||= features.parks.some((p) => pointIn(p, c.x, c.z));
    }
    return edge < 0.52 ? "curb" : park ? "grass" : paved;
  }
  step(
    input: Input,
    loaded: Map<string, Loaded>,
    extra: Blocks,
    rain = false,
    traffic?: import("./TrafficFlow").TrafficFlow,
  ) {
    const c = this.car,
      b = this.bounds;
    this.previous = vehicleSnapshot(c);
    stepCar(
      c,
      input,
      plane,
      ranked,
      this.spec,
      this.surface(loaded, rain),
      () => {
        traffic?.contact(c);
        for (let pass = 0; pass < 2; pass++) {
          for (const tile of loaded.values()) this.resolve(tile.blocks);
          this.resolve(extra);
          if (!c.hit) break;
        }
        if (c.x < b.minX + 2) {
          c.x = b.minX + 2;
          impact(c, 1, 0);
        }
        if (c.x > b.maxX - 2) {
          c.x = b.maxX - 2;
          impact(c, -1, 0);
        }
        if (c.z < b.minZ + 2) {
          c.z = b.minZ + 2;
          impact(c, 0, 1);
        }
        if (c.z > b.maxZ - 2) {
          c.z = b.maxZ - 2;
          impact(c, 0, -1);
        }
      },
    );
    this.boundary =
      Math.min(c.x - b.minX, b.maxX - c.x, c.z - b.minZ, b.maxZ - c.z) < 42;
    const travel = Math.hypot(c.x - this.previous.x, c.z - this.previous.z);
    if (travel < 1.6) this.distance += travel;
  }
}
