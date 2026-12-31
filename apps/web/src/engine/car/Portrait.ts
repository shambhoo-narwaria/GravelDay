import * as T from "three";
import { texture } from "../Renderer";

// Coordinates on the front of the head are in millimetres from eye level.
// The colour layer and the sculpt share the same projection, including in profile.
function complexion(f: boolean) {
  return texture(512, 512, (c) => {
    c.translate(256, 256);
    c.scale(2, 2);
    c.fillStyle = f ? "#e5a47d" : "#c88a60";
    c.fillRect(-128, -128, 256, 256);
    function shade(x: number, y: number, w: number, h: number, color: string) {
      c.save();
      c.translate(x, y);
      c.scale(w, h);
      const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, color);
      g.addColorStop(1, color.slice(0, 7) + "00");
      c.fillStyle = g;
      c.fillRect(-1, -1, 2, 2);
      c.restore();
    }
    function fill(path: string, color: string) {
      c.fillStyle = color;
      c.fill(new Path2D(path));
    }
    function line(path: string, color: string, w: number) {
      c.strokeStyle = color;
      c.lineWidth = w;
      c.stroke(new Path2D(path));
    }
    shade(0, -30, 57, 53, "#ffdfa461");
    for (const s of [-1, 1]) {
      c.save();
      c.scale(s, 1);
      shade(74, 14, 36, 106, "#672f276b");
      shade(43, 24, 30, 19, f ? "#c44d4a77" : "#ce5a415f");
      shade(39, 15, 21, 8, "#ffddb080");
      shade(29, -3, 28, 15, "#642c2978");
      shade(29, 6, 20, 6, "#8c423454");
      shade(11, 20, 7, 21, "#8539245c");
      shade(9, 33, 9, 4, "#661f1dbb");
      fill("M5 33 Q10 29 14 33 Q10 32 5 34", "#602e23");
      const lid = "M15 2 Q28 -10 45 -2 Q33 10 15 2Z";
      fill(lid, "#ffeada");
      c.save();
      c.clip(new Path2D(lid));
      for (const [r, col] of [
        [6.6, "#311813"],
        [5.3, "#6a3920"],
        [3.9, "#160f12"],
      ] as const) {
        c.fillStyle = col;
        c.beginPath();
        c.arc(29, 0, r, 0, Math.PI * 2);
        c.fill();
      }
      shade(29, -4, 19, 5, "#281221b0");
      c.fillStyle = "#fff";
      c.beginPath();
      c.arc(29 + s * 2, -1.4, 1.38, 0, Math.PI * 2);
      c.fill();
      c.restore();
      line("M16 2 Q29 -10 45 -2", "#301714", f ? 2.1 : 1.5);
      line("M18 -4 Q31 -12 43 -5", "#813a2b99", 1);
      if (f) fill("M37 -5 Q44 -3 51 -7 Q48 -2 41 0Z", "#21151a");
      fill(
        f
          ? "M12 -14 Q14 -18 30 -21 Q40 -23 52 -13 Q41 -18 34 -17 L16 -13Z"
          : "M11 -15 L14 -20 Q36 -24 51 -14 Q40 -19 31 -17 L14 -14Z",
        "#311c19",
      );
      shade(28, 44, 6, 5, "#a94f3944");
      c.restore();
    }
    shade(0, 24, 9, 19, "#ffe1b983");
    shade(0, 36, 13, 4, "#75332186");
    shade(0, 63, 19, 6, "#60211d66");
    // Raised corners and a narrow strip of enamel keep the smile legible through glass.
    fill("M-27 44 Q0 59 27 44 Q2 78 -27 44Z", f ? "#d05563" : "#b55d49");
    fill(
      "M-27 44 Q-17 48 -6 47 L0 49 L6 47 Q17 48 27 44 Q0 64 -27 44Z",
      f ? "#ae394e" : "#954637",
    );
    fill("M-27 44 Q0 57 27 44 Q0 68 -27 44Z", "#6f2d29");
    fill("M-20 48 Q0 54 20 48 Q0 60 -20 48Z", "#fff2df");
    shade(0, 58, 11, 2, "#ffa698a8");
    if (f) shade(0, -18, 3.1, 3.1, "#961527ff");
  });
}

function surface(
  n: number,
  m: number,
  point: (u: number, v: number) => number[],
) {
  const xyz: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  for (let j = 0; j <= m; j++)
    for (let i = 0; i <= n; i++) {
      const [x, y, z, a, b] = point(i / n, j / m);
      xyz.push(x * 0.001, y * 0.001, z * 0.001);
      uv.push(a, b);
      if (i < n && j < m) {
        const k = j * (n + 1) + i;
        indices.push(k, k + 1, k + n + 1, k + 1, k + n + 2, k + n + 1);
      }
    }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

export function portrait(
  head: T.Group,
  f: boolean,
  hair: T.Material,
  skin: T.Material,
) {
  // Cross sections from crown to chin. Each row gives height, half-width,
  // forward projection and depth behind the ears.
  const rows = [
    [-104, 1, 1, 1],
    [-94, 42, 40, 54],
    [-74, 68, 73, 79],
    [-45, 80, 86, 97],
    [-18, 82, 92, 102],
    [0, 81, 89, 101],
    [18, 80, 92, 95],
    [36, 76, 87, 83],
    [52, 72, 89, 59],
    [68, f ? 60 : 63, 85, 31],
    [82, f ? 45 : 48, 84, -10],
    [92, f ? 29 : 33, 79, -37],
    [99, 14, 70, -51],
    [101, 1, 61, -59],
  ];
  const g = surface(80, 56, (u, v) => {
    const d = 205 * v - 104,
      i = rows.findIndex((r) => r[0] >= d),
      a = rows[Math.max(0, i - 1)],
      b = rows[i];
    const value = (k: number) =>
      T.MathUtils.lerp(a[k], b[k], (d - a[0]) / (b[0] - a[0] || 1));
    const t = (u - 0.5) * Math.PI * 2,
      cos = Math.cos(t);
    const x = value(1) * Math.sin(t) * (f ? 0.94 : 1);
    const bump = (cx: number, y: number, w: number, h: number) =>
      Math.exp(-(((Math.abs(x) - cx) / w) ** 2 + ((d - y) / h) ** 2));
    const relief =
      12 * bump(0, 13, 9, 23) +
      11 * bump(0, 28, 10, 8) +
      8 * bump(12, 30, 6, 5) -
      5 * bump(29, 0, 22, 10) +
      4 * bump(42, 18, 20, 11) +
      4 * bump(0, 53, 22, 7) +
      3 * bump(0, 79, 23, 10);
    const z =
      cos > 0 ? -value(2) * cos ** 0.68 - relief * cos : -value(3) * cos;
    return [
      x,
      10 - d,
      z,
      cos > 0
        ? 0.5 + x / 256
        : 0.5 + (Math.sign(x) * value(1) * (f ? 0.94 : 1)) / 256,
      0.5 - d / 256,
    ];
  });
  const map = complexion(f);
  head.add(
    new T.Mesh(
      g,
      new T.MeshStandardMaterial({
        map,
        roughness: 0.78,
        emissiveMap: map,
        emissive: 0xffffff,
        emissiveIntensity: 0.16,
      }),
    ),
  );
  for (const s of [-1, 1]) {
    const ear = new T.Mesh(new T.SphereGeometry(0.016, 9, 7), skin);
    ear.position.set(s * (f ? 0.076 : 0.081), -0.005, 0.001);
    ear.scale.set(0.55, 1.68, 1);
    head.add(ear);
  }
  // The cap finishes at the temples and nape, leaving the forehead clear.
  const cap = surface(48, 16, (u, v) => {
    const t = (u - 0.5) * Math.PI * 2,
      c = Math.cos(t),
      s = Math.sin(t);
    const angle =
      0.001 +
      v * (1.81 - 0.82 * c + 0.12 * Math.cos(3 * t + 0.7) * Math.max(0, c));
    const r = Math.sin(angle);
    return [
      (f ? 90 : 94) * r * s - 7 * (1 - v),
      14 + (f ? 121 : 124) * Math.cos(angle),
      6 - (c > 0 ? 119 : 108) * r * c,
      u * 5,
      1 - v,
    ];
  });
  head.add(new T.Mesh(cap, hair));
}
