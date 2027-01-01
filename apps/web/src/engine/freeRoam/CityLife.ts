import * as T from "three";
import { Crowd } from "./Crowd";
import { dist, nearest, type XY } from "./mapData";
import type { Loaded } from "./FreeRoamPhysics";
import type { Driver, TrafficFlow } from "./TrafficFlow";
import { pointAt } from "../story/StoryRoute";
import type { Route } from "./Navigation";

export const pedestrianCap = {
  Potato: 0,
  Low: 6,
  Medium: 12,
  High: 18,
  Ultra: 18,
};
export const bays = [
  { name: "SN Customs · MG Road", x: 735.6, z: 7136.7, yaw: 1.82 },
  { name: "SN Customs · New BEL Road", x: -3404.1, z: 649.8, yaw: 2.47 },
  { name: "SN Customs · Airport Road", x: 2145.9, z: -12288.4, yaw: 0.48 },
];
export function serviceAt(p: XY, speed: number) {
  return Math.abs(speed) < 20 && Math.abs(p.y ?? 0) < 1
    ? bays.find((b) => dist(b, p) < 5)
    : undefined;
}
export class Heat {
  enabled = false;
  stars = 0;
  unseen = 0;
  private cooldown = 0;
  raise() {
    if (!this.enabled || this.cooldown > 0) return;
    this.stars = Math.min(3, this.stars + 1);
    this.cooldown = 1.8;
    this.unseen = 0;
  }
  clear() {
    this.unseen = this.stars = this.cooldown = 0;
  }
  tick(dt: number, seen: boolean) {
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (!this.enabled) this.clear();
    if (!this.stars) return false;
    this.unseen = seen ? 0 : this.unseen + dt;
    if (this.unseen >= 18) {
      this.clear();
      return true;
    }
    return false;
  }
}
type Walker = XY & {
  a: XY;
  b: XY;
  along: number;
  dir: number;
  wait: number;
  dodge: number;
};
type Cop = { v: Driver; route?: Route; at: number; next: number };
export class CityLife {
  readonly heat = new Heat();
  ambient = true;
  private walkers: Walker[] = [];
  private walkersVisible = 0;
  private police: Cop[] = [];
  private mesh = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshBasicMaterial(),
    220,
  );
  private crowd: Crowd;
  private obj = new T.Object3D();
  private color = new T.Color();
  private time = 0;
  siren = 0;
  private burst = 0;
  private origin: XY = { x: Infinity, z: 0 };
  private refresh = 0;
  private hornTime = -1;
  private lastCap = -1;
  private signs: T.Mesh[] = [];
  constructor(
    parent: T.Group,
    private flow?: TrafficFlow,
  ) {
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.crowd = new Crowd(parent);
    parent.add(this.mesh);
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 96;
    const c = canvas.getContext("2d")!;
    c.fillStyle = "#092525";
    c.fillRect(0, 0, 512, 96);
    c.fillStyle = "#69ffd0";
    c.font = "bold italic 53px sans-serif";
    c.fillText("SN CUSTOMS", 18, 66);
    c.fillRect(0, 90, 512, 6);
    const tex = new T.CanvasTexture(canvas);
    tex.colorSpace = T.SRGBColorSpace;
    const mat = new T.MeshBasicMaterial({ map: tex, side: T.DoubleSide });
    const geo = new T.PlaneGeometry(4.8, 0.9);
    for (const b of bays) {
      const sign = new T.Mesh(geo, mat);
      sign.position.set(b.x, 4.1, b.z);
      parent.add(sign);
      this.signs.push(sign);
    }
  }
  horn(p: XY) {
    this.hornTime = this.time;
    for (const v of this.flow?.cars ?? [])
      if (v.speed < 3 && dist(v, p) < 24) v.flash = 0.45;
  }
  repair(reset: () => void) {
    reset();
    this.clear();
    this.burst = 0.65;
  }
  clear() {
    this.siren = 0;
    this.heat.clear();
    this.police.length = 0;
    if (this.flow) this.flow.special.length = 0;
  }
  avoid = (p: XY) => {
    for (let i = 0; i < this.walkersVisible; i++) {
      const w = this.walkers[i];
      const d = dist(p, w);
      if (d < 0.72 && d > 0.001) {
        p.x += (p.x - w.x) * (0.72 / d - 1);
        p.z += (p.z - w.z) * (0.72 / d - 1);
      }
    }
  };
  private populate(p: XY, tiles: Map<string, Loaded>, cap: number) {
    this.walkers = this.walkers.filter((w) => dist(w, p) < 58).slice(0, cap);
    this.origin = { x: p.x, z: p.z };
    this.refresh = this.time + 3;
    if (this.walkers.length >= cap) return;
    const lines: { a: XY; b: XY; d: number }[] = [];
    for (const { data } of tiles.values())
      for (const r of data.roads) {
        if (
          r.heights ||
          r.widthM < 4 ||
          r.highway === "motorway" ||
          r.highway === "trunk"
        )
          continue;
        for (let j = 2; j < r.p.length; j += 2) {
          const x = r.p[j - 2],
            z = r.p[j - 1],
            dx = r.p[j] - x,
            dz = r.p[j + 1] - z,
            len = Math.hypot(dx, dz);
          if (len < 6) continue;
          const t = T.MathUtils.clamp(
            ((p.x - x) * dx + (p.z - z) * dz) / len / len,
            0,
            1,
          );
          if (Math.hypot(x + t * dx - p.x, z + t * dz - p.z) > 72) continue;
          for (const s of [-1, 1]) {
            const offset = (s * (r.widthM / 2 + 0.94)) / len;
            const pt = (f: number) => ({
              x: x + dx * f - dz * offset,
              z: z + dz * f + dx * offset,
            });
            const a = pt(Math.max(0, t - 27 / len)),
              b = pt(Math.min(1, t + 27 / len));
            lines.push({ a, b, d: dist(pt(t), p) });
          }
        }
      }
    lines.sort((a, b) => a.d - b.d);
    for (const { a, b } of lines) {
      const n = Math.ceil(dist(a, b) / 12);
      for (let k = 0; k < n; k++) {
        const f = (k + 0.5) / n,
          x = a.x + (b.x - a.x) * f,
          z = a.z + (b.z - a.z) * f;
        if (this.walkers.some((w) => Math.hypot(w.x - x, w.z - z) < 4))
          continue;
        let blocked = false;
        for (const { blocks, data } of tiles.values())
          if (
            blocks.contains({ x, z }) ||
            data.roads.some(
              (r) => nearest(r.p, { x, z }).distance < r.widthM / 2,
            )
          ) {
            blocked = true;
            break;
          }
        if (blocked) continue;
        this.walkers.push({
          a,
          b,
          x,
          z,
          along: f,
          dir: k % 2 ? 1 : -1,
          wait: k * 0.3,
          dodge: 0,
        });
        if (this.walkers.length >= cap) return;
      }
    }
  }

  private box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
    yaw = 0,
    roll = 0,
  ) {
    const m = this.mesh,
      o = this.obj;
    o.position.set(x, y, z);
    o.rotation.set(0, -yaw, roll, "YXZ");
    o.scale.set(w, h, d);
    o.updateMatrix();
    m.setMatrixAt(m.count, o.matrix);
    m.setColorAt(m.count++, this.color.setHex(color));
  }
  private pursuit(p: XY, dt: number, tiles: Map<string, Loaded>) {
    const flow = this.flow;
    if (!flow) return false;
    let seen = false;
    if (this.police.length < this.heat.stars) {
      const src = flow.cars.find(
        (v) =>
          dist(p, v) > 38 &&
          dist(p, v) < 120 &&
          this.police.every((c) => dist(c.v, v) > 15),
      );
      if (src) {
        const v: Driver = {
          ...src,
          kind: "car",
          role: "patrol",
          paint: 0,
          speed: 12,
          motion: undefined,
          dent: undefined,
        };
        flow.cars.splice(flow.cars.indexOf(src), 1);
        flow.special.push(v);
        this.police.push({ v, at: 0, next: 0 });
      }
    }
    this.siren = 0;
    for (const [index, cop] of this.police.entries()) {
      const v = cop.v,
        d = dist(p, v);
      this.siren = Math.max(this.siren, Math.max(0, 1 - d / 170) * 2.6);
      if (d < 105 && Math.abs((p.y ?? 0) - (v.y ?? 0)) < 3 && !seen) {
        seen = true;
        for (let i = 1; i < 8 && seen; i++)
          for (const { blocks } of tiles.values())
            if (
              blocks.contains({
                x: v.x + ((p.x - v.x) * i) / 8,
                z: v.z + ((p.z - v.z) * i) / 8,
              })
            ) {
              seen = false;
              break;
            }
      }
      if (this.time >= cop.next && d > 6 && d < 350) {
        cop.next = this.time + 1.6;
        // Stagger intercepts so patrols cover both sides of the next junction.
        const heading = "yaw" in p && typeof p.yaw === "number" ? p.yaw : 0;
        const lead = index ? 12 + index * 4 : 0;
        const route = flow.roads.route(v, {
          x: p.x + lead * Math.sin(heading),
          z: p.z - lead * Math.cos(heading),
          y: p.y,
        });
        if (route && dist(v, route.start) < 6) {
          cop.route = route;
          cop.at = 0;
        }
      }
      if (cop.route && d > 4 && cop.at < cop.route.length) {
        v.speed = Math.min(32 + this.heat.stars * 3, v.speed + dt * 7, d * 1.6);
        cop.at = Math.min(cop.route.length, cop.at + v.speed * dt);
        const q = pointAt(cop.route, cop.at);
        const lane = (index === 1 ? 1 : -1) * Math.min(1.5, cop.at / 12);
        v.x = q.x + Math.cos(q.yaw) * lane;
        v.z = q.z + Math.sin(q.yaw) * lane;
        v.y = q.y;
        v.yaw = q.yaw;
      } else v.speed = 0;
      for (const s of [-1, 1])
        this.box(
          v.x + Math.cos(v.yaw) * s * 0.91,
          (v.y ?? 0) + 0.7,
          v.z + Math.sin(v.yaw) * s * 0.91,
          0.05,
          0.28,
          2.8,
          0x122848,
          v.yaw,
        );
      const flash = Math.floor(this.time * 6) % 2;
      for (const s of [-1, 1])
        this.box(
          v.x + Math.cos(v.yaw) * s * 0.31,
          (v.y ?? 0) + 1.6,
          v.z + Math.sin(v.yaw) * s * 0.31,
          0.6,
          0.18,
          0.26,
          s > 0 === !!flash ? 0xff1728 : 0x156aff,
          v.yaw,
        );
    }
    if (this.heat.tick(dt, seen)) {
      this.clear();
      return true;
    }
    return false;
  }
  update(
    p: XY,
    dt: number,
    tier: keyof typeof pedestrianCap,
    tiles: Map<string, Loaded>,
    camera: T.Camera,
    sprinting: boolean,
    friday = false,
  ) {
    this.time += dt;
    this.mesh.count = 0;
    const cap = this.ambient ? pedestrianCap[tier] : 0;
    if (
      cap !== this.lastCap ||
      dist(p, this.origin) > 32 ||
      this.time > this.refresh
    ) {
      this.populate(p, tiles, cap);
      this.lastCap = cap;
    }
    this.crowd.begin(cap);
    // Reserve part of the same budget for readers and evening venue queues.
    if (cap)
      for (const tile of tiles.values()) {
        const root = (tile as Loaded & { root?: T.Group }).root;
        if (!root?.visible) continue;
        for (const list of [
          friday ? root.userData.patrons : null,
          root.userData.readers,
        ]) {
          if (!list) continue;
          for (const [x, , z, , , , angle] of list) {
            if (this.crowd.count >= Math.floor(cap / 3)) break;
            if (
              (p.x - x) ** 2 + (p.z - z) ** 2 > 38 ** 2 ||
              this.walkers.some(
                (w) => Math.abs(x - w.x) < 0.8 && Math.abs(z - w.z) < 0.8,
              )
            )
              continue;
            this.crowd.add(
              { x, z },
              -angle,
              Math.abs(Math.floor(x * 17 + z)),
              false,
              this.time,
            );
          }
        }
      }
    this.walkersVisible = Math.min(this.walkers.length, cap - this.crowd.count);
    for (const [i, w] of this.walkers.entries()) {
      const len = dist(w.a, w.b),
        dx = (w.b.x - w.a.x) / len,
        dz = (w.b.z - w.a.z) / len;
      const d = dist(w, p),
        react =
          (d < 17 && this.time - this.hornTime < 0.85) ||
          d < (sprinting ? 3 : 1.35);
      w.dodge += ((react ? 0.58 : 0) - w.dodge) * Math.min(1, dt * 6);
      w.wait -= dt;
      if (w.wait < 0 && !react)
        w.along += (dt * (1.04 + (i % 4) * 0.14) * w.dir) / len;
      if (w.along < 0 || w.along > 1) {
        w.along = T.MathUtils.clamp(w.along, 0, 1);
        w.dir *= -1;
        w.wait = 1.7;
      }
      const side =
        ((p.x - w.a.x) * dz - (p.z - w.a.z) * dx > 0 ? 1 : -1) * w.dodge;
      const x = w.a.x + dx * w.along * len - dz * side,
        z = w.a.z + dz * w.along * len + dx * side;
      let blocked = false;
      for (const { blocks } of tiles.values())
        if (blocks.contains({ x, z })) {
          blocked = true;
          break;
        }
      if (blocked) {
        w.dir *= -1;
        w.wait = 0.2;
        w.along = T.MathUtils.clamp(w.along + (w.dir * 0.1) / len, 0, 1);
        continue;
      }
      w.x = x;
      w.z = z;
      const yaw = react
        ? Math.atan2(p.x - x, z - p.z)
        : Math.atan2(dx * w.dir, -dz * w.dir);
      if (i < this.walkersVisible && d < 62)
        this.crowd.add(w, yaw, i, w.wait <= 0 && !react, this.time);
    }
    this.crowd.end();
    for (const [i, b] of bays.entries()) {
      const sign = this.signs[i];
      sign.visible = dist(b, p) < 120;
      if (!sign.visible) continue;
      sign.quaternion.copy(camera.quaternion);
      sign.visible = dist(b, p) > 7;
      const cos = Math.cos(b.yaw),
        sin = Math.sin(b.yaw);
      for (const s of [-1, 1]) {
        this.box(
          b.x + s * 2.7 * cos,
          0.09,
          b.z + s * 2.7 * sin,
          0.14,
          0.02,
          8,
          0x5cffc9,
          b.yaw,
        );
        this.box(
          b.x - s * 4 * sin,
          0.09,
          b.z + s * 4 * cos,
          5.4,
          0.02,
          0.14,
          0x5cffc9,
          b.yaw,
        );
      }
    }
    if (this.burst > 0) {
      this.burst -= dt;
      for (let i = 0; i < 16; i++)
        this.box(
          p.x + Math.cos(i * 3) * 1.5,
          1.6 - this.burst * 2,
          p.z + Math.sin(i * 3) * 2,
          0.08,
          0.12,
          0.08,
          0xcbfff2,
        );
    }
    const escaped = this.pursuit(p, dt, tiles);
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    return escaped;
  }
  dispose() {
    this.crowd.dispose();
    this.clear();
    this.mesh.removeFromParent();
    this.mesh.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    const sign = this.signs[0];
    sign.geometry.dispose();
    const mat = sign.material as T.MeshBasicMaterial;
    mat.map?.dispose();
    mat.dispose();
    for (const s of this.signs) s.removeFromParent();
  }
}
