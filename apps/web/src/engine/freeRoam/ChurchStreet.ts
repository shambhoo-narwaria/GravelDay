import { nightlife } from "./nightlife";
import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { texture } from "../Renderer";
import {
  nearest,
  dist,
  pointIn,
  type CityTile,
  type Line,
  type Road,
  type XY,
} from "./mapData";
import type { Items } from "./StreetLife";
import type { Hub } from "./heroLandmarks";

export const isChurch = (r: Road) => r.name === "Church Street";

// Only trim the rendered service lanes. Keep their full lengths for routing,
// contact checks and the junction graph. Some entrances span several edges.
export function churchApproaches(roads: Road[]) {
  const main = roads.filter(isChurch);
  if (!main.length) return roads;
  return roads
    .map((r) => {
      if (r.widthM > 5 || r.p.length < 4) return r;
      const p = r.p.slice();
      for (const end of [false, true]) {
        const x = end ? p.length - 2 : 0,
          z = x + 1;
        if (
          main.some((m) => nearest(m.p, { x: p[x], z: p[z] }).distance < 0.1)
        ) {
          let remaining = 3.12;
          while (p.length >= 4) {
            const i = end ? p.length - 2 : 0,
              next = i + (end ? -2 : 2);
            const dx = p[next] - p[i],
              dz = p[next + 1] - p[i + 1],
              len = Math.hypot(dx, dz);
            if (len > remaining) {
              p[i] += (dx * remaining) / len;
              p[i + 1] += (dz * remaining) / len;
              break;
            }
            remaining -= len;
            p.splice(i, 2);
          }
        }
      }
      return { ...r, p };
    })
    .filter((r) => r.p.length >= 4);
}

// One period covers the carriageway and both pavements. The different stone
// sizes, seams, wheel wear and drainage stay aligned through bends.
export function granite() {
  const map = texture(1024, 512, (c) => {
    let seed = 87;
    const rand = () =>
      (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    c.fillStyle = "#524f4b";
    c.fillRect(0, 0, 1024, 512);
    function slab(x: number, y: number, w: number, h: number, v: number) {
      c.fillStyle = "rgb(" + v + "," + (v - 3) + "," + (v - 6) + ")";
      c.fillRect(x + 0.5, y + 0.5, w - 1, h - 1);
      c.fillStyle = "#ffffff30";
      c.fillRect(x + 1, y + 1, w - 2, 1);
      c.fillStyle = "#211c1944";
      c.fillRect(x + 1, y + h - 1, w - 1, 1);
    }
    for (let i = 0; i < 32; i++) {
      for (let j = 0; j < 16; j++)
        slab(
          272 + j * 30,
          i * 16,
          30,
          16,
          117 +
            rand() * 36 -
            (Math.abs(((j + 0.5) % 8) - 4) + Math.abs((i % 8) - 3.5) < 2.1
              ? 35
              : 0),
        );
    }
    for (const s of [-1, 1]) {
      c.save();
      c.translate(512, 0);
      c.scale(s, 1);
      for (let y = 0; y < 512; y += 32) {
        slab(240, y, 17, 32, 91 + rand() * 15);
        slab(257, y, 14, 32, 187 + rand() * 24);
        for (let k = 0; k < 5; k++)
          slab(271 + 50 * k, y, 50, 32, 150 + rand() * 34);
        if (y % 256 === 0) {
          c.fillStyle = "#302f2e";
          c.fillRect(241, y, 14, 32);
          c.fillStyle = "#737473";
          for (let i = 2; i < 31; i += 4) c.fillRect(241, y + i, 14, 1.7);
        }
      }
      for (const x of [54, 182]) {
        const wear = c.createLinearGradient(x - 46, 0, x + 46, 0);
        wear.addColorStop(0, "#241d1700");
        wear.addColorStop(0.5, "#241d172b");
        wear.addColorStop(1, "#241d1700");
        c.fillStyle = wear;
        c.fillRect(x - 46, 0, 92, 512);
      }
      c.restore();
    }
    const img = c.getImageData(0, 0, 1024, 512);
    for (let i = 0; i < img.data.length; i += 4) {
      const grain = rand() * 34 - 17;
      for (let k = 0; k < 3; k++) img.data[i + k] += grain;
    }
    c.putImageData(img, 0, 0);
  });
  map.wrapT = T.RepeatWrapping;
  return map;
}

const venues = [
  ["BLOSSOM BOOK HOUSE", "ಬ್ಲಾಸಮ್ ಬುಕ್ ಹೌಸ್", "#773126"],
  ["THE BOOKWORM", "ಬುಕ್ ವರ್ಮ್", "#294648"],
  ["INDIAN COFFEE HOUSE", "ಇಂಡಿಯನ್ ಕಾಫಿ ಹೌಸ್", "#92382c"],
  ["CHURCH STREET SOCIAL", "ಚರ್ಚ್ ಸ್ಟ್ರೀಟ್", "#393637"],
  ["MATTEO COFFEA", "ಮತ್ತೆಯೊ ಕಾಫಿ", "#563326"],
  ["TRIBAL BREW", "ಕಾಫಿ", "#273c33"],
  ["EMPIRE", "ಎಂಪೈರ್", "#773622"],
  ["QUBE CAFÉ", "ಕೆಫೆ", "#304651"],
  ["VINYL & TAPES", "ಸಂಗೀತ", "#712d45"],
  ["PAPERBACKS", "ಹಳೆಯ ಪುಸ್ತಕಗಳು", "#335744"],
  ["COFFEE • DOSA", "ದರ್ಶಿನಿ", "#8a4729"],
  ["ART PRINTS", "ಕಲೆ", "#3b4360"],
  ["RECORD ROOM", "ಸಂಗೀತ", "#32283f"],
  ["BAKERY", "ಬೇಕರಿ", "#7c4936"],
  ["BOOKS & MORE", "ಪುಸ್ತಕಗಳು", "#2c4960"],
  ["GALLERY", "ಚಿತ್ರಕಲೆ", "#7c3f31"],
];
const books = (i: number) => [0, 1, 9, 14].includes(i);
export function windows() {
  return texture(2048, 1024, (c) => {
    venues.forEach(([name, kn, bg], i) => {
      c.save();
      c.translate((i % 4) * 512, Math.floor(i / 4) * 256);
      c.fillStyle = "#251d19";
      c.fillRect(0, 0, 512, 256);
      const light = c.createLinearGradient(0, 72, 0, 256);
      light.addColorStop(0, "#503225");
      light.addColorStop(0.5, "#ffcb7d");
      light.addColorStop(1, "#472d21");
      c.fillStyle = light;
      c.fillRect(6, 72, 500, 174);
      for (let bay = 0; bay < 5; bay++) {
        const x = bay * 100 + 6;
        c.fillStyle = "#392821";
        c.fillRect(x, 70, 6, 180);
        if (bay === 2) {
          c.fillStyle = "#35231ece";
          c.fillRect(x + 6, 75, 94, 174);
          c.fillStyle = "#e7c38d";
          c.fillRect(x + 50, 77, 3, 172);
          c.fillRect(x + 42, 152, 4, 24);
          c.fillRect(x + 58, 152, 4, 24);
        } else if (books(i) || i === 8 || i === 12) {
          for (let y = 106; y <= 238; y += 30) {
            for (let k = 0; k < 14; k++) {
              const h = 17 + ((bay * 3 + k * 13 + y) % 12);
              c.fillStyle = [
                "#da6d38",
                "#568282",
                "#e2bd74",
                "#a83928",
                "#f2e4bc",
                "#272331",
              ][(y * k + k * 7 + bay) % 6];
              c.fillRect(x + 9 + k * 6.3, y - h, 5, h);
            }
            c.fillStyle = "#3c2117";
            c.fillRect(x + 5, y, 96, 4);
          }
        } else if (i === 11 || i === 15) {
          c.fillStyle = "#302535";
          c.fillRect(x + 12, 99, 80, 110);
          c.fillStyle = "#efd79e";
          c.fillRect(x + 16, 103, 72, 102);
          for (let k = 0; k < 4; k++) {
            c.fillStyle = ["#d65d34", "#443855", "#498080", "#222331"][k];
            c.beginPath();
            c.arc(x + 52, 140 + k * 19, 26 - k * 3, Math.PI, Math.PI * 2);
            c.fill();
          }
        } else {
          c.fillStyle = "#301e17";
          c.fillRect(x + 50, 73, 2, 38);
          c.beginPath();
          c.arc(x + 51, 111, 18, Math.PI, 2 * Math.PI);
          c.fill();
          c.fillStyle = "#fff0bc";
          c.fillRect(x + 38, 111, 26, 4);
          c.fillStyle = "#452e24";
          c.fillRect(x + 7, 185, 94, 8);
          c.fillRect(x + 46, 193, 9, 52);
          for (const k of [15, 73]) {
            c.fillRect(x + k, 167, 7, 73);
            c.fillRect(x + k - 7, 201, 24, 5);
          }
        }
      }
      c.fillStyle = "#a5d9e51c";
      c.fillRect(7, 78, 498, 155);
      c.fillStyle = bg;
      c.fillRect(2, 2, 508, 68);
      c.strokeStyle = "#e7be7b";
      c.lineWidth = 2;
      c.strokeRect(6, 6, 500, 60);
      c.textAlign = "center";
      c.fillStyle = "#ffedbb";
      c.font = "bold 21px Tunga, sans-serif";
      c.fillText(kn, 256, 29, 470);
      c.font = "bold 31px Georgia";
      c.fillText(name, 256, 59, 476);
      c.restore();
    });
  });
}

// Approximate frontages along the mapped corridor. Reserve a venue only
// once, leaving the remaining bays to small shops.
const anchors = [
  [754, 1, 0],
  [625, -1, 1],
  [420, 1, 2],

  [744, 1, 4],
  [638, 1, 5],
  [308, 1, 6],
  [681, -1, 7],
];

// Three poses share the tile's visibility filtering and material. All limbs
// are baked into a single mesh per pose, with no per-person animation loop.
export function readerGeometry(style: number) {
  const parts: T.BufferGeometry[] = [];
  const skin = [0xc38458, 0x985632, 0xd8996a][style],
    hair = 0x211818;
  const top = [0xd76136, 0x48a39e, 0xf0dbac][style];
  function shape(
    geo: T.BufferGeometry,
    col: number,
    x: number,
    y: number,
    z: number,
  ) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const colors = new Float32Array(g.attributes.position.count * 3);
    const color = new T.Color(col);
    for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i);
    g.setAttribute("color", new T.BufferAttribute(colors, 3));
    parts.push(g.translate(x, y, z));
  }
  function oval(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    col: number,
  ) {
    shape(new T.SphereGeometry(1, 7, 5).scale(w, h, d), col, x, y, z);
  }
  function limb(
    x: number,
    y: number,
    z: number,
    a: number,
    b: number,
    d: number,
    r: number,
    end: number,
    col: number,
  ) {
    const dir = new T.Vector3(x - a, y - b, z - d);
    const g = new T.CylinderGeometry(r, end, dir.length(), 6, 1, true);
    g.applyQuaternion(
      new T.Quaternion().setFromUnitVectors(
        new T.Vector3(0, 1, 0),
        dir.normalize(),
      ),
    );
    shape(g, col, (x + a) / 2, (y + b) / 2, (z + d) / 2);
  }
  const denim = style === 2 ? 0x384456 : 0x272430;
  oval(0, 0.87, 0, 0.178, 0.145, 0.122, denim);
  limb(0, 1.37, 0, 0, 0.87, 0, 0.208, 0.168, top);
  oval(0, 1.36, 0, 0.225, 0.103, 0.172, top);
  oval(0, 1.47, 0, 0.065, 0.104, 0.067, skin);
  oval(0, 1.611, 0.015, 0.103, 0.138, 0.115, skin);
  oval(0, 1.673, -0.017, 0.115, 0.105, 0.127, hair);
  if (style === 1) oval(0, 1.54, -0.085, 0.128, 0.204, 0.085, hair);
  if (style === 0) oval(0, 1.19, -0.182, 0.177, 0.252, 0.11, 0x364359);
  for (const s of [-1, 1]) {
    const step = s * (style === 0 ? 0.186 : 0.053),
      foot = s * 0.109;
    limb(
      s * 0.084,
      0.88,
      0,
      foot,
      0.455,
      0.04 + step * 0.5,
      0.087,
      0.062,
      denim,
    );
    limb(
      foot,
      0.455,
      0.04 + step * 0.5,
      foot,
      0.099,
      step,
      0.065,
      0.043,
      denim,
    );
    oval(foot, 0.07, step + 0.045, 0.066, 0.062, 0.145, 0xede4d6);
    const grip = style !== 0;
    const wrist = grip ? s * 0.116 : s * 0.229,
      y = grip ? 1.097 : 0.804,
      z = grip ? 0.317 : 0.057 - step;
    limb(
      s * 0.19,
      1.37,
      0,
      s * 0.242,
      1.08,
      0.03 - step * 0.43,
      0.073,
      0.056,
      top,
    );
    limb(s * 0.242, 1.08, 0.03 - step * 0.43, wrist, y, z, 0.05, 0.033, skin);
    oval(wrist, y, z, 0.047, 0.068, 0.045, skin);
  }
  if (style)
    shape(
      new T.BoxGeometry(0.23, 0.037, 0.18).rotateX(-0.48),
      style === 1 ? 0xffc453 : 0xb74027,
      0,
      1.12,
      0.318,
    );
  return mergeGeometries(parts);
}

type Frontage = (a: XY, b: XY, style: number, blade?: boolean) => void;
export function dressChurch(
  data: CityTile,
  hubs: Hub[],
  boxes: Items,
  lights: Items,
  trunks: Items,
  leaves: Items,
  shadows: Items,
  polygons: Line[],
  front: Frontage,
  simple: boolean,
  high: boolean,
  readers: Items[],
  tileSize: number,
  liveCrowd = false,
) {
  const streets = data.roads.filter(isChurch);
  if (!streets.length) return;
  const others = data.roads.filter((r) => !isChurch(r));
  const used = new Set<number>();
  for (const { p } of streets)
    for (let j = 2; j < p.length; j += 2) {
      const x1 = p[j - 2],
        x2 = p[j],
        z1 = p[j - 1],
        z2 = p[j + 1];
      if (Math.abs(x2 - x1) < Math.abs(z2 - z1)) continue;
      const slope = (z2 - z1) / (x2 - x1),
        ux = 1 / Math.hypot(1, slope),
        uz = slope * ux,
        yaw = -Math.atan(slope);
      for (
        let n = Math.ceil(Math.min(x1, x2) / 10);
        10 * n < Math.max(x1, x2);
        n++
      ) {
        const x = n * 10,
          z = z1 + (x - x1) * slope;
        for (const s of [-1, 1]) {
          const point = (u: number, v: number) => ({
            x: x + ux * u - s * uz * v,
            z: z + uz * u + s * ux * v,
          });
          const seed = n * 13 + (s > 0 ? 5 : 0);
          function box(
            u: number,
            y: number,
            v: number,
            w: number,
            h: number,
            d: number,
            col: number,
            out = boxes,
          ) {
            const q = point(u, v);
            out.push([q.x, y, q.z, w, h, d, yaw, col]);
          }
          const clear = (q: XY, r: number) =>
            !others.some((o) => nearest(o.p, q).distance < o.widthM / 2 + r) &&
            !streets.some((o) => nearest(o.p, q).distance < 3.24);
          const verge = point(0, 3.65);
          if (!clear(verge, 1.2)) continue;
          const blocked = (q: XY) =>
            data.buildings.some((b) => pointIn(b.p, q.x, q.z)) ||
            hubs.some(
              (h) => dist(h.model, q) < h.model.size || dist(h.sign, q) < 1.3,
            );
          for (const a of simple ? [-2.5, 2.5] : [-3.75, -1.25, 1.25, 3.75]) {
            const q = point(a, 3.43);
            if (!clear(q, 0.6)) continue;
            box(a, 0.385, 3.43, 0.19, 0.76, 0.19, 0x454342);
            box(a, 0.69, 3.43, 0.2, 0.068, 0.2, 0xbcb3a0);
          }
          if (!blocked(point(0, 4.12))) {
            if (seed % 3 === 0) {
              const q = point(0, 4.12);
              box(0, 0.19, 4.12, 1.75, 0.38, 1.3, 0x76665a);
              trunks.push([q.x, 2.68, q.z, 0.37, 5.2, 0.37, yaw, 0xdbc4a9]);
              leaves.push([
                q.x,
                5.7,
                q.z,
                6.8,
                5.3,
                6.2,
                n,
                seed % 2 ? 0x659147 : 0x47763f,
              ]);
              if (!simple)
                leaves.push([
                  q.x + 1.2,
                  5.2,
                  q.z - s * 0.75,
                  4.5,
                  3.6,
                  4.4,
                  n,
                  0x779f4a,
                ]);
              shadows.push([q.x, 0.035, q.z, 6, 1, 4, yaw, 0xffffff]);
            } else if (seed % 3 === 1) {
              box(0, 2.68, 3.95, 0.105, 5.36, 0.105, 0x27302f);
              box(0, 5.3, 3.37, 0.19, 0.13, 1.36, 0x27302f);
              box(0, 5.21, 2.96, 0.18, 0.07, 0.66, 0xffe2ad, lights);
              if (!simple) {
                box(
                  0,
                  3.59,
                  3.95,
                  0.07,
                  1.24,
                  0.54,
                  seed % 2 ? 0x913147 : 0x1f6673,
                );
                for (const k of [-1, 0, 1])
                  box(0, 3.59 + k * 0.21, 3.95, 0.082, 0.066, 0.36, 0xffcb7c);
              }
            } else if (!simple) {
              box(0, 0.53, 4.15, 2.2, 0.11, 0.54, 0x99532d);
              box(0, 0.83, 4.39, 2.2, 0.35, 0.09, 0x99532d);
              for (const u of [-0.87, 0.87])
                box(u, 0.26, 4.15, 0.1, 0.52, 0.5, 0x323332);
            }
          }
          if (!simple && seed % 4 !== 1) {
            for (let k = 0; k < (seed % 3 === 1 ? 2 : 1); k++) {
              const q = point(
                (seed % 2 ? -2 : 2) + k * 0.92,
                4.75 + 0.24 * (seed % 2),
              );
              if (!clear(q, 0.85) || blocked(q)) continue;
              const style = (seed + k) % 3,
                size = 0.92 + 0.025 * ((seed + k) % 6);
              const facing =
                yaw + (k ? -1.34 : seed % 2 ? 1.42 : s === 1 ? 0.35 : 3.44);
              readers[style].push([
                q.x,
                0.024,
                q.z,
                size,
                size,
                size,
                facing,
                seed % 2 ? 0xfff3dc : 0xdce6ff,
              ]);
              if (!liveCrowd)
                shadows.push([q.x, 0.026, q.z, 1.12, 1, 0.81, yaw, 0xffffff]);
            }
          }
          // Reserve the actual mapped entrances instead of placing a shop in front.
          if (
            nightlife.some(
              (v) => v.side === s && x > v.edge[0] - 4 && x < v.edge[2] + 4,
            )
          )
            continue;
          const corners = [
            point(-5, 6.45),
            point(5, 6.45),
            point(5, 9.65),
            point(-5, 9.65),
          ];
          if (
            corners.some(
              (q) =>
                !clear(q, 0.6) ||
                q.x < Math.floor(x / tileSize) * tileSize ||
                q.x > Math.floor(x / tileSize) * tileSize + tileSize,
            ) ||
            !clear(point(0, 8), 3.2) ||
            [-4, 0, 4].some((t) => blocked(point(t, 6.45)))
          )
            continue;
          const venue = anchors.find(
            ([at, side, id]) =>
              s === side && Math.abs(x - at) <= 12 && !used.has(id),
          );
          const id = venue?.[2] ?? 8 + (seed % 8);
          used.add(id);
          const h = 7.55 + ((seed >> 1) % 3) * 3.05;
          const tone = [0xcdbaa0, 0xa06349, 0xd8d0bc, 0x65615b, 0xb88d69][
            seed % 5
          ];
          box(0, h / 2, 8.07, 10, h, 3.2, tone);
          front(point(s * 5, 6.42), point(-s * 5, 6.42), id);
          if (venue || seed % 3 === 1) {
            box(-3.68, 4.44, 5.42, 0.085, 0.105, 2.24, 0x29252a);
            front(point(-3.68, 4.35), point(-3.68, 6.33), id, true);
          }
          polygons.push(corners.flatMap((q) => [q.x, q.z]));
          const accent = [0x8a3724, 0x205848, 0x873c33, 0x383938, 0x654332][
            id % 5
          ];
          box(0, 2.98, 5.97, 10.05, 0.14, 1.1, accent);
          box(0, 2.89, 5.48, 9.8, 0.048, 0.065, 0xffce88, lights);
          for (let level = 5.68; level < h - 0.85; level += 3.05) {
            box(
              0,
              level,
              6.394,
              9.35,
              1.98,
              0.11,
              seed % 2 ? 0x334249 : 0x354956,
            );
            box(0, level - 1.12, 6.16, 10.1, 0.17, 0.72, 0xddd3be);
            for (let k = -4; k <= 4; k += simple ? 4 : 2)
              box(k, level, 6.3, 0.085, 2, 0.13, 0x242625);
            if (!simple) {
              const window = ((seed + Math.round(level)) % 4) * 2 - 3;
              box(
                window,
                level,
                6.31,
                1.82,
                1.82,
                0.035,
                seed % 2 ? 0x93663c : 0x756448,
                lights,
              );
              box(window, level, 6.25, 0.045, 1.82, 0.06, 0x211d1c);
              if (level < 6 && seed % 3 !== 1) {
                box(-window, level - 0.86, 5.96, 2.1, 0.32, 0.46, 0x87472a);
                const q = point(-window, 5.93);
                leaves.push([
                  q.x,
                  level - 0.5,
                  q.z,
                  2.65,
                  0.93,
                  1.14,
                  yaw,
                  0x6e9c4c,
                ]);
              }
            }
            if (high) {
              box(0, level - 0.48, 5.86, 9.74, 0.07, 0.066, 0x333637);
              for (let k = -4; k <= 4; k++)
                box(k, level - 0.79, 5.86, 0.047, 0.68, 0.05, 0x373635);
            }
          }
          if (!simple) {
            for (const k of [-4.95, 4.95])
              box(k, 1.6, 6.26, 0.22, 3.2, 0.34, 0x44392f);
            if (books(id)) {
              box(2.7, 0.43, 5.82, 2.36, 0.86, 0.77, 0x573929);
              for (let k = 0; k < 12; k++)
                box(
                  1.72 + k * 0.18,
                  1,
                  5.82,
                  0.155,
                  0.28 + 0.035 * (k % 4),
                  0.48,
                  [0xffbb52, 0x824232, 0x437376, 0xb99570][k % 4],
                );
            }
          }
        }
      }
    }
}
