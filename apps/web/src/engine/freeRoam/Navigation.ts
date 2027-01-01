import { dist, type XY, type Network } from "./mapData";
type Snap = XY & {
  a: number;
  b: number;
  way: number;
  t: number;
  distance: number;
};
type Step = XY & { meters: number; street: string; yaw: number };
export type Turn = {
  meters: number;
  street: string;
  angle: number;
  action: string;
};
export type Route = {
  points: Step[];
  turns: Turn[];
  length: number;
  start: Step;
  end: Step;
};
export const metersText = (m: number) =>
  m >= 1000 ? (m / 1000).toFixed(1) + " km" : Math.round(Math.max(0, m)) + " m";
const bearing = (a: XY, b: XY) => Math.atan2(b.x - a.x, a.z - b.z);
const angleDelta = (a: number, b: number) =>
  Math.atan2(Math.sin(b - a), Math.cos(b - a));

class Frontier {
  nodes: { id: number; cost: number; score: number }[] = [];
  add(id: number, cost: number, score: number) {
    const q = this.nodes;
    let i = q.length;
    while (i > 0) {
      const j = (i - 1) >> 1;
      if (q[j].score <= score) break;
      q[i] = q[j];
      i = j;
    }
    q[i] = { id, cost, score };
  }
  take() {
    const q = this.nodes,
      first = q[0],
      tail = q.pop()!;
    if (q.length) {
      let i = 0;
      while (i * 2 + 1 < q.length) {
        let j = i * 2 + 1;
        if (j + 1 < q.length && q[j + 1].score < q[j].score) j++;
        if (q[j].score >= tail.score) break;
        q[i] = q[j];
        i = j;
      }
      q[i] = tail;
    }
    return first;
  }
}

const cell = 400;
const key = (x: number, z: number) => x + z * 65536;
export class Streets {
  private bins = new Map<number, number[]>();
  private links: Uint32Array;
  private offsets: Uint32Array;
  private closed: Uint8Array;
  private cost: Float64Array;
  private previous: Int32Array;
  private via: Int32Array;
  constructor(readonly data: Network) {
    const n = data.coords.length / 2;
    const offsets = (this.offsets = new Uint32Array(n + 1));
    this.cost = new Float64Array(n);
    this.previous = new Int32Array(n);
    this.via = new Int32Array(n);
    this.closed = new Uint8Array(n);
    for (const i of data.islands) this.closed[i] = 1;
    data.ways.forEach((w, id) => {
      let x0 = Infinity,
        x1 = -Infinity,
        z0 = Infinity,
        z1 = -Infinity;
      for (let j = 3; j < w.length; j++) {
        const v = w[j],
          u = w[j - 1];
        const x = Math.floor(this.x(v) / cell),
          z = Math.floor(this.z(v) / cell);
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        z0 = Math.min(z0, z);
        z1 = Math.max(z1, z);
        if (j === 3 || this.closed[v] || this.closed[u]) continue;
        if (w[2] >= 0) offsets[u + 1] += 2;
        if (w[2] <= 0) offsets[v + 1] += 2;
      }
      for (let x = x0; x <= x1; x++)
        for (let z = z0; z <= z1; z++) {
          const k = key(x, z);
          if (!this.bins.has(k)) this.bins.set(k, []);
          this.bins.get(k)!.push(id);
        }
    });
    // Compact adjacency list. Avoid one JS array and backing store per node.
    for (let i = 1; i <= n; i++) offsets[i] += offsets[i - 1];
    const cursor = offsets.slice(0, n);
    const links = (this.links = new Uint32Array(offsets[n]));
    data.ways.forEach((w, id) => {
      for (let j = 4; j < w.length; j++) {
        const u = w[j - 1],
          v = w[j];
        if (this.closed[u] || this.closed[v]) continue;
        if (w[2] >= 0) {
          links[cursor[u]++] = v;
          links[cursor[u]++] = id;
        }
        if (w[2] <= 0) {
          links[cursor[v]++] = u;
          links[cursor[v]++] = id;
        }
      }
    });
  }
  // Directed pairs of neighbour node and way. Shared by route planning and local traffic.
  exits(i: number) {
    return this.links.subarray(this.offsets[i], this.offsets[i + 1]);
  }
  x(i: number) {
    return this.data.coords[2 * i] / 10;
  }
  z(i: number) {
    return this.data.coords[2 * i + 1] / 10;
  }
  near(p: XY, rx: number, rz: number) {
    const ways = new Set<number>();
    for (
      let x = Math.floor((p.x - rx) / cell);
      x <= Math.floor((p.x + rx) / cell);
      x++
    )
      for (
        let z = Math.floor((p.z - rz) / cell);
        z <= Math.floor((p.z + rz) / cell);
        z++
      ) {
        const ids = this.bins.get(key(x, z));
        if (ids) for (const id of ids) ways.add(id);
      }
    return ways;
  }
  snap(p: XY) {
    let best: Snap | undefined;
    for (const radius of [80, 350, 1800]) {
      for (const id of this.near(p, radius, radius)) {
        const way = this.data.ways[id];
        for (let i = 4; i < way.length; i++) {
          const a = way[i - 1],
            b = way[i];
          if (this.closed[a] || this.closed[b]) continue;
          const ax = this.x(a),
            az = this.z(a),
            dx = this.x(b) - ax,
            dz = this.z(b) - az;
          const t = Math.max(
            0,
            Math.min(
              1,
              ((p.x - ax) * dx + (p.z - az) * dz) / (dx * dx + dz * dz),
            ),
          );
          const x = ax + dx * t,
            z = az + dz * t,
            y =
              (this.data.elevations?.[a] ?? 0) * (1 - t) +
              (this.data.elevations?.[b] ?? 0) * t,
            distance = Math.hypot(p.x - x, p.z - z, ((p.y ?? y) - y) * 4);
          if (distance <= radius && (!best || distance < best.distance))
            best = { x, y, z, a, b, t, way: id, distance };
        }
      }
      if (best) break;
    }
    return best;
  }

  // A* with temporary endpoints projected onto the actual road segments.
  // Partial edges obey the same direction restrictions as full edges.
  route(from: XY, to: XY): Route | undefined {
    const s = this.snap(from),
      e = this.snap(to);
    if (!s || !e || dist(s, e) < 1) return;
    const { ways, names } = this.data,
      { cost, previous, via } = this;
    const weight = (id: number) =>
      ways[id][0] >= 10 ? 1 : ways[id][0] < 6 ? 1.52 : 1.12;
    const dir = ways[s.way][2],
      endDir = ways[e.way][2];
    const direct =
      s.way === e.way && s.a === e.a && s.b === e.b && (e.t - s.t) * dir >= 0;
    const points: Step[] = [];
    const append = (p: XY, id: number) => {
      const last = points.at(-1);
      const d = last ? dist(p, last) : 0;
      if (last && d < 0.001) return;
      if (last) {
        last.yaw = bearing(last, p);
        last.street = names[ways[id][1]];
      }
      points.push({
        x: p.x,
        y: p.y,
        z: p.z,
        meters: (last?.meters ?? 0) + d,
        yaw: 0,
        street: "",
      });
    };
    append(s, s.way);
    if (!direct) {
      cost.fill(Infinity);
      const queue = new Frontier();
      let best = Infinity,
        finish = -1;
      const visit = (v: number, price: number, parent: number, way: number) => {
        if (price >= cost[v]) return;
        cost[v] = price;
        previous[v] = parent;
        via[v] = way;
        const left = Math.hypot(this.x(v) - e.x, this.z(v) - e.z);
        queue.add(v, price, price + left);
        if (
          ((v === e.a && (endDir >= 0 || e.t === 0)) ||
            (v === e.b && (endDir <= 0 || e.t === 1))) &&
          price + left * weight(e.way) < best
        ) {
          best = price + left * weight(e.way);
          finish = v;
        }
      };
      for (const v of [s.a, s.b]) {
        if (
          (v === s.a && dir > 0 && s.t > 0) ||
          (v === s.b && dir < 0 && s.t < 1)
        )
          continue;
        visit(
          v,
          Math.hypot(this.x(v) - s.x, this.z(v) - s.z) * weight(s.way),
          -1,
          s.way,
        );
      }
      while (queue.nodes.length) {
        const { id, score, cost: paid } = queue.take();
        if (score >= best) break;
        if (paid > cost[id]) continue;
        const links = this.links;
        for (let j = this.offsets[id]; j < this.offsets[id + 1]; j += 2) {
          const v = links[j],
            w = links[j + 1];
          const len = Math.hypot(
            this.x(id) - this.x(v),
            this.z(id) - this.z(v),
          );
          visit(v, paid + len * weight(w), id, w);
        }
      }
      if (finish === -1) return;
      const ids: number[] = [];
      for (let i = finish; i !== -1; i = previous[i]) ids.push(i);
      for (const i of ids.reverse())
        append(
          { x: this.x(i), y: this.data.elevations?.[i] ?? 0, z: this.z(i) },
          via[i],
        );
    }
    append(e, e.way);
    const start = points[0],
      end = points.at(-1)!;
    return {
      points,
      start,
      end,
      length: end.meters,
      turns: directions(points),
    };
  }
}

// Read through short corner segments, but issue only one cue per bend.
function directions(path: Step[]) {
  const turns: Turn[] = [];
  for (let i = 1; i < path.length - 1; i++) {
    const p = path[i];
    // The motorway diverge is shallow. Announce the ramp even when the
    // normal angular threshold would skip it and show Cargo Road 6 km away.
    if (
      p.street === "Airport Trumpet Flyover" &&
      /^(Bellary|Ballari) Road/.test(path[i - 1].street) &&
      p.yaw > 0 &&
      p.yaw < 1.5
    ) {
      turns.push({
        meters: p.meters,
        action: "Keep left",
        street: "Trumpet · KIA",
        angle: -0.45,
      });
      continue;
    }
    let before = i - 1,
      after = i + 1;
    while (before > 0 && p.meters - path[before].meters < 12) before--;
    while (after < path.length - 1 && path[after].meters - p.meters < 12)
      after++;
    const angle = angleDelta(bearing(path[before], p), bearing(p, path[after]));
    const degrees = (Math.abs(angle) * 180) / Math.PI;
    if (degrees < 33 || p.meters < 2 || path.at(-1)!.meters - p.meters < 3)
      continue;
    const last = turns.at(-1);
    if (last && p.meters - last.meters < 17 && last.angle * angle > 0) {
      if (Math.abs(angle) <= Math.abs(last.angle)) continue;
      turns.pop();
    }
    const side = angle > 0 ? "right" : "left";
    const action =
      degrees > 150 ? "U-turn" : (degrees < 53 ? "Bear " : "Turn ") + side;
    const street = p.street || path[after - 1].street || path[after].street;
    turns.push({ angle, action, street, meters: p.meters });
  }
  return turns;
}

// Index of the first segment ending at or beyond a given distance.
export function segmentAt(
  points: readonly { meters: number }[],
  meters: number,
) {
  let lo = 1,
    hi = points.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (points[mid].meters < meters) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function track(route: Route, p: XY, progress: number) {
  let distance = Infinity,
    meters = progress,
    yaw = route.start.yaw;
  for (
    let i = segmentAt(route.points, progress - 65);
    i < route.points.length;
    i++
  ) {
    const a = route.points[i - 1],
      b = route.points[i];
    if (a.meters > progress + 115) break;
    const length = b.meters - a.meters,
      dx = b.x - a.x,
      dz = b.z - a.z;
    const t = Math.max(
      0,
      Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (length * length)),
    );
    const d = Math.hypot(
      p.x - a.x - t * dx,
      p.z - a.z - t * dz,
      p.y === undefined ? 0 : 4 * (p.y - (a.y ?? 0) * (1 - t) - (b.y ?? 0) * t),
    );
    if (d < distance) {
      distance = d;
      meters = a.meters + t * length;
      yaw = a.yaw;
    }
  }
  return { distance, meters, yaw };
}

export function arrived(
  route: Route | undefined,
  gps: XY & { name: string },
  player: XY,
  progress: number,
) {
  const end = route?.end ?? gps;
  return (
    Math.abs((end.y ?? 0) - (player.y ?? 0)) < 2.5 &&
    dist(end, player) <
      (gps.name === "Map pin"
        ? 15
        : route
          ? Math.min(18, route.length * 0.35)
          : 22) &&
    (!route || route.length - progress < 32)
  );
}
