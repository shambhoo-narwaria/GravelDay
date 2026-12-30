import * as T from "three";
import {
  height,
  random,
  trackQuery,
  clamp,
  type TrackData,
  type Point,
} from "@gravelday/shared";
import { gateFlags } from "./GateFlags";
import { palettes, sign, texture } from "./Renderer";
import { mat, mesh, box, black, batch, mergeStatic } from "./geometry";
const color = (s: string) => parseInt(s.slice(1), 16);
export function xyz(p: Point, d: number, y = 0) {
  return new T.Vector3(
    p.x + Math.cos(p.h) * d,
    height(p, d) + y,
    p.z + Math.sin(p.h) * d,
  );
}
function roadMap(seed: number, tint: string) {
  const r = random(seed);
  const map = texture(1024, 1024, (c) => {
    c.fillStyle = tint;
    c.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 85000; i++) {
      c.fillStyle = r() > 0.5 ? "#23173322" : "#fff5dc2b";
      const s = r() ** 5 * 6 + 0.8;
      c.fillRect(r() * 1024, r() * 1024, s, s * 0.57);
    }
    for (const x of [25, 245, 405, 635, 795, 999]) {
      const g = c.createLinearGradient(x - 59, 0, x + 59, 0);
      g.addColorStop(0, "#26142900");
      g.addColorStop(0.5, "#26142940");
      g.addColorStop(1, "#26142900");
      c.fillStyle = g;
      c.fillRect(x - 59, 0, 118, 1024);
      for (let i = 0; i < 95; i++) {
        c.fillStyle = "#32162811";
        c.fillRect(x + r() * 80 - 40, r() * 1024, 1 + r() * 2, r() * 180);
      }
    }
  });
  map.wrapT = T.RepeatWrapping;
  return map;
}
export function buildTrack(world: T.Scene, track: TrackData) {
  const { points: p, seed, biome: b } = track,
    n = p.length,
    r = random(seed),
    query = trackQuery(track);
  const [, horizon, road, earth, rock, peak, tree, tip] = palettes[b];
  const terrain = mat(earth),
    dirt = mat("#ffffff");
  dirt.map = roadMap(seed, road);
  const at = (i: number) => p[(i + n) % n];
  function strip(
    offsets: ((a: Point) => number)[],
    lift: number[],
    m: T.Material,
  ) {
    const v: number[] = [],
      uv: number[] = [],
      idx: number[] = [],
      k = offsets.length;
    for (let i = 0; i <= n; i++) {
      const a = at(i);
      offsets.forEach((f, j) => {
        const d = f(a),
          pt = xyz(a, d, lift[j]);
        v.push(...pt.toArray());
        uv.push(j / (k - 1), (i * track.length) / (n * 12));
        const t = i * k + j;
        if (j && i) idx.push(t - k - 1, t - k, t, t - k - 1, t, t - 1);
      });
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(v, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    m.side = T.DoubleSide;
    mesh(world, g, m).castShadow = false;
  }
  strip(
    [-1, -0.5, 0, 0.5, 1].map((s) => (a) => a.width * s),
    [0, 0, 0, 0, 0],
    dirt,
  );
  for (const s of [-1, 1]) {
    strip(
      [
        (a) => s * a.width,
        (a) => s * (a.width + 1.1),
        (a) => s * 12,
        (a) => s * 17,
      ],
      [0, -0.04, 0, -0.55],
      terrain,
    );
    strip(
      [(a) => s * (a.width - 0.22), (a) => s * (a.width - 0.04)],
      [0.016, 0.016],
      mat("#f7d6b4"),
    );
  }
  const field = new T.PlaneGeometry(880, 880, 155, 155).rotateX(-Math.PI / 2);
  const pos = field.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = pos.getZ(i),
      q = query(x, z),
      d = Math.hypot(x - q.cx, z - q.cz);
    const fade = clamp((d - 14) / 28, 0, 1);
    pos.setY(
      i,
      q.y - 2 + fade * (8 + r() * 4 + 5 * Math.sin(x / 25) * Math.cos(z / 30)),
    );
  }
  field.computeVertexNormals();
  mesh(world, field, terrain).castShadow = false;
  const mountains: number[][] = [],
    snow: number[][] = [],
    rocks: number[][] = [],
    leaves: number[][] = [],
    trunks: number[][] = [],
    grass: number[][] = [],
    clouds: number[][] = [];
  for (let i = 0; i < 110; i++) {
    const a = i * 2.4,
      rad = 375 + r() * 210,
      x = Math.cos(a) * rad,
      z = Math.sin(a) * rad,
      h = 85 + r() * 130,
      w = 55 + r() * 95;
    mountains.push([
      x,
      h * 0.5 - 26,
      z,
      w,
      h,
      w,
      a,
      color(r() > 0.4 ? peak : rock),
    ]);
    if (b === 1 || b === 3)
      snow.push([
        x,
        h * 0.85 - 25,
        z,
        w * 0.31,
        h * 0.3,
        w * 0.31,
        a,
        0xfce5ed,
      ]);
    if (i % 3 === 0)
      clouds.push([
        x,
        122 + r() * 114,
        z,
        45 + r() * 130,
        3 + r() * 10,
        50,
        a,
        color(horizon),
      ]);
  }
  batch(
    world,
    new T.CylinderGeometry(b === 0 ? 0.78 : 0, 1, 1, 7),
    mountains,
    false,
  );
  batch(world, new T.ConeGeometry(1, 1, 7), snow, false);
  batch(world, new T.DodecahedronGeometry(1), clouds, false);
  const metal = mat("#bfb9ba"),
    wood = mat("#52404a"),
    red = mat("#f73023"),
    white = mat("#fffbea");
  const rail = new T.Group();
  world.add(rail);
  const arrowMat = new T.MeshBasicMaterial({
    map: texture(256, 192, (c) => {
      c.fillStyle = "#fff7db";
      c.fillRect(0, 0, 256, 192);
      c.fillStyle = "#eb2921";
      c.beginPath();
      c.moveTo(70, 0);
      c.lineTo(153, 0);
      c.lineTo(230, 96);
      c.lineTo(153, 192);
      c.lineTo(70, 192);
      c.lineTo(147, 96);
      c.fill();
    }),
  });
  for (let i = 0; i < n; i++) {
    const a = at(i),
      next = at(i + 1);
    for (const side of [-1, 1]) {
      const spot = (d: number, l = 0) => xyz(a, side * d, l);
      const sharp = a.curve * side < -0.01 || (b === 4 && side === 1);
      if (sharp) {
        const u = spot(a.width + 4.5, 0.79),
          v = xyz(next, side * (next.width + 4.5), 0.79),
          mid = u.clone().lerp(v, 0.5);
        box(rail, wood, 0.19, 1.3, 0.18, u.x, u.y - 0.2, u.z);
        box(
          rail,
          metal,
          0.17,
          0.45,
          u.distanceTo(v) + 0.06,
          mid.x,
          mid.y,
          mid.z,
        ).lookAt(v);
        if (i % 4 === 0 && a.curve * side < -0.013) {
          const board = box(
            rail,
            arrowMat,
            1.7,
            1.35,
            0.12,
            u.x,
            u.y + 1.02,
            u.z,
          );
          board.rotation.y = -a.h - side * 0.47;
          if (side > 0) {
            const uv = board.geometry.attributes.uv;
            for (let j = 0; j < uv.count; j++) uv.setX(j, 1 - uv.getX(j));
          }
          arrowMat.side = T.DoubleSide;
        }
      }
      if (i % 5 === 0) {
        const o = spot(a.width + 1);
        for (const [m, y, h] of [
          [white, 0.47, 0.94],
          [red, 0.76, 0.18],
          [wood, 0.12, 0.24],
        ] as const)
          box(rail, m, 0.18, h, 0.18, o.x, o.y + y, o.z);
      }
      if (i % 32 === 0 && i > 0 && side === 1) {
        const o = spot(a.width + 2, 1.2);
        box(rail, wood, 0.09, 1.55, 0.09, o.x, o.y - 0.5, o.z);
        box(
          rail,
          sign(Math.round((i * track.length) / n) + " M"),
          1.45,
          0.44,
          0.1,
          o.x,
          o.y,
          o.z,
        ).rotation.y = -a.h;
      }
      for (let j = 0; j < 7; j++) {
        const d = a.width + 1.4 + r() * 8,
          o = spot(d, -0.1),
          s = 0.1 + r() ** 4 * (d > 11 ? 1.65 : 0.38);
        o.z += (r() - 0.5) * 1.8;
        if (j % 2)
          rocks.push([
            o.x,
            o.y,
            o.z,
            s,
            s * 0.75,
            s * 0.84,
            r() * 6,
            color(j === 1 ? earth : rock),
          ]);
        else
          grass.push([
            o.x,
            o.y + 0.22,
            o.z,
            0.1,
            0.3 + r() * 0.65,
            0.2,
            r() * 6,
            color(r() > 0.5 ? tree : tip),
          ]);
      }
      if (r() < 0.52) {
        const d = 12 + r() * 4,
          o = spot(d, -0.72),
          s = (b === 0 ? 1 : b === 5 ? 3 : 5) * (r() + 0.7);
        trunks.push([
          o.x,
          o.y + s * 0.31,
          o.z,
          s * 0.047,
          s * 0.68,
          s * 0.047,
          0,
          0x443040,
        ]);
        for (let k = 0; k < 3; k++)
          leaves.push([
            o.x,
            o.y + s * (0.48 + k * 0.23),
            o.z,
            s * (0.34 - k * 0.06),
            s * 0.62,
            s * (0.34 - k * 0.06),
            i,
            color(k === 2 || (b === 2 && r() > 0.45) ? tip : tree),
          ]);
      }
    }
  }
  gateFlags(world, track);
  batch(world, new T.DodecahedronGeometry(1), rocks, true, 115);
  batch(world, new T.ConeGeometry(1, 1, 4), grass, false, 85);
  batch(world, new T.CylinderGeometry(1, 1, 1, 6), trunks, true, 275);
  batch(
    world,
    b === 2 || b === 0
      ? new T.DodecahedronGeometry(1)
      : new T.CylinderGeometry(b === 5 ? 0.9 : 0, 1, 1, 7),
    leaves,
    true,
    275,
  );
  mergeStatic(rail);
  const gate = new T.Group(),
    a = p[0];
  gate.name = "gantry";
  world.add(gate);
  gate.position.copy(xyz(a, 0));
  gate.rotation.order = "YXZ";
  gate.rotation.y = -a.h;
  gate.rotation.z = a.bank;
  const checker = new T.MeshBasicMaterial({
    map: texture(1024, 128, (c) => {
      for (let i = 0; i < 32; i++)
        for (let j = 0; j < 4; j++) {
          c.fillStyle = (i + j) % 2 ? "#151320" : "#faf6ed";
          c.fillRect(i * 32, j * 32, 32, 32);
        }
    }),
  });
  box(gate, checker, a.width * 2, 0.025, 1.45, 0, 0.057, 0);
  for (const side of [-1, 1]) {
    box(gate, black, 0.66, 6, 0.69, side * 7, 3, 0, 0.03);
    box(gate, red, 0.74, 2.4, 0.8, side * 7, 1.3, 0);
  }
  box(gate, black, 14.9, 1.84, 0.71, 0, 5.93, 0, 0.015);
  box(gate, checker, 14.7, 1.52, 0.73, 0, 5.93, 0);
  box(gate, sign("GRAVELDAY.IO", "#e82d25"), 9.7, 1.66, 0.75, 0, 5.93, 0);
  return [-1, 0, 1].map(
    (x) =>
      mesh(
        gate,
        new T.SphereGeometry(0.24, 12, 8),
        new T.MeshBasicMaterial({ color: 0xea2929 }),
        x * 0.72,
        4.61,
        0.12,
      ).material as T.MeshBasicMaterial,
  );
}
