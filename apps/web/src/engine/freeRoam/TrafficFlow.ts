import { clamp, angle, type Vehicle } from "@gravelday/shared";
import {
  collide,
  dynamics,
  motion,
  recover,
  feel,
  moveParked,
  type ContactHook,
} from "./TrafficDynamics";
import { dist, type XY } from "./mapData";
import type { Streets } from "./Navigation";
import {
  VEHICLE_CONFIGS,
  pickTrafficVariant,
  type AmbientVehicleTypeId,
  type DriverTypeId,
} from "./registry";
export const kinds = ["car", "bike", "auto", "bus"] as const;
export type Kind = (typeof kinds)[number];
export const sizes = { car: 4.1, bike: 1.85, auto: 2.48, bus: 9.4 };
type Approach = { yaw: number; width: number };
export type Junction = XY & { id: number; arms: Approach[]; radius: number };
type Node = XY & { id: number; yaw: number; at: number; junction?: Junction };
type Edge = { a: number; b: number; way: number; len: number; yaw: number };
export type Driver = XY & {
  kind: Kind;
  paint: number;
  variantId?: string;
  driverGender?: DriverTypeId;
  driverSeed?: number;
  driverEjected?: boolean;
  boarding?: boolean;
  speed: number;
  cruise: number;
  at: number;
  path: Node[];
  index: number;
  yaw: number;
  brake: boolean;
  motion?: ReturnType<typeof motion>;
  flash?: number;
  pitch?: number;
  role?: "patrol" | "pursuer" | "escort" | "tail" | "boss" | "rival" | "pace";
  integrity?: number;
  parked?: boolean;
  stolen?: boolean;
  detach?: () => void;
  dent?: { x: number; z: number; level: number };
  pass?: number;
  cooldown?: number;
};
function crosses(yaw: number, axis: number) {
  return Math.abs(Math.cos(yaw - axis)) < 0.71;
}
export function phase(j: Junction, yaw: number, t: number) {
  const group = crosses(yaw, j.arms[0].yaw) ? 1 : 0;
  const seconds = (t + (j.id % 24) + group * 12) % 24;
  return seconds < 9 ? "green" : seconds < 11 ? "amber" : "red";
}
export function stopGap(v: Driver, t: number) {
  for (let n = v.index + 1; n < v.path.length; n++) {
    const p = v.path[n],
      j = p.junction;
    const distance = p.at - v.at;
    if (distance > 55) break;
    if (!j) continue;
    const gap = distance - j.radius - sizes[v.kind] / 2;
    if (gap < -0.12) continue;
    const light = phase(j, v.path[n - 1].yaw, t);
    if (light === "red" || (light === "amber" && gap > v.speed * 0.65))
      return Math.max(0, gap);
  }
  return Infinity;
}
function pose(v: Driver) {
  while (v.index < v.path.length - 2 && v.path[v.index + 1].at <= v.at)
    v.index++;
  const a = v.path[v.index],
    b = v.path[v.index + 1],
    q = clamp((v.at - a.at) / (b.at - a.at), 0, 1);
  v.y = (a.y ?? 0) * (1 - q) + (b.y ?? 0) * q;
  v.pitch = Math.atan2((b.y ?? 0) - (a.y ?? 0), b.at - a.at);
  v.x = a.x + (b.x - a.x) * q;
  v.z = a.z + (b.z - a.z) * q;
  const look = Math.min(1, (b.at - v.at) / (v.kind === "bus" ? 6 : 3));
  v.yaw = a.yaw + angle(b.yaw - a.yaw) * (1 - look) * 0.5;
  if (v.index > 0)
    v.yaw +=
      angle(v.path[v.index - 1].yaw - a.yaw) *
      0.5 *
      Math.max(0, 1 - (v.at - a.at) / 3);
}
export class TrafficFlow {
  playerShape?: { radius: number; length: number; mass: number };
  readonly cars: Driver[] = [];
  readonly special: Driver[] = [];
  profile?: import("../story/MissionEngine").Mission["trafficProfile"];
  readonly lights: Junction[] = [];
  time = 0;
  private centre = { x: Infinity, z: Infinity };
  private pool: Edge[] = [];
  private nodes = new Map<number, Junction>();
  private cursor = 0;
  private serial = 0;
  private next = 0;
  private recentVariants: Partial<Record<AmbientVehicleTypeId, string[]>> = {};
  constructor(readonly roads: Streets) {}
  private edge(a: number, b: number, way: number) {
    const r = this.roads,
      dx = r.x(b) - r.x(a),
      dz = r.z(b) - r.z(a);
    return { a, b, way, len: Math.hypot(dx, dz), yaw: Math.atan2(dx, -dz) };
  }
  private local(p: XY, yaw: number) {
    const r = this.roads,
      arms = new Map<number, Approach[]>(),
      pool: Edge[] = [];
    this.centre = { x: p.x, z: p.z };
    const arm = (id: number, yaw: number, width: number) => {
      const list = arms.get(id) ?? [];
      if (!list.some((a) => Math.cos(a.yaw - yaw) > 0.91))
        list.push({ yaw, width });
      arms.set(id, list);
    };
    for (const way of r.near(p, 325, 325)) {
      const w = r.data.ways[way];
      if (w[0] < 4.4) continue;
      for (let i = 4; i < w.length; i++) {
        const a = w[i - 1],
          b = w[i];
        if (Math.abs(r.x(a) - p.x) > 470 || Math.abs(r.z(a) - p.z) > 470)
          continue;
        const e = this.edge(a, b, way);
        if (e.len < 0.3) continue;
        arm(b, e.yaw, w[0]);
        arm(a, e.yaw + Math.PI, w[0]);
        if (e.len < 4) continue;
        if (w[2] >= 0 && r.exits(a).some((n, k) => k % 2 === 0 && n === b))
          pool.push(e);
        if (w[2] <= 0 && r.exits(b).some((n, k) => k % 2 === 0 && n === a))
          pool.push(this.edge(b, a, way));
      }
    }
    this.lights.length = 0;
    this.nodes.clear();
    for (const [id, branches] of arms) {
      // A shallow fork has no conflicting phase. Its inner kerb can
      // overlap the adjacent lane, so do not put a signal there.
      if (
        branches.length < 3 ||
        !branches.some((a) => crosses(a.yaw, branches[0].yaw))
      )
        continue;
      const width = Math.max(...branches.map((a) => a.width));
      const j = {
        x: r.x(id),
        z: r.z(id),
        id,
        arms: branches,
        radius: width * 0.5 + 3,
      };
      if (
        width < 7 ||
        dist(p, j) > 270 ||
        this.lights.some((a) => dist(a, j) < 44)
      )
        continue;
      this.lights.push(j);
      this.nodes.set(id, j);
    }
    for (const v of this.cars)
      for (const node of v.path) node.junction = this.nodes.get(node.id);
    const score = (e: Edge) => {
      const x = r.x(e.a) - p.x,
        z = r.z(e.a) - p.z,
        side = Math.abs(x * Math.cos(yaw) + z * Math.sin(yaw)),
        forward = x * Math.sin(yaw) - z * Math.cos(yaw);
      return (
        Math.abs(forward - 24) + side * 3 + Math.abs(Math.sin(e.yaw - yaw)) * 36
      );
    };
    this.pool = pool
      .map((e) => ({ e, s: score(e) }))
      .sort((a, b) => a.s - b.s)
      .map((o) => o.e);
    this.cursor = 0;
  }
  private route(start: Edge, kind: Kind) {
    const r = this.roads,
      path: Node[] = [];
    let e = start,
      total = 0;
    const add = (id: number, yaw: number, width: number) => {
      const offset = Math.min(width * 0.24, 2.8);
      const x = r.x(id) - Math.cos(yaw) * offset,
        z = r.z(id) - Math.sin(yaw) * offset;
      const prev = path.at(-1);
      if (prev) total += Math.hypot(x - prev.x, z - prev.z);
      path.push({
        x,
        y: r.data.elevations?.[id] ?? 0,
        z,
        yaw,
        at: total,
        junction: this.nodes.get(id),
        id,
      });
    };
    add(e.a, e.yaw, r.data.ways[e.way][0]);
    for (let n = 0; n < 115 && total < 590; n++) {
      const links = r.exits(e.b);
      let best: Edge | undefined,
        weight = -Infinity;
      for (let k = 0; k < links.length; k += 2) {
        const b = links[k],
          way = links[k + 1],
          w = r.data.ways[way];
        if (
          b === e.a ||
          w[0] < (kind === "bus" ? 8 : kind === "car" ? 5.5 : 4.4)
        )
          continue;
        const candidate = this.edge(e.b, b, way),
          straight = Math.cos(candidate.yaw - e.yaw);
        if (candidate.len < 0.25 || straight < -0.44) continue;
        const score =
          straight +
          (way === e.way ? 0.18 : 0) +
          ((b * 7 + this.serial * 11) % 19) * 0.017;
        if (score > weight) {
          best = candidate;
          weight = score;
        }
      }
      const exit = best?.yaw ?? e.yaw;
      add(e.b, e.yaw + angle(exit - e.yaw) * 0.5, r.data.ways[e.way][0]);
      if (!best) break;
      e = best;
    }
    for (let i = 0; i < path.length - 1; i++)
      path[i].yaw = Math.atan2(
        path[i + 1].x - path[i].x,
        path[i].z - path[i + 1].z,
      );
    return path;
  }
  private spawn(p: XY, initial: boolean) {
    const r = this.roads;
    const cycle: Kind[] = [
      "auto",
      "bike",
      "car",
      "bus",
      "car",
      "bike",
      "auto",
      "car",
    ];
    const f = this.profile;
    const u = ((this.serial * 37) % 100) / 100;
    const request = f
      ? u < f.bikeRatio
        ? "bike"
        : u >= 1 - f.busRatio
          ? "bus"
          : "car"
      : cycle[this.serial % cycle.length];
    for (let i = 0; i < Math.min(50, this.pool.length); i++) {
      const e = this.pool[this.cursor++ % this.pool.length];
      const width = r.data.ways[e.way][0];
      if (request === "bus" && width < 8) continue;
      const kind = width < 5.5 && request === "car" ? "bike" : request;
      const along =
        e.len > 45
          ? clamp(
              (p.x - r.x(e.a)) * Math.sin(e.yaw) -
                (p.z - r.z(e.a)) * Math.cos(e.yaw) +
                (initial ? 22 : 78),
              5,
              e.len - 3,
            )
          : Math.min(5, e.len * 0.35);
      const a = {
        x: r.x(e.a) + along * Math.sin(e.yaw),
        z: r.z(e.a) - along * Math.cos(e.yaw),
      };
      const distance = dist(p, a);
      if (
        distance > (kind === "bus" ? 235 : 195) ||
        distance < (initial ? 14 : 62)
      )
        continue;
      if (
        this.cars.some((c) => dist(a, c) < 10) ||
        this.special.some((c) => dist(a, c) < 12)
      )
        continue;
      const path = this.route(e, kind);
      if (path.length < 2 || path.at(-1)!.at < along + 45) continue;
      const cruise =
        ({ car: 10.3, bike: 11.7, auto: 8, bus: 8.7 }[kind] +
          (this.serial % 4) * 0.65) *
        (f?.speedScale ?? 1);
      const paint = this.serial % 28;
      const regType: AmbientVehicleTypeId =
        kind === "bus"
          ? "bus"
          : kind === "auto"
            ? "auto"
            : kind === "bike"
              ? paint % 2 === 0
                ? "bike"
                : "scooter"
              : "car";
      const zoneId = a.z < -8500 ? "airport_corridor" : undefined;
      const recent = (this.recentVariants[regType] ??= []);
      const picked = pickTrafficVariant(regType, {
        zoneId,
        recentVariantIds: recent,
      });
      recent.push(picked.id);
      if (recent.length > 4) recent.shift();
      const genderWeights = VEHICLE_CONFIGS[regType].driverGenderWeights;
      const driverGender: DriverTypeId =
        ((this.serial * 29) % 100) < genderWeights.city_girl
          ? "city_girl"
          : "city_boy";
      const car: Driver = {
        ...a,
        path,
        index: 0,
        kind,
        yaw: e.yaw,
        at: along,
        paint,
        variantId: picked.id,
        driverGender,
        driverSeed: this.serial + 1,
        cruise,
        speed: cruise * 0.66,
        brake: false,
      };
      pose(car);
      if (dist(car, p) < 12 || this.cars.some((c) => dist(car, c) < 9))
        continue;
      this.cars.push(car);
      break;
    }
    this.serial++;
  }
  readonly parked: Driver[] = [];
  readonly extraParked: Driver[] = [];
  parkedPlayerCar?: Driver & { length?: number; radius?: number };
  onImpact?: ContactHook;
  onPass?: (strength: number, side: number, kind: Kind, combo: number) => void;
  combo = 0;
  private lastPass = -10;
  draft = 0;
  // Collect only vehicles that can enter the local physics bubble.
  prepare(
    c: Vehicle,
    tiles: Map<string, import("./FreeRoamPhysics").Loaded>,
    dt: number,
    focus: XY = c,
  ) {
    this.parked.length = 0;
    for (const tile of tiles.values()) {
      if (!tile.parked) continue;
      for (const v of tile.parked) {
        if (v.stolen) continue;
        if (Math.abs(v.x - focus.x) > 65 || Math.abs(v.z - focus.z) > 65)
          continue;
        moveParked(v, dt);
        this.parked.push(v);
      }
    }
    for (const v of this.extraParked) moveParked(v, dt);
    if (this.parkedPlayerCar) moveParked(this.parkedPlayerCar, dt);
    let draft = 0;
    if (this.time - this.lastPass > feel.comboTime) this.combo = 0;
    const sin = Math.sin(c.yaw),
      cos = Math.cos(c.yaw);
    for (let i = 0; i < this.cars.length + this.special.length; i++) {
      const v =
        i < this.cars.length
          ? this.cars[i]
          : this.special[i - this.cars.length];
      const x = v.x - c.x,
        z = v.z - c.z;
      if (Math.abs((v.y ?? 0) - (c.y ?? 0)) > 2.5 || x * x + z * z > 900) {
        v.pass = undefined;
        continue;
      }
      const ahead = x * sin - z * cos,
        side = x * cos + z * sin;
      const dot = Math.cos(v.yaw - c.yaw);
      const closing = c.forwardSpeedKmh / 3.6 - v.speed * dot;
      const gap =
        Math.abs(side) -
        (this.playerShape?.radius ?? 0.92) -
        dynamics[v.kind].radius;
      const length = (this.playerShape?.length ?? 4.08) / 2 + sizes[v.kind] / 2;
      if (
        feel.drafting &&
        (v.kind === "bus" || v.kind === "car") &&
        dot > 0.93 &&
        v.speed > 6 &&
        ahead > length &&
        ahead < 22 &&
        Math.abs(side) < 1.5
      )
        draft = Math.max(draft, (1 - Math.abs(side) / 1.5) * (1 - ahead / 26));
      if (
        (v.motion?.cooldown ?? 0) > 0 ||
        closing < 3 ||
        c.forwardSpeedKmh < feel.passMin * 3.6 ||
        dot * dot < 0.6 ||
        (v.cooldown ?? 0) > this.time
      ) {
        v.pass = undefined;
        continue;
      }
      if (Math.abs(ahead) < length && gap > 0 && gap < feel.passGap)
        v.pass = Math.min(v.pass ?? Infinity, gap);
      if (ahead < -length && v.pass !== undefined) {
        const strength = clamp(
          (1 - v.pass / feel.passGap) * 0.45 +
            closing / 80 +
            (v.kind === "bus" ? 0.18 : 0),
          0.1,
          1,
        );
        this.lastPass = this.time;
        v.cooldown = this.time + 3;
        v.pass = undefined;
        this.combo++;
        this.onPass?.(strength, Math.sign(side), v.kind, this.combo);
      }
    }
    this.draft += (draft - this.draft) * Math.min(1, dt * 4);
  }
  contact(c: Vehicle, mass = 1060) {
    for (const v of this.cars)
      collide(
        c,
        v,
        this.playerShape?.mass ?? mass,
        this.playerShape?.length ?? 4.08,
        sizes[v.kind],
        this.onImpact,
        this.playerShape?.radius,
      );
    for (const v of this.special)
      collide(
        c,
        v,
        this.playerShape?.mass ?? mass,
        this.playerShape?.length ?? 4.08,
        sizes[v.kind],
        this.onImpact,
        this.playerShape?.radius,
      );
    for (const v of this.parked) {
      if (v.stolen) continue;
      collide(
        c,
        v,
        this.playerShape?.mass ?? mass,
        this.playerShape?.length ?? 4.08,
        sizes[v.kind],
        this.onImpact,
        this.playerShape?.radius,
      );
    }
    for (const v of this.extraParked)
      collide(
        c,
        v,
        this.playerShape?.mass ?? mass,
        this.playerShape?.length ?? 4.08,
        sizes[v.kind],
        this.onImpact,
        this.playerShape?.radius,
      );
    if (c.hit) this.combo = 0;
  }
  step(p: XY, yaw: number, dt: number, cap: number, wet = false) {
    if (!this.profile)
      cap = Math.max(
        0,
        cap - (this.special[0]?.role === "patrol" ? this.special.length : 0),
      );
    if (this.profile) cap = Math.max(5, Math.round(cap * this.profile.density));
    this.time += dt;
    const moved = dist(this.centre, p);
    if (moved > 125) {
      this.cars.length = 0;
      this.serial = 0;
    }
    if (moved > 52) this.local(p, yaw);
    for (let i = this.cars.length - 1; i >= 0; i--) {
      const v = this.cars[i];
      if (dist(v, p) > 320 || v.at >= v.path.at(-1)!.at || i >= cap)
        this.cars.splice(i, 1);
    }
    if (this.time >= this.next || moved > 125) {
      this.next = this.time + 0.45;
      const tries = moved > 125 ? cap * 2 : 5;
      for (
        let n = 0;
        n < tries && this.cars.length < cap && this.pool.length;
        n++
      )
        this.spawn(p, moved > 125);
    }
    for (const v of this.cars) {
      if (v.boarding || v.driverEjected) {
        v.speed = 0;
        v.brake = true;
        continue;
      }
      const spec = dynamics[v.kind];
      const m = (v.motion ??= motion());
      m.cooldown = Math.max(0, m.cooldown - dt);
      m.fall *= Math.max(0, 1 - 2.8 * dt);
      const grip = wet ? feel.wetGrip : 1;
      const stopLine = stopGap(v, this.time);
      let gap = stopLine;
      const bend = v.path[v.index + 1];
      const turn = Math.abs(angle(bend.yaw - v.path[v.index].yaw));
      const corner =
        turn < 0.08
          ? Infinity
          : Math.sqrt(
              (spec.corner * grip * 6) / turn +
                5 * grip * Math.max(0, bend.at - v.at - 4),
            );
      const sin = Math.sin(v.yaw),
        cos = Math.cos(v.yaw);
      const yieldTo = (q: XY, len: number, width: number) => {
        if (Math.abs((q.y ?? 0) - (v.y ?? 0)) > 2.5) return;
        const dx = q.x - v.x,
          dz = q.z - v.z,
          forward = dx * sin - dz * cos;
        if (
          forward > 0 &&
          forward < 45 &&
          Math.abs(dx * cos + dz * sin) < width
        )
          gap = Math.min(
            gap,
            Math.max(
              0,
              forward -
                (sizes[v.kind] + len) * 0.5 -
                (v.kind === "bus" ? 2.35 : v.kind === "bike" ? 1.2 : 1.85),
            ),
          );
      };
      yieldTo(p, 4.08, spec.radius + 1.1);
      if (this.parkedPlayerCar) {
        const pc = this.parkedPlayerCar;
        yieldTo(
          pc,
          pc.length ?? sizes[pc.kind],
          spec.radius + (pc.radius ?? dynamics[pc.kind].radius) + 0.28,
        );
      }
      for (const ep of this.extraParked) {
        yieldTo(
          ep,
          sizes[ep.kind],
          spec.radius + dynamics[ep.kind].radius + 0.24,
        );
      }
      for (const pk of this.parked) {
        if (pk.detach) continue;
        yieldTo(
          pk,
          sizes[pk.kind],
          spec.radius + dynamics[pk.kind].radius + 0.14,
        );
      }
      for (const other of this.cars)
        if (other !== v)
          yieldTo(
            other,
            sizes[other.kind],
            spec.radius + dynamics[other.kind].radius + 0.18,
          );
      const target = Math.min(
        v.cruise * (wet ? 0.9 : 1),
        corner,
        Math.sqrt(6.4 * grip * gap),
      );
      v.flash = Math.max(0, (v.flash ?? 0) - dt);
      v.brake =
        v.flash > 0 || m.hold > 0 || target < v.speed - 0.05 || gap < 0.25;
      const desired =
        m.hold > 0
          ? -spec.brake * grip
          : clamp(
              (target - v.speed) * 3,
              -spec.brake * grip,
              spec.accel * grip,
            );
      m.accel += clamp(desired - m.accel, -18 * dt, 10 * dt);
      const before = v.speed;
      v.speed = Math.max(0, v.speed + m.accel * dt);
      const travel = (before + v.speed) * 0.5 * dt;
      // Obey the stop line exactly, but allow a real impact when another
      // vehicle cuts in too close for emergency braking to stop us.
      if (travel >= stopLine) {
        v.speed = 0;
        m.accel = 0;
      }
      v.at += Math.min(stopLine, travel);
      const previousYaw = v.yaw;
      pose(v);
      recover(v, previousYaw, dt);
    }
    for (let i = 0; i < this.cars.length; i++) {
      const a = this.cars[i];
      if (this.parkedPlayerCar) {
        const pc = this.parkedPlayerCar;
        collide(
          a,
          pc,
          dynamics[a.kind].mass,
          sizes[a.kind],
          pc.length ?? sizes[pc.kind],
        );
      }
      for (const b of this.extraParked)
        collide(a, b, dynamics[a.kind].mass, sizes[a.kind], sizes[b.kind]);
      for (const b of this.parked)
        if (!b.detach || Math.abs(a.x - b.x) < 6)
          collide(a, b, dynamics[a.kind].mass, sizes[a.kind], sizes[b.kind]);
      for (let j = i + 1; j < this.cars.length; j++) {
        const b = this.cars[j];
        collide(a, b, dynamics[a.kind].mass, sizes[a.kind], sizes[b.kind]);
      }
    }
  }
}
