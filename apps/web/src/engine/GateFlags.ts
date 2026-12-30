import * as T from "three";
import { angle, GATES, mix, height, type TrackData } from "@gravelday/shared";
import { texture } from "./Renderer";
import { batch } from "./geometry";

// Align the markers to the same fractional samples as checkpoint detection.
// The nine pairs share a single texture atlas and draw call.
export function gateFlags(world: T.Scene, t: TrackData) {
  const atlas = texture(128 * (GATES - 1), 512, (c) => {
    for (let i = 0; i < GATES - 1; i++) {
      const x = 128 * i;
      c.fillStyle = "#151322";
      c.fillRect(x, 0, 128, 512);
      c.fillStyle = "#ffbf24";
      c.fillRect(x + 5, 6, 118, 404);
      for (let j = 0; j < 6; j++)
        for (let k = 0; k < 4; k++) {
          c.fillStyle = (j + k) % 2 ? "#f9f5de" : "#151322";
          c.fillRect(x + 5 + j * 19.66, k * 20 + 6, 20, 20);
        }
      c.fillStyle = "#14121d";
      c.font = "italic 900 92px Arial";
      c.textAlign = "center";
      c.fillText(String(i + 1).padStart(2, "0"), x + 64, 190, 107);
      for (let k = 0; k < 3; k++) {
        const y = 225 + k * 53;
        c.beginPath();
        c.moveTo(x + 23, y);
        c.lineTo(x + 64, y + 24);
        c.lineTo(x + 105, y);
        c.lineTo(x + 105, y + 30);
        c.lineTo(x + 64, y + 54);
        c.lineTo(x + 23, y + 30);
        c.fill();
      }
    }
  });
  const poles: number[][] = [],
    pos: number[] = [],
    uv: number[] = [],
    idx: number[] = [];
  for (let i = 1; i < GATES; i++) {
    const f = (t.points.length * i) / GATES,
      j = Math.floor(f),
      a = t.points[j],
      b = t.points[(j + 1) % t.points.length],
      u = f - j;
    const h = a.h + angle(b.h - a.h) * u;
    for (const side of [-1, 1]) {
      const d = side * (mix(a.width, b.width, u) + 0.64),
        x = mix(a.x, b.x, u) + Math.cos(h) * d,
        z = mix(a.z, b.z, u) + Math.sin(h) * d;
      const y = mix(height(a, d), height(b, d), u);
      poles.push([x, y + 1.7, z, 0.082, 3.8, 0.082, -h, 0x151322]);
      const base = pos.length / 3;
      for (const up of [0, 1])
        for (const edge of [0, 1]) {
          const offset = side * (0.06 + edge * (up ? 0.96 : 0.75));
          pos.push(
            x + Math.cos(h) * offset,
            y + 0.42 + up * 3.18,
            z + Math.sin(h) * offset,
          );
          uv.push(
            (i - 1 + 0.005 + 0.99 * (side === 1 ? edge : 1 - edge)) /
              (GATES - 1),
            up,
          );
        }
      idx.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
    }
  }
  batch(world, new T.BoxGeometry(), poles, false);
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  world.add(
    new T.Mesh(
      geo,
      new T.MeshBasicMaterial({ map: atlas, side: T.DoubleSide }),
    ),
  );
}
