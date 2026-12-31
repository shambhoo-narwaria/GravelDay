import * as T from "three";
import { texture, type Graphics } from "../Renderer";
import type { CityTile, XY } from "./mapData";
import { nearest, pointIn, dist } from "./mapData";
import type { Hub } from "./heroLandmarks";
import type { Items } from "./StreetLife";
import { surface } from "../textures/pbrTextures";
import type { MoodState } from "../moodPresets";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const messages = [
  ["ಚರ್ಚ್ ಸ್ಟ್ರೀಟ್", "CHURCH STREET"],
  ["ಎಂ.ಜಿ. ರಸ್ತೆ", "MG ROAD"],
  ["ಹೆಬ್ಬಾಳ", "HEBBAL"],
  ["ಕೆಂಪೇಗೌಡ ಅಂತಾರಾಷ್ಟ್ರೀಯ ವಿಮಾನ ನಿಲ್ದಾಣ", "AIRPORT"],
  ["ಇಂದಿರಾನಗರ", "INDIRANAGAR"],
  ["ಸಹಕಾರನಗರ", "SAHAKARNAGAR"],
  ["ಬಸ್ ನಿಲ್ದಾಣ", "BMTC • BUS STOP"],
  ["ನಮ್ಮ ಮೆಟ್ರೋ", "NAMMA METRO"],
];
export class StreetFurniture {
  readonly concrete = new T.MeshStandardMaterial({ color: 0xe2e2dd });
  private board = new T.MeshBasicMaterial({
    side: T.DoubleSide,
    map: texture(1024, 2048, (c) => {
      c.textAlign = "center";
      messages.forEach(([kn, en], i) => {
        const y = 256 * i;
        c.fillStyle = [2, 3, 4].includes(i) ? "#095741" : "#123e78";
        c.fillRect(0, y, 1024, 256);
        c.strokeStyle = c.fillStyle = "#fffef0";
        c.lineWidth = 8;
        c.strokeRect(12, y + 12, 1000, 232);
        c.font = 'bold 85px "Noto Sans Kannada",Tunga,sans-serif';
        c.fillText(kn, 512, y + 107, 930);
        c.font = "bold 99px Arial";
        c.fillText(en, 512, y + 212, 920);
      });
    }),
  });
  private pierMarker = new T.MeshBasicMaterial({
    map: texture(512, 512, (c) => {
      c.textAlign = "center";
      c.font = "bold 83px Arial";
      for (let i = 0; i < 4; i++) {
        c.fillStyle = "#f1ca56";
        c.fillRect(0, i * 128, 512, 128);
        c.fillStyle = "#24272e";
        c.fillText("P-" + (142 + i), 256, i * 128 + 94);
      }
    }),
  });
  markPier(rows: T.BufferGeometry[], x: number, z: number, yaw: number) {
    const n = Math.abs(Math.round(x + z)) % 4;
    for (const side of [-1, 1]) {
      const plaque = new T.PlaneGeometry(1.14, 0.285);
      const uv = plaque.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setY(i, (n + uv.getY(i)) / 4);
      rows.push(
        plaque
          .rotateY(yaw + (side * Math.PI) / 2)
          .translate(
            x + side * 0.636 * Math.cos(yaw),
            3.16,
            z - side * 0.636 * Math.sin(yaw),
          ),
      );
    }
  }
  addMarkers(root: T.Group, rows: T.BufferGeometry[]) {
    if (!rows.length) return;
    root.add(new T.Mesh(mergeGeometries(rows), this.pierMarker));
    rows.forEach((r) => r.dispose());
  }
  private wire = new T.LineBasicMaterial({
    color: 0x242329,
    transparent: true,
    opacity: 0.74,
  });
  build(
    root: T.Group,
    data: CityTile,
    hubs: Hub[],
    g: Graphics,
    boxes: Items,
    lights: Items,
  ) {
    const signs: T.BufferGeometry[] = [],
      wires: number[] = [];
    const used: XY[] = [];
    const sign = (p: XY, yaw: number, i: number, y: number, width: number) => {
      const board = new T.PlaneGeometry(width, width / 4),
        uv = board.attributes.uv;
      for (let k = 0; k < 4; k++) uv.setY(k, (7 - i + uv.getY(k)) / 8);
      signs.push(board.rotateY(yaw).translate(p.x, y, p.z));
    };
    const clear = (p: XY, d: number) =>
      !data.roads.some((r) => nearest(r.p, p).distance < r.widthM * 0.5 + d) &&
      !data.water.some((b) => pointIn(b, p.x, p.z)) &&
      !data.buildings.some((b) => pointIn(b.p, p.x, p.z)) &&
      hubs.every(
        (h) => dist(h.sign, p) > 7 && dist(h.model, p) > d + h.model.size,
      );
    for (const [idx, r] of data.roads.entries()) {
      if (r.widthM < 6 || !r.name) continue;
      const major = r.widthM >= 11;
      for (let j = 2; j < r.p.length; j += 2) {
        const x = r.p[j - 2],
          z = r.p[j - 1],
          dx = r.p[j] - x,
          dz = r.p[j + 1] - z,
          len = Math.hypot(dx, dz);
        if (len < 18) continue;
        const nx = -dz / len,
          nz = dx / len,
          yaw = -Math.atan2(nz, nx);
        const point = (along: number, off: number) => ({
          x: x + (along * dx) / len + nx * off,
          z: z + (along * dz) / len + nz * off,
        });
        const p = point(11, r.widthM / 2 + 1.21);
        if (used.some((o) => dist(p, o) < 48) || !clear(p, 0.59)) continue;
        const name = r.name.toLowerCase(),
          label = /church street/.test(name)
            ? 0
            : /mahatma gandhi|^m.?g.? road/.test(name)
              ? 1
              : /hebbal/.test(name)
                ? 2
                : /airport|bellary|ballari/.test(name)
                  ? 3
                  : /indiranagar/.test(name)
                    ? 4
                    : /sahakar/.test(name)
                      ? 5
                      : -1;
        if (label >= 0 && signs.length < 6) {
          if (major && clear(point(11, -r.widthM / 2 - 1.21), 0.59)) {
            const q = point(11, 0);
            for (const side of [-1, 1]) {
              const t = point(11, side * (r.widthM / 2 + 1.21));
              boxes.push([t.x, 3.76, t.z, 0.24, 7.52, 0.24, yaw, 0x606777]);
            }
            boxes.push([
              q.x,
              7.5,
              q.z,
              r.widthM + 2.64,
              0.26,
              0.36,
              yaw,
              0x696e72,
            ]);
            sign(q, yaw, label, 7.65, 8.5);
          } else {
            boxes.push([p.x, 2, p.z, 0.14, 4, 0.14, yaw, 0x595e61]);
            sign(p, yaw, label, 4.1, 4.9);
          }
        } else if (major && idx % 3 === 0) {
          boxes.push(
            [p.x, 1.94, p.z, 0.134, 3.88, 0.134, yaw, 0x454747],
            [p.x, 3.97, p.z, 0.48, 1.29, 0.33, yaw, 0x17191c],
          );
          for (let n = -1; n <= 1; n++) {
            const v = point(11 - 0.2, r.widthM / 2 + 1.21);
            boxes.push([
              v.x,
              4.14 + n * 0.38,
              v.z,
              0.44,
              0.068,
              0.42,
              yaw,
              0x101015,
            ]);
            (n === -1 ? lights : boxes).push([
              v.x,
              3.98 + n * 0.38,
              v.z,
              0.29,
              0.287,
              0.14,
              yaw,
              n === -1 ? 0x49ff83 : n === 0 ? 0x59390a : 0x67120a,
            ]);
          }
        } else if (
          major &&
          idx % 5 === 1 &&
          len > 39 &&
          clear(point(14, r.widthM / 2 + 5), 3.12)
        ) {
          const q = point(14, r.widthM / 2 + 5);
          for (const i of [-1, 1]) {
            const pole = point(14 + 2.3 * i, r.widthM / 2 + 5);
            boxes.push([pole.x, 1.55, pole.z, 0.15, 3.1, 0.15, yaw, 0x77848c]);
          }
          boxes.push(
            [q.x, 3.08, q.z, 2.66, 0.21, 5.78, yaw, 0x395461],
            [q.x, 0.56, q.z, 0.62, 0.19, 4.36, yaw, 0x989896],
          );
          lights.push([q.x, 2.92, q.z, 0.43, 0.1, 4.74, yaw, 0xffdca6]);
          sign(q, yaw - Math.PI / 2, 6, 2.32, 4.68);
        } else if (!major && g === "Ultra" && len > 31) {
          const q = point(len - 6, r.widthM / 2 + 1.21);
          if (clear(q, 0.45)) {
            for (const o of [p, q])
              boxes.push([o.x, 4.5, o.z, 0.14, 9, 0.14, yaw, 0x55473b]);
            for (let i = 0; i < 10; i++)
              for (const t of [i / 10, (i + 1) / 10])
                wires.push(
                  p.x + t * (q.x - p.x),
                  8.78 - 2.9 * t * (1 - t),
                  p.z + t * (q.z - p.z),
                );
          }
        } else if (idx % 6 === 0 && g !== "Low") {
          boxes.push([p.x, 0.86, p.z, 1.05, 1.42, 0.68, yaw, 0x7e8884]);
          for (let n = 0; n < 4; n++)
            boxes.push([
              p.x,
              1 + n * 0.087,
              p.z,
              0.76,
              0.024,
              0.71,
              yaw,
              0x374243,
            ]);
        }
        used.push(p);
      }
    }
    if (signs.length) {
      root.add(new T.Mesh(mergeGeometries(signs), this.board));
      signs.forEach((s) => s.dispose());
    }
    if (wires.length) {
      const line = new T.BufferGeometry();
      line.setAttribute("position", new T.Float32BufferAttribute(wires, 3));
      root.add(new T.LineSegments(line, this.wire));
    }
  }
  apply(s: MoodState, g: Graphics) {
    surface(this.concrete, "concrete", g);
    this.board.color.setScalar(0.9 + s.lamps * 0.41);
  }
  dispose() {
    this.pierMarker.map?.dispose();
    this.pierMarker.dispose();
    this.concrete.dispose();
    this.board.map?.dispose();
    this.board.dispose();
    this.wire.dispose();
  }
}
