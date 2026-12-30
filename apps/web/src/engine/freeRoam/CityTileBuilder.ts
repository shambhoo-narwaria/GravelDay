import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { texture, type Graphics } from "../Renderer";
import type { Hub } from "./heroLandmarks";
import { storefronts, streetscape, type Front, type Items } from "./StreetLife";
import { RoadLighting } from "../RoadLighting";
import type { MoodState } from "../moodPresets";
import {
  extent,
  pointIn,
  nearest,
  roadAt,
  dist,
  type XY,
  type CityTile,
  type Line,
  type Facade,
} from "./mapData";

const paint: Record<Facade, number> = {
  glass_tower: 0x538fa6,
  mall_commercial: 0xd08b6b,
  apartment: 0xd5b498,
  heritage: 0xa9694e,
  residential: 0xe5cab8,
};
const colors = [0xefe0c4, 0xc5d7cf, 0xc0a5be, 0xa2bcc6, 0xe8c795];
const glowColors = [0xff52a5, 0x50e5fe, 0xffb344];
const scratch = new T.Color();
function asphalt() {
  const map = texture(512, 512, (c) => {
    c.fillStyle = "#595961";
    c.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 21000; i++) {
      c.fillStyle = i % 2 ? "#11121d28" : "#ccccdb1f";
      c.fillRect((i * 7215.3) % 512, (i * i * 43.6) % 512, 2.3, 1.6);
    }
    for (const x of [14, 92, 157, 225, 282, 325, 424, 476]) {
      const shadow = c.createLinearGradient(x - 18, 0, x + 18, 0);
      shadow.addColorStop(0, "#191a2400");
      shadow.addColorStop(0.5, "#191a2429");
      shadow.addColorStop(1, "#191a2400");
      c.fillStyle = shadow;
      c.fillRect(x - 18, 0, 36, 512);
    }
    for (const x of [260, 498]) {
      c.fillStyle = "#303039";
      c.fillRect(x, 240, 10, 26);
      c.fillStyle = "#757479";
      for (let k = 0; k < 6; k++) c.fillRect(x + 1, 241 + k * 4, 8, 1.5);
    }
    // Black and yellow curb paint and a narrow drainage strip.
    for (let n = 0; n < 8; n++) {
      c.fillStyle = n % 2 ? "#282937" : "#ffc247";
      for (const x of [0, 248, 256, 504]) c.fillRect(x, n * 64, 8, 64);
    }
    for (const x of [0, 255]) {
      c.fillStyle = "#8a8991";
      c.fillRect(x, 0, 3, 512);
      c.fillStyle = "#ada9a0";
      c.fillRect(x + 245, 0, 3, 512);
    }
    c.fillStyle = "#f5ece2";
    c.fillRect(9, 0, 3, 512);
    c.fillRect(241, 0, 3, 512);
    c.fillRect(63, 0, 2, 200);
    c.fillRect(190, 0, 2, 200);
    c.fillStyle = "#f9b331";
    c.fillRect(126, 0, 3, 512);
  });
  map.wrapT = T.RepeatWrapping;
  return map;
}
function windows(light: boolean) {
  const map = texture(512, 512, (c) => {
    c.fillStyle = light ? "black" : "#fffaf1";
    c.fillRect(0, 0, 512, 512);
    for (let row = 0; row < 8; row++) {
      const y = row * 64;
      if (!light) {
        c.fillStyle = "#aaa29f";
        c.fillRect(0, y + 57, 512, 3);
        c.fillStyle = "#ded6ce";
        c.fillRect(0, y + 60, 512, 4);
        c.fillStyle = "#d3cec9";
        c.fillRect(0, y, 512, 4);
      }
      for (let col = 0; col < 8; col++) {
        const n = (col * 23 + row * 31 + row * col * 3) % 13,
          x = col * 64;
        const pane = c.createLinearGradient(0, y + 11, 0, y + 49);
        if (light) {
          const warm = ["#ffbc70", "#98d7ec", "#ffd9a0"][n % 3];
          pane.addColorStop(0, n < 8 ? "#060816" : warm);
          pane.addColorStop(1, n < 8 ? "#01020a" : "#915338");
        } else {
          pane.addColorStop(0, "#608296");
          pane.addColorStop(0.55, "#2e425e");
          pane.addColorStop(1, "#20324b");
          c.fillStyle = "#877e80";
          c.fillRect(x + 9, y + 11, 46, 39);
          c.fillStyle = "#d0cac2";
          c.fillRect(x + 4, y + 48, 56, 6);
          c.fillStyle = "#fafafa";
          c.fillRect(x + 4, y + 47, 56, 2);
        }
        c.fillStyle = pane;
        c.fillRect(x + 11, y + 14, 42, 32);
        c.fillStyle = light ? "#000000" : "#243546";
        c.fillRect(x + 30, y + 14, 3, 32);
        c.fillRect(x + 11, y + 21, 42, 1.7);
        if (n % 3 === 0) {
          c.fillStyle = light ? "#00000088" : "#d5caba77";
          c.fillRect(x + 11, y + 14, 9, 32);
          c.fillRect(x + 46, y + 14, 7, 32);
        }
        if (n % 4 === 1) {
          c.fillStyle = light ? "#000" : "#555860";
          for (let j = 0; j < 7; j++)
            c.fillRect(x + 9 + j * 7, y + 36, 1.5, 12);
          c.fillRect(x + 7, y + 35, 49, 2);
        }
      }
    }
  });
  map.wrapS = map.wrapT = T.RepeatWrapping;
  return map;
}
// Append indexed quads directly into a single tile buffer so short residential
// ways and the numerous small facades never create separate Three objects.
class Batch {
  pos: number[] = [];
  uv: number[] = [];
  rgb: number[] = [];
  indices: number[] = [];
  vertex(x: number, y: number, z: number, u: number, v: number, color: number) {
    this.pos.push(x, y, z);
    this.uv.push(u, v);
    scratch.setHex(color);
    this.rgb.push(scratch.r, scratch.g, scratch.b);
  }
  face() {
    const i = this.pos.length / 3 - 4;
    this.indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  polygon(p: Line, y: number, color: number) {
    const pts: T.Vector2[] = [],
      start = this.pos.length / 3;
    for (let i = 0; i < p.length; i += 2) {
      pts.push(new T.Vector2(p[i], p[i + 1]));
      this.vertex(p[i], y, p[i + 1], 0, 0, color);
    }
    for (const [a, b, c] of T.ShapeUtils.triangulateShape(pts, []))
      this.indices.push(start + c, start + b, start + a);
  }
  geometry() {
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute("color", new T.Float32BufferAttribute(this.rgb, 3));
    geo.setAttribute("uv", new T.Float32BufferAttribute(this.uv, 2));
    geo.setIndex(this.indices);
    geo.computeVertexNormals();
    return geo;
  }
  add(root: T.Group, mat: T.Material) {
    if (!this.indices.length) return;
    const mesh = new T.Mesh(this.geometry(), mat);
    mesh.receiveShadow = true;
    root.add(mesh);
  }
}
function instances(
  root: T.Group,
  geometry: T.BufferGeometry,
  material: T.Material,
  items: Items,
) {
  if (!items.length) {
    geometry.dispose();
    return;
  }
  const m = new T.InstancedMesh(geometry, material, items.length),
    o = new T.Object3D();
  items.forEach(([x, y, z, w, h, d, yaw, col], i) => {
    o.position.set(x, y, z);
    o.scale.set(w, h, d);
    o.rotation.y = yaw;
    o.updateMatrix();
    m.setMatrixAt(i, o.matrix);
    m.setColorAt(i, scratch.setHex(col));
  });
  root.add(m);
}
function cleanRing(p: Line) {
  return p[0] === p.at(-2) && p[1] === p.at(-1) ? p.slice(0, -2) : p;
}
export function readableOnBothSides(material: T.MeshBasicMaterial) {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>",
      "diffuseColor*=texture2D(map,vec2(gl_FrontFacing?vMapUv.x:1.-vMapUv.x,vMapUv.y));",
    );
  };
}
export class CityTileBuilder {
  private road = new T.MeshStandardMaterial({
    map: asphalt(),
    side: T.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  private lighting = new RoadLighting(this.road, 1200);
  private facade = new T.MeshLambertMaterial({
    map: windows(false),
    emissive: 0xffead1,
    emissiveMap: windows(true),
    vertexColors: true,
    side: T.DoubleSide,
  });
  private storefront = new T.MeshBasicMaterial({
    map: storefronts(),
    side: T.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  private contact = new T.MeshBasicMaterial({
    map: texture(64, 64, (c) => {
      const shade = c.createRadialGradient(32, 32, 5, 32, 32, 32);
      shade.addColorStop(0, "#0c0a1bbb");
      shade.addColorStop(0.55, "#0c0a1b85");
      shade.addColorStop(1, "#0c0a1b00");
      c.fillStyle = shade;
      c.fillRect(0, 0, 64, 64);
    }),
    transparent: true,
    depthWrite: false,
  });
  private flat = new T.MeshLambertMaterial({
    vertexColors: true,
    side: T.DoubleSide,
  });
  private solid = new T.MeshLambertMaterial();
  private glow = new T.MeshBasicMaterial();
  private halos = new T.MeshBasicMaterial({
    map: texture(64, 64, (c) => {
      const radial = c.createRadialGradient(32, 32, 1, 32, 32, 32);
      radial.addColorStop(0, "#ffffff");
      radial.addColorStop(0.22, "#ffffff85");
      radial.addColorStop(1, "#ffffff00");
      c.fillStyle = radial;
      c.fillRect(0, 0, 64, 64);
    }),
    blending: T.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
  });
  private water = new T.MeshStandardMaterial({
    color: 0x4289ad,
    metalness: 0.3,
    roughness: 0.12,
    side: T.DoubleSide,
    emissive: 0x0c3758,
  });
  private boards = new Set<T.MeshBasicMaterial>();
  constructor(
    private world: T.Object3D,
    private hubs: Hub[],
    private tileSize: number,
  ) {
    readableOnBothSides(this.storefront);
  }
  build(data: CityTile, g: Graphics) {
    const root = new T.Group(),
      shops = new Batch(),
      road = new Batch(),
      shoulder = new Batch(),
      facades = new Batch(),
      flat = new Batch(),
      water = new Batch();
    const front: Front = (a, b, style, height) => {
      const u = (style % 2) * 0.5,
        v = 1 - Math.floor(style / 2) * 0.25;
      shops.vertex(a.x, 0, a.z, u + 0.002, v - 0.248, 0xffffff);
      shops.vertex(b.x, 0, b.z, u + 0.498, v - 0.248, 0xffffff);
      shops.vertex(b.x, height, b.z, u + 0.498, v - 0.002, 0xffffff);
      shops.vertex(a.x, height, a.z, u + 0.002, v - 0.002, 0xffffff);
      shops.face();
    };
    const wheels: Items = [],
      shadows: Items = [];
    const boxes: Items = [],
      lights: Items = [],
      leaves: Items = [],
      polygons: Line[] = [];
    const high = g === "High",
      simple = g === "Potato";
    const clearOfHub = (x: number, z: number) =>
      this.hubs.every(
        (h) =>
          dist(h.model, { x, z }) > h.model.size + 8 &&
          dist(h.sign, { x, z }) > 11,
      );
    for (const [i, r] of data.roads.entries()) {
      const { p, widthM: w } = r,
        major = w >= 11,
        h = 0.02 + (w - 4.5) * 0.003;
      let meters = 0,
        nextLamp = 12 + (i % 4) * 10;
      for (let j = 0; j < p.length; j += 2) {
        const k = Math.max(0, j - 2),
          l = Math.min(p.length - 2, j + 2);
        const x = p[j],
          z = p[j + 1],
          yaw = Math.atan2(p[l] - p[k], p[k + 1] - p[l + 1]);
        const nx = Math.cos(yaw),
          nz = Math.sin(yaw);
        if (j) meters += Math.hypot(x - p[k], z - p[k + 1]);
        for (const s of [-1, 1])
          road.vertex(
            x + nx * w * s * 0.5,
            h,
            z + nz * w * s * 0.5,
            (major ? 0.25 : 0.75) + s * 0.246,
            meters / 11,
            0xffffff,
          );
        for (const s of [-1, 1]) {
          const edge = w * 0.5 + 1.6;
          shoulder.vertex(
            x + nx * edge * s,
            0.015,
            z + nz * edge * s,
            0,
            meters,
            0x96928f,
          );
        }
        if (j) {
          const a = road.pos.length / 3 - 4;
          shoulder.indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
          road.indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
        if (!simple && w >= 8 && j) {
          while (meters >= nextLamp) {
            const off = (i % 2 ? -1 : 1) * (w / 2 + 0.86),
              t =
                (meters - nextLamp) / (Math.hypot(x - p[k], z - p[k + 1]) || 1);
            const lx = x + t * (p[k] - x) + nx * off,
              lz = z + t * (p[k + 1] - z) + nz * off;
            boxes.push([lx, 3.5, lz, 0.17, 7, 0.17, 0, 0x444052]);
            lights.push([lx, 7, lz, 0.61, 0.36, 0.61, 0, 0xffbd5b]);
            nextLamp += high ? 38 : 76;
          }
        }
      }
    }
    for (const [i, b] of data.buildings.entries()) {
      let p = cleanRing(b.p);
      const { minX: x, maxX: u, minZ: z, maxZ: v } = extent(p);
      if (simple && Math.max(u - x, v - z) < 28) {
        const rect = [x, z, u, z, u, v, x, v];
        if (
          !data.roads.some(
            (r) =>
              r.p.some(
                (n, j) =>
                  j % 2 === 0 &&
                  n >= x - 5 &&
                  n <= u + 5 &&
                  r.p[j + 1] >= z - 5 &&
                  r.p[j + 1] <= v + 5,
              ) ||
              nearest(r.p, { x: (x + u) / 2, z: (z + v) / 2 }).distance <
                Math.hypot(u - x, v - z) * 0.5 + r.widthM / 2,
          )
        )
          p = rect;
      }
      polygons.push(p);
      const h = b.height,
        color =
          b.facade === "residential"
            ? colors[i % colors.length]
            : paint[b.facade];
      const mesh = simple ? flat : facades;
      // Extrude each footprint with metre-scaled facade UVs, then share a roof batch.
      for (let j = 0, k = p.length - 2; j < p.length; k = j, j += 2) {
        const width =
          Math.round(Math.hypot(p[k] - p[j], p[k + 1] - p[j + 1]) / 2.5) / 8;
        const rows = Math.max(1, Math.round(h / 3.2)) / 8;
        mesh.vertex(p[k], 0, p[k + 1], 0, 0, color);
        mesh.vertex(p[j], 0, p[j + 1], width, 0, color);
        mesh.vertex(p[j], h, p[j + 1], width, rows, color);
        mesh.vertex(p[k], h, p[k + 1], 0, rows, color);
        mesh.face();
      }
      flat.polygon(p, h, 0x777582);
      if (
        high &&
        u - x > 6 &&
        v - z > 6 &&
        pointIn(p, (x + u) / 2, (z + v) / 2)
      ) {
        const cx = (x + u) / 2,
          cz = (z + v) / 2;
        boxes.push([cx, h + 0.7, cz, 3.3, 1.4, 2.6, 0, 0x9d9997]);
        if (i % 3 === 0)
          boxes.push([cx, h + 2.25, cz, 1.42, 1.72, 1.42, 0.5, 0x252a35]);
      }
      // Street-level awnings over larger shop windows, in the same instance batch.
      if (
        !simple &&
        (b.facade === "mall_commercial" || b.facade === "glass_tower")
      ) {
        for (let j = 2; j < p.length; j += 2) {
          const dx = p[j] - p[j - 2],
            dz = p[j + 1] - p[j - 1],
            len = Math.hypot(dx, dz);
          if (len < 5) continue;
          if (b.facade === "mall_commercial" && h > 4) {
            const parts = Math.min(10, Math.max(1, Math.round(len / 8)));
            for (let n = 0; n < parts; n++) {
              const edge = (t: number) => ({
                x: p[j - 2] + dx * t,
                z: p[j - 1] + dz * t,
              });
              front(
                edge(n / parts),
                edge((n + 1) / parts),
                (i + n + j) % 8,
                3.65,
              );
            }
          }
          const cx = p[j] - dx * 0.5,
            cz = p[j + 1] - dz * 0.5,
            yaw = Math.atan2(-dz, dx);
          boxes.push([cx, 3.8, cz, len, 0.41, 1.7, yaw, 0x292439]);
          lights.push([cx, 3.8, cz, len, 0.15, 1.77, yaw, glowColors[i % 3]]);
        }
      }
    }
    for (const p of data.water) water.polygon(p, 0.01, 0xffffff);
    for (const p of data.parks) {
      flat.polygon(p, 0.005, 0x407552);
      if (high) {
        const b = extent(p);
        for (let j = 0; j < 24; j++) {
          const x = b.minX + ((j * 0.617) % 1) * (b.maxX - b.minX),
            z = b.minZ + ((j * 0.817) % 1) * (b.maxZ - b.minZ);
          if (
            !pointIn(p, x, z) ||
            data.roads.some(
              (r) => nearest(r.p, { x, z }).distance < r.widthM * 0.5 + 2,
            )
          )
            continue;
          boxes.push([x, 2, z, 0.5, 4, 0.5, 0, 0x534034]);
          leaves.push([x, 4.8, z, 6, 5, 6, j, j % 5 ? 0x368754 : 0xf487ab]);
        }
      }
    }
    if (high)
      for (let i = 0; i < data.roads.length; i += 2) {
        const p = data.roads[i].p;
        let next = 15;
        for (let j = 2; j < p.length && leaves.length < 95; j += 2) {
          const dx = p[j] - p[j - 2],
            dz = p[j + 1] - p[j - 1],
            len = Math.hypot(dx, dz);
          if (!len) continue;
          for (; next < len; next += 26) {
            const off = (i % 4 ? 1 : -1) * (data.roads[i].widthM / 2 + 3.3);
            const x = p[j - 2] + (dx * next - dz * off) / len,
              z = p[j - 1] + (dz * next + dx * off) / len;
            if (
              !clearOfHub(x, z) ||
              this.hubs.some((h) => dist(h, { x, z }) < 51) ||
              data.roads.some(
                (r) => nearest(r.p, { x, z }).distance < r.widthM / 2 + 2.6,
              ) ||
              data.water.some((l) => pointIn(l, x, z)) ||
              polygons.some((p) => pointIn(p, x, z))
            )
              continue;
            boxes.push([x, 2.25, z, 0.39, 4.5, 0.39, 0, 0x533836]);
            leaves.push(
              [x, 5, z, 5.4, 4.6, 5.1, j, i % 6 ? 0x2b714b : 0xda6596],
              [
                x + 1.35,
                5.9,
                z,
                4.3,
                4,
                4.1,
                j * 0.6,
                i % 6 ? 0x62a657 : 0xf593b6,
              ],
            );
          }
          next -= len;
        }
      }
    if (!simple)
      for (const p of data.metro) {
        for (let j = 2; j < p.length; j += 2) {
          const x = p[j],
            z = p[j + 1],
            dx = x - p[j - 2],
            dz = z - p[j - 1],
            d = Math.hypot(dx, dz),
            yaw = Math.atan2(dx, dz);
          boxes.push([
            x - dx / 2,
            9,
            z - dz / 2,
            6.45,
            1.6,
            d + 0.35,
            yaw,
            0xc2bcb4,
          ]);
          lights.push([
            x - dx / 2,
            9.38,
            z - dz / 2,
            6.53,
            0.23,
            d + 0.35,
            yaw,
            z > 3800 ? 0xb753ff : 0x41e1a4,
          ]);
          if (
            !data.roads.some(
              (r) => nearest(r.p, { x, z }).distance < r.widthM * 0.5 + 1,
            )
          )
            boxes.push([x, 4.45, z, 1.25, 9, 1.25, yaw, 0xcdc1b7]);
        }
      }

    const signs: (XY & { yaw: number; name: string; color: number })[] = [];
    if (!simple)
      for (const [i, poi] of data.pois.entries()) {
        const r = roadAt(data.roads, poi);
        const a = r ? Math.atan2(poi.x - r.x, poi.z - r.z) : 0;
        const d = r ? r.road.widthM / 2 + 2 : 0;
        const x = r ? r.x + Math.sin(a) * d : poi.x,
          z = r ? r.z + Math.cos(a) * d : poi.z;
        const color =
          glowColors[poi.kind === "pub" ? 0 : poi.kind === "mall" ? 1 : 2];
        if (!clearOfHub(x, z)) {
          // Keep venue glows, but leave the hub's board and architecture readable.
          const roof = this.hubs.find((h) => dist(h.model, poi) < h.model.size);
          lights.push([
            poi.x,
            roof ? 6.6 : 3.6,
            poi.z,
            0.28,
            0.6,
            0.28,
            a,
            color,
          ]);
          continue;
        }
        boxes.push([x, 2.45, z, 0.16, 4.9, 0.16, a, 0x433e48]);
        lights.push([x, 4.3, z, 0.42, 1.35, 0.42, a, color]);
        if (
          !high ||
          signs.length >= 8 ||
          signs.some((s) => dist(s, { x, z }) < 28)
        )
          continue;
        signs.push({ x, z, yaw: a + Math.PI - 0.68, name: poi.name, color });
        for (let n = -5; n <= 5; n++)
          lights.push([
            x + n * Math.cos(a),
            4.35 + n * n * 0.036,
            z - n * Math.sin(a),
            0.22,
            0.24,
            0.22,
            0,
            n % 2 ? color : 0xffcd53,
          ]);
      }
    if (high) {
      // A party street gets its own catenary and lanterns. End posts stay
      // outside the curb and the lowest bulb sits above the chase camera.
      for (const hub of this.hubs) {
        const q = roadAt(data.roads, hub);
        if (
          !q ||
          q.distance > 60 ||
          q.road.widthM > 15 ||
          dist(hub.sign, q) > 27
        )
          continue;
        const radius = q.road.widthM * 0.5 + 1.55;
        const cx = Math.cos(q.yaw),
          sz = Math.sin(q.yaw);
        for (const adv of [-32, -15, 0, 15, 32]) {
          const x = q.x + adv * sz,
            z = q.z - adv * cx;
          if (nearest(q.road.p, { x, z }).distance > 1) continue;
          const ends = [-1, 1].map((side) => ({
            x: x + radius * cx * side,
            z: z + radius * sz * side,
          }));
          if (
            ends.some((end) =>
              data.roads.some(
                (r) => nearest(r.p, end).distance < r.widthM * 0.5 + 0.5,
              ),
            )
          )
            continue;
          for (const p of ends) {
            boxes.push([p.x, 4.75, p.z, 0.12, 9.5, 0.12, 0, 0x242136]);
            boxes.push([p.x, 0.4, p.z, 0.48, 0.8, 0.48, -q.yaw, 0x262838]);
            lights.push([p.x, 4.4, p.z, 0.39, 0.78, 0.39, 0, 0xff9538]);
          }
          const span = radius / 10;
          for (let i = -10; i <= 10; i++) {
            const u = i * span,
              y = 8 + (i / 10) ** 2 * 1.4;
            boxes.push([
              x + cx * u,
              y,
              z + sz * u,
              span + 0.04,
              0.074,
              0.083,
              -q.yaw,
              0x201f2e,
            ]);
            lights.push([
              x + cx * u,
              y - 0.21,
              z + sz * u,
              0.21,
              0.34,
              0.21,
              0,
              i % 3 ? 0xffab39 : 0xff4280,
            ]);
          }
        }
      }
    }
    if (signs.length) {
      const atlas = texture(512, 1024, (c) => {
        signs.forEach(({ name, color }, i) => {
          c.fillStyle = "#19152e";
          c.fillRect(0, 128 * i, 512, 128);
          c.strokeStyle = c.fillStyle =
            "#" + color.toString(16).padStart(6, "0");
          c.lineWidth = 6;
          c.strokeRect(8, i * 128 + 8, 496, 112);
          c.textAlign = "center";
          c.font = 'italic 800 62px Arial, "Noto Sans Kannada", sans-serif';
          c.fillText(name, 256, i * 128 + 85, 465);
        });
      });
      const planes = signs.map(({ x, z, yaw }, i) => {
        const p = new T.PlaneGeometry(7.5, 1.85),
          uv = p.attributes.uv;
        for (let j = 0; j < 4; j++) uv.setY(j, (7 - i + uv.getY(j)) / 8);
        return p.rotateY(yaw).translate(x, 5.88, z);
      });
      const mat = new T.MeshBasicMaterial({ map: atlas, side: T.DoubleSide });
      readableOnBothSides(mat);
      this.boards.add(mat);
      root.add(new T.Mesh(mergeGeometries(planes), mat));
      planes.forEach((p) => p.dispose());
    }
    streetscape({
      data,
      hubs: this.hubs,
      quality: g,
      tileSize: this.tileSize,
      polygons,
      boxes,
      lights,
      wheels,
      leaves,
      shadows,
      front,
    });
    if (shadows.length)
      instances(
        root,
        new T.PlaneGeometry().rotateX(-Math.PI / 2),
        this.contact,
        shadows,
      );
    shops.add(root, this.storefront);
    if (wheels.length)
      instances(
        root,
        new T.CylinderGeometry(0.5, 0.5, 1, 12).rotateZ(Math.PI / 2),
        this.solid,
        wheels,
      );
    shoulder.add(root, this.flat);
    road.add(root, this.road);
    flat.add(root, this.flat);
    water.add(root, this.water);
    facades.add(root, this.facade);
    instances(root, new T.BoxGeometry(), this.solid, boxes);
    instances(root, new T.BoxGeometry(), this.glow, lights);
    if (high && lights.length) {
      const halos: Items = [];
      for (const [x, y, z, w, h, d, a, col] of lights)
        if (w < 1) {
          const size = w < 0.32 ? 1.35 : 3.35;
          halos.push(
            [x, y, z, size, size, 1, a, col],
            [x, y, z, size, size, 1, a + Math.PI * 0.5, col],
          );
        }
      instances(root, new T.PlaneGeometry(), this.halos, halos);
    }
    if (leaves.length)
      instances(root, new T.DodecahedronGeometry(0.5), this.solid, leaves);
    this.world.add(root);
    return { root, polygons };
  }
  applyMood(
    s: MoodState,
    pos: T.Vector3,
    yaw: number,
    beams: number,
    g: Graphics,
  ) {
    this.lighting.update(s, pos, yaw, beams, g);
    this.facade.emissiveIntensity = s.glass * 1.16;
    this.storefront.color.setScalar(0.89 + s.lamps * 0.4);
    this.glow.color.setScalar(0.32 + s.lamps * 2.1);
    this.halos.opacity = 0.66 * s.lamps;
    for (const m of this.boards) m.color.setScalar(0.82 + s.neon * 0.86);
    this.water.emissiveIntensity = 0.1 + s.lamps * 0.83;
  }
  unload(root: T.Group) {
    for (const child of root.children) {
      if (!(child instanceof T.Mesh)) continue;
      if (child instanceof T.InstancedMesh) child.dispose();
      child.geometry.dispose();
      if (this.boards.delete(child.material)) {
        child.material.map.dispose();
        child.material.dispose();
      }
    }
    root.removeFromParent();
    root.clear();
  }
  dispose() {
    this.contact.map?.dispose();
    this.contact.dispose();
    this.storefront.map?.dispose();
    this.storefront.dispose();
    this.facade.map?.dispose();
    this.facade.emissiveMap?.dispose();
    this.road.map?.dispose();
    this.halos.map?.dispose();
    this.halos.dispose();
    for (const m of [
      this.road,
      this.flat,
      this.water,
      this.facade,
      this.solid,
      this.glow,
    ])
      m.dispose();
  }
}
