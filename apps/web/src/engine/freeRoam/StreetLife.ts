import { texture, type Graphics } from "../Renderer";
import {
  dist,
  extent,
  nearest,
  pointIn,
  type XY,
  type CityTile,
  type Line,
} from "./mapData";
import type { Hub } from "./heroLandmarks";

export type Items = [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
][];
export type Front = (a: XY, b: XY, style: number, height: number) => void;

const businesses = [
  ["ದರ್ಶಿನಿ", "DARSHINI • TIFFINS", "#ad3529"],
  ["ಪುಸ್ತಕ ಮನೆ", "BOOK HOUSE", "#135654"],
  ["ಕಾಫಿ", "FILTER COFFEE", "#793024"],
  ["ಔಷಧಿ", "CITY PHARMACY", "#136a4c"],
  ["ತಾಜಾ ಹಣ್ಣು", "FRESH FRUITS", "#934819"],
  ["ಬೇಕರಿ", "IYENGAR BAKERY", "#652f67"],
  ["ಹೂವು", "FLOWER MARKET", "#9e2449"],
  ["ಬಟ್ಟೆ", "SILKS & COTTON", "#263d73"],
];
// Shared atlas for new street shops and the ground floor of mapped buildings.
export function storefronts() {
  return texture(1024, 1024, (c) => {
    businesses.forEach(([kn, en, colour], i) => {
      c.save();
      c.translate((i % 2) * 512, Math.floor(i / 2) * 256);
      c.fillStyle = "#28253a";
      c.fillRect(0, 0, 512, 256);
      c.fillStyle = colour;
      c.fillRect(4, 4, 504, 65);
      c.fillStyle = "#ffe393";
      c.fillRect(6, 66, 500, 3);
      c.textAlign = "center";
      c.font = 'bold 34px "Nirmala UI",sans-serif';
      c.fillText(kn, 133, 46, 225);
      c.font = "900 24px Arial";
      c.fillStyle = "#fff8e8";
      c.fillText(en, 376, 45, 226);
      const light = c.createLinearGradient(0, 76, 0, 232);
      light.addColorStop(0, i % 2 ? "#abe0e0" : "#ffe39e");
      light.addColorStop(0.46, "#976548");
      light.addColorStop(1, "#352336");
      c.fillStyle = light;
      c.fillRect(12, 76, 488, 161);
      c.fillStyle = "#fffbda";
      c.fillRect(48, 83, 156, 5);
      c.fillRect(308, 83, 156, 5);
      for (const offset of [21, 307]) {
        for (let k = 0; k < 4; k++) {
          const y = 127 + k * 30;
          c.fillStyle = "#301a24";
          c.fillRect(offset, y, 181, 5);
          for (let j = 0; j < 19; j++) {
            const n = (k * 17 + j * 23 + i * 31) % 37,
              h = 8 + n * 0.44;
            c.fillStyle = [
              "#ffc25f",
              "#d94841",
              "#598792",
              "#ffebae",
              "#bf7880",
              "#7bb484",
            ][n % 6];
            c.fillRect(offset + j * 9.5, y - h, 8, h);
          }
        }
      }
      for (const x of [10, 97, 203, 253, 302, 410, 495]) {
        c.fillStyle = "#201b27";
        c.fillRect(x, 72, 6, 170);
      }
      c.fillStyle = "#bdeafa2a";
      for (const x of [20, 160, 330, 465]) {
        c.beginPath();
        c.moveTo(x, 78);
        c.lineTo(x + 24, 78);
        c.lineTo(x - 15, 234);
        c.lineTo(Math.max(12, x - 41), 234);
        c.fill();
      }
      if (i === 1 || i === 5) {
        // Half-raised metal shutters under the sign.
        const h = i === 1 ? 28 : 48;
        c.fillStyle = "#757677";
        c.fillRect(8, 72, 496, h);
        for (let y = 73; y < 72 + h; y += 4) {
          c.fillStyle = "#b7b9b4";
          c.fillRect(8, y, 496, 1);
          c.fillStyle = "#43494b";
          c.fillRect(8, y + 2, 496, 1);
        }
      }
      const shade = c.createLinearGradient(0, 70, 0, 141);
      shade.addColorStop(0, "#1b1016a3");
      shade.addColorStop(1, "#1b101600");
      c.fillStyle = shade;
      c.fillRect(0, 70, 512, 71);
      c.fillStyle = "#f6db98";
      c.fillRect(243, 152, 4, 26);
      c.fillRect(265, 152, 4, 26);
      c.fillStyle = "#d8cbb3";
      c.fillRect(10, 238, 492, 6);
      c.restore();
    });
  });
}

type StreetProps = {
  data: CityTile;
  hubs: Hub[];
  quality: Graphics;
  tileSize: number;
  polygons: Line[];
  boxes: Items;
  lights: Items;
  wheels: Items;
  leaves: Items;
  trunks: Items;
  parked: import("../car/ParkedCars").ParkedCars;
  shadows: Items;
  front: Front;
};
export function streetscape({
  data,
  hubs,
  quality,
  tileSize,
  polygons,
  boxes,
  lights,
  wheels,
  leaves,
  trunks,
  parked,
  shadows,
  front,
}: StreetProps) {
  const high = quality === "High" || quality === "Ultra",
    simple = quality === "Potato";
  // Only reserve lots on free land. Candidate discs include a margin at tile
  // boundaries so props can't extend onto another tile's untested roads.
  const lots = polygons.map((p) => ({ ...extent(p), p }));
  const used: (XY & { radius: number })[] = [];
  function clear(p: XY, radius: number) {
    const { x, z } = p,
      tx = x - Math.floor(x / tileSize) * tileSize,
      tz = z - Math.floor(z / tileSize) * tileSize;
    return (
      Math.min(tx, tz, tileSize - tx, tileSize - tz) > radius &&
      hubs.every(
        (h) =>
          dist(h.model, p) > h.model.size + radius &&
          dist(h.sign, p) > radius + 2.4,
      ) &&
      !used.some((l) => dist(l, p) < l.radius + radius + 0.45) &&
      !data.roads.some(
        (r) => nearest(r.p, p).distance < r.widthM / 2 + radius + 0.35,
      ) &&
      !data.water.some((r) => pointIn(r, x, z)) &&
      !lots.some(
        (l) =>
          x >= l.minX - radius &&
          x <= l.maxX + radius &&
          z >= l.minZ - radius &&
          z <= l.maxZ + radius &&
          (pointIn(l.p, x, z) || nearest(l.p, p, true).distance < radius),
      )
    );
  }
  function place(center: XY, yaw: number, kind: number, seed: number) {
    const sx = Math.sin(yaw),
      cx = Math.cos(yaw);
    const at = (u: number, v: number) => ({
      x: center.x + cx * u + sx * v,
      z: center.z - sx * u + cx * v,
    });
    function part(
      u: number,
      y: number,
      v: number,
      w: number,
      h: number,
      d: number,
      col: number,
      items = boxes,
      angle = 0,
    ) {
      const p = at(u, v);
      items.push([p.x, y, p.z, w, h, d, yaw + angle, col]);
    }
    const block = (w: number, d: number) =>
      polygons.push(
        [at(-w, -d), at(w, -d), at(w, d), at(-w, d)].flatMap((p) => [p.x, p.z]),
      );
    if (!simple) {
      const [sizeX, sizeZ] = [
        [10, 8],
        [3.25, 4.9],
        [6.75, 6.75],
        [3.6, 2],
        [14.6, 5.2],
        [3.45, 6.5],
      ][kind];
      shadows.push([
        center.x,
        0.0175,
        center.z,
        sizeX,
        1,
        sizeZ,
        yaw,
        0xffffff,
      ]);
    }
    if (kind === 5) {
      parked.place("sedan", center.x, center.z, yaw, seed);
      return;
    }
    if (
      kind === 1 &&
      parked.place(
        "auto",
        center.x,
        center.z,
        yaw,
        seed,
        high || (!simple && seed % 4 === 0),
      )
    ) {
      block(0.72, 1.21);
      return;
    }
    if (kind === 0) {
      const style = (seed + Math.abs(Math.round(center.z / 7))) % 8;
      const shade = [
        0xa23426, 0x13655a, 0x763e32, 0x229554, 0xeb7832, 0x8b3273, 0xb73457,
        0x335686,
      ][style];
      part(0, 1.72, 0, 6.4, 3.44, 3.3, 0xdbb894);
      part(0, 3.5, 0, 6.65, 0.2, 3.6, 0x4e4652);
      part(0, 0.11, 1.81, 6.66, 0.22, 0.62, 0xa39991);
      front(at(-3.15, 1.67), at(3.15, 1.67), style, 3.38);
      part(0, 2.51, 2.06, 6.56, 0.14, 0.95, shade);
      part(0, 2.41, 2.51, 6.56, 0.22, 0.11, shade);
      if (!simple)
        for (let n = -3; n <= 3; n++)
          part(n * 0.96, 2.41, 2.58, 0.41, 0.22, 0.04, 0xffe7b3);
      part(0, 2.39, 2.17, 4.6, 0.055, 0.1, 0xffdc91, lights);
      for (const u of [-3.2, 3.2])
        part(u, 1.25, 2.42, 0.09, 2.5, 0.09, 0x4e3535);
      if (!simple) {
        // Painted side panel, an outdoor counter and folded menu board.
        for (const s of [-1, 1]) {
          part(s * 3.21, 1.74, 0, 0.04, 2.85, 2.96, shade);
          part(s * 3.24, 2.1, 0.54, 0.045, 1.17, 0.89, 0xffe6a1);
          for (let line = 0; line < 4; line++)
            part(
              s * 3.269,
              1.85 + line * 0.16,
              0.54,
              0.012,
              0.037,
              0.59,
              shade,
            );
        }
        part(1.83, 0.53, 2.12, 1.92, 1.06, 0.64, 0x684236);
        part(1.83, 1.09, 2.12, 2.04, 0.09, 0.77, 0xf4dcb6);
        for (let j = 0; j < 4; j++)
          part(
            1.15 + j * 0.4,
            1.23,
            2.1,
            0.28,
            0.23,
            0.29,
            j % 2 ? 0xc66c28 : 0xefe2a3,
          );
        part(-1.52, 0.6, 2.57, 0.89, 1.2, 0.13, 0xb78650);
        part(-1.52, 0.62, 2.66, 0.79, 1, 0.08, 0x19363b);
        for (let j = 0; j < 4; j++)
          part(-1.52, 0.48 + j * 0.13, 2.71, 0.58, 0.028, 0.04, 0xffebce);
      }
      block(3.2, 1.67);
    } else if (kind === 1) {
      // Three-wheeler with rear bench, yellow canopy, fare plate and side openings.
      const green = 0x078346,
        yellow = 0xffbb10,
        ink = 0x202335;
      part(0, 0.49, 0, 1.42, 0.48, 2.36, green);
      part(0, 0.91, -0.93, 1.44, 0.48, 0.52, green);
      part(0, 0.84, 0.96, 1.22, 0.34, 0.54, yellow);
      part(0, 1.26, -1.08, 1.43, 0.56, 0.14, yellow);
      part(0, 1.27, -1.16, 0.99, 0.32, 0.025, ink);
      part(0, 1.29, 1.09, 1.23, 0.59, 0.09, 0x294153);
      part(0, 1.526, 0, 1.5, 0.124, 2.37, yellow);
      part(0, 1.63, -0.02, 1.5, 0.22, 2.42, ink);
      part(0, 1.76, -0.02, 1.29, 0.09, 2.13, 0x27262b);
      part(0, 0.79, -0.57, 1.31, 0.24, 0.53, ink);
      part(0, 0.68, 0.37, 0.73, 0.19, 0.56, ink);
      for (const s of [-1, 1]) {
        part(s * 0.64, 1.13, 1, 0.08, 0.86, 0.09, ink);
        part(s * 0.78, 1.21, 1.06, 0.21, 0.055, 0.06, ink);
        part(s * 0.89, 1.25, 1.06, 0.13, 0.21, 0.09, ink);
        part(s * 0.69, 1.16, -0.76, 0.07, 0.88, 0.08, ink);
        part(s * 0.69, 0.3, -0.77, 0.23, 0.54, 0.54, 0x181a24, wheels);
        part(s * 0.805, 0.3, -0.77, 0.025, 0.26, 0.26, 0xa0aabb, wheels);
        part(s * 0.51, 0.57, -1.19, 0.2, 0.14, 0.045, 0xff3c26, lights);
        part(s * 0.39, 0.72, 1.24, 0.16, 0.13, 0.05, 0xffedbc);
      }
      part(0, 0.3, 1.05, 0.2, 0.57, 0.57, ink, wheels);
      part(0, 0.54, -1.2, 0.47, 0.15, 0.04, yellow);
      part(0, 0.21, -1.21, 1.4, 0.13, 0.14, ink);
      block(0.72, 1.21);
    } else if (kind === 2) {
      const pink =
        seed % 7 === 0 ||
        (seed % 3 === 0 &&
          hubs.some(
            (h) => /cubbon|sankey/.test(h.id) && dist(h, center) < 230,
          ));
      part(0, 0.33, 0, 2, 0.62, 1.82, 0xa46246);
      part(0, 0.6, 0, 2.1, 0.16, 1.93, 0xeca779);
      part(0, 2.48, 0, 0.49, 4.4, 0.49, 0xffeee8, trunks);
      part(0, 0.87, 0, 1.92, 0.72, 1.8, 0x438343, leaves);
      if (high && seed % 3 !== 1) {
        // Street-facing timber seat and bollards contained in the planter lot.
        for (const x of [-0.71, 0.71]) {
          part(x, 0.265, 0.945, 0.098, 0.53, 0.285, 0x383632);
          part(x, 0.68, 0.789, 0.075, 0.59, 0.083, 0x383632);
        }
        for (const y of [0.665, 0.868])
          part(0, y, 0.804, 1.81, 0.158, 0.062, 0x875136);
        for (const z of [0.861, 1.052])
          part(0, 0.505, z, 1.84, 0.089, 0.179, 0x935831);
      }
      part(0, 4.66, 0, 5.7, 4.45, 5.8, pink ? 0xcf5887 : 0x166043, leaves);
      part(
        0.92,
        5.71,
        0.41,
        4.9,
        3.88,
        4.22,
        pink ? 0xf89cac : 0x4f9651,
        leaves,
      );
      part(
        -1.36,
        5.26,
        -0.27,
        3.94,
        3.32,
        4.31,
        pink ? 0xdb79a1 : 0x39804d,
        leaves,
      );
    } else if (kind === 4) {
      // A blue and cream city bus at a recessed roadside stop. The local
      // front faces the street so the doors open towards the pavement.
      const blue = 0x007eb8,
        glass = 0x172b40;
      part(0, 1.58, 0, 9.8, 2.42, 2.4, 0xebeee4);
      part(0, 0.86, 0, 9.87, 0.9, 2.46, blue);
      part(0, 1.32, 0, 9.9, 0.13, 2.48, 0xffcc32);
      part(0, 2.85, 0, 9.9, 0.17, 2.45, 0xe1e8ed);
      part(1, 3.01, 0, 3, 0.23, 1.74, 0xb1bfc7);
      for (const s of [-1, 1]) {
        for (let i = 0; i < 8; i++) {
          part(-4.16 + i * 1.17, 2.05, s * 1.219, 1.09, 1.09, 0.065, glass);
          part(-4.16 + i * 1.17, 2.33, s * 1.26, 1.05, 0.053, 0.05, 0x7a8a9a);
        }
        part(s * 4.91, 2, 0, 0.08, 1.12, 2.28, glass);
        part(s * 4.97, 2.34, 0, 0.07, 0.23, 1.62, 0x0c1929);
        for (let i = -4; i <= 4; i++)
          part(s * 5.02, 2.34, i * 0.15, 0.025, 0.11, 0.09, 0xffbf44, lights);
        part(s * 4.93, 0.48, 0, 0.19, 0.21, 2.45, 0x222438);
        for (const x of [-3.18, 3.12]) {
          part(
            x,
            0.49,
            s * 1.16,
            1.02,
            1.02,
            0.34,
            0x1a1b26,
            wheels,
            Math.PI / 2,
          );
          part(
            x,
            0.49,
            s * 1.342,
            0.52,
            0.52,
            0.05,
            0x7f8293,
            wheels,
            Math.PI / 2,
          );
        }
        part(4.966, 0.82, s * 0.89, 0.076, 0.19, 0.35, 0xffebb6);
        part(-4.966, 0.86, s * 0.98, 0.076, 0.3, 0.19, 0xff3234);
      }
      for (const x of [-1.9, 4.05]) {
        part(x, 1.6, 1.28, 1.12, 2.25, 0.05, 0x233144);
        part(x, 1.58, 1.32, 0.055, 2.3, 0.035, 0x808795);
      }
      block(5, 1.3);
    } else {
      for (const side of [-1, 1]) {
        part(
          side * 0.58,
          0.235,
          0,
          0.16,
          0.47,
          0.47,
          0x20212b,
          wheels,
          Math.PI / 2,
        );
        part(
          side * 0.58,
          0.235,
          0,
          0.18,
          0.24,
          0.24,
          0x858582,
          wheels,
          Math.PI / 2,
        );
      }
      const paint = [0xeedec8, 0xd4413f, 0x2589b1][seed % 3];
      part(-0.27, 0.54, 0, 0.96, 0.38, 0.47, paint);
      part(-0.31, 0.78, 0, 0.9, 0.15, 0.46, 0x292331);
      part(0.21, 0.33, 0, 0.71, 0.11, 0.42, 0x454453);
      part(0.52, 0.63, 0, 0.22, 0.64, 0.4, paint);
      part(0.55, 1.02, 0, 0.15, 0.11, 0.71, 0x30313a);
      part(0.63, 0.96, 0, 0.12, 0.16, 0.25, 0xffedba);
    }
  }

  const roads = [...data.roads].sort(
    (a, b) => Number(!!b.name) - Number(!!a.name) || b.widthM - a.widthM,
  );
  const ends = new Map<string, number>();
  for (const { p } of roads)
    for (let j = 0; j < p.length; j += 2) {
      const key = p[j] + "," + p[j + 1];
      ends.set(key, 1 + (ends.get(key) ?? 0));
    }
  let stripes = 0,
    buses = 0;
  for (const road of roads) {
    if (road.name === "Church Street") continue;
    if (road.highway.includes("motorway") || road.highway.endsWith("_link"))
      continue;
    const { p, widthM } = road,
      arterial = widthM >= 14;
    let next = 6;
    for (let i = 2; i < p.length; i += 2) {
      const x = p[i - 2],
        z = p[i - 1],
        dx = p[i] - x,
        dz = p[i + 1] - z,
        len = Math.hypot(dx, dz);
      if (!len) continue;
      const ux = dx / len,
        uz = dz / len,
        angle = Math.atan2(-uz, ux);
      if (
        !simple &&
        !arterial &&
        road.name &&
        len > 26 &&
        (ends.get(x + "," + z) ?? 0) > 1 &&
        stripes < 12
      ) {
        for (let n = -Math.floor(widthM * 0.44); n <= widthM * 0.44; n++) {
          boxes.push([
            x + ux * 9 - uz * n,
            0.057,
            z + uz * 9 + ux * n,
            2.85,
            0.01,
            0.49,
            angle,
            0xeee6db,
          ]);
        }
        stripes++;
      }
      for (; next < len; ) {
        const base = { x: x + ux * next, z: z + uz * next };
        const hub = hubs.find((h) => dist(h, base) < 165);
        const busy = !!hub;
        const transit =
          hub && /mall|tech|metro|city|hebbal|azure|yelahanka/.test(hub.id);
        next += busy ? (simple ? 17 : 9) : high ? 30 : 52;
        if (
          !busy &&
          (simple ||
            (!road.name && widthM < 8) ||
            used.length > (high ? 60 : 22))
        )
          continue;
        const seed = Math.abs(
          Math.imul(Math.round(base.x), 173) + Math.round(base.z) * 43,
        );
        for (const side of busy ? [-1, 1] : [seed % 2 ? 1 : -1]) {
          const pick = seed + (side + 1) * 3;
          const preference = arterial
            ? [2, 2, 1, 2]
            : [0, 1, 2, 3, 0, 2, 1, 0, 3, 2, 0];
          let kind = preference[pick % preference.length];
          if (high && kind === 1 && pick % 5 < 2) kind = 5;
          if (transit && !simple && buses < 2 && pick % 8 === 1) kind = 4;
          else if (road.highway === "service" && kind === 0)
            kind = pick % 3 === 0 ? 1 : 2;
          if (!busy && kind === 0 && seed % 3) kind = 2;
          for (let attempt = 0; attempt < (busy ? 2 : 1); attempt++) {
            if (attempt) kind = kind === 0 ? (seed % 2 ? 2 : 1) : 3;
            const radius = [4.1, 1.53, 1.42, 1, 5.32, 2.43][kind];
            const gap =
              side *
              (widthM / 2 +
                radius +
                (kind === 0 ? 2.35 : kind === 1 ? 0.62 : 1.15));
            const pos = { x: base.x - uz * gap, z: base.z + ux * gap };
            if (
              !clear(pos, radius) ||
              (kind !== 2 && data.parks.some((r) => pointIn(r, pos.x, pos.z)))
            )
              continue;
            used.push({ ...pos, radius });
            const yaw =
              angle +
              (side > 0 ? Math.PI : 0) +
              (kind === 1 || kind === 5 ? Math.PI / 2 : kind === 3 ? 0.5 : 0);
            if (kind === 4) buses++;
            place(pos, yaw, kind, pick);
            break;
          }
        }
      }
      next -= len;
    }
  }
}
