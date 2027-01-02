import { pubFronts, venueAtlas } from "./PubFronts";
import { disposeHomeFromTile } from "./SharedHome";
import { nightlife } from "./nightlife";
import {
  churchApproaches,
  readerGeometry,
  dressChurch,
  isChurch,
  granite,
  windows,
} from "./ChurchStreet";
import { ParkedCars } from "../car/ParkedCars";
import { sceneTime } from "../SceneTime";
import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { texture, type Graphics } from "../Renderer";
import type { Hub } from "./heroLandmarks";
import { storefronts, streetscape, type Front, type Items } from "./StreetLife";
import { Facade as BuildingWalls } from "../Facade";
import {
  branches,
  crownGeometry,
  crownMaterial,
  trunkGeometry,
} from "../Foliage";
import { RoadDetail } from "../RoadDetail";
import { StreetFurniture } from "./StreetFurniture";
import { RoadLighting } from "../RoadLighting";
import type { MoodState } from "../moodPresets";
import {
  deckHeight,
  extent,
  pointIn,
  nearest,
  roadAt,
  dist,
  type XY,
  type CityTile,
  type Line,
  type Facade,
  type Road,
} from "./mapData";

export function shouldKeepFlyoverParapetPoint(
  road: Road,
  otherElevated: readonly Road[],
  x: number,
  y: number,
  z: number,
): boolean {
  for (const other of otherElevated) {
    if (other === road) continue;
    const q = nearest(other.p, { x, z });
    // Suppress concrete/yellow parapet walls wherever this edge sits inside or
    // tightly merges with another elevated flyover deck at matching elevation.
    if (q.distance < other.widthM * 0.5 + 0.65) {
      const otherY = deckHeight(other, q);
      if (Math.abs(otherY - y) < 1.65) return false;
    }
  }
  return true;
}

const paint: Record<Facade, number> = {
  glass_tower: 0x538fa6,
  mall_commercial: 0xd08b6b,
  apartment: 0xd5b498,
  heritage: 0xa9694e,
  residential: 0xe5cab8,
};
const colors = [0xefe0c4, 0xc5d7cf, 0xc0a5be, 0xa2bcc6, 0xe8c795];
const glowColors = [0xf49684, 0x94d8ee, 0xffc57c];
const scratch = new T.Color();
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
  if (material === branches || material.alphaTest > 0) {
    m.castShadow = true;
    m.receiveShadow = true;
  }
  root.add(m);
}
function cleanRing(p: Line) {
  return p[0] === p.at(-2) && p[1] === p.at(-1) ? p.slice(0, -2) : p;
}
export function readableOnBothSides(
  material: T.MeshBasicMaterial,
  columns = 1,
) {
  // Mirror inside the selected atlas cell, never across adjacent shops.
  material.customProgramCacheKey = () => "two-sided-sign-" + columns;
  const count = columns.toFixed(1);
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>",
      `float mirroredU = (2.0 * floor(vMapUv.x * ${count}) + 1.0) / ${count} - vMapUv.x;
       diffuseColor *= texture2D(map, vec2(gl_FrontFacing ? vMapUv.x : mirroredU, vMapUv.y));`,
    );
  };
}
export class CityTileBuilder {
  private pubs?: T.MeshBasicMaterial;
  private party = new T.MeshBasicMaterial();
  private queue = new T.MeshLambertMaterial({ vertexColors: true });
  private readers = new T.MeshLambertMaterial({ vertexColors: true });
  private paving?: T.MeshStandardMaterial;
  private bookshops?: T.MeshBasicMaterial;
  private road = new T.MeshStandardMaterial({
    envMapIntensity: 0.95,
    side: T.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  readonly detail = new RoadDetail();
  private furniture = new StreetFurniture();
  readonly lighting = new RoadLighting(this.road, 1200);
  private walls = new BuildingWalls(true);
  private facade = this.walls.material;
  private canopy = crownMaterial();
  private beacons = new T.MeshBasicMaterial();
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
    private liveCrowd = false,
  ) {
    readableOnBothSides(this.storefront, 2);
  }
  build(data: CityTile, g: Graphics) {
    const root = new T.Group(),
      stone = new Batch(),
      localShops = new Batch(),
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
    const markers: T.BufferGeometry[] = [];
    const concrete: Items = [],
      tanks: Items = [],
      beacons: Items = [],
      trunks: Items = [];
    const boxes: Items = [],
      lights: Items = [],
      leaves: Items = [],
      polygons: Line[] = [];
    const high = g === "High" || g === "Ultra",
      simple = g === "Potato";
    const clearOfHub = (x: number, z: number) =>
      this.hubs.every(
        (h) =>
          dist(h.model, { x, z }) > h.model.size + 8 &&
          dist(h.sign, { x, z }) > 11,
      );
    const surfaceRoads = churchApproaches(data.roads);
    const elevatedRoads = surfaceRoads.filter((other) => !!other.heights);
    for (const r of surfaceRoads) {
      const { p, widthM: w } = r,
        major = w >= 11,
        h = 0.02 + (w - 4.5) * 0.003;
      const church = isChurch(r);
      let meters = 0,
        lastPier = -25;
      for (let j = 0; j < p.length; j += 2) {
        const k = Math.max(0, j - 2),
          l = Math.min(p.length - 2, j + 2);
        const x = p[j],
          z = p[j + 1],
          yaw = Math.atan2(p[l] - p[k], p[k + 1] - p[l + 1]);
        const nx = Math.cos(yaw),
          nz = Math.sin(yaw);
        if (j) meters += Math.hypot(x - p[k], z - p[k + 1]);
        const lift = r.heights?.[j / 2] ?? 0;
        if (church) {
          // Six metres of stone between drains. Drop the sidewalks below
          // connecting roads so they never cover a side-street entrance.
          const start = stone.pos.length / 3;
          const offsets = [-6.4, -3.2, -3, 3, 3.2, 6.4];
          for (const [index, d] of offsets.entries()) {
            stone.vertex(
              x + nx * d,
              Math.abs(d) <= 3 ? 0.039 : 0.016,
              z + nz * d,
              0.5 + d / 12.8,
              meters / 6.4,
              0xffffff,
            );
            if (j && index) {
              const k = start + index;
              stone.indices.push(k - 7, k - 6, k - 1, k - 6, k, k - 1);
            }
          }
          continue;
        }
        for (const s of [-1, 1])
          road.vertex(
            x + nx * w * s * 0.5,
            lift + h,
            z + nz * w * s * 0.5,
            (major ? 0.25 : 0.75) + s * 0.246,
            meters / 11,
            0xffffff,
          );
        for (const s of [-1, 1]) {
          const edge = w * 0.5 + 1.6;
          shoulder.vertex(
            x + nx * edge * s,
            lift + 0.015,
            z + nz * edge * s,
            s < 0 ? 0 : w / 4,
            meters / 4,
            0x96928f,
          );
        }
        if (j) {
          const a = road.pos.length / 3 - 4;
          const isElevated = !!(
            r.heights && Math.max(lift, r.heights[j / 2 - 1]) > 0.15
          );
          if (isElevated) {
            // Reuse the edge coordinates of the paved strip to keep seams closed.
            const edge = (v: number, dy: number, color: number) =>
              flat.vertex(
                road.pos[v * 3],
                road.pos[v * 3 + 1] + dy,
                road.pos[v * 3 + 2],
                0,
                0,
                color,
              );
            const emitParapetSpan = (
              x0: number,
              y0: number,
              z0: number,
              x1: number,
              y1: number,
              z1: number,
              stripeColor: number,
            ) => {
              for (const [lo, hi, tint] of [
                [-0.72, 0.02, 0x717680],
                [0.02, 0.68, 0xb2b3ab],
                [0.68, 0.82, stripeColor],
              ]) {
                flat.vertex(x0, y0 + lo, z0, 0, 0, tint);
                flat.vertex(x1, y1 + lo, z1, 0, 0, tint);
                flat.vertex(x1, y1 + hi, z1, 0, 0, tint);
                flat.vertex(x0, y0 + hi, z0, 0, 0, tint);
                flat.face();
              }
            };
            const stripeColor = j % 4 ? 0xf7b534 : 0x242b39;
            for (const side of [0, 1]) {
              const i0 = (a + side) * 3;
              const i1 = (a + side + 2) * 3;
              const x0 = road.pos[i0],
                y0 = road.pos[i0 + 1],
                z0 = road.pos[i0 + 2];
              const x1 = road.pos[i1],
                y1 = road.pos[i1 + 1],
                z1 = road.pos[i1 + 2];
              const segLen = Math.hypot(x1 - x0, z1 - z0);
              const mx = (x0 + x1) * 0.5,
                mz = (z0 + z1) * 0.5;
              const nearOthers = elevatedRoads.filter(
                (other) =>
                  other !== r &&
                  nearest(other.p, { x: mx, z: mz }).distance <
                    other.widthM * 0.5 + segLen * 0.5 + 2.5,
              );
              if (nearOthers.length === 0) {
                emitParapetSpan(x0, y0, z0, x1, y1, z1, stripeColor);
              } else {
                const steps = Math.max(1, Math.min(12, Math.ceil(segLen / 1.8)));
                for (let step = 0; step < steps; step++) {
                  const t0 = step / steps;
                  const t1 = (step + 1) / steps;
                  const tm = (t0 + t1) * 0.5;
                  const smx = x0 + (x1 - x0) * tm;
                  const smy = y0 + (y1 - y0) * tm;
                  const smz = z0 + (z1 - z0) * tm;
                  if (
                    !shouldKeepFlyoverParapetPoint(
                      r,
                      nearOthers,
                      smx,
                      smy,
                      smz,
                    )
                  ) {
                    continue;
                  }
                  emitParapetSpan(
                    x0 + (x1 - x0) * t0,
                    y0 + (y1 - y0) * t0,
                    z0 + (z1 - z0) * t0,
                    x0 + (x1 - x0) * t1,
                    y0 + (y1 - y0) * t1,
                    z0 + (z1 - z0) * t1,
                    stripeColor,
                  );
                }
              }
            }
            for (const v of [a, a + 1, a + 3, a + 2]) edge(v, -0.72, 0x454651);
            flat.face();
            if (
              lift > 4 &&
              meters - lastPier > 32 &&
              !data.roads.some(
                (other) =>
                  other !== r &&
                  nearest(other.p, { x, z }).distance < other.widthM / 2 + 2,
              )
            ) {
              concrete.push(
                [x, (lift - 0.7) / 2, z, 1.35, lift - 0.7, 1.6, -yaw, 0x989791],
                [x, lift - 1, z, w * 0.8, 0.65, 1.7, -yaw, 0xa8a59f],
              );
              lastPier = meters;
            }
          }
          // Never extrude ground-level cobblestone sidewalks onto elevated flyovers!
          if (!isElevated) {
            shoulder.indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
          }
          road.indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
      }
    }
    // Align crosswalks to connected side streets. Reuse the flat mesh and
    // keep stop bars on the left-hand approach, below the route decal.
    const paintZones: number[] = [];
    const marked: XY[] = [];
    if (!simple)
      for (const road of data.roads) {
        if (road.heights) continue;
        const { p, widthM: w } = road;
        if (w < 6 || w > 13 || road.highway === "motorway") continue;
        for (let i = 0; i < p.length; i += 2) {
          const x = p[i],
            z = p[i + 1];
          if (
            marked.some((q) => Math.abs(x - q.x) < 24 && Math.abs(z - q.z) < 24)
          )
            continue;
          const next = i + 2 < p.length ? i + 2 : i - 2;
          const dx = p[next] - x,
            dz = p[next + 1] - z,
            len = Math.hypot(dx, dz);
          if (len < 19) continue;
          const tx = dx / len,
            tz = dz / len;
          const cross = data.roads.find((other) => {
            if (
              other === road ||
              other.widthM < 6 ||
              (other.name && other.name === road.name)
            )
              return false;
            const join = nearest(other.p, { x, z });
            return (
              join.distance < 0.55 &&
              Math.abs(tx * Math.sin(join.yaw) - tz * Math.cos(join.yaw)) < 0.67
            );
          });
          if (!cross) continue;
          marked.push({ x, z });
          const y = 0.034 + (w - 4.5) * 0.003;
          const from = cross.widthM * 0.5 + 1.7;
          function paint(a: number, b: number, l: number, r: number) {
            paintZones.push(x, z, tx, tz, a, b, l, r);
            for (const [u, v] of [
              [a, l],
              [b, l],
              [b, r],
              [a, r],
            ])
              flat.vertex(
                x + tx * u - tz * v,
                y,
                z + tz * u + tx * v,
                0,
                0,
                0xddd9cb,
              );
            flat.face();
          }
          for (let d = -w * 0.5 + 0.45; d < w * 0.5 - 0.65; d += 0.93)
            paint(from, from + 2.8, d, d + 0.47);
          if (!road.oneway || road.oneway === (next > i ? -1 : 1))
            paint(
              from + 4,
              from + 4.32,
              road.oneway ? -w * 0.5 + 0.28 : 0.12,
              w * 0.5 - 0.28,
            );
        }
      }
    this.detail.city(
      root,
      surfaceRoads.filter((r) => !r.heights && !isChurch(r)),
      g,
      leaves,
    );
    if (!simple) this.furniture.build(root, data, this.hubs, g, boxes, lights);
    for (const [i, b] of data.buildings.entries()) {
      // The walkable home replaces just this ISRO Road residential footprint.
      if(b.p[0]===-3495.6 && b.p[1]===684.5)continue;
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
      const style = b.facade;
      const h = b.height,
        color =
          b.facade === "residential"
            ? colors[i % colors.length]
            : paint[b.facade];
      const mesh = facades;
      const base = scratch.setHex(color).multiplyScalar(0.43).getHex();
      const edgeColor = scratch.setHex(color).multiplyScalar(0.76).getHex();
      const v0 = (i % 8) / 8;
      // Extrude each footprint with metre-scaled facade UVs, then share a roof batch.
      for (let j = 0, k = p.length - 2; j < p.length; k = j, j += 2) {
        const bay =
          style === "glass_tower"
            ? 1.87
            : style === "apartment"
              ? 3.21
              : style === "heritage"
                ? 2.86
                : 2.54;
        const width =
          Math.max(
            1,
            Math.round(Math.hypot(p[k] - p[j], p[k + 1] - p[j + 1]) / bay),
          ) / 8;
        const rows = Math.max(1, Math.round(h / 3.2)) / 8;
        const a = p[k],
          b = p[k + 1],
          c = p[j],
          d = p[j + 1];
        const course = (lo: number, hi: number, low: number, top: number) => {
          const v1 = v0 + (lo * rows) / h,
            v2 = v0 + (hi * rows) / h;
          mesh.vertex(a, lo, b, 0, v1, low);
          mesh.vertex(c, lo, d, width, v1, low);
          mesh.vertex(c, hi, d, width, v2, top);
          mesh.vertex(a, hi, b, 0, v2, top);
          mesh.face();
        };
        const sill = high ? Math.min(2.4, h) : 0;
        if (sill) course(0, sill, base, color);
        if (h > sill) course(sill, h, high ? color : base, edgeColor);
        // Pack floor bands, balconies and sun shades with existing tile
        // instances. Their projections begin above the pavement.
        if (
          stone.indices.length &&
          nightlife.some(
            ({ edge: [x1, z1, x2, z2] }) =>
              (a === x1 && b === z1 && c === x2 && d === z2) ||
              (a === x2 && b === z2 && c === x1 && d === z1),
          )
        )
          continue;
        if (!simple && width >= 0.375 && h > 4.2) {
          const cx = (a + c) / 2,
            cz = (b + d) / 2,
            w = Math.hypot(a - c, b - d),
            angle = Math.atan2(b - d, c - a);
          const pitch = h / (rows * 8),
            stone = i % 2 ? 0xdecdb1 : 0xcac8c0;
          const residential = style === "residential" || style === "apartment";
          // Recessed teak doors and sunshades on low-rise homes. Reuse the
          // facade batch and avoid any ground-level collision footprint.
          if(residential && h<=13 && w>=5 && j%8===0 && i%3===0){
            boxes.push([cx,1.14,cz,1.34,2.28,.15,angle,0x653e31],
              [cx,2.48,cz,2.1,.14,.96,angle,0xa9563e],
              [cx,2.21,cz,.75,.16,.18,angle,0xddac72]);
            if(high && w>=8){
              for(const sign of [-1,1]){
                const offset=2.03*sign;
                const wx=cx+Math.cos(angle)*offset,wz=cz-Math.sin(angle)*offset;
                boxes.push([wx,1.5,wz,1.44,1.15,.14,angle,0x29474c],
                  [wx,2.17,wz,1.72,.12,.65,angle,0xc58c68],
                  [wx,1.5,wz,.055,1.15,.18,angle,0xc89d77]);
              }
            }
          }
          const bays =
            style === "glass_tower" ? Math.min(7, Math.floor(w / 4.2)) : 1;
          if (high && bays >= 2)
            for (let l = 1; l < bays; l++) {
              boxes.push([
                a + ((c - a) * l) / bays,
                h / 2,
                d + (b - d) * (1 - l / bays),
                0.122,
                h,
                0.25,
                angle,
                0x6e777a,
              ]);
            }
          if (high && residential && i % 3 !== 0 && w >= 6 && j % 4 === 0) {
            const width = Math.min(w * 0.63, 5.7);
            for (let floor = 1; floor < Math.min(5, rows * 8); floor++) {
              const y = floor * pitch;
              if (y < 2.75) continue;
              boxes.push([cx, y, cz, width, 0.16, 1.66, angle, stone]);
              for (const s of [-1, 1]) {
                const x = cx + Math.sin(angle) * s * 0.745,
                  z = cz + Math.cos(angle) * s * 0.745;
                boxes.push(
                  [x, y + 0.52, z, width, 0.81, 0.092, angle, 0x52605e],
                  [x, y + 0.96, z, width, 0.068, 0.142, angle, 0x242a29],
                );
                if ((i + floor) % 3 === 1)
                  boxes.push(
                    [x, y + 1.077, z, 0.96, 0.23, 0.184, angle, 0x804532],
                    [x, y + 1.24, z, 0.99, 0.146, 0.21, angle, 0x40643b],
                  );
              }
            }
          } else if (high || style === "heritage") {
            const step = high && style !== "glass_tower" ? 1 : 3;
            for (let l = 1; l < Math.min(9, rows * 8); l += step)
              boxes.push([
                cx,
                pitch * l,
                cz,
                w + 0.11,
                0.144,
                style === "heritage" ? 0.67 : 0.39,
                angle,
                stone,
              ]);
          }
        }
        if (high && width > 0.35) {
          const angle = Math.atan2(b - d, c - a),
            w = Math.hypot(a - c, b - d);
          boxes.push([
            (a + c) / 2,
            h + 0.19,
            (b + d) / 2,
            w,
            0.43,
            0.21,
            angle,
            edgeColor,
          ]);
          if (i % 4 === 1 && h > 7 && j === 2) {
            boxes.push(
              [
                (a + c) / 2,
                4.6,
                (b + d) / 2,
                1.06,
                0.65,
                1.02,
                angle,
                0xbdbdb6,
              ],
              [
                (a + c) / 2,
                4.61,
                (b + d) / 2,
                0.76,
                0.36,
                1.05,
                angle,
                0x696a66,
              ],
            );
          }
        }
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
          tanks.push(
            [cx, h + 2.25, cz, 1.7, 1.72, 1.7, 0.5, 0x22282f],
            [cx, h + 3.14, cz, 1.38, 0.14, 1.38, 0, 0x35353d],
          );
        if (h > 45)
          beacons.push([cx, h + 3.38, cz, 0.39, 0.36, 0.39, 0, 0xff210d]);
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
          if (
            (b.facade === "mall_commercial" || (high && i % 3 === 0)) &&
            h > 4
          ) {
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
          trunks.push([x, 2, z, 0.56, 4, 0.56, j, 0xffffff]);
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
            trunks.push([x, 2.25, z, 0.49, 4.5, 0.49, j, 0xffebe1]);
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
          concrete.push([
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
          ) {
            if (high) this.furniture.markPier(markers, x, z, yaw);
            concrete.push(
              [x, 4.45, z, 1.25, 9, 1.25, yaw, 0xcdc1b7],
              [x, 7.96, z, 5.72, 0.82, 1.91, yaw, 0xf1e8de],
              [x, 7.34, z, 3.54, 0.44, 1.59, yaw, 0xc6c0be],
            );
          }
        }
      }

    const signs: (XY & { yaw: number; name: string; color: number })[] = [];
    if (!simple)
      for (const [i, poi] of data.pois.entries()) {
        const r = roadAt(data.roads, poi);
        if (r && isChurch(r.road)) continue;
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
        if (!/church|brigade|koramangala|indiranagar/.test(hub.id)) continue;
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
    if (stone.indices.length) {
      if (!this.paving) {
        this.paving = new T.MeshStandardMaterial({
          map: granite(),
          roughness: 0.87,
          side: T.DoubleSide,
        });
        this.paving.name = "Church Street granite";
        this.bookshops = new T.MeshBasicMaterial({
          map: windows(),
          side: T.DoubleSide,
        });
        this.bookshops.name = "Church Street shops";
        readableOnBothSides(this.bookshops, 4);
      }
      stone.add(root, this.paving);
      const readers: Items[] = [[], [], []];
      dressChurch(
        data,
        this.hubs,
        boxes,
        lights,
        trunks,
        leaves,
        shadows,
        polygons,
        (a, b, i, blade) => {
          const u = (i % 4) / 4,
            v = 1 - Math.floor(i / 4) / 4;
          localShops.vertex(
            a.x,
            blade ? 3.65 : 0,
            a.z,
            u + 0.001,
            v - (blade ? 0.066 : 0.248),
            0xffffff,
          );
          localShops.vertex(
            b.x,
            blade ? 3.65 : 0,
            b.z,
            u + 0.249,
            v - (blade ? 0.066 : 0.248),
            0xffffff,
          );
          localShops.vertex(b.x, 4.4, b.z, u + 0.249, v - 0.002, 0xffffff);
          localShops.vertex(a.x, 4.4, a.z, u + 0.001, v - 0.002, 0xffffff);
          localShops.face();
        },
        simple,
        high,
        readers,
        this.tileSize,
        this.liveCrowd,
      );
      if (this.liveCrowd) root.userData.readers = readers.flat();
      else
        readers.forEach((people, i) => {
          if (people.length)
            instances(root, readerGeometry(i), this.readers, people);
        });
      localShops.add(root, this.bookshops!);
      const night = new Batch(),
        bulbs: Items = [],
        patrons: Items[] = [[], [], []];
      pubFronts(data, boxes, lights, bulbs, patrons, (a, b, y, h, i, sign) => {
        const u = (i % 2) * 0.5,
          v = 1 - Math.floor(i / 2) * 0.25;
        const base = v - (sign ? 0.061 : 0.249);
        night.vertex(a.x, y, a.z, u + 0.001, base, 0xffffff);
        night.vertex(b.x, y, b.z, u + 0.499, base, 0xffffff);
        night.vertex(b.x, y + h, b.z, u + 0.499, v - 0.001, 0xffffff);
        night.vertex(a.x, y + h, a.z, u + 0.001, v - 0.001, 0xffffff);
        night.face();
      });
      if (night.indices.length) {
        if (!this.pubs) {
          this.pubs = new T.MeshBasicMaterial({
            map: venueAtlas(),
            side: T.DoubleSide,
          });
          this.pubs.name = "Church Street nightlife";
          readableOnBothSides(this.pubs, 2);
        }
        night.add(root, this.pubs);
        instances(root, new T.BoxGeometry(), this.party, bulbs);
        if (this.liveCrowd) root.userData.patrons = patrons.flat();
        else if (!simple)
          patrons.forEach((people, i) => {
            if (people.length)
              instances(root, readerGeometry(i), this.queue, people);
          });
      }
    }
    const parked = new ParkedCars();
    streetscape({
      parked,
      trunks,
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
    parked.build(root);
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
    shoulder.add(root, this.detail.pavement);
    this.furniture.addMarkers(root, markers);
    if (concrete.length)
      instances(root, new T.BoxGeometry(), this.furniture.concrete, concrete);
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
      instances(root, crownGeometry(0.5, high), this.canopy, leaves);
    if (trunks.length) instances(root, trunkGeometry(), branches, trunks);
    if (tanks.length)
      instances(
        root,
        new T.CylinderGeometry(0.5, 0.5, 1, 12),
        this.solid,
        tanks,
      );
    if (beacons.length)
      instances(root, new T.SphereGeometry(0.5, 6, 4), this.beacons, beacons);
    this.world.add(root);
    return { root, polygons, parked: parked.vehicles, paintZones };
  }
  applyMood(
    s: MoodState,
    pos: T.Vector3,
    yaw: number,
    beams: number,
    g: Graphics,
  ) {
    this.lighting.update(s, pos, yaw, beams, g);
    for(const m of this.homeMaterials){
      if(m instanceof T.MeshStandardMaterial)m.emissive.setRGB(.075*s.lamps,.039*s.lamps,.014*s.lamps);
      else m.color.setRGB(1,.99-.065*s.lamps,.98-.135*s.lamps);
    }
    if (this.pubs) {
      const friday = T.MathUtils.smoothstep(s.neon, 0.73, 1);
      this.queue.visible = friday > 0.5;
      this.party.color.setScalar(0.2 + friday * 2.65);
      this.pubs.color.setScalar(0.84 + s.neon * 0.28 + friday * 0.24);
    }
    if (this.paving) this.paving.roughness = 0.88 - s.wet * 0.54;
    if (this.bookshops) this.bookshops.color.setScalar(0.85 + s.lamps * 0.23);
    this.detail.apply(s, g);
    this.furniture.apply(s, g);
    this.walls.quality(g);
    this.walls.apply(s);
    this.beacons.color.setScalar(
      0.4 + s.lamps * (Math.sin(sceneTime.seconds * 3) > 0.8 ? 6 : 0.6),
    );
    this.storefront.color.setScalar(0.84 + s.lamps * 0.18);
    this.glow.color.setScalar(0.28 + s.lamps * 1.68);
    this.halos.opacity = 0.66 * s.lamps;
    for (const m of this.boards) m.color.setScalar(0.82 + s.neon * 0.86);
    this.water.emissiveIntensity = 0.1 + s.lamps * 0.83;
  }
  readonly homeMaterials=new Set<T.MeshStandardMaterial|T.MeshBasicMaterial>();
  unload(root: T.Group) {
    disposeHomeFromTile(root, this.homeMaterials);
    for (const child of root.children) {
      if (child.userData.home) continue;
      if (child instanceof T.LineSegments) child.geometry.dispose();
      if (!(child instanceof T.Mesh)) continue;
      if (child instanceof T.InstancedMesh) child.dispose();
      if (!child.userData.parked) child.geometry.dispose();
      if (this.boards.delete(child.material)) {
        child.material.map.dispose();
        child.material.dispose();
      }
    }
    root.removeFromParent();
    root.clear();
  }
  dispose() {
    this.pubs?.map?.dispose();
    this.pubs?.dispose();
    this.party.dispose();
    this.queue.dispose();
    this.readers.dispose();
    this.paving?.map?.dispose();
    this.paving?.dispose();
    this.bookshops?.map?.dispose();
    this.bookshops?.dispose();
    this.contact.map?.dispose();
    this.contact.dispose();
    this.storefront.map?.dispose();
    this.storefront.dispose();
    this.canopy.dispose();
    this.beacons.dispose();
    this.detail.dispose();
    this.furniture.dispose();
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
