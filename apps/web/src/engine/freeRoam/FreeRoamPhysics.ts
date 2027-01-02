import { citySpec, mechanics } from "./FleetDynamics";
import type { TrafficGlbSlot } from "./Traffic";
import { save, factors } from "../story/SaveManager";
import { feel } from "./TrafficDynamics";
import {
  FIXED_DT,
  G,
  clamp,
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
  deckHeight,
  type Road,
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
// Track the current level by continuity, including where two roads cross in plan.
export function deckAt(roads: Iterable<Road>, p: XY, yaw: number) {
  let score = Infinity;
  let bestRoad: Road | undefined;
  const result = { ...flat };
  for (const r of roads) {
    if (!r.heights) continue;
    const q = nearest(r.p, p),
      i = q.segment * 2,
      y = deckHeight(r, q),
      dy = Math.abs(y - (p.y ?? 0));
    if (dy > 0.48 || q.distance > r.widthM / 2 + 1.5) continue;
    const cost = q.distance + dy * 3;
    if (cost >= score) continue;
    score = cost;
    bestRoad = r;
    const h = q.yaw,
      dx = r.p[i + 2] - r.p[i],
      dz = r.p[i + 3] - r.p[i + 1];
    result.y = y;
    result.h = h;
    result.cx = q.x;
    result.cz = q.z;
    result.slope =
      ((r.heights[q.segment + 1] - r.heights[q.segment]) /
        Math.max(0.1, Math.hypot(dx, dz))) *
      Math.cos(yaw - h);
    result.d = (p.x - q.x) * Math.cos(h) + (p.z - q.z) * Math.sin(h);
    result.width = y > 0.65 ? r.widthM / 2 - 0.8 - 4.5 : Infinity;
  }
  // At flyover ramp merges / interchanges where another same-elevation deck adjoins
  // the side the vehicle is steering toward, suppress the invisible inner guardrail
  // while keeping outer drop-off guardrails solid!
  if (bestRoad && result.y > 0.65 && Math.abs(result.d) > 0.25) {
    const side = Math.sign(result.d);
    const probeX = p.x + Math.cos(result.h) * side * 1.4;
    const probeZ = p.z + Math.sin(result.h) * side * 1.4;
    for (const other of roads) {
      if (other === bestRoad || !other.heights) continue;
      const oq = nearest(other.p, { x: probeX, z: probeZ });
      if (
        oq.distance <= other.widthM / 2 + 0.65 &&
        Math.abs(deckHeight(other, oq) - result.y) <= 0.75
      ) {
        result.width = Infinity;
        break;
      }
    }
  }
  return result;
}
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
export type Loaded = {
  data: CityTile;
  blocks: Blocks;
  parked?: import("./TrafficFlow").Driver[];
  paintZones?: number[];
};
export class FreeRoamPhysics {
  car = spawn({ x: 0, z: 0, y: 0, h: 0, bank: 0, width: 1, curve: 0 });
  previous = vehicleSnapshot(this.car);
  spec: VehicleSpec = vehicleSpec();
  get telemetry() {
    return telemetry(this.car);
  }
  // Signed lean at the tyre contact patch. Keep it on the fixed simulation clock.
  bank = 0;
  previousBank = 0;
  private bankRate = 0;
  private balance(wet: boolean) {
    const limit = this.spec.bankLimit;
    if (!limit) return;
    const c = this.car,
      v = Math.max(0, c.forwardSpeedKmh / 3.6);
    const max = limit * (wet ? 0.82 : 1);
    const target =
      -clamp(Math.atan2(v * c.yawRate, G), -max, max) *
      clamp((v - 0.8) / 3.5, 0, 1);
    this.previousBank = this.bank;
    const response = this.spec.cvt ? 16 : 13;
    // Exact critically damped spring, with faster turn-in for the lighter scooter.
    const diff = this.bank - target,
      a = this.bankRate + response * diff;
    const decay = Math.exp(-response * FIXED_DT);
    this.bank = target + (diff + a * FIXED_DT) * decay;
    this.bankRate = (this.bankRate - response * a * FIXED_DT) * decay;
  }
  distance = 0;
  boundary = false;
  constructor(public bounds: Bounds) {}
  private raised: Road[] = [];
  private plane: Query = (x, z) =>
    this.raised.length
      ? deckAt(this.raised, { x, z, y: this.car.y }, this.car.yaw)
      : flat;
  reset(q: XY & { yaw: number }) {
    Object.assign(
      this.car,
      spawn({
        x: q.x,
        z: q.z,
        y: q.y ?? 0,
        h: q.yaw,
        bank: 0,
        width: 1,
        curve: 0,
      }),
    );
    this.previous = vehicleSnapshot(this.car);
    this.bank = this.previousBank = this.bankRate = 0;
    this.grip = 1;
    this.boundary = false;
  }
  private probe = { x: 0, z: 0 };
  private resolve(blocks: Blocks, shape?: { radius: number; length: number }) {
    if (!shape) {
      this.resolvePoint(blocks, 0, 0, radius);
      return;
    }
    const reach = shape.length / 2 - shape.radius;
    const dx = Math.sin(this.car.yaw) * reach,
      dz = -Math.cos(this.car.yaw) * reach;
    const steps = Math.ceil(reach / shape.radius);
    for (let i = -steps; i <= steps; i += 2)
      this.resolvePoint(
        blocks,
        (dx * i) / steps,
        (dz * i) / steps,
        shape.radius,
      );
  }
  private resolvePoint(blocks: Blocks, x: number, z: number, radius: number) {
    const c = this.car;
    const pos = this.probe;
    pos.x = c.x + x;
    pos.z = c.z + z;
    const nearby = blocks.at(pos);
    if (!nearby) return;
    for (const p of nearby) {
      const q = nearest(p, pos, true),
        inside = pointIn(p, pos.x, pos.z);
      if (!inside && q.distance >= radius) continue;
      const s = (inside ? -1 : 1) / (q.distance || 1);
      const nx = q.distance ? (pos.x - q.x) * s : Math.cos(q.yaw),
        nz = q.distance ? (pos.z - q.z) * s : Math.sin(q.yaw);
      pos.x = q.x + nx * (radius + 0.01);
      c.x = pos.x - x;
      pos.z = q.z + nz * (radius + 0.01);
      c.z = pos.z - z;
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
  private grip = 1;
  private tuning = {
    ...ranked,
    roadGrip: 1,
    draft: 0,
    brakePower: 1,
    stability: 1,
  };
  private dryBrake = 1;
  private cityRide = false;
  private tires = 1;
  private ecu = 1;
  storyGrip?: number;
  configure(
    id: number,
    drive: import("../GameEngine").GameEngine["drive"],
    slot?: TrafficGlbSlot,
  ) {
    this.cityRide = !!slot;
    if (!slot || (slot !== "bike" && slot !== "scooter"))
      this.bank = this.previousBank = this.bankRate = 0;
    if (slot) {
      const m = mechanics[slot];
      this.spec = citySpec(slot, drive);
      this.ecu = this.tuning.engine = 1;
      this.tires = m.grip;
      this.dryBrake = this.tuning.brakePower = m.brakes;
      this.tuning.stability = m.stability;
      return;
    }
    const { upgrades: u, stage2EcuUnlocked } = save.data.garage;
    const engine = factors.engine[u.engine];
    this.ecu = stage2EcuUnlocked ? 1.1 : 1;
    this.tuning.engine = engine * this.ecu;
    this.tuning.brakePower = factors.brakes[u.brakes];
    this.tuning.stability = factors.suspension[u.suspension];
    this.tires = factors.tires[u.tires];
    const base =
      this.storyGrip !== undefined
        ? { topSpeedKmh: 230, monsoon: true }
        : drive;
    this.spec = vehicleSpec(id, {
      ...base,
      mode: "Custom",
      topSpeedKmh: Math.min(320, base.topSpeedKmh * engine),
    });
  }
  onSurface?: (surface: Surface, speed: number) => void;
  private painted(loaded: Map<string, Loaded>) {
    for (const tile of loaded.values()) {
      const a = tile.paintZones;
      if (!a) continue;
      for (let i = 0; i < a.length; i += 8) {
        const dx = this.car.x - a[i],
          dz = this.car.z - a[i + 1];
        if (Math.abs(dx) > 18 || Math.abs(dz) > 18) continue;
        const u = dx * a[i + 2] + dz * a[i + 3],
          v = dz * a[i + 2] - dx * a[i + 3];
        if (u >= a[i + 4] && u <= a[i + 5] && v >= a[i + 6] && v <= a[i + 7])
          return true;
      }
    }
    return false;
  }
  private surface(loaded: Map<string, Loaded>, rain: boolean): Surface {
    const c = this.car,
      x = cell(c.x),
      z = cell(c.z),
      id = key(x, z);
    this.raised.length = 0;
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
          roads: data.roads.filter((r) => overlaps(r.p, r.widthM / 2 + 3)),
          parks: data.parks.filter((p) => overlaps(p, 0)),
        };
        this.near.set(data, features);
      }
      for (const r of features.roads) {
        if (r.heights) this.raised.push(r);
        const q = nearest(r.p, c);
        if (Math.abs(deckHeight(r, q) - c.y) > 0.55) continue;
        edge = Math.min(edge, q.distance - r.widthM / 2);
        if (edge < -0.15) {
          this.cobbles ||= r.name === "Church Street";
        }
      }
      park ||= features.parks.some((p) => pointIn(p, c.x, c.z));
    }
    if (edge < -0.15 || c.y > 0.65) return paved;
    return edge < 0.52
      ? "curb"
      : park
        ? "grass"
        : edge < 2.5
          ? "gravel"
          : paved;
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
    const surface = this.surface(loaded, rain);
    const wet = rain && this.spec.monsoon;
    if (this.cityRide)
      this.tuning.brakePower =
        this.dryBrake * (surface === "asphalt_wet" ? 0.81 : 1);
    const target =
      surface === "gravel"
        ? feel.shoulderGrip
        : wet && this.painted(loaded)
          ? feel.paintGrip
          : 1;
    this.grip += (target - this.grip) * 0.33;
    this.tuning.roadGrip =
      this.grip *
      this.tires *
      (this.storyGrip === undefined
        ? 1
        : this.storyGrip / (surface === "asphalt_wet" ? 0.72 : 1)) *
      (wet ? 1 - 0.08 * Math.min(1, Math.max(0, c.speedMs - 32) / 28) : 1);
    this.tuning.draft = (traffic?.draft ?? 0) * feel.draftDrag * this.ecu;
    if (surface !== c.surface) {
      this.onSurface?.(surface, c.speedMs);
      if (surface === "curb")
        c.pitchRate +=
          (feel.curbKick / this.tuning.stability) * Math.min(1, c.speedMs / 12);
    }
    stepCar(c, input, this.plane, this.tuning, this.spec, surface, () => {
      traffic?.contact(c, this.spec.mass);
      for (let pass = 0; pass < 2 && c.y < 1.6; pass++) {
        for (const tile of loaded.values())
          this.resolve(tile.blocks, traffic?.playerShape);
        this.resolve(extra, traffic?.playerShape);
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
    });
    this.balance(surface === "asphalt_wet");
    this.boundary =
      Math.min(c.x - b.minX, b.maxX - c.x, c.z - b.minZ, b.maxZ - c.z) < 42;
    const travel = Math.hypot(c.x - this.previous.x, c.z - this.previous.z);
    if (travel < 1.6) this.distance += travel;
  }
}
