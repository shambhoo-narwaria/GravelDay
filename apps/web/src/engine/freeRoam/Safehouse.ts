import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import * as T from "three";
import type { Line } from "./mapData";

export const DRIVEWAY = { x: -3492.5, z: 666.8, y: 0, yaw: 0 };
export const rooms = {
  lounge: {
    action: "Chill together",
    x: -2.85,
    z: 6.28,
    line: "Five more minutes here, just us.",
  },
  kitchen: {
    action: "Make filter coffee",
    x: 3.6,
    z: 5.55,
    line: "You pour. I’ll steal the first sip.",
  },
  bedroom: {
    action: "Rest together",
    x: -2.66,
    z: 9.56,
    line: "Let’s take the long way tomorrow.",
  },
};
export type Room = keyof typeof rooms;
export function roomAt(x: number, z: number): Room | undefined {
  if (Math.abs(x) > 5.15 || z < 2.4 || z > 11.86) return;
  if (z > 7.65) return "bedroom";
  return x > 1.16 ? "kitchen" : "lounge";
}

// Static batches for timber, soft furnishings and turned pieces. The radial
// falloff darkens panel edges, with deterministic fine grain and no image loads.
function finish(geometry: T.BufferGeometry, fabric: boolean) {
  const data = new Uint8Array(128 * 128 * 4);
  let seed = 37;
  for (let i = 0; i < 16384; i++) {
    const u = (i % 128) / 127,
      v = Math.floor(i / 128) / 127;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const edge = Math.min(u, v, 1 - u, 1 - v);
    const k =
      246 -
      32 * Math.exp(-65 * edge) -
      (seed >>> 28) * (fabric ? 1.8 : 0.8) +
      (fabric
        ? 4 * Math.cos(i * 3)
        : 5 * Math.sin(150 * v + 1.3 * Math.sin(u * 6 + v * 23)));
    data.fill(Math.min(255, k), 4 * i, 4 * i + 3);
    data[4 * i + 3] = 255;
  }
  const map = new T.DataTexture(data, 128, 128);
  map.magFilter = T.LinearFilter;
  map.generateMipmaps = true;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.needsUpdate = true;
  const normal = geometry.getAttribute("normal"),
    shade = [];
  for (let i = 0; i < normal.count; i++) {
    const k = 0.82 + 0.17 * normal.getY(i) - 0.1 * normal.getX(i);
    shade.push(k, k * 0.97, k * 0.93);
  }
  geometry.setAttribute("color", new T.Float32BufferAttribute(shade, 3));
  return new T.MeshBasicMaterial({ map, vertexColors: true });
}
// Coordinates are local to the veranda, +Z faces away from ISRO Road.
export function furnish(root: T.Group, polygons: Line[], x: number, z: number) {
  function batch(geometry: T.BufferGeometry, name: string, capacity: number) {
    const m = new T.InstancedMesh(
      geometry,
      finish(geometry, name === "Textiles"),
      capacity,
    );
    m.position.set(x, 0, z);
    m.name = name;
    m.userData.home = true;
    m.count = 0;
    root.add(m);
    return m;
  }
  const mesh = batch(new T.BoxGeometry(), "Home interior", 512);
  const soft = batch(new RoundedBoxGeometry(1, 1, 1, 1, 0.16), "Textiles", 64);
  const round = batch(new T.CylinderGeometry(0.48, 0.5, 1, 20), "Pottery", 32);
  const obj = new T.Object3D(),
    color = new T.Color();
  let layer = mesh;
  const oak = 0x945836,
    dark = 0x452a20,
    linen = 0xffebcd,
    ink = 0x222c32,
    green = 0x236563,
    brass = 0xe7af61,
    light = 0xffe6a6;
  function box(
    a: number,
    y: number,
    b: number,
    w: number,
    h: number,
    d: number,
    c: number,
    solid = false,
    tilt = 0,
  ) {
    obj.position.set(a, y, b);
    obj.scale.set(w, h, d);
    obj.rotation.z = tilt;
    obj.updateMatrix();
    layer.setMatrixAt(layer.count, obj.matrix);
    layer.setColorAt(layer.count++, color.setHex(c));
    if (solid) {
      const l = x + a - w / 2,
        r = l + w,
        t = z + b - d / 2,
        u = t + d;
      polygons.push([l, t, r, t, r, u, l, u, l, t]);
    }
  }
  function lamp(a: number, b: number, y: number) {
    layer = round;
    box(a, y + 0.15, b, 0.055, 0.3, 0.055, brass);
    box(a, y + 0.37, b, 0.36, 0.28, 0.32, light);
    box(a, y + 0.52, b, 0.37, 0.028, 0.33, brass);
    layer = mesh;
  }
  function art(a: number, b: number, y: number) {
    box(a, y, b, 1.46, 0.96, 0.065, dark);
    box(a, y, b - 0.04, 1.37, 0.87, 0.03, linen);
    for (let i = 0; i < 10; i++)
      box(
        a - 0.54 + i * 0.12,
        y,
        b - 0.065,
        0.119,
        0.68,
        i % 2 ? 0.03 : 0.028,
        [0xb25d3c, 0xcc8244, 0xefbc79, 0xf8d8aa, 0x679487][Math.floor(i / 2)],
      );
    for (let i = 0; i < 3; i++)
      box(
        a - 0.39 + i * 0.34,
        y - 0.15,
        b - 0.088,
        0.4,
        0.19,
        0.018,
        i === 1 ? green : ink,
        false,
        0.22 - i * 0.2,
      );
  }
  // Ceiling, perimeter, two clear passages, skirting and staggered teak boards.
  box(0, 3.32, 7.2, 10.6, 0.22, 9.8, linen);
  box(0, 1.61, 11.85, 10.5, 3.22, 0.2, linen, true);
  for (const s of [-1, 1]) {
    box(s * 5.15, 1.61, 7.16, 0.2, 3.22, 9.4, linen, true);
    box(s * 5, 0.1, 7.16, 0.1, 0.2, 9.4, dark);
    box(s * 3.12, 1.61, 7.65, 4.02, 3.22, 0.18, 0xe5c8a6, true);
    box(s * 1.13, 1.21, 7.65, 0.11, 2.42, 0.24, oak);
  }
  box(0, 2.81, 7.65, 2.25, 0.8, 0.2, oak);
  for (let i = 0; i < 37; i++)
    for (let j = 0; j < 3; j++)
      box(
        (j - 1) * 3.4,
        0.01,
        2.61 + i * 0.25,
        3.396,
        0.026,
        0.248,
        [0xbf865b, 0xae724e, 0xc79064, 0xbb8054][(i * 7 + j) % 4],
      );
  for (const [a, b] of [
    [-2.9, 4.78],
    [2.9, 4.9],
    [0, 9.75],
  ]) {
    box(a, 3.16, b, 1.15, 0.08, 0.72, oak);
    box(a, 3.1, b, 1.06, 0.06, 0.65, light);
  }
  // Living room • handwoven rug, media console, velvet sectional, bolsters.
  box(-2.9, 0.035, 5.05, 3.69, 0.02, 3.81, 0x963d32);
  for (const s of [-1, 1])
    for (let i = 0; i < 3; i++)
      box(-2.9, 0.05, 5.05 + s * (1.5 + i * 0.11), 3.56, 0.01, 0.052, brass);
  box(-2.92, 0.32, 2.99, 3.44, 0.6, 0.55, dark, true);
  for (let i = 0; i < 4; i++)
    box(-4.15 + i * 0.82, 0.34, 3.28, 0.79, 0.45, 0.04, oak);
  box(-2.95, 1.52, 2.89, 2.37, 1.36, 0.13, ink);
  box(-2.95, 1.52, 2.97, 2.31, 1.3, 0.04, 0x283d48);
  box(-2.9, 0.26, 6.76, 3.16, 0.46, 1.02, dark, true);
  layer = soft;
  box(-2.9, 0.86, 7.19, 3.18, 0.78, 0.27, green);
  for (let i = 0; i < 3; i++) {
    box(-3.9 + i, 0.49, 6.69, 0.98, 0.17, 0.88, 0x38857c);
    box(-3.9 + i, 0.92, 7, 0.98, 0.72, 0.23, 0x317672);
  }
  for (const s of [-1, 1]) {
    box(-2.9 + s * 1.52, 0.65, 6.74, 0.24, 0.49, 1.05, green);
    box(
      -2.9 + s * 1.09,
      0.87,
      6.78,
      0.54,
      0.56,
      0.24,
      s > 0 ? brass : 0xbc563a,
      false,
      s * 0.18,
    );
  }
  layer = mesh;
  for (let i = 0; i < 11; i++)
    box(-4.38 + i * 0.3, 0.29, 6.233, 0.012, 0.25, 0.028, brass);
  for (let i = 0; i < 10; i++)
    box(-4.5 + i * 0.35, 0.057, 5.15, 0.15, 0.006, 0.15, 0xca8756);
  art(-2.9, 7.51, 2.06);
  box(-2.92, 0.41, 4.48, 1.58, 0.1, 0.73, oak, true);
  for (const a of [-3.5, -2.33]) box(a, 0.23, 4.48, 0.09, 0.4, 0.61, dark);
  box(-3.35, 0.49, 4.48, 0.44, 0.06, 0.29, ink);
  box(-3.31, 0.54, 4.48, 0.42, 0.04, 0.26, linen);
  // Kitchen • L-shaped granite worktop, tiled splashback, sink, hob, fridge.
  box(4.61, 0.49, 5.3, 0.86, 0.94, 4.38, green, true);
  box(4.6, 1, 5.3, 0.94, 0.09, 4.4, ink);
  box(3.08, 0.49, 7.09, 2.22, 0.96, 0.86, green, true);
  box(3.08, 1, 7.09, 2.3, 0.09, 0.94, ink);
  for (let i = 0; i < 7; i++) {
    const b = 3.47 + i * 0.61;
    box(4.16, 0.5, b, 0.05, 0.8, 0.59, 0x40827b);
    box(4.11, 0.76, b, 0.06, 0.036, 0.33, brass);
    box(4.81, 2.22, b, 0.46, 0.94, 0.59, oak);
    box(4.55, 1.77, b, 0.09, 0.04, 0.59, light);
    for (let k = 0; k < 3; k++)
      box(
        5,
        1.17 + k * 0.217,
        b,
        0.04,
        0.209,
        0.595,
        (k + i) % 2 ? 0x97b7ab : 0xb7ccc2,
      );
  }
  for (let i = 0; i < 3; i++) {
    box(2.35 + i * 0.72, 0.48, 6.64, 0.69, 0.82, 0.04, oak);
    box(2.35 + i * 0.72, 0.75, 6.6, 0.32, 0.04, 0.055, brass);
  }
  box(4.57, 1.05, 4.9, 0.61, 0.035, 0.79, 0x8b9a9a);
  box(4.58, 1.08, 4.9, 0.52, 0.03, 0.68, 0x475656);
  box(4.94, 1.27, 4.9, 0.052, 0.45, 0.05, ink);
  box(4.78, 1.48, 4.9, 0.36, 0.05, 0.05, ink);
  layer = round;
  for (const a of [2.54, 3.1]) {
    box(a, 1.06, 7, 0.44, 0.04, 0.46, 0x85898b);
    box(a, 1.1, 7, 0.35, 0.055, 0.38, ink);
  }
  box(2.56, 1.26, 7, 0.36, 0.27, 0.36, 0xba5536);
  box(2.56, 1.415, 7, 0.39, 0.055, 0.39, ink);
  box(2.56, 1.465, 7, 0.105, 0.063, 0.105, brass);
  layer = mesh;
  box(2.42, 1.1, 3.22, 1.04, 2.16, 1.02, 0x838f91, true);
  box(2.42, 1.49, 3.74, 1.03, 0.055, 0.05, ink);
  box(2.08, 1, 3.76, 0.055, 0.7, 0.09, ink);
  layer = round;
  for (const b of [5.42, 5.83]) {
    box(4.39, 1.13, b, 0.17, 0.17, 0.17, brass);
    box(4.39, 1.22, b, 0.14, 0.01, 0.14, dark);
  }
  layer = mesh;
  // Bedroom • upholstered headboard, bedding, cotton throw and reading lamps.
  box(-2.66, 0.04, 10.05, 4.23, 0.025, 3.28, 0x627e75);
  box(-2.66, 0.31, 10.57, 2.62, 0.54, 2.26, dark, true);
  layer = soft;
  box(-2.66, 0.615, 10.55, 2.57, 0.22, 2.2, linen);
  box(-2.66, 1, 11.55, 2.85, 1.44, 0.21, oak);
  for (let i = 0; i < 6; i++)
    box(-3.79 + i * 0.45, 1.12, 11.41, 0.43, 1.03, 0.16, 0xa76947);
  for (const s of [-1, 1]) {
    layer = soft;
    box(-2.66 + s * 0.61, 0.83, 11, 0.99, 0.23, 0.54, 0xfff2da);
    layer = mesh;
    const a = -2.66 + s * 1.75;
    box(a, 0.39, 11.14, 0.72, 0.72, 0.73, oak, true);
    box(a, 0.47, 10.76, 0.65, 0.31, 0.04, dark);
    lamp(a, 11.14, 0.74);
  }
  layer = soft;
  box(-2.66, 0.765, 10.1, 2.62, 0.13, 1.29, 0xd5b08c);
  box(-2.66, 0.854, 9.85, 2.67, 0.07, 0.57, green);
  for (let i = 0; i < 5; i++)
    box(-2.66, 0.896, 9.62 + i * 0.106, 2.65, 0.01, 0.022, 0x76a096);
  layer = mesh;
  art(-2.66, 11.7, 2.37);
  box(4.54, 1.41, 9.84, 0.93, 2.8, 3.68, dark, true);
  for (let i = 0; i < 6; i++) {
    box(
      4.05,
      1.42,
      8.34 + i * 0.6,
      0.066,
      2.66,
      0.58,
      i === 2 || i === 3 ? 0x89a7ab : oak,
    );
    box(4, 1.27, 8.34 + i * 0.6, 0.061, 0.38, 0.038, brass);
  }
  box(2.12, 1.77, 11.69, 2.82, 1.89, 0.07, dark);
  box(2.12, 1.77, 11.63, 2.64, 1.72, 0.06, 0xffcc87);
  for (let i = 0; i < 7; i++)
    box(0.92 + i * 0.4, 1.77, 11.56, 0.04, 1.72, 0.05, ink);
  for (const s of [-1, 1])
    for (let i = 0; i < 6; i++)
      box(
        2.12 + s * (1.1 + i * 0.11),
        1.54,
        11.45,
        0.115,
        2.74,
        0.18,
        i % 2 ? green : 0x387b75,
      );
}
