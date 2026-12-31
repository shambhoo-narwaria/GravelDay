import * as T from "three";
import { texture, type Graphics } from "./Renderer";
import { surface } from "./textures/pbrTextures";
import { Lamps, type Post } from "./StreetLighting";
import type { MoodState } from "./moodPresets";
import { nearest, dist, type Road, type XY } from "./freeRoam/mapData";
import { height, type TrackData } from "@gravelday/shared";

type Sample = XY & {
  y: number;
  nx: number;
  nz: number;
  half: number;
  bank: number;
  meters: number;
};
class Strip {
  p: number[] = [];
  uv: number[] = [];
  index: number[] = [];
  add(s: Sample, d: number, lift: number, u: number, v: number) {
    this.p.push(s.x + s.nx * d, s.y + s.bank * d + lift, s.z + s.nz * d);
    this.uv.push(u, v);
  }
  face() {
    const i = this.p.length / 3 - 4;
    this.index.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
  }
  draw(root: T.Object3D, material: T.Material) {
    if (!this.index.length) return;
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(this.p, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.index);
    g.computeVertexNormals();
    const mesh = new T.Mesh(g, material);
    mesh.receiveShadow = true;
    root.add(mesh);
  }
}
class Borders {
  curb = new Strip();
  paths = new Strip();
  drains = new Strip();
  eyes: number[][] = [];
  posts: Post[] = [];
  segment(
    a: Sample,
    b: Sample,
    side: number,
    walk: boolean,
    stud: boolean,
    median = false,
  ) {
    const out = median ? 0.88 : 0.22;
    const add = (s: Sample) => {
      const d = side * (s.half + 0.015);
      this.curb.add(s, d, -0.026, 0.02, s.meters / 10);
      this.curb.add(s, d, 0.16, 0.68, s.meters / 10);
      if (walk) {
        this.paths.add(s, d + side * out, 0.153, 0, s.meters / 3);
        this.paths.add(s, d + side * 1.91, 0.153, 0.61, s.meters / 3);
      }
    };
    add(a);
    add(b);
    this.curb.face();
    if (walk) this.paths.face();
    const length = dist(a, b);
    if (
      walk &&
      length > 1.2 &&
      Math.floor(a.meters / 44) !== Math.floor(b.meters / 44)
    ) {
      for (const v of [0, 1]) {
        const t = 0.5 + ((v - 0.5) * 0.83) / length;
        const sample = {
          ...a,
          x: a.x + (b.x - a.x) * t,
          y: a.y + (b.y - a.y) * t,
          z: a.z + (b.z - a.z) * t,
          nx: a.nx + (b.nx - a.nx) * t,
          nz: a.nz + (b.nz - a.nz) * t,
          bank: a.bank + (b.bank - a.bank) * t,
        };
        for (const u of [0, 1])
          this.drains.add(
            sample,
            side * (a.half + (b.half - a.half) * t + 0.29 + u * 0.46),
            0.165,
            u,
            v,
          );
      }
      this.drains.face();
    }
    for (const s of [a, b]) {
      this.curb.add(s, side * (s.half + 0.015), 0.16, 0.68, s.meters / 10);
      this.curb.add(
        s,
        side * (s.half + 0.015 + out),
        0.16,
        0.99,
        s.meters / 10,
      );
    }
    this.curb.face();
    if (stud) {
      const d = side * (a.half - 0.4);
      this.eyes.push([
        a.x + a.nx * d,
        a.y + a.bank * d + 0.026,
        a.z + a.nz * d,
        side > 0 ? 0xffb047 : 0xfff2c7,
      ]);
    }
  }
}
export class RoadDetail {
  readonly lamps = new Lamps();
  private curb = new T.MeshStandardMaterial({ side: T.DoubleSide });
  readonly pavement = new T.MeshStandardMaterial({
    side: T.DoubleSide,
    color: 0xc1b8b4,
  });
  private grate = new T.MeshStandardMaterial({
    side: T.DoubleSide,
    roughness: 0.76,
    metalness: 0.38,
    map: texture(96, 192, (c) => {
      c.fillStyle = "#484546";
      c.fillRect(0, 0, 96, 192);
      for (let i = 0; i < 12; i++)
        for (let j = 0; j < 2; j++) {
          c.fillStyle = "#111115";
          c.fillRect(7 + j * 43, 6 + i * 15, 38, 9);
          c.fillStyle = "#888380";
          c.fillRect(7 + j * 43, 6 + i * 15, 38, 1);
        }
    }),
  });
  private apex = new T.MeshStandardMaterial({
    side: T.DoubleSide,
    roughness: 0.83,
    map: texture(128, 256, (c) => {
      c.fillStyle = "#eee7cd";
      c.fillRect(0, 0, 128, 256);
      c.fillStyle = "#bc3928";
      c.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 256; i += 32) {
        c.fillStyle = "#211f1a66";
        c.fillRect(0, i, 128, 2);
      }
      c.fillStyle = "#26242140";
      c.fillRect(90, 0, 18, 256);
    }),
  });
  private studs = new T.MeshBasicMaterial();
  apply(s: MoodState, g: Graphics) {
    surface(this.curb, "curb", g);
    surface(this.pavement, "pavers", g);
    this.lamps.update(s, g);
    this.studs.visible = g !== "Potato";
    this.studs.color.setScalar(0.66 + 2.6 * s.lamps);
  }
  private draw(root: T.Object3D, edges: Borders, g?: Graphics) {
    edges.curb.draw(root, this.curb);
    edges.paths.draw(root, this.pavement);
    edges.drains.draw(root, this.grate);
    this.lamps.build(root, edges.posts, g);
    if (edges.eyes.length) {
      const mesh = new T.InstancedMesh(
        new T.BoxGeometry(0.103, 0.035, 0.124),
        this.studs,
        edges.eyes.length,
      );
      const matrix = new T.Matrix4(),
        color = new T.Color();
      edges.eyes.forEach(([x, y, z, col], i) => {
        mesh.setMatrixAt(i, matrix.makeTranslation(x, y, z));
        mesh.setColorAt(i, color.setHex(col));
      });
      root.add(mesh);
    }
  }
  rally(world: T.Scene, track: TrackData) {
    const edges = new Borders(),
      n = track.points.length;
    const sample = (i: number) => {
      const a = track.points[i % n];
      return {
        x: a.x,
        z: a.z,
        y: height(a, 0),
        nx: Math.cos(a.h),
        nz: Math.sin(a.h),
        bank: a.bank,
        half: a.width,
        meters: (track.length * i) / n,
      };
    };
    const apex = new Strip();
    this.apex.map!.wrapT = T.RepeatWrapping;
    let nextPost = 11,
      nextEye = 0;
    for (let i = 0; i < n; i++) {
      const a = sample(i),
        b = sample(i + 1),
        stud = a.meters >= nextEye;
      for (const side of [-1, 1]) edges.segment(a, b, side, true, stud);
      // Banked rumble strips on the inside of the tighter rally bends.
      const curve = track.points[i].curve;
      if (Math.abs(curve) > 0.014) {
        for (const s of [a, b]) {
          const d = Math.sign(curve) * s.half;
          apex.add(s, d, 0.17, 0, s.meters / 3.2);
          apex.add(s, d + Math.sign(d) * 0.57, 0.17, 1, s.meters / 3.2);
        }
        apex.face();
      }
      if (stud) nextEye += 7;
      if (a.meters >= nextPost) {
        const side = edges.posts.length % 2 ? 1 : -1,
          d = side * (a.half + 1.46);
        edges.posts.push({
          x: a.x + d * a.nx,
          y: a.y + a.bank * d,
          z: a.z + d * a.nz,
          yaw: -track.points[i].h + (side > 0 ? Math.PI : 0),
          bank: -side * a.bank,
          pitch: -side * Math.atan2(b.y - a.y, dist(a, b)),
        });
        nextPost += 31;
      }
    }
    apex.draw(world, this.apex);
    this.draw(world, edges);
  }
  city(root: T.Group, roads: Road[], g: Graphics, shrubs: number[][]) {
    const edges = new Borders();
    for (const road of roads) {
      const { p, widthM: w } = road,
        half = w * 0.5;
      if (w < 5 && g === "Potato") continue;
      const y = 0.02 + (w - 4.5) * 0.003;
      let total = 0,
        nextLamp = 12,
        nextEye = 3;
      for (let j = 2; j < p.length; j += 2) {
        const x = p[j - 2],
          z = p[j - 1],
          dx = p[j] - x,
          dz = p[j + 1] - z,
          len = Math.hypot(dx, dz);
        if (!len) continue;
        const nx = -dz / len,
          nz = dx / len;
        const sample = (t: number): Sample => ({
          x: x + dx * t,
          z: z + dz * t,
          nx,
          nz,
          y,
          half,
          bank: 0,
          meters: total + len * t,
        });
        // Trim kerbs through side streets. A crossing is kept completely
        // open even on the simplified meshes, protecting the GPS line.
        const count = Math.ceil(len / (g === "Potato" ? 9 : 5));
        for (let k = 0; k < count; k++) {
          const a = sample(k / count),
            b = sample((k + 1) / count),
            m = sample((k + 0.5) / count);
          const stud = a.meters >= nextEye && g !== "Potato";
          if (stud) nextEye += 7.5;
          for (const side of [-1, 1]) {
            const pos = {
              x: m.x + side * nx * (half + 0.68),
              z: m.z + side * nz * (half + 0.68),
            };
            if (
              roads.some(
                (r) =>
                  r !== road &&
                  nearest(r.p, pos).distance <
                    r.widthM / 2 + (len / count) * 0.5 + 1,
              )
            )
              continue;
            // OSM divided roads have separate carriageway centre lines.
            // Keep the median on the right of the one-way carriageway,
            // never over the route, a spawn point or a two-way centre line.
            const median = w >= 13 && road.oneway === side && g !== "Potato";
            edges.segment(
              a,
              b,
              side,
              !median && g !== "Potato" && w >= 6,
              stud,
              median,
            );
            if (median && k % 2 === 1)
              shrubs.push([
                pos.x,
                y + 0.39,
                pos.z,
                0.64,
                0.49,
                (len / count) * 0.82,
                -Math.atan2(nz, nx),
                0x40763a,
              ]);
            if (
              w >= 6 &&
              a.meters >= nextLamp &&
              (median || side === (edges.posts.length % 2 ? 1 : -1))
            ) {
              const yaw = Math.atan2(-nz, nx) + (side > 0 ? Math.PI : 0);
              edges.posts.push({ ...pos, y, yaw, cool: w >= 12 });
              if (median)
                edges.posts.push({ ...pos, y, yaw: yaw + Math.PI, cool: true });
              nextLamp += g === "High" || g === "Ultra" ? 35 : 65;
            }
          }
        }
        total += len;
      }
    }
    this.draw(root, edges, g);
  }
  dispose() {
    this.lamps.dispose();
    this.apex.map?.dispose();
    this.apex.dispose();
    this.curb.dispose();
    this.grate.map?.dispose();
    this.grate.dispose();
    this.studs.dispose();
    this.pavement.dispose();
  }
}
