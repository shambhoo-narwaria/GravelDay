import { driverReaction } from "./VehicleHijack";
import { isInsideHomeCompound } from "./SharedHome";
import * as T from "three";
import { StreetDanger } from "./StreetDanger";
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
  id: number;
  yaw: number;
  traveled: number;
  greetUntil: number;
  pushUntil?: number;
  reaction?: ReturnType<typeof driverReaction>;
  nextLook: number;
  passing: number;
  chat?: Walker;
  homeYaw?: number;
  outside: number;
  alertUntil: number;
  fleeUntil: number;
  hitUntil: number;
  lookX: number;
  lookZ: number;
  hp?: number;
  maxHp?: number;
  brawlUntil?: number;
  nextSwingAt?: number;
  knockoutUntil?: number;
};

export type StrikeResult = {
  x: number;
  z: number;
  ko: boolean;
  brawler: boolean;
  hp: number;
  maxHp: number;
};
type Cop = { v: Driver; route?: Route; at: number; next: number };
export class CityLife {
  readonly heat = new Heat();
  ambient = true;
  bustProgress = 0;
  onBusted?: () => void;
  private nextWalker = 0;
  onContact?: (speed: number) => void;
  private contactAfter = 0;
  private danger = new StreetDanger();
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
  private hornTime = -10;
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
  // One nearby pedestrian answers a greeting. No global crowd animation.
  neighbor(p: XY) {
    if ((p.y ?? 0) > 1.4) return;
    let near: Walker | undefined,
      best = 3.8;
    for (let i = 0; i < this.walkersVisible; i++) {
      const w = this.walkers[i],
        d = dist(w, p);
      if (
        d < best &&
        !(w.alertUntil > this.time) &&
        w.greetUntil + 2 < this.time
      ) {
        best = d;
        near = w;
      }
    }
    return near;
  }
  private speaker?: Walker;
  private reply?: { w: Walker; target: XY; at: number };
  onPush?: () => void;
  aim(p: XY, yaw: number) {
    let nearest = 4.2,
      result = yaw;
    for (let i = 0; i < this.walkersVisible; i++) {
      const w = this.walkers[i];
      if (w.knockoutUntil && w.knockoutUntil > this.time) continue;
      const d = dist(w, p);
      if (d >= nearest) continue;
      const bearing = Math.atan2(w.x - p.x, p.z - w.z);
      if (Math.cos(bearing - yaw) < 0.55) continue;
      nearest = d;
      result = bearing;
    }
    return result;
  }
  strike(
    p: XY,
    yaw: number,
    tiles: Map<string, Loaded>,
    power = 1,
    reach = 1.6,
  ): StrikeResult | null {
    let target: Walker | undefined,
      closest = reach + 0.18 * Math.max(0, power - 1);
    const sn = Math.sin(yaw),
      cs = Math.cos(yaw);
    for (let i = 0; i < this.walkersVisible; i++) {
      const w = this.walkers[i];
      if (w.knockoutUntil && w.knockoutUntil > this.time) continue;
      const d = dist(w, p);
      if (
        d >= closest ||
        w.hitUntil > this.time ||
        (w.x - p.x) * sn - (w.z - p.z) * cs < 0.42 * d
      )
        continue;
      let wall = false;
      for (const { blocks } of tiles.values())
        if (blocks.contains({ x: (p.x + w.x) / 2, z: (p.z + w.z) / 2 })) {
          wall = true;
          break;
        }
      if (!wall) {
        closest = d;
        target = w;
      }
    }
    if (!target) return null;
    this.endConversation();
    const w = target;
    if (w.chat) {
      w.chat.chat = undefined;
      w.chat = undefined;
    }
    const isBrawler =
      w.id % 3 === 0 ||
      w.reaction === "confront" ||
      (w.brawlUntil !== undefined && w.brawlUntil > this.time);
    if (w.maxHp === undefined || w.hp === undefined || w.hp <= 0) {
      w.maxHp = isBrawler ? 58 + (w.id % 3) * 14 : 28;
      w.hp = w.maxHp;
    }
    const damage = Math.max(14, Math.round(22 * power));
    w.hp = Math.max(0, w.hp - damage);
    const ko = w.hp <= 0;

    // Knockback along punch direction (safe against building walls & home compound)
    const kb = ko ? 0.95 : Math.min(0.65, 0.28 * power);
    const kx = w.x + sn * kb;
    const kz = w.z - cs * kb;
    let kbBlocked = isInsideHomeCompound({ x: kx, z: kz }, 0.55);
    if (!kbBlocked) {
      for (const { blocks } of tiles.values()) {
        if (blocks.contains({ x: kx, z: kz })) {
          kbBlocked = true;
          break;
        }
      }
    }
    if (!kbBlocked) {
      w.x = kx;
      w.z = kz;
    }

    w.lookX = p.x;
    w.lookZ = p.z;
    w.wait = 0;
    w.greetUntil = -1;
    w.alertUntil = this.time + 4.5;
    w.hitUntil = this.time + Math.min(0.52, 0.3 * power);

    for (let i = 0; i < this.walkersVisible; i++) {
      const a = this.walkers[i];
      if (a === w || dist(w, a) > 12) continue;
      a.alertUntil = this.time + 2.3;
      a.lookX = w.x;
      a.lookZ = w.z;
      if (a.id % 20 < 15 && !(a.brawlUntil && a.brawlUntil > this.time)) {
        a.fleeUntil = this.time + 1.6;
      }
    }

    w.dir =
      (w.x - p.x) * (w.b.x - w.a.x) + (w.z - p.z) * (w.b.z - w.a.z) > 0
        ? 1
        : -1;

    if (ko) {
      w.knockoutUntil = this.time + 7.5;
      w.brawlUntil = 0;
      w.fleeUntil = 0;
      w.pushUntil = 0;
      if (this.reply?.w === w) this.reply = undefined;
    } else if (isBrawler) {
      w.brawlUntil = this.time + 14;
      w.fleeUntil = 0;
      w.nextSwingAt = Math.max(w.nextSwingAt ?? 0, this.time + 0.72);
    } else {
      w.fleeUntil = this.time + 2.4;
    }
    this.heat.raise();
    return {
      x: w.x,
      z: w.z,
      ko,
      brawler: isBrawler,
      hp: w.hp,
      maxHp: w.maxHp,
    };
  }
  talkingTo(p: XY) {
    const w = this.speaker;
    if (!w || (p.y ?? 0) >= 1.4 || dist(w, p) >= 4.5 || w.wait <= 0) return;
    const i = this.walkers.indexOf(w);
    if (i >= 0 && i < this.walkersVisible) return w;
  }
  endConversation() {
    if (this.speaker) this.speaker.wait = 0;
    this.speaker = undefined;
  }
  greet(p: XY) {
    const w = this.neighbor(p);
    if (!w) return false;
    w.greetUntil = this.time + 2.4;
    this.speaker = w;
    w.wait = 10;
    return true;
  }
  witnessCrash(s: XY & { power: number }, y: number) {
    this.danger.crash({ x: s.x, z: s.z, y }, s.power, this.time);
  }
  // GTA carjack pull-out: spawn the exact seated NPC driver stumbling out the driver-side
  // door and sprinting away in panic while Dante & Layla take over the vehicle.
  ejectDriver(opts: {
    x: number;
    z: number;
    yaw: number;
    seed: number;
    side?: -1 | 1;
  }) {
    const side = opts.side ?? -1;
    const cos = Math.cos(opts.yaw);
    const sin = Math.sin(opts.yaw);
    const outX = cos * side;
    const outZ = sin * side;
    const start = {
      x: opts.x + outX * 1.18,
      z: opts.z + outZ * 1.18,
    };
    const end = {
      x: start.x + outX * 18 - sin * 12,
      z: start.z + outZ * 18 + cos * 12,
    };
    const fleeYaw = Math.atan2(end.x - start.x, -(end.z - start.z));
    const reaction = driverReaction(opts.seed);
    const ejected: Walker = {
      reaction,
      a: start,
      b: end,
      x: start.x,
      z: start.z,
      along: 0.02,
      dir: 1,
      wait: 0,
      dodge: 0,
      id: Math.abs(opts.seed) || this.nextWalker++,
      yaw: fleeYaw,
      traveled: 0,
      greetUntil: -1,
      nextLook: this.time + 12,
      passing: 0,
      outside: side,
      alertUntil: this.time + 8.5,
      fleeUntil: reaction === "flee" ? this.time + 7.5 : 0,
      hitUntil: this.time + 0.52,
      lookX: opts.x,
      lookZ: opts.z,
    };
    // Insert at front so the pushed-out driver is always visible even at pedestrian cap
    this.walkers.unshift(ejected);
    this.walkersVisible = Math.min(
      this.walkers.length,
      Math.max(this.walkersVisible, 1),
    );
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
  resetStreet() {
    this.clear();
    this.contactAfter = 0;
    this.walkers.length = this.walkersVisible = 0;
    this.refresh = -1;
  }
  clear() {
    this.reply = undefined;
    this.danger.clear();
    this.endConversation();
    this.siren = 0;
    this.bustProgress = 0;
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
  private populate(
    p: XY,
    tiles: Map<string, Loaded>,
    cap: number,
    friday: boolean,
  ) {
    this.walkers = this.walkers.filter((w) => dist(w, p) < 58).slice(0, cap);
    this.walkersVisible = Math.min(this.walkersVisible, this.walkers.length);
    for (const w of this.walkers)
      if (w.chat && !this.walkers.includes(w.chat)) w.chat = undefined;
    this.origin = { x: p.x, z: p.z };
    this.refresh = this.time + 3;
    // Venue patrons share the same reactions and interaction budget as walkers.
    let patrons = this.walkers.filter((w) => w.homeYaw !== undefined).length;
    for (const tile of tiles.values()) {
      const root = (tile as Loaded & { root?: T.Group }).root;
      if (!root?.visible || patrons >= Math.floor(cap / 3)) continue;
      for (const list of [
        friday ? root.userData.patrons : null,
        root.userData.readers,
      ]) {
        if (!list) continue;
        for (const [x, , z, , , , angle] of list) {
          if (patrons >= Math.floor(cap / 3)) break;
          if (
            (p.x - x) ** 2 + (p.z - z) ** 2 > 38 ** 2 ||
            this.walkers.some(
              (w) => Math.abs(w.x - x) < 1.4 && Math.abs(w.z - z) < 1.4,
            )
          )
            continue;
          const dx = Math.cos(angle) * 3,
            dz = -Math.sin(angle) * 3;
          if (this.walkers.length >= cap) {
            const replace = this.walkers.findIndex(
              (w) => w.homeYaw === undefined && dist(w, p) > 25,
            );
            if (replace < 0) break;
            this.walkers.splice(replace, 1);
          }
          this.walkers.push({
            a: { x: x - dx, z: z - dz },
            b: { x: x + dx, z: z + dz },
            x,
            z,
            along: 0.5,
            dir: 1,
            wait: 0,
            dodge: 0,
            id: this.nextWalker++,
            traveled: 0,
            greetUntil: -1,
            nextLook: this.time + 6,
            passing: 0,
            yaw: -angle,
            homeYaw: -angle,
            outside: 0,
            alertUntil: 0,
            fleeUntil: 0,
            hitUntil: 0,
            lookX: x,
            lookZ: z,
          });
          patrons++;
        }
      }
    }
    if (this.walkers.length >= cap) return;
    const lines: { a: XY; b: XY; d: number; outside: number }[] = [];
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
            lines.push({ a, b, outside: s, d: dist(pt(t), p) });
          }
        }
      }
    lines.sort((a, b) => a.d - b.d);
    for (const { a, b, outside } of lines) {
      const n = Math.ceil(dist(a, b) / 12);
      for (let k = 0; k < n; k++) {
        const f = (k + 0.5) / n,
          x = a.x + (b.x - a.x) * f,
          z = a.z + (b.z - a.z) * f;
        if (this.walkers.some((w) => Math.hypot(w.x - x, w.z - z) < 4))
          continue;
        if (isInsideHomeCompound({ x, z }, 0.75)) continue;
        let blocked = false;
        for (const { blocks, data } of tiles.values())
          if (
            blocks.contains({ x, z }) ||
            data.roads.some(
              (r) =>
                !r.heights &&
                nearest(r.p, { x, z }).distance < r.widthM / 2 + 0.36,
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
          outside,
          alertUntil: 0,
          fleeUntil: 0,
          hitUntil: 0,
          lookX: x,
          lookZ: z,
          along: f,
          dir: k % 2 ? 1 : -1,
          wait: k * 0.3,
          dodge: 0,
          id: this.nextWalker++,
          traveled: 0,
          greetUntil: -1,
          nextLook: this.time + 4 + ((this.nextWalker * 7) % 13),
          passing: 0,
          yaw: Math.atan2(b.x - a.x, a.z - b.z) + (k % 2 ? 0 : Math.PI),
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
  private pursuit(
    p: XY,
    dt: number,
    tiles: Map<string, Loaded>,
    playerSpeedMs = Infinity,
  ) {
    const flow = this.flow;
    if (!flow) return false;
    let seen = false;
    let closeCop = false;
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
      if (d < 11 && Math.abs((p.y ?? 0) - (v.y ?? 0)) < 2.2) closeCop = true;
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
    }
    if (this.heat.stars > 0 && closeCop && playerSpeedMs < 1.8) {
      this.bustProgress = Math.min(1, this.bustProgress + dt / 3.5);
      if (this.bustProgress >= 1) {
        this.clear();
        this.onBusted?.();
        return false;
      }
    } else {
      this.bustProgress = Math.max(0, this.bustProgress - dt * 1.5);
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
    vehicle?: Parameters<StreetDanger["prepare"]>[0],
  ) {
    this.time += dt;
    this.mesh.count = 0;
    const cap = this.ambient ? pedestrianCap[tier] : 0;
    if (
      cap !== this.lastCap ||
      dist(p, this.origin) > 32 ||
      this.time > this.refresh
    ) {
      this.populate(p, tiles, cap, friday);
      this.lastCap = cap;
    }
    this.crowd.begin(cap);
    // Check nearby pairs five times a second, capped at 153 pairs on Ultra.
    if (Math.floor(this.time * 5) !== Math.floor((this.time - dt) * 5)) {
      for (const w of this.walkers) {
        w.passing = 0;
        if (
          w.chat &&
          (w.wait <= 0 || w.chat.wait <= 0 || dist(w, w.chat) > 2.3)
        )
          w.chat = undefined;
      }
      for (let i = 0; i < this.walkersVisible; i++) {
        const a = this.walkers[i];
        for (let j = 0; j < i; j++) {
          const b = this.walkers[j];
          const dx = b.x - a.x,
            dz = b.z - a.z,
            d2 = dx * dx + dz * dz;
          if (
            d2 > 5 ||
            a.alertUntil > this.time ||
            b.alertUntil > this.time ||
            a === this.speaker ||
            b === this.speaker
          )
            continue;
          if (
            !a.chat &&
            !b.chat &&
            a.nextLook < this.time &&
            b.nextLook < this.time &&
            d2 > 1.15 &&
            d2 < 3.6 &&
            dist(a, p) > 4
          ) {
            a.chat = b;
            b.chat = a;
            a.wait = b.wait = 2.7;
            a.nextLook = b.nextLook = this.time + 16;
          } else if (!a.chat && !b.chat) {
            const sign =
              (a.b.x - a.a.x) * (b.b.x - b.a.x) +
                (a.b.z - a.a.z) * (b.b.z - b.a.z) >=
              0
                ? 1
                : -1;
            a.passing = 0.4;
            b.passing = -0.4 * sign;
          }
        }
      }
    }
    if (this.reply && this.time >= this.reply.at) {
      const { w, target } = this.reply;
      this.reply = undefined;
      const stillStanding = !(w.knockoutUntil && w.knockoutUntil > this.time);
      if (!vehicle && stillStanding && this.walkers.includes(w) && w.fleeUntil < this.time) {
        if (dist(target, w) < 1.62) {
          this.onPush?.();
          w.pushUntil = this.time + 0.34;
        }
        if (!(w.brawlUntil && w.brawlUntil > this.time)) {
          w.fleeUntil = this.time + 1.5;
        }
      }
    }
    this.danger.prepare(vehicle, this.flow?.playerShape);
    this.walkersVisible = this.crowd.ready
      ? Math.min(this.walkers.length, cap - this.crowd.count)
      : 0;
    if (this.speaker && !this.talkingTo(p)) this.endConversation();
    for (const [i, w] of this.walkers.entries()) {
      const d = (p.y ?? 0) > 1.5 ? Infinity : dist(w, p);
      // Knocked-out fighter stays down on the ground until recovery timer expires
      if (w.knockoutUntil && w.knockoutUntil > this.time) {
        const rem = w.knockoutUntil - this.time;
        const elapsed = 7.5 - rem;
        const down =
          elapsed < 0.28
            ? elapsed / 0.28
            : rem < 0.55
              ? rem / 0.55
              : 1;
        if (i < this.walkersVisible && d < 62) {
          this.crowd.add(w, w.yaw, w.id, false, this.time, 0, false, 0, 0, down);
        }
        continue;
      }

      // Active street brawler squares up, steps into range, and telegraphs punches
      if (w.brawlUntil && w.brawlUntil > this.time) {
        if (vehicle || d > 16) {
          w.brawlUntil = 0;
        } else {
          w.lookX = p.x;
          w.lookZ = p.z;
          w.alertUntil = this.time + 0.4;
          const hit = w.hitUntil > this.time;
          let moved = 0;
          if (!hit && d > 1.32) {
            const stepDist = Math.min(d - 1.25, 2.25 * dt);
            const nx = w.x + ((p.x - w.x) / d) * stepDist;
            const nz = w.z + ((p.z - w.z) / d) * stepDist;
            let wallHit = isInsideHomeCompound({ x: nx, z: nz }, 0.55);
            if (!wallHit) {
              for (const { blocks } of tiles.values()) {
                if (blocks.contains({ x: nx, z: nz })) {
                  wallHit = true;
                  break;
                }
              }
            }
            if (!wallHit) {
              w.x = nx;
              w.z = nz;
              w.traveled += stepDist;
              moved = stepDist;
            }
          }
          if (
            !hit &&
            d <= 1.62 &&
            !this.reply &&
            this.time >= (w.nextSwingAt ?? 0)
          ) {
            w.pushUntil = this.time + 0.36;
            this.reply = { w, target: p, at: this.time + 0.3 };
            w.nextSwingAt = this.time + 1.35 + (w.id % 3) * 0.15;
          }
          const wantYaw = Math.atan2(p.x - w.x, w.z - p.z);
          const turn = wantYaw - w.yaw;
          w.yaw +=
            Math.atan2(Math.sin(turn), Math.cos(turn)) *
            (1 - Math.exp(-dt * 10));
          const walking = moved > dt * 0.12;
          if (i < this.walkersVisible && d < 62) {
            this.crowd.add(
              w,
              w.yaw,
              w.id,
              walking,
              walking ? w.traveled : this.time,
              0,
              false,
              hit ? Math.min(1, (w.hitUntil - this.time) / 0.34) : 0,
              w.pushUntil && w.pushUntil > this.time
                ? (w.pushUntil - this.time) / 0.36
                : 0,
            );
          }
          continue;
        }
      }

      const len = dist(w.a, w.b),
        dx = (w.b.x - w.a.x) / len,
        dz = (w.b.z - w.a.z) / len;
      if (w.reaction && this.time > w.hitUntil) {
        const until =
          w.alertUntil - 8.5 + (w.reaction === "confront" ? 1.4 : 2.5);
        if (w.reaction === "confront" && !vehicle && d < 2.6) {
          w.brawlUntil = this.time + 14;
          w.nextSwingAt = this.time + 0.6;
          w.reaction = undefined;
        } else if (this.time >= until) {
          w.fleeUntil = this.time + 4;
          w.reaction = undefined;
        } else if (w.reaction === "confront") w.pushUntil = this.time + 0.22;
      }
      const risk = this.danger.check(w, this.time);
      if (risk) {
        const source = this.danger.source;
        w.lookX = source.x;
        w.lookZ = source.z;
        w.alertUntil = this.time + 1.35 + (w.id % 4) * 0.18;
        w.nextLook = this.time + 6;
        if (w.chat) {
          w.chat.chat = undefined;
          w.chat = undefined;
        }
        if (risk >= 2 && w.fleeUntil < this.time) {
          w.dir = (w.x - source.x) * dx + (w.z - source.z) * dz > 0 ? 1 : -1;
          if (w.along < 0.12) w.dir = 1;
          if (w.along > 0.88) w.dir = -1;
          w.fleeUntil = this.time + 0.85 + (w.id % 3) * 0.16;
          w.wait = 0;
        }
        if (risk === 3 && (!w.hitUntil || this.time > w.hitUntil + 0.45)) {
          if (vehicle && this.time >= this.contactAfter) {
            this.onContact?.(Math.hypot(vehicle.vx, vehicle.vz));
            this.contactAfter = this.time + 0.38;
          }
          w.hitUntil = this.time + 0.34;
          w.fleeUntil = this.time + 1.48;
        }
      }
      const alert = w.alertUntil > this.time,
        running =
          w.fleeUntil > this.time && !(w.pushUntil && w.pushUntil > this.time),
        hit = w.hitUntil > this.time;
      const startled =
        alert ||
        (d < 17 && this.time - this.hornTime < 0.6 + (w.id % 5) * 0.12) ||
        d < (sprinting ? 3 : w === this.speaker ? 0.65 : 1.25);
      if (startled && w === this.speaker) this.endConversation();
      if (startled) w.greetUntil = -1;
      const greeting = w.greetUntil > this.time;
      const sideTarget = running
        ? (w.outside ||
            ((w.x - w.lookX) * -dz + (w.z - w.lookZ) * dx > 0 ? 1 : -1)) *
          (hit ? 1.7 : 1.05)
        : alert
          ? 0
          : startled
            ? ((p.x - w.a.x) * dz - (p.z - w.a.z) * dx > 0 ? 1 : -1) * 0.62
            : w.passing;
      w.dodge +=
        (sideTarget - w.dodge) *
        (1 - Math.exp(-dt * (hit ? 15 : running ? 9 : 6)));
      w.wait -= dt;
      if (running) {
        w.along += (dt * (hit ? 2.1 : 3.85) * w.dir) / len;
      } else if (w.homeYaw !== undefined && !startled && w.wait <= 0) {
        w.along += T.MathUtils.clamp(0.5 - w.along, -dt / len, dt / len);
      } else if (w.wait < 0 && !startled) {
        if (this.time > w.nextLook + 4) {
          w.wait = 1.2 + (w.id % 3) * 0.45;
          w.nextLook = this.time + 9 + (w.id % 8);
        } else w.along += (dt * (1.04 + (w.id % 4) * 0.14) * w.dir) / len;
      }
      if (w.along < 0 || w.along > 1) {
        w.along = T.MathUtils.clamp(w.along, 0, 1);
        w.dir *= -1;
        w.wait = 0.8 + (w.id % 5) * 0.24;
      }
      const side = w.dodge;
      let x = w.a.x + dx * w.along * len - dz * side,
        z = w.a.z + dz * w.along * len + dx * side;
      let blocked = isInsideHomeCompound({ x, z }, 0.55);
      if (!blocked) {
        for (const { blocks } of tiles.values())
          if (blocks.contains({ x, z })) {
            blocked = true;
            break;
          }
      }
      if (!blocked && this.flow) {
        const hitParkedCar = (car: {
          x: number;
          z: number;
          y?: number;
          yaw: number;
          kind: string;
          length?: number;
          radius?: number;
        }) => {
          if (Math.abs((car.y ?? 0) - (p.y ?? 0)) > 2) return false;
          const halfLen =
            (car.length ??
              (car.kind === "bus"
                ? 9.4
                : car.kind === "auto"
                  ? 2.5
                  : car.kind === "bike"
                    ? 1.9
                    : 4.2)) *
              0.5 +
            0.35;
          const halfW =
            (car.radius ??
              (car.kind === "bus" ? 1.3 : car.kind === "bike" ? 0.55 : 0.96)) +
            0.35;
          const dxCar = x - car.x;
          const dzCar = z - car.z;
          const sinCar = Math.sin(car.yaw);
          const cosCar = Math.cos(car.yaw);
          const alongCar = dxCar * sinCar - dzCar * cosCar;
          const sideCar = dxCar * cosCar + dzCar * sinCar;
          return Math.abs(alongCar) < halfLen && Math.abs(sideCar) < halfW;
        };
        if (
          this.flow.parkedPlayerCar &&
          hitParkedCar(this.flow.parkedPlayerCar)
        ) {
          blocked = true;
        } else {
          for (const ep of this.flow.extraParked) {
            if (hitParkedCar(ep)) {
              blocked = true;
              break;
            }
          }
        }
      }
      if (blocked) {
        // Keep the character visible at their last safe position. Run along
        // the pavement if a shop wall prevents the sideways step.
        const oldSide = (w.z - w.a.z) * dx - (w.x - w.a.x) * dz;
        const test = {
          x: w.a.x + dx * w.along * len - dz * oldSide,
          z: w.a.z + dz * w.along * len + dx * oldSide,
        };
        w.dodge = oldSide;
        x = test.x;
        z = test.z;
        let testBlocked = isInsideHomeCompound(test, 0.55);
        if (!testBlocked) {
          for (const { blocks } of tiles.values())
            if (blocks.contains(test)) {
              testBlocked = true;
              break;
            }
        }
        if (testBlocked) {
          w.dir *= -1;
          w.wait = 0.2;
          w.along = ((w.x - w.a.x) * dx + (w.z - w.a.z) * dz) / len;
          x = w.x;
          z = w.z;
        }
      }
      const moved = Math.hypot(w.x - x, w.z - z);
      w.traveled += moved;
      const movementYaw = Math.atan2(x - w.x, w.z - z);
      w.x = x;
      w.z = z;
      const face = startled || greeting || w === this.speaker ? p : w.chat;
      const yaw =
        alert && (!running || hit)
          ? Math.atan2(w.lookX - x, z - w.lookZ)
          : face && !running
            ? Math.atan2(face.x - x, z - face.z)
            : w.homeYaw !== undefined && !running && moved < dt * 0.12
              ? w.homeYaw
              : moved > dt * 0.12
                ? movementYaw
                : Math.atan2(dx * w.dir, -dz * w.dir);
      const turn = yaw - w.yaw;
      w.yaw +=
        Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-dt * 8));
      const walking = moved > dt * 0.12;
      if (i < this.walkersVisible && d < 62)
        this.crowd.add(
          w,
          w.yaw,
          w.id,
          walking,
          walking ? w.traveled : this.time,
          greeting ? 1 - (w.greetUntil - this.time) / 2.4 : 0,
          running,
          hit ? Math.min(1, (w.hitUntil - this.time) / 0.34) : 0,
          w.pushUntil && w.pushUntil > this.time
            ? (w.pushUntil - this.time) / 0.31
            : 0,
        );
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
    const playerSpeedMs = vehicle
      ? Math.hypot(vehicle.vx, vehicle.vz)
      : sprinting
        ? 6
        : 0;
    const escaped = this.pursuit(p, dt, tiles, playerSpeedMs);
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
