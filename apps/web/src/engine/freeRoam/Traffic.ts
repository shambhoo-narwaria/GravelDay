import { damageMaterial } from "./CrashEffects";
import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { texture, graphicsProfile, type Graphics } from "../Renderer";
import {
  kinds,
  phase,
  TrafficFlow,
  type Kind,
  type Driver,
} from "./TrafficFlow";
import { dist, type XY } from "./mapData";
import type { Streets } from "./Navigation";

const rubber = 0x17191b,
  glass = 0x294051,
  chrome = 0xb3b9bb,
  white = 0xedeee0,
  blue = 0x1668a3,
  green = 0x17844c,
  gold = 0xf5b526;
const paint = [0xf0ece3, 0x9da9b6, 0x9f2924, 0x226894, 0x464451];
function body(kind: Kind, colour: number, parked = false) {
  const parts: T.BufferGeometry[] = [];
  function part(
    geo: T.BufferGeometry,
    col: number,
    x: number,
    y: number,
    z: number,
  ) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    const n = g.attributes.position.count,
      c = new T.Color(col),
      data = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(data, i * 3);
    g.setAttribute("color", new T.BufferAttribute(data, 3));
    parts.push(g.translate(x, y, z));
  }
  function box(
    col: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    r = 0,
    tilt = 0,
  ) {
    const shape = r
      ? new RoundedBoxGeometry(w, h, d, 1, r)
      : new T.BoxGeometry(w, h, d);
    part(shape.rotateX(tilt), col, x, y, z);
  }
  function round(
    col: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) {
    part(new T.SphereGeometry(1, 9, 6).scale(w, h, d), col, x, y, z);
  }
  function wheel(x: number, z: number, r: number, w: number) {
    for (const [rad, width, col] of [
      [r, w, rubber],
      [r * 0.62, w + 0.014, chrome],
      [r * 0.34, w + 0.022, 0x555863],
    ])
      part(
        new T.CylinderGeometry(rad, rad, width, 12).rotateZ(Math.PI / 2),
        col,
        x,
        r,
        z,
      );
  }
  function human(x: number, y: number, z: number, helmet = false) {
    const skin = 0x995534,
      shirt = helmet ? colour : 0xb9d3df;
    box(shirt, x, y, z, 0.405, 0.52, 0.25, 0.065);
    round(skin, x, y + 0.36, z - 0.025, 0.12, 0.155, 0.13);
    round(
      helmet ? 0x1e2635 : 0x211817,
      x,
      y + 0.438,
      z - 0.015,
      helmet ? 0.158 : 0.13,
      helmet ? 0.156 : 0.09,
      helmet ? 0.17 : 0.135,
    );
    if (helmet) box(glass, x, y + 0.37, z - 0.16, 0.258, 0.08, 0.05, 0.02);
    else
      for (const s of [-1, 1])
        box(0x281915, x + s * 0.046, y + 0.37, z - 0.15, 0.022, 0.017, 0.01);
    for (const s of [-1, 1]) {
      box(
        shirt,
        x + s * 0.214,
        y + 0.035,
        z - 0.085,
        0.098,
        0.22,
        0.195,
        0.03,
        0.45,
      );
      box(skin, x + s * 0.22, y - 0.01, z - 0.26, 0.076, 0.08, 0.23, 0.025);
    }
  }
  if (kind === "bus") {
    // Locally styled two-door, right-hand drive city bus. Open front glazing
    // exposes the driver, controls and handrails without sorting alpha layers.
    for (const s of [-1, 1]) {
      wheel(s * 1.03, -2.93, 0.46, 0.32);
      wheel(s * 1.03, 2.95, 0.46, 0.32);
    }
    box(blue, 0, 0.93, 0, 2.44, 1.08, 9.35, 0.13);
    box(white, 0, 1.57, 0, 2.45, 0.59, 9.32);
    box(0x115384, 0, 1.31, 0, 2.46, 0.11, 9.36);
    box(glass, 0, 2.27, 0.74, 2.38, 1.08, 7.78);
    box(white, 0, 2.94, 0, 2.45, 0.37, 9.38, 0.115);
    box(0xb4c2c9, 0, 3.2, 0.4, 1.7, 0.25, 3.7, 0.08);
    box(0x1c2931, 0, 2.19, -3.17, 2.28, 1.14, 0.09);
    box(rubber, 0, 1.79, -4.36, 2.22, 0.12, 0.55);
    box(rubber, 0.61, 2.08, -3.55, 0.52, 0.73, 0.16, 0.06);
    box(rubber, 0.61, 1.89, -4.22, 0.09, 0.36, 0.09, 0, -0.46);
    human(0.61, 2.07, -3.78);
    box(0x233744, 0, 1.04, -4.684, 1.14, 0.29, 0.032);
    for (let row = 0; row < 3; row++)
      box(chrome, 0, 0.96 + row * 0.08, -4.705, 1.09, 0.019, 0.014);
    box(rubber, 0, 0.53, -4.676, 2.29, 0.135, 0.08);
    box(rubber, 0, 1.85, -4.68, 2.39, 0.07, 0.063);
    box(rubber, 0, 2.31, -4.65, 0.045, 0.94, 0.05);
    for (const side of [-1, 1]) {
      part(
        new T.BoxGeometry(0.87, 0.024, 0.03).rotateZ(0.11),
        rubber,
        side * 0.59,
        1.94,
        -4.7,
      );
      box(gold, side * 1.06, 1.15, -4.685, 0.14, 0.072, 0.04);
      box(gold, side * 1.235, 1.43, 0, 0.018, 0.054, 9.06);
      box(rubber, side * 1.24, 2.48, -4.43, 0.2, 0.04, 0.048);
    }
    part(
      new T.TorusGeometry(0.202, 0.024, 5, 14).rotateX(-0.87),
      rubber,
      0.61,
      2.02,
      -4.16,
    );
    box(gold, -0.45, 2.22, -3.86, 0.035, 1.17, 0.04);
    for (const s of [-1, 1]) {
      for (let n = 0; n < 9; n++)
        box(white, 1.19 * s, 2.27, -4.55 + n * 1.14, 0.075, 1.16, 0.087);
      box(rubber, s * 1.32, 2.32, -4.43, 0.185, 0.42, 0.115, 0.048);
      box(white, s * 0.89, 0.97, -4.682, 0.45, 0.195, 0.055, 0.035);
      box(0xc72a19, s * 1.055, 1.17, 4.67, 0.17, 0.5, 0.04);
      for (let j = 0; j < 8; j++)
        box(0x728e99, s * 1.2, 2.52, -3.38 + j * 1.14, 0.021, 0.025, 1.06);

      box(0xffb426, 0, 0.74, s * 4.69, 0.55, 0.16, 0.026);
    }
    for (const z of [-3.43, 2.08]) {
      box(glass, -1.231, 1.63, z, 0.026, 2.24, 1.03);
      box(rubber, -1.252, 1.63, z, 0.03, 2.25, 0.052);
    }
    for (let j = 0; j < 5; j++)
      box(rubber, 0, 0.94 + j * 0.068, 4.688, 1.56, 0.032, 0.025);
  } else if (kind === "auto") {
    box(green, 0, 0.58, 0, 1.37, 0.59, 2.3, 0.17);
    box(gold, 0, 1.73, 0.08, 1.45, 0.27, 2.29, 0.12);
    box(gold, 0, 1.27, 1.065, 1.39, 0.94, 0.13, 0.05);
    box(glass, 0, 1.39, 1.14, 1.02, 0.36, 0.04);
    box(glass, 0, 1.26, -0.985, 1.23, 0.7, 0.06, 0, 0.26);
    box(rubber, 0, 1, 0.62, 1.27, 0.51, 0.32, 0.09);
    if (!parked) human(0, 1.01, -0.36);
    for (const s of [-1, 1]) {
      wheel(s * 0.62, 0.73, 0.248, 0.186);
      box(gold, s * 0.63, 1.27, -0.98, 0.073, 0.8, 0.08, 0, 0.26);
      box(gold, s * 0.61, 1.27, 0.21, 0.055, 0.84, 0.055);
      box(white, s * 0.44, 0.64, -1.16, 0.18, 0.16, 0.035, 0.02);
      box(0xc93415, s * 0.53, 0.64, 1.16, 0.116, 0.22, 0.041);
    }
    wheel(0, -0.94, 0.26, 0.19);
    box(gold, 0, 0.64, 1.173, 0.42, 0.12, 0.014);
  } else if (kind === "bike") {
    wheel(0, -0.65, 0.292, 0.124);
    wheel(0, 0.65, 0.292, 0.139);
    box(chrome, 0, 0.54, -0.59, 0.1, 0.63, 0.114, 0, 0.21);
    box(rubber, 0, 0.53, 0, 0.35, 0.45, 1.14, 0.088);
    box(colour, 0, 0.75, -0.29, 0.4, 0.29, 0.56, 0.11);
    box(rubber, 0, 0.75, 0.33, 0.39, 0.12, 0.82, 0.05);
    box(white, 0, 0.81, -0.711, 0.212, 0.18, 0.07, 0.03);
    box(0xdb2716, 0, 0.76, 0.817, 0.2, 0.106, 0.05);
    for (const s of [-1, 1]) {
      box(0x212736, s * 0.2, 0.66, 0.08, 0.14, 0.25, 0.47, 0.06);
      box(0x212736, s * 0.2, 0.47, -0.081, 0.13, 0.42, 0.15, 0.046);
      box(chrome, s * 0.26, 0.39, 0.37, 0.077, 0.084, 0.71);
    }
    human(0, 1.108, 0.04, true);
    box(rubber, 0, 1.048, -0.36, 0.697, 0.063, 0.091);
  } else {
    box(colour, 0, 0.662, 0, 1.799, 0.744, 4.09, 0.208);
    box(glass, 0, 1.129, 0.14, 1.59, 0.643, 2.43, 0.25);
    box(colour, 0, 1.428, 0.14, 1.54, 0.135, 1.95, 0.065);
    box(glass, 0, 1.15, -1.091, 1.48, 0.77, 0.09, 0, 0.74);
    box(rubber, 0, 0.477, -2.043, 1.24, 0.194, 0.038);
    for (const s of [-1, 1]) {
      for (const z of [-1.31, 1.325]) wheel(0.791 * s, z, 0.327, 0.245);
      box(colour, 0.793 * s, 1.17, 0.18, 0.049, 0.554, 0.094);
      box(colour, s * 0.91, 1.04, -0.801, 0.21, 0.133, 0.15, 0.04);
      box(white, s * 0.61, 0.754, -2.033, 0.42, 0.14, 0.061, 0.022);
      box(0x99201d, s * 0.633, 0.779, 2.039, 0.43, 0.155, 0.06, 0.027);
      box(white, 0, 0.59, 2.053 * s, 0.491, 0.126, 0.018);
    }
  }
  const model = mergeGeometries(parts);
  parts.forEach((g) => g.dispose());
  return model;
}

const max = 44;
export class Traffic {
  readonly flow: TrafficFlow;
  readonly root = new T.Group();
  private models: T.InstancedMesh[] = [];
  private batches: T.InstancedMesh[] = [];
  private bulbs: T.InstancedMesh;
  private poles: T.InstancedMesh;
  private boards: T.InstancedMesh;
  private brake: T.InstancedMesh;
  private shadow: T.InstancedMesh;
  private lean = new T.Matrix4();
  private matrix = new T.Matrix4();
  private colour = new T.Color();
  private acc = 0;
  private lastX = Infinity;
  private lastZ = 0;
  constructor(parent: T.Group, roads: Streets) {
    this.flow = new TrafficFlow(roads);
    this.root.name = "Bengaluru traffic";
    parent.add(this.root);
    const make = (
      name: string,
      geometry: T.BufferGeometry,
      material: T.Material,
      count = max,
    ) => {
      const m = new T.InstancedMesh(geometry, material, count);
      m.name = name;
      m.count = 0;
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(T.DynamicDrawUsage);
      this.root.add(m);
      this.batches.push(m);
      return m;
    };
    const shell = new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.55,
      metalness: 0.12,
    });
    damageMaterial(shell);
    for (const [i, k] of [
      ...kinds,
      "car" as const,
      "car" as const,
      "auto" as const,
      "car" as const,
      "car" as const,
      "car" as const,
    ].entries()) {
      const geo = body(
        k,
        i === 7
          ? 0x161823
          : i === 8
            ? 0xadbccd
            : i === 9
              ? 0x22212a
              : paint[i % 5],
        i === 6,
      );
      if (i === 9) geo.scale(1.04, 1.26, 1.09);
      geo.setAttribute(
        "gdHit",
        new T.InstancedBufferAttribute(new Float32Array(max * 8), 4).setUsage(
          T.DynamicDrawUsage,
        ),
      );
      this.models.push(make(k, geo, shell, max * 2));
    }
    const display = texture(512, 128, (c) => {
      c.fillStyle = "#101912";
      c.fillRect(0, 0, 512, 128);
      c.fillStyle = "#ffc648";
      c.font = "bold 59px Arial";
      c.textAlign = "center";
      c.fillText("BMTC   •   335E", 256, 57, 491);
      c.fillStyle = "#faedaf";
      c.font = "bold 45px Arial";
      c.fillText("ಬೆಂಗಳೂರು   BENGALURU", 256, 111, 482);
    });
    this.boards = make(
      "BMTC displays",
      new T.PlaneGeometry(2.15, 0.46),
      new T.MeshBasicMaterial({ map: display, toneMapped: false }),
      max * 2,
    );
    const basic = new T.MeshBasicMaterial({ toneMapped: false });
    this.bulbs = make(
      "Signal lenses",
      new T.CylinderGeometry(0.147, 0.147, 0.089, 10).rotateX(Math.PI / 2),
      basic,
      240,
    );
    this.poles = make(
      "Signal posts",
      new T.BoxGeometry(),
      new T.MeshLambertMaterial(),
      160,
    );
    this.brake = make(
      "Brake lamps",
      new T.BoxGeometry(1, 1, 1),
      basic,
      max * 2,
    );
    this.shadow = make(
      "Tyre shadows",
      new T.PlaneGeometry().rotateX(-Math.PI / 2),
      new T.MeshBasicMaterial({
        color: 0x100e17,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      }),
    );
  }
  private push(
    m: T.InstancedMesh,
    x: number,
    y: number,
    z: number,
    yaw: number,
    w = 1,
    h = 1,
    d = 1,
    col?: number,
    roll = 0,
    pitch = 0,
  ) {
    if (m.count >= m.instanceMatrix.count) return;
    const mat = this.matrix.makeRotationY(-yaw),
      e = mat.elements;
    e[0] *= w;
    e[2] *= w;
    e[5] = h;
    e[8] *= d;
    e[10] *= d;
    if (pitch) mat.multiply(this.lean.makeRotationX(pitch));
    if (roll) mat.multiply(this.lean.makeRotationZ(roll));
    mat.setPosition(x, y, z);
    if (col !== undefined) m.setColorAt(m.count, this.colour.setHex(col));
    m.setMatrixAt(m.count++, mat);
  }
  private drawCar(v: Driver) {
    const { x, z, yaw, kind } = v;
    const idx =
      v.role === "patrol"
        ? 0
        : v.role && v.role !== "pace"
          ? v.role === "tail"
            ? 8
            : v.role === "rival"
              ? 7
              : 9
          : v.parked && kind === "auto"
            ? 6
            : kind === "car"
              ? [0, 4, 5][v.paint % 3]
              : kinds.indexOf(kind);
    const lean = (v.motion?.lean ?? 0) + (v.motion?.fall ?? 0);
    const dents = this.models[idx].geometry.getAttribute("gdHit");
    const d = v.dent;
    dents.setXYZW(
      this.models[idx].count,
      d?.x ?? 0,
      d?.z ?? 0,
      d?.level ?? 0,
      kind === "bus"
        ? 2.15
        : kind === "bike"
          ? 0
          : kind === "auto"
            ? 1.27
            : 1.17,
    );
    dents.needsUpdate = true;
    this.push(
      this.models[idx],
      x,
      (v.y ?? 0) + 0.046,
      z,
      yaw,
      1,
      1,
      1,
      undefined,
      lean,
      v.pitch,
    );
    const bus = kind === "bus",
      bike = kind === "bike",
      auto = kind === "auto";
    const back = bus ? 4.715 : bike ? 0.854 : auto ? 1.19 : 2.082;
    const sin = Math.sin(yaw),
      cos = Math.cos(yaw);
    this.push(
      this.shadow,
      x,
      (v.y ?? 0) + 0.068,
      z,
      yaw,
      bus ? 2.44 : bike ? 0.58 : auto ? 1.42 : 1.81,
      1,
      back * 1.94,
    );
    if (bus)
      for (const s of [-1, 1])
        this.push(
          this.boards,
          x - sin * s * 4.71,
          (v.y ?? 0) + 2.877,
          z + cos * s * 4.71,
          yaw + (s < 0 ? Math.PI : 0),
        );
    if (v.brake)
      for (const s of [-1, 1]) {
        const side =
          (bus ? 1.055 : bike ? 0.048 : auto ? 0.53 : 0.63) * s - lean * 0.77;
        this.push(
          this.brake,
          x - sin * back + cos * side,
          (v.y ?? 0) + (bus ? 1.17 : auto ? 0.64 : 0.77) + 0.046,
          z + cos * back + sin * side,
          yaw,
          bus || auto || bike ? 0.12 : 0.4,
          0.131,
          0.046,
          0xff3121,
        );
      }
  }
  step(
    p: XY,
    yaw: number,
    dt: number,
    q: Graphics,
    mobile: boolean,
    wet: boolean,
  ) {
    const cap = Math.min(max, graphicsProfile(q, mobile).trafficMax);
    this.flow.step(p, yaw, dt, cap, wet);
  }
  update(p: XY, dt: number, q: Graphics, mobile: boolean) {
    const low = mobile || q === "Low" || q === "Potato";
    const range = graphicsProfile(q, mobile).trafficRange;
    this.acc += dt;
    const jump = Math.hypot(this.lastX - p.x, this.lastZ - p.z) > 75;
    const tick = 1 / (low ? 30 : q === "Medium" ? 45 : 60);
    if (!jump && this.acc + 1e-6 < tick) return;
    const elapsed = jump
      ? this.acc
      : Math.floor((this.acc + 1e-6) / tick) * tick;
    this.lastX = p.x;
    this.lastZ = p.z;
    this.acc = Math.max(0, this.acc - elapsed);
    for (const m of this.batches) m.count = 0;
    for (const v of this.flow.cars) if (dist(v, p) < range) this.drawCar(v);
    for (const v of this.flow.special) if (dist(v, p) < 220) this.drawCar(v);
    for (const v of this.flow.parked) if (!v.detach) this.drawCar(v);
    for (const j of this.flow.lights) {
      if (dist(j, p) > (low ? 117 : 195)) continue;
      for (const arm of j.arms) {
        const { yaw: h, width } = arm;
        const c = Math.cos(h),
          s = Math.sin(h);
        const x = j.x - s * j.radius - c * (width * 0.5 + 0.47),
          z = j.z + c * j.radius - s * (width * 0.5 + 0.47);
        this.push(this.poles, x, 1.86, z, h, 0.122, 3.72, 0.122, 0x4f5759);
        this.push(this.poles, x, 3.99, z, h, 0.505, 1.31, 0.35, 0x171a1a);
        const active = phase(j, h, this.flow.time);
        for (let i = 0; i < 3; i++) {
          const lit = active === ["red", "amber", "green"][i];
          this.push(
            this.bulbs,
            x - s * 0.19,
            4.4 - i * 0.41,
            z + c * 0.19,
            h,
            1,
            1,
            1,
            lit ? [0xff2823, 0xffb112, 0x1cff84][i] : 0x312f31,
          );
        }
      }
    }
    for (const m of this.batches) {
      m.visible = m.count > 0;
      if (!m.visible) continue;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }
}
