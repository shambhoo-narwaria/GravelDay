import { CityKit, gold, ivory, dark, steel, stone } from "./CityKit";
import { nightlife, type District } from "./nightlifeCatalog";

const aqua = 0x36e8d5,
  pink = 0xff4791,
  brick = 0xb84831,
  blue = 0x39a6ff,
  green = 0x00836b,
  violet = 0xa260ff;
const sides = [-1, 1];
function plinth(k: CityKit) {
  k.box(steel, 22, 3.25, 11.5, 0, -1, 0);
  k.box(stone, 22, 0.18, 11.5, 0, 0.71, 0);
  for (let i = 0; i < 10; i++)
    k.box(i % 2 ? dark : gold, 2.19, 0.38, 0.09, i * 2.2 - 9.9, 0.53, 5.76);
}
function glass(
  k: CityKit,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
) {
  k.part("glass", 0xffffff, w, h, d, x, y, z);
}
function block(
  k: CityKit,
  x: number,
  w: number,
  h: number,
  color: number,
  trim: number,
  z = 0,
) {
  k.box(color, w, h, 6, x, h / 2 + 0.8, z);
  glass(k, w * 0.92, h * 0.73, 0.14, x, h * 0.48 + 0.7, z + 3.03);
  k.box(dark, w + 0.16, 0.52, 6.4, x, h + 0.75, z);
  k.strip(trim, w + 0.2, 0.18, 6.5, x, h + 0.96, z);
}
function tree(k: CityKit, x: number, z: number, h = 5, pinkTree = false) {
  k.box(0x503539, 0.36, h, 0.36, x, 0.6 + h / 2, z, 0.06);
  for (let i = 0; i < 3; i++)
    k.part(
      "leaf",
      pinkTree
        ? [0xbf4d78, 0xfc98b5, 0xf9659b][i]
        : [0x164f45, 0x398664, 0x89ad42][i],
      3.1,
      2.8,
      2.5,
      x + i - 1,
      h + 0.2 + (i === 1 ? 1.2 : 0),
      z,
    );
}
function stalls(k: CityKit, colors: number[], food = false) {
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * 6.55,
      c = colors[i];
    if (!food)
      block(k, x, 6.35, 5 + (i % 2) * 1.5, [brick, steel, stone][i], c, -0.3);
    else {
      for (const s of sides) {
        k.part(
          "round",
          dark,
          0.91,
          0.25,
          0.91,
          x + s * 1.7,
          1.2,
          3.56,
          Math.PI / 2,
        );
        k.box(steel, 0.12, 2.55, 0.12, x + s * 2.25, 2.75, 3.2);
      }
      k.box(c, 4.9, 1.22, 2.7, x, 2, 2.3);
      k.box(ivory, 5.1, 0.12, 2.8, x, 2.68, 2.3);
      for (let j = -1; j <= 1; j++)
        k.part(
          "round",
          j === 1 ? ivory : steel,
          0.7,
          0.65,
          0.7,
          x + j,
          3.04,
          2.6,
        );
    }
    for (let j = -3; j <= 3; j++) {
      const shade = j % 2 ? c : ivory;
      k.box(shade, 0.81, 0.22, 2.36, x + j * 0.8, 4.27, 3.54);
      k.box(shade, 0.81, 0.47, 0.12, x + j * 0.8, 4.04, 4.7);
    }
    k.light(gold, x - 1.92, 3.73, 4.36, 0.35);
    k.light(gold, x + 1.92, 3.73, 4.36, 0.35);
    if (!food)
      k.ad(["CAFE", "FILTER KAAPI", "OPEN LATE"][i], 4.55, x, 5.23, 2.84);
  }
}
function arch(
  k: CityKit,
  x: number,
  y: number,
  z: number,
  r: number,
  rise: number,
  color: number,
) {
  for (let i = 0; i < 16; i++) {
    const a = (Math.PI * i) / 16,
      b = (Math.PI * (i + 1)) / 16;
    const dx = r * (Math.cos(b) - Math.cos(a)),
      dy = rise * (Math.sin(b) - Math.sin(a));
    k.strip(
      color,
      Math.hypot(dx, dy) + 0.07,
      0.33,
      0.32,
      x + r * Math.cos(a) + dx / 2,
      y + rise * Math.sin(a) + dy / 2,
      z,
      Math.atan2(dy, dx),
    );
  }
}
function garden(k: CityKit, blossoms = false) {
  for (const s of sides) tree(k, s * 8.25, 3.1, 5.8, blossoms);
}
function cafeDeck(k: CityKit, a: number, b: number) {
  block(k, 0, 19, 6.5, steel, a, -0.8);
  k.box(dark, 18, 0.38, 5, 0, 11, -0.8);
  for (let i = -3; i <= 3; i++) {
    k.box(ivory, 0.16, 3.5, 0.16, i * 2.8, 9.25, 1.3);
    k.light(b, i * 2.8, 10.32, 1.45, 0.5);
    k.box(stone, 0.42, 1.7, 0.42, i * 2.8, 1.62, 4.55);
    k.light(b, i * 2.8, 2.57, 4.55, 0.39);
  }
  k.strip(a, 18, 0.26, 5.2, 0, 11.25, -0.8);
  k.ad("ROOFTOP", 7, 0, 9.28, 1.8);
}
function lake(k: CityKit) {
  k.part("water", 0xffffff, 21, 0.14, 5.7, 0, 0.9, 2.7);
  for (let i = 0; i < 17; i++) {
    const x = (i - 8) * 1.18;
    for (let j = 0; j < 3; j++)
      k.strip(
        i % 3 === 1 ? 0x9da989 : 0x278589,
        0.19 + 0.23 * Math.cos(i * 3 + j) ** 2,
        0.016,
        0.35 + ((i * j) % 5) * 0.18,
        x + 0.15 * j,
        0.99,
        1 + j * 1.45,
      );
  }
}
function train(k: CityKit, width: number, y: number, z: number) {
  k.box(ivory, width, 2.95, 3, 0, y, z);
  k.box(steel, width - 0.2, 0.29, 2.72, 0, y + 1.56, z);
  const n = Math.floor(width / 2);
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * 2;
    k.box(dark, 1.6, 1.24, 3.06, x, y + 0.25, z);
    k.strip(i % 4 ? 0xa4cde1 : gold, 1.4, 0.12, 3.08, x, y + 0.65, z);
  }
  k.strip(violet, width, 0.36, 3.18, 0, y - 0.73, z);
  k.strip(green, width, 0.13, 3.2, 0, y - 1.05, z);
}
function deck(k: CityKit, y: number) {
  for (const s of sides) {
    k.box(stone, 1.22, y, 2, s * 7, y / 2, 0);
    k.box(stone, 3.2, 0.7, 3, s * 7, y - 1, 0);
  }
  k.box(steel, 22, 1, 4.8, 0, y, 0);
  k.strip(ivory, 22, 0.17, 5, 0, y + 0.42, 0);
}
export function metroCrossing(k: CityKit) {
  k.box(stone, 33, 1.2, 4.8, 0, 11.8, 0);
  k.box(steel, 33, 0.4, 5.3, 0, 12.44, 0);
  k.strip(violet, 33, 0.3, 5.4, 0, 12.54, 0);
  k.strip(0x23da86, 33, 0.19, 5.4, 0, 11.45, 0);
  train(k, 27, 14.2, 0);
}

export function landmark(k: CityKit, index: number) {
  const [, , , a, b] = nightlife[index];
  plinth(k);
  switch (index) {
    case 0: // Church Street
      stalls(k, [a, b, a]);
      for (const s of sides) {
        for (let i = 0; i < 10; i++)
          k.box(
            i % 2 ? stone : brick,
            1.05,
            0.69,
            1.08,
            s * 8.53,
            i * 0.7 + 1.14,
            4.94,
          );
        k.strip(a, 0.16, 7, 0.28, s * 8, 4.26, 5.43);
      }
      arch(k, 0, 7.75, 5, 8.55, 4.12, a);
      k.ad("FRIDAY NIGHT", 9, 0, 9.08, 5.23);
      break;
    case 1: // Brigade Road
      for (let i = 0; i < 5; i++) {
        const x = (i - 2) * 4.13,
          h = [9, 13, 16, 8, 12][i];
        block(k, x, 4.06, h, i % 2 ? brick : steel, i % 2 ? a : b);
        k.strip(i % 2 ? b : a, 0.32, h, 1, x - 1.66, h / 2 + 0.73, 3.54);
        for (let j = 4; j < h; j += 3) k.box(ivory, 4, 0.18, 0.68, x, j, 3.16);
      }
      k.ad("LIVE MUSIC", 5, -2, 6, 4.24);
      break;
    case 2:
      for (const s of sides) {
        k.box(stone, 1.8, 11, 2, s * 8, 5.8, 1);
        k.box(stone, 4.5, 1, 4.5, s * 8, 10.6, 1);
      }
      k.box(steel, 21.5, 1.5, 5, 0, 11.82, 1);
      k.strip(a, 21.6, 0.29, 5.16, 0, 12, 1);
      k.strip(0x3dd671, 21.6, 0.19, 5.16, 0, 11.46, 1);
      k.ad("NAMMA METRO", 8, 0, 8.6, 2.68);
      k.box(steel, 0.36, 7, 0.36, 0, 4, 2);
      break;
    case 3: // UB City's tiered crown and spire
      block(k, 0, 19, 6, stone, b, -1);
      for (let i = 0; i < 5; i++) {
        const w = 12 - i * 1.9,
          y = 7 + i * 6;
        glass(k, w, 6, w * 0.68, 0, y + 3, -0.65);
        k.strip(
          i < 3 ? a : b,
          w + 0.35,
          0.25,
          w * 0.68 + 0.35,
          0,
          y + 5.95,
          -0.65,
        );
        for (const s of sides)
          k.box(stone, 0.42, 6, 0.45, s * w * 0.49, y + 3, w * 0.34 - 0.66);
      }
      k.part("dome", gold, 4, 5, 4, 0, 37, -0.65);
      k.strip(b, 0.27, 7, 0.27, 0, 41, -0.65);
      k.light(b, 0, 44.5, -0.65, 0.52);
      break;
    case 4:
      cafeDeck(k, a, b);
      break;
    case 5:
      block(k, 0, 21, 11, brick, a, -0.7);
      glass(k, 8.5, 10, 2.2, 0, 5.85, 3.3);
      for (let i = -2; i <= 2; i++)
        k.strip(b, 0.18, 10, 0.27, i * 2.06, 5.85, 4.48);
      k.box(steel, 11, 3.7, 0.6, 1, 13.95, 0);
      k.ad("OPEN LATE", 10.7, 1, 13.95, 0.34);
      break;
    case 6:
      stalls(k, [a, b, brick]);
      break;
    case 7:
      for (let i = 0; i < 3; i++) {
        const w = 20 - i * 3;
        k.part("round", steel, w, 3.8, 10, 0, 2.68 + i * 3.83, 0);
        k.part("round", ivory, w + 0.3, 0.42, 10.4, 0, 4.5 + i * 3.83, 0);
        for (let j = -4; j <= 4; j++) {
          const r = j * 0.33;
          k.strip(
            j % 2 ? a : b,
            0.42,
            2.6,
            0.32,
            w * 0.5 * Math.sin(r),
            2.63 + i * 3.83,
            5 * Math.cos(r),
          );
        }
      }
      k.strip(a, 9, 0.52, 2, 0, 4.35, 4.8);
      break;
    case 8:
      cafeDeck(k, a, b);
      for (const s of sides) {
        k.box(steel, 0.19, 14, 0.19, 9 * s, 7, 3.2);
        k.strip(b, 5.6, 0.45, 2, s * 6.2, 8.8, 3);
      }
      for (let j = -8; j <= 8; j++)
        k.light(j % 2 ? a : b, j, 12 + (j / 8) ** 2 * 1.75, 3.2);
      break;
    case 9:
      for (const s of sides) {
        block(k, s * 4, 7.8, 6.7, ivory, b, -1.5);
        for (let j = 1; j <= 3; j++) k.light(a, s * j * 2, 6, 3.2, 0.68);
      }
      garden(k);
      break;
    case 10:
      stalls(k, [steel, a, b]);
      for (const s of sides) {
        k.box(dark, 1, 8, 1, s * 9.9, 4.7, 3.6);
        for (let i = 0; i < 4; i++)
          k.strip(
            i % 2 ? a : b,
            0.8,
            1.65,
            0.24,
            s * 9.9,
            1.9 + i * 1.84,
            4.11,
          );
      }
      break;
    case 11:
      stalls(k, [a, b, green], true);
      for (let i = -8; i <= 8; i++)
        k.light(i % 3 ? a : gold, i, 5.3 + Math.abs(i) * 0.09, 4.5);
      break;
    case 12:
      block(k, 0, 20, 9, ivory, a, -2.5);
      for (let i = 2; i <= 9; i += 2)
        k.strip(i % 4 ? a : b, 20, 0.17, 0.32, 0, i, 0.65);
      lake(k);
      break;
    case 13:
      for (let i = 0; i < 3; i++) {
        const w = 21 - 4 * i;
        glass(k, w, 4, 7, 0, 3 + 4 * i, 0);
        k.strip(i % 2 ? b : a, w + 0.16, 0.26, 7.24, 0, 5 + 4 * i, 0);
      }
      for (let i = -9; i <= 9; i++)
        k.strip(
          i % 2 ? a : b,
          0.24,
          10 - Math.abs(i) * 0.64,
          0.52,
          i,
          5.8 - Math.abs(i) * 0.32,
          3.65,
        );
      arch(k, 0, 4, 4.54, 10.5, 7.3, a);
      k.ad("WELCOME", 7.4, 0, 8.5, 4.97);
      break;
    case 14:
      block(k, 0, 21, 9, stone, a, -2.22);
      for (const s of sides) block(k, 8.4 * s, 4.8, 12, steel, b, 1.55);
      for (let j = 0; j < 4; j++)
        for (let i = -6; i <= 6; i++)
          k.light(
            i % 2 ? a : b,
            i,
            6.6 + (i / 6) ** 2 * 1.3,
            1.37 + j * 1.19,
            0.28,
          );
      break;
    case 15:
      stalls(k, [a, b, gold]);
      for (let i = 0; i < 3; i++) {
        k.box(steel, 7, 1.83, 0.42, 3, 8 + i * 2, 0.8);
        k.ad(["OPEN LATE", "CAFE", "LIVE MUSIC"][i], 5.45, 3, 8 + i * 2, 1.04);
      }
      break;
  }
}

// Repeat the local landscape in clear lots between the fixed stops.
export function neighbourhood(k: CityKit, kind: District, i: number) {
  plinth(k);
  const height = 5 + ((i * 7) % 6);
  switch (kind) {
    case "boathouse":
    case "promenade":
    case "island":
    case "overpass":
      lake(k);
      for (let j = -2; j <= 2; j++) {
        k.box(ivory, 0.19, 1.4, 0.19, j * 5, 1.46, 5.5);
        k.light(gold, j * 5, 2.21, 5.5, 0.28);
      }
      k.box(steel, 20, 0.12, 0.12, 0, 1.96, 5.5);
      tree(k, -7, -3, height);
      if (kind === "boathouse")
        for (const s of sides)
          k.part("round", s > 0 ? gold : brick, 3, 0.56, 1.4, s * 4, 1.2, 2);
      else tree(k, 6, -3, 6);
      break;
    case "library":
    case "glasshouse":
    case "forest":
    case "safari":
    case "grassland":
      k.box(kind === "grassland" ? 0xb3a859 : green, 21, 0.64, 10, 0, 0.9, 0);
      if (kind !== "grassland") {
        for (let j = -1; j <= 1; j++)
          tree(
            k,
            j * 7,
            -1,
            height + 1.45 * (1 - j * j),
            kind === "glasshouse" || (kind === "library" && j !== 0),
          );
      }
      for (let j = -5; j <= 5; j++) {
        k.part(
          "leaf",
          j % 2 ? 0x78a83b : 0x388250,
          2.6,
          2,
          2,
          j * 1.88,
          1.17,
          3.26,
        );
        if (kind === "glasshouse")
          k.part(
            "leaf",
            j % 2 ? pink : gold,
            1.7,
            0.99,
            1,
            j * 1.87,
            1.97,
            3.26,
          );
      }
      break;
    case "hillFort":
    case "summit":
    case "rocks":
    case "quarry":
    case "bugle":
    case "fort":
      if (kind === "fort" || kind === "hillFort") {
        k.box(stone, 20, 4, 3, 0, 2.7, -1);
        for (let j = -6; j <= 6; j++) k.box(stone, 1, 1, 3, 1.55 * j, 5, -1);
      } else {
        for (let j = -1; j <= 1; j++)
          k.part(
            "leaf",
            j ? 0x96796c : 0x796669,
            8,
            j ? 6 : height + 3,
            7,
            j * 5.7,
            2,
            -1,
          );
      }
      tree(k, 7, 3, 6, kind === "bugle" && i % 2 === 0);
      if (kind === "bugle") {
        k.box(brick, 10, 1.22, 1, -4, 1.3, 4.9);
        for (let j = -4; j <= 0; j++) k.light(gold, j * 2, 2.1, 4.88, 0.4);
      }
      break;
    case "airfield":
    case "toll":
    case "junction":
    case "flyover":
    case "metro":
      if (kind === "airfield") {
        k.box(0xc2d3e3, 19, 4, 7, 0, 2.7, -0.4);
        k.box(steel, 14, 3.8, 0.29, 0, 2.66, 3.1);
        for (const s of sides)
          k.box(0xa9b5bf, 10.42, 0.44, 7.5, s * 5, 6, -0.4, -s * 0.27);
        k.light(0xff3b36, 0, 7.6, 0);
      } else {
        deck(k, 6);
        if (kind === "metro" && i % 2 === 0) train(k, 21, 8.1, 0);
        else
          for (let j = -3; j <= 3; j++)
            k.strip(j % 2 ? gold : ivory, 2.7, 0.35, 0.14, j * 2.8, 6, 2.54);
      }
      break;
    case "assembly":
    case "tech":
      block(
        k,
        -5,
        10,
        kind === "assembly" ? 8 : height * 2,
        stone,
        kind === "assembly" ? gold : aqua,
      );
      block(
        k,
        5,
        9,
        kind === "assembly" ? 8 : height + 5,
        kind === "assembly" ? stone : steel,
        ivory,
      );
      if (kind === "assembly")
        for (let j = -5; j <= 5; j++)
          k.box(ivory, 0.45, 8, 0.8, j * 1.87, 4.74, 3.43);
      break;
    case "market":
    case "shops":
    case "terrace":
    case "cafes":
      block(
        k,
        -5,
        9,
        height,
        kind === "market" ? brick : stone,
        i % 2 ? pink : gold,
      );
      block(k, 5, 9, height + 2, kind === "terrace" ? steel : green, aqua);
      for (const s of sides) {
        k.box(s < 0 ? brick : green, 8.95, 0.43, 2.31, s * 5, 4.1, 3.8);
        k.strip(gold, 8.91, 0.17, 0.16, s * 5, 3.91, 4.95);
        k.light(ivory, s * 5, 3.7, 4.53, 0.35);
      }
      if (kind === "shops" || kind === "cafes")
        tree(k, 0, 3.5, 7, kind === "shops");
      break;
  }
}

// A stage-specific streetscape opposite the local direction sign at the start.
export function districtScene(k: CityKit, kind: District) {
  plinth(k);
  switch (kind) {
    case "library":
    case "assembly": {
      const facade = kind === "library" ? brick : 0xdac497;
      k.box(facade, 21, 7, 7, 0, 4, 0);
      for (let i = -6; i <= 6; i++) {
        k.box(dark, 1, 4.6, 0.2, i * 1.51, 3.9, 3.5);
        k.part("round", ivory, 0.48, 6.4, 0.48, i * 1.51, 4, 4.2);
      }
      k.box(stone, 22, 0.68, 9, 0, 7.35, 0);
      for (const x of [-8, 0, 8]) {
        const y = x === 0 ? 10.5 : 8.66;
        k.box(facade, 4.4, y - 7, 5, x, (y + 7) / 2, 0);
        k.part("dome", ivory, 5, 6, 5, x, y, 0);
        k.strip(gold, 0.17, 1.5, 0.17, x, y + 3.35, 0);
      }
      k.strip(gold, 21, 0.17, 0.2, 0, 7, 4.56);
      if (kind === "library") garden(k, true);
      break;
    }
    case "glasshouse":
      glass(k, 20, 5, 7, 0, 3.32, 0);
      for (let i = -9; i <= 9; i += 2) {
        k.box(ivory, 0.23, 5, 0.22, i, 3.3, 3.65);
        k.strip(
          green,
          0.26,
          0.26,
          7.3,
          i,
          5.9 + 2.4 * (1 - Math.abs(i) / 10),
          0,
        );
      }
      for (const s of sides)
        k.box(0x81bbb0, 10.2, 0.29, 7.25, s * 5, 7, 0, -s * 0.235);
      arch(k, 0, 5.8, 3.75, 4, 4, ivory);
      garden(k, true);
      break;
    case "hillFort":
    case "fort":
      k.box(stone, 19, 5, 5, 0, 3, 0);
      for (const s of sides) {
        k.part(
          "round",
          kind === "fort" ? stone : 0x89695e,
          6,
          8,
          7,
          s * 7.6,
          4.5,
          0,
        );
        for (let j = -2; j <= 2; j++)
          k.box(stone, 0.64, 1.25, 1, s * 7.6 + j * 1.16, 8.6, 1.25);
      }
      k.box(dark, 4, 4, 0.12, 0, 2.7, 2.58);
      arch(k, 0, 4.2, 2.75, 2.2, 1.8, gold);
      break;
    case "boathouse":
    case "promenade":
    case "island":
      if (kind === "boathouse") {
        k.box(ivory, 11, 3, 4, 0, 2.3, -2.5);
        k.box(brick, 12, 0.48, 5, 0, 4, -2.5);
        for (const x of [-5, 2, 6])
          k.part("round", x === 2 ? pink : gold, 3, 0.55, 1, x, 1.25, 2.45);
      } else if (kind === "promenade") {
        for (let i = -4; i <= 4; i++) {
          k.box(steel, 0.12, 3, 0.12, i * 2, 2.2, -1);
          k.light(gold, i * 2, 3.7, -1);
        }
      } else garden(k);
      lake(k);
      break;
    case "metro":
    case "flyover":
    case "junction":
    case "overpass":
      deck(k, 6);
      if (kind === "metro") train(k, 21, 8.1, 0);
      if (kind === "overpass" || kind === "junction") deck(k, 11);
      if (kind === "overpass") lake(k);
      if (kind === "flyover") glass(k, 14, 13, 3, 1, 7, -3.4);
      if (kind === "junction")
        for (let i = 0; i < 3; i++)
          k.light([0xff2717, gold, green][i], 6, 5 - i, 4, 0.63);
      break;
    case "tech":
      glass(k, 11, 21, 8, -4, 11, 0);
      glass(k, 10, 15, 8, 5, 8, 0);
      for (const x of [-9, 0, 9]) k.strip(aqua, 0.22, 14, 0.3, x, 7.8, 4);
      break;
    case "airfield":
      k.part("round", ivory, 4, 12, 4, 0, 6.6, 0);
      glass(k, 7, 3.6, 7, 0, 13.8, 0);
      k.box(steel, 8, 0.68, 8, 0, 16, 0);
      k.strip(gold, 0.12, 4, 0.12, 0, 18, 0);
      k.light(0xff3040, 0, 20, 0);
      break;
    case "toll":
      k.box(steel, 22, 0.8, 7, 0, 6.2, 0);
      for (let i = -2; i <= 2; i++) {
        k.box(green, 2, 3, 3, 4 * i, 2.25, 0);
        k.strip(aqua, 0.7, 0.29, 0.32, 4 * i, 6.21, 3.53);
        k.box(stone, 0.55, 4, 0.5, 4 * i, 4, -1);
      }
      break;
    case "forest":
    case "grassland":
    case "safari":
      for (let i = -4; i <= 4; i++) {
        if (kind !== "grassland") tree(k, i * 2, -1, 5 + ((i * i) % 3));
        k.box(stone, 0.22, 2.6, 0.23, i * 2, 1.85, 4);
      }
      k.box(stone, 17, 0.22, 0.28, 0, 2.4, 4);
      if (kind === "safari") arch(k, 0, 2.5, 4.3, 7.5, 4, gold);
      break;
    case "summit":
    case "quarry":
    case "rocks":
    case "bugle":
      for (let i = -2; i <= 2; i++) {
        const h = kind === "quarry" ? 5 : 8 - Math.abs(i) * 2;
        k.part(
          "leaf",
          i % 2 ? 0x967069 : 0x856c67,
          6,
          h * 1.8,
          7,
          i * 3.9,
          1.7,
          0,
        );
      }
      if (kind === "bugle" || kind === "summit") {
        k.box(stone, 5.2, 2.3, 5.32, 0, 6.39, 1);
        k.box(brick, 5.36, 0.4, 5.45, 0, 7.52, 1);
        for (const s of sides) k.box(ivory, 0.53, 3, 0.58, 1.66 * s, 9.1, 1);
        k.light(gold, 0, 10, 2, 0.55);
        k.box(brick, 5, 0.45, 5, 0, 10.6, 1);
        k.part("dome", stone, 4.3, 4, 4, 0, 10.8, 1);
      }
      if (kind === "bugle") garden(k);
      break;
    case "terrace":
      cafeDeck(k, pink, gold);
      break;
    case "market":
      stalls(k, [green, gold, brick], true);
      break;
    case "cafes":
      stalls(k, [pink, gold, blue]);
      break;
    case "shops":
      stalls(k, [brick, blue, green]);
      garden(k, true);
      break;
  }
}
