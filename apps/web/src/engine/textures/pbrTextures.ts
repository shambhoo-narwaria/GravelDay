import * as T from "three";
import type { Graphics } from "../Renderer";

import { photograph } from "../PbrAssetLoader";
type Kind =
  | "steel"
  | "bark"
  | "concrete"
  | "asphalt"
  | "facade"
  | "pavers"
  | "curb";
type Maps = {
  map: T.CanvasTexture;
  normalMap: T.CanvasTexture;
  roughnessMap: T.CanvasTexture;
  emissiveMap?: T.CanvasTexture;
};
const cache = new Map<string, Maps>();
let anisotropy = 1;
let photos = Promise.resolve();
export function setTextureLimit(gl: T.WebGLRenderer) {
  anisotropy = Math.min(gl.capabilities.getMaxAnisotropy(), 16);
}
function noise(x: number, y: number) {
  let a = Math.imul(x, 1597334677) ^ Math.imul(y, 3812015801);
  a = Math.imul(a ^ (a >>> 16), 0x45d9f3b);
  return ((a ^ (a >>> 15)) >>> 0) / 4294967296;
}
function field(n: number, frequency: number) {
  const a = new Float32Array(n * n),
    f = new Float32Array(n),
    idx = new Int32Array(n);
  for (let x = 0; x < n; x++) {
    const s = (x * frequency) / n,
      t = s - Math.floor(s);
    idx[x] = Math.floor(s);
    f[x] = t * t * (3 - 2 * t);
  }
  const row = new Float32Array(frequency + 1);
  for (let y = 0; y < n; y++) {
    for (let j = 0; j <= frequency; j++) {
      const x = j % frequency;
      row[j] =
        noise(x, idx[y]) * (1 - f[y]) +
        noise(x, (idx[y] + 1) % frequency) * f[y];
    }
    for (let x = 0; x < n; x++)
      a[y * n + x] = row[idx[x]] * (1 - f[x]) + row[idx[x] + 1] * f[x];
  }
  return a;
}
function bake(kind: Kind, n: number) {
  const texture = (color = false) => {
    const el = document.createElement("canvas");
    el.width = el.height = n;
    const ctx = el.getContext("2d")!;
    const pixels = ctx.createImageData(n, n);
    return {
      data: pixels.data,
      finish() {
        ctx.putImageData(pixels, 0, 0);
        const map = new T.CanvasTexture(el);
        map.userData.sharedPBR = true;
        if (color) map.colorSpace = T.SRGBColorSpace;
        map.wrapS = map.wrapT = T.RepeatWrapping;
        map.anisotropy = Math.min(
          anisotropy,
          n === 512 ? 4 : n === 2048 ? 16 : 8,
        );
        return map;
      },
    };
  };
  const albedo = texture(true),
    normal = texture(),
    rough = texture(),
    emission = kind === "facade" ? texture(true) : null;
  const height = new Float32Array(n * n),
    coarse = field(n, 9),
    medium = field(n, 29),
    fine = field(n, 102);
  for (let y = 0, i = 0; y < n; y++)
    for (let x = 0; x < n; x++, i++) {
      const j = i * 4,
        u = x / n,
        v = y / n,
        grain = noise(x, y),
        low = coarse[i],
        mid = medium[i],
        detail = fine[i];
      let r = 152,
        g = 152,
        b = 152,
        roughness = 0.86,
        level = 0,
        patch = 0;
      if (kind === "asphalt") {
        // Atlas halves are wide multi-lane streets and narrower neighbourhood roads.
        const lane = (u * 2) % 1,
          wide = u < 0.5;
        const rut = Math.abs(((lane * (wide ? 4 : 2)) % 1) - 0.5);
        const wear = Math.max(0, 1 - Math.abs(rut - 0.234) * 7);
        const edge = Math.abs(lane - 0.5);
        const seam =
          Math.abs(v + low * 0.004 + mid * 0.001 - 0.32) < 0.0018 &&
          lane > 0.12 &&
          lane < 0.79;
        const mineral = grain * grain * 36 + detail * 15 + mid * 17 + low * 10;
        const value =
          49 + mineral - 11 * wear + (edge > 0.46 ? 10 : 0) - (seam ? 28 : 0);
        level = grain * 0.19 + detail * 0.13 + mid * 0.07 - (seam ? 0.31 : 0);
        r = value * 0.96;
        g = value;
        b = value * 1.04;
        roughness = 0.68 + grain * 0.15 + mid * 0.09 - 0.045 * wear;
        // R is an organic coverage field. G remains the dry roughness map.
        patch = low * 0.66 + mid * 0.24 + detail * 0.08 + grain * 0.02;
        const line = wide && Math.abs(Math.abs(lane - 0.5) - 0.008) < 0.004;
        const white =
          Math.abs(edge - 0.469) < 0.005 ||
          (wide && Math.abs(edge - 0.25) < 0.0047 && v % 0.5 < 0.198);
        if ((line || white) && grain > 0.084) {
          const paint = 0.79 + grain * 0.16;
          r = 249 * paint;
          g = (line ? 181 : 247) * paint;
          b = (line ? 50 : 223) * paint;
          level += 0.061;
          roughness = 0.66;
        }
      } else if (kind === "facade") {
        const cx = Math.floor(u * 8),
          cy = Math.floor(v * 8);
        const a = u * 8 - cx,
          h = v * 8 - cy,
          room = noise(cx + 12, cy + 32);
        const lintel = h < 0.062 || h > 0.938,
          frame = a < 0.08 || a > 0.92;
        const pane = a > 0.126 && a < 0.874 && h > 0.16 && h < 0.844;
        const dirt = 14 * (1 - h) * noise(x, cy) + mid * 9 + low * 13;
        r = 246 - dirt + grain * 7;
        g = r - 3;
        b = r - 6;
        roughness = 0.82 + grain * 0.12;
        level = lintel ? 0.9 : frame ? 0.57 : 0.4 + grain * 0.055;
        if (lintel || frame) {
          r *= 0.79;
          g *= 0.81;
          b *= 0.84;
        }
        if (pane) {
          const bar = Math.abs(a - 0.5) < 0.017 || Math.abs(h - 0.33) < 0.013;
          const blind = room > 0.64 && h < 0.58 && (h * 26) % 1 < 0.35;
          const curtain = room < 0.32 && (a < 0.24 || a > 0.76);
          level = bar ? 0.43 : 0.035;
          roughness = bar ? 0.51 : 0.065 + mid * 0.072;
          const light = bar
            ? 28
            : curtain
              ? 116
              : blind
                ? 90
                : 34 + 48 * (1 - h) + mid * 13;
          r = light * 0.82;
          g = light * 1.12;
          b = light * 1.32;
          if (!bar && emission) {
            const on = room > 0.49 || noise(cx + 8, cy + 1) > 0.86;
            const tone = noise(cx + 127, cy + 96);
            const amount =
              (on ? 0.74 + 0.32 * (1 - h) : 0.048) *
              (blind || curtain ? 0.48 : 1);
            emission.data[j] = (tone > 0.82 ? 136 : 255) * amount;
            emission.data[j + 1] = (tone > 0.56 ? 224 : 176) * amount;
            emission.data[j + 2] =
              (tone > 0.82 ? 255 : tone > 0.56 ? 193 : 96) * amount;
          }
        }
      } else if (kind === "pavers") {
        const row = Math.floor(v * 12),
          col = Math.floor(u * 6 + 0.5 * (row % 2));
        const a = (u * 6 + 0.5 * (row % 2)) % 1,
          h = (v * 12) % 1;
        const joint = h < 0.038 || a < 0.024;
        const tile = joint
          ? 63
          : 135 + noise(col, row) * 32 + grain * 16 + low * 14;
        r = tile;
        g = tile * 0.97;
        b = tile * 0.965;
        level = joint ? 0 : 0.34 + 0.062 * grain;
        roughness = 0.72 + grain * 0.2;
      } else {
        const dark = kind === "curb" && Math.floor(v * 8) % 2 === 0;
        const face = dark ? 40 : 223;
        r = face * (0.7 + 0.24 * u) + grain * 19 + mid * 16;
        g = r * (kind !== "curb" ? 0.98 : dark ? 1.02 : 0.87);
        b = r * (kind !== "curb" ? 0.95 : dark ? 1.15 : 0.49);
        level = grain * 0.14 + detail * 0.04;
        roughness = 0.78 + grain * 0.13;
      }
      const a = albedo.data,
        m = rough.data;
      a[j] = r;
      a[j + 1] = g;
      a[j + 2] = b;
      a[j + 3] = 255;
      m[j] = patch * 255;
      m[j + 1] = roughness * 255;
      m[j + 2] = m[j + 3] = 255;
      height[i] = level;
      if (emission) emission.data[j + 3] = 255;
    }
  // Wrapped Sobel derivatives keep the texture seamless at tile boundaries.
  for (let y = 0, i = 0; y < n; y++)
    for (let x = 0; x < n; x++, i++) {
      const l = (x + n - 1) % n,
        r = (x + 1) % n,
        up = ((y + n - 1) % n) * n,
        dn = ((y + 1) % n) * n,
        m = y * n;
      const h = height;
      const dx =
        h[up + l] +
        2 * h[m + l] +
        h[dn + l] -
        h[up + r] -
        2 * h[m + r] -
        h[dn + r];
      const dy =
        h[dn + l] +
        2 * h[dn + x] +
        h[dn + r] -
        h[up + l] -
        2 * h[up + x] -
        h[up + r];
      const inv = 127 / Math.sqrt(dx * dx + dy * dy + 1),
        j = i * 4;
      normal.data[j] = 128 + dx * inv;
      normal.data[j + 1] = 128 + dy * inv;
      normal.data[j + 2] = 128 + inv;
      normal.data[j + 3] = 255;
    }
  return {
    map: albedo.finish(),
    normalMap: normal.finish(),
    roughnessMap: rough.finish(),
    emissiveMap: emission?.finish(),
  };
}
export function surface(
  m: T.MeshStandardMaterial,
  kind: Kind,
  quality: Graphics,
) {
  const n = quality === "Ultra" ? 2048 : quality === "High" ? 1024 : 512;
  const key = kind + n;
  if (m.userData.pbr === key + quality && m.map === cache.get(key)?.map) return;
  if (!cache.has(key)) {
    for (const [id, old] of cache)
      if (id.startsWith(kind)) {
        for (const tex of Object.values(old)) tex?.dispose();
        cache.delete(id);
      }
    const data = bake(kind, n);
    cache.set(key, data);
    // Limit concurrent decodes. A full Ultra map set uses 64MB of
    // temporary RGBA pixels. Skip jobs invalidated by a preset change.
    photos = photos.then(async () => {
      if (cache.get(key) === data) await photograph(kind, data, n);
    });
  }
  const maps = cache.get(key)!;
  m.map = maps.map;
  m.emissiveMap = maps.emissiveMap ?? null;
  m.roughnessMap = quality === "Potato" ? null : maps.roughnessMap;
  m.normalMap = quality === "Potato" ? null : maps.normalMap;
  m.normalScale.setScalar(
    kind === "asphalt" ? 0.32 : kind === "facade" ? 0.5 : 0.42,
  );
  m.roughness = quality === "Potato" ? 0.8 : 1;
  m.flatShading = false;
  m.userData.pbr = key + quality;
  m.needsUpdate = true;
}
export function releaseSurfaces() {
  for (const maps of cache.values())
    for (const tex of Object.values(maps)) tex?.dispose();
  cache.clear();
}
