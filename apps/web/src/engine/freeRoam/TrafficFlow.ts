import { clamp, angle, impact, type Vehicle } from "@gravelday/shared";
import { dist, type XY } from "./mapData";
import type { Streets } from "./Navigation";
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
  speed: number;
  cruise: number;
  at: number;
  path: Node[];
  index: number;
  yaw: number;
  brake: boolean;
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
  readonly cars: Driver[] = [];
  readonly lights: Junction[] = [];
  time = 0;
  private centre = { x: Infinity, z: Infinity };
  private pool: Edge[] = [];
  private nodes = new Map<number, Junction>();
  private cursor = 0;
  private serial = 0;
  private next = 0;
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
      path.push({ x, z, yaw, at: total, junction: this.nodes.get(id), id });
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
    const request = cycle[this.serial % cycle.length];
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
                (initial ? 22 : 105),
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
        distance > (kind === "bus" ? 295 : 245) ||
        distance < (initial ? 14 : 92)
      )
        continue;
      if (this.cars.some((c) => dist(a, c) < 10)) continue;
      const path = this.route(e, kind);
      if (path.length < 2 || path.at(-1)!.at < along + 45) continue;
      const cruise =
        { car: 10.3, bike: 11.7, auto: 8, bus: 8.7 }[kind] +
        (this.serial % 4) * 0.65;
      const car: Driver = {
        ...a,
        path,
        index: 0,
        kind,
        yaw: e.yaw,
        at: along,
        paint: this.serial % 5,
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
  // A swept step is shorter than any vehicle radius. Resolve the closest
  // point on the two vehicle centre lines before resolving static walls.
  contact(c: Vehicle) {
    const dx = Math.sin(c.yaw),
      dz = -Math.cos(c.yaw);
    for (const v of this.cars) {
      if (Math.abs(v.x - c.x) > 9 || Math.abs(v.z - c.z) > 9) continue;
      const r = { bus: 1.16, car: 0.86, bike: 0.37, auto: 0.68 }[v.kind],
        limit = r + 0.92;
      const half = sizes[v.kind] / 2 - r,
        tx = Math.sin(v.yaw),
        tz = -Math.cos(v.yaw);
      for (let end = -1; end <= 1; end++) {
        const x = c.x + dx * end * 1.12 - v.x,
          z = c.z + dz * end * 1.12 - v.z;
        const at = clamp(x * tx + z * tz, -half, half),
          nx = x - tx * at,
          nz = z - tz * at;
        const len = Math.hypot(nx, nz);
        if (len >= limit || len < 1e-6) continue;
        const ux = nx / len,
          uz = nz / len;
        c.x += ux * (limit - len + 0.002);
        c.z += uz * (limit - len + 0.002);
        impact(c, ux, uz);
        v.speed = 0;
        v.brake = true;
      }
    }
  }
  step(p: XY, yaw: number, dt: number, cap: number) {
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
      const tries = moved > 125 ? cap * 2 : 3;
      for (
        let n = 0;
        n < tries && this.cars.length < cap && this.pool.length;
        n++
      )
        this.spawn(p, moved > 125);
    }
    for (const v of this.cars) {
      let gap = stopGap(v, this.time);
      const sin = Math.sin(v.yaw),
        cos = Math.cos(v.yaw);
      const yieldTo = (q: XY, len: number, width: number) => {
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
            Math.max(0, forward - (sizes[v.kind] + len) * 0.5 - 1.85),
          );
      };
      yieldTo(p, 4.6, 1.9);
      for (const other of this.cars)
        if (other !== v) yieldTo(other, sizes[other.kind], 1.65);
      const target = Math.min(v.cruise, Math.sqrt(6.4 * gap));
      v.brake = target < v.speed - 0.05 || gap < 0.25;
      v.speed += clamp(
        target - v.speed,
        -5 * dt,
        (v.kind === "bus" ? 1.45 : 2.65) * dt,
      );
      v.at += Math.min(gap, v.speed * dt);
      pose(v);
    }
  }
}
