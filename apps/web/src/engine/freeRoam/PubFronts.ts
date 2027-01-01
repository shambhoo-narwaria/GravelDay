import * as T from "three";
import { texture } from "../Renderer";
import { nightlife } from "./nightlife";
import type { CityTile, XY } from "./mapData";
import type { Items } from "./StreetLife";

// One shared atlas for the street-facing bays, upper floors and projecting
// signs. Keep the top quarter of each panel usable on its own.
export function venueAtlas() {
  return texture(2048, 2048, (c) => {
    const titles = [
      "CHURCH STREET SOCIAL",
      "KLING",
      "EASY TIGER",
      "HOWL’N",
      "CAFE NARWARIA",
      "1/A   •   CHURCH STREET",
      "PRESTIGE RR",
      "SATTVA AURO",
    ];
    const accents = [
      "#ff773e",
      "#ffcb7a",
      "#ffac33",
      "#e877ff",
      "#ffd27d",
      "#ede0c1",
      "#b4ebf3",
      "#b4e0ef",
    ];
    const bases = [
      "#48261c",
      "#2a201e",
      "#211b16",
      "#210f35",
      "#2b1a14",
      "#484343",
      "#20313c",
      "#1c313d",
    ];
    titles.forEach((name, i) => {
      c.save();
      c.translate((i % 2) * 1024, Math.floor(i / 2) * 512);
      const accent = accents[i];
      c.fillStyle = bases[i];
      c.fillRect(0, 0, 1024, 512);
      if (i === 0) {
        for (let j = 0; j < 20; j++)
          for (let k = -1; k < 14; k++) {
            c.fillStyle = ["#8b402e", "#a55336", "#743728", "#643226"][
              (k * k + 3 * j + k * j + 99) % 4
            ];
            c.fillRect(k * 78 + (j % 2) * 39, j * 26, 75, 23);
          }
      }
      const glass = c.createLinearGradient(0, 136, 0, 512);
      glass.addColorStop(0, "#11141e");
      glass.addColorStop(
        0.38,
        i === 3 ? "#753288" : i >= 5 ? "#415a68" : "#86542b",
      );
      glass.addColorStop(0.88, i === 3 ? "#2a123c" : "#211c21");
      glass.addColorStop(1, "#0b111a");
      for (let bay = 0; bay < 5; bay++) {
        const x = bay * 200 + 21;
        c.fillStyle = glass;
        c.beginPath();
        c.roundRect(x, 146, 181, 360, i === 0 ? [89, 89, 0, 0] : 1);
        c.fill();
        c.save();
        c.clip();
        if (i < 5) {
          for (let j = 0; j < 3; j++) {
            const y = 253 + j * 46;
            for (let k = 0; k < 15; k++) {
              const pos = x + 6 + k * 11,
                h = 11 + ((k * 17 + bay + j) % 12);
              c.fillStyle = [
                "#d29548",
                "#576445",
                "#713322",
                "#e3b969",
                "#3f2925",
              ][(k * k + bay + j) % 5];
              c.fillRect(pos, y - h, 8, h);
              c.fillRect(pos + 2, y - h - 7, 4, 8);
              c.fillStyle = "#ffe2b9a1";
              c.fillRect(pos, y - 9, 8, 5);
            }
            c.fillStyle = "#19161a";
            c.fillRect(x, y, 181, 6);
          }
          for (let k = 0; k < 3; k++) {
            const px = x + 24 + k * 65,
              py = 180 + ((k + bay) % 3) * 10;
            c.fillStyle = "#20171a";
            c.fillRect(px, 140, 2, py - 140);
            c.shadowBlur = 21;
            c.shadowColor = accent;
            c.fillStyle = accent;
            c.beginPath();
            c.arc(px, py, 7, 0, Math.PI * 2);
            c.fill();
            c.shadowBlur = 0;
          }
          c.fillStyle = "#23191b";
          c.fillRect(x, 378, 181, 110);
          for (let k = 0; k < 10; k++) {
            c.fillStyle = "#55382b";
            c.fillRect(x + 5 + k * 18, 380, 4, 95);
          }
          c.fillStyle = accent;
          c.fillRect(x, 374, 181, 4);
        } else {
          c.fillStyle = "#8fadb855";
          for (let j = 0; j < 6; j++) c.fillRect(x, 164 + j * 9, 181, 4);
          c.fillStyle = "#172434";
          c.fillRect(x, 321, 181, 11);
        }
        c.fillStyle = "#cce9ff12";
        c.beginPath();
        c.moveTo(x + 110, 140);
        c.lineTo(x + 154, 140);
        c.lineTo(x + 44, 514);
        c.lineTo(x, 514);
        c.fill();
        c.restore();
      }
      c.fillStyle = i === 0 ? "#211d1c" : "#111419";
      c.fillRect(9, 9, 1006, 112);
      c.fillStyle = accent;
      c.fillRect(13, 113, 998, 3);
      c.textAlign = "center";
      c.font = i === 1 ? "bold 100px Georgia" : "900 82px Arial";
      c.shadowColor = accent;
      c.shadowBlur = 15;
      c.fillText(name, 512, 94, 956);
      c.shadowBlur = 0;
      c.fillStyle = "#fff5df";
      c.fillText(name, 512, 94, 956);
      c.restore();
    });
  });
}

export type NightPanel = (
  a: XY,
  b: XY,
  y: number,
  h: number,
  style: number,
  sign: boolean,
) => void;
// Attach the ground floor and stepped upper bays to the actual mapped wall.
// Use the wall's normal, not the road bearing: the two often differ.
export function pubFronts(
  data: CityTile,
  boxes: Items,
  lights: Items,
  party: Items,
  queue: Items[],
  front: NightPanel,
) {
  for (const [id, v] of nightlife.entries()) {
    const [x, z, ex, ez] = v.edge;
    if (
      !data.buildings.some((b) =>
        b.p.some((a, i) => i % 2 === 0 && a === x && b.p[i + 1] === z),
      )
    )
      continue;
    const length = Math.hypot(ex - x, ez - z),
      ux = (ex - x) / length,
      uz = (ez - z) / length,
      yaw = -Math.atan2(uz, ux);
    const w = length - 0.22;
    const point = (along: number, out: number) => ({
      x: (x + ex) * 0.5 + ux * along + v.side * uz * out,
      z: (z + ez) * 0.5 + uz * along - v.side * ux * out,
    });
    function box(
      u: number,
      y: number,
      d: number,
      width: number,
      height: number,
      depth: number,
      color: number,
      items = boxes,
    ) {
      const p = point(u, d);
      items.push([p.x, y, p.z, width, height, depth, yaw, color]);
    }
    const floor = 3.65 * v.floor,
      dark = 0x191e27,
      rail = 0x372e2d;
    const bays =
      id === 3 ? [4, 6, 3] : id === 2 ? [5, 2] : id === 1 ? [1, 7] : [0];
    for (const [level, style] of bays.entries()) {
      const y = level * 3.65;
      const count = w > 20 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const mid = w * ((i + 0.5) / count - 0.5),
          span = w / (2 * count);
        front(
          point(mid + v.side * span, 0.19),
          point(mid - v.side * span, 0.19),
          y,
          3.65,
          style,
          false,
        );
      }
      box(0, y + 3.65, 0.38, w + 0.12, 0.14, 0.84, dark);
      box(0, y + 2.67, 0.44, w, 0.12, 0.63, rail);
      for (let k = 0; k <= count * 5; k++) {
        const u = (k / (count * 5) - 0.5) * w;
        box(u, y + 1.35, 0.27, 0.12, 2.68, 0.2, id === 0 ? 0x964a33 : dark);
      }
    }
    // Balcony rails at Easy Tiger and the club. The brewery's frontage
    // steps back far enough for pavement tables and planters.
    if (v.floor > 0) {
      box(0, floor, 0.73, w, 0.23, 1.48, rail);
      box(0, floor + 0.83, 1.4, w, 0.07, 0.07, dark);
      for (let k = 0; k <= 18; k++)
        box(w * (k / 18 - 0.5), floor + 0.42, 1.4, 0.043, 0.81, 0.047, dark);
    }
    for (let k = 0; k < 5; k++) {
      const u = (w * (k - 2)) / 5;
      box(u, floor + 2.55, 0.55, 0.42, 0.066, 0.14, v.neon, lights);
      box(u, floor + 1.29, 0.48, 0.11, 2.46, 0.12, v.neon, party);
      if (id === 1 || v.floor > 0) {
        box(u, floor + 0.53, 0.79, 0.12, 1, 0.12, dark);
        box(u, floor + 1, 0.79, 1.04, 0.085, 0.56, 0xa36b42);
      }
    }
    for (const s of [-1, 1]) {
      const u = s * (w / 2 - 0.56);
      box(u, 3.94, 1.25, 0.095, 0.11, 2.55, dark);
      front(point(u, 0.24), point(u, 2.47), 3.02, 0.88, id, true);
      box(u, 3.02, 1.34, 0.11, 0.045, 2.26, v.neon, party);
      box(u, 0.32, 0.67, 0.86, 0.64, 0.66, 0x643927);
      box(u, 0.8, 0.67, 0.83, 0.53, 0.61, 0x366543);
    }
    // Pair of strings running across the entrance, with a shallow sag.
    for (let k = -10; k <= 10; k++) {
      const y = floor + 2.15 + 0.36 * (k / 10) ** 2;
      box((k * w) / 21, y, 0.79, w / 21 + 0.018, 0.028, 0.04, dark);
      box(
        (k * w) / 21,
        y - 0.09,
        0.79,
        0.108,
        0.154,
        0.108,
        k % 3 ? 0xffca79 : v.neon,
        party,
      );
    }
    for (let k = 0; k < 6; k++) {
      const q = point((k - 2.5) * 0.86, 1.1 + (k % 2) * 0.55);
      const size = 0.92 + (k % 4) * 0.032;
      queue[k % 3].push([
        q.x,
        0.022,
        q.z,
        size,
        size,
        size,
        yaw + (k % 2 ? -1.18 : 1.22),
        0xffefdb,
      ]);
    }
  }
}
