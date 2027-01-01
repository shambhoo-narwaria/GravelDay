import {bakeElevations,clippedHeights} from "./elevation";
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { bakeNetwork } from "./network";
import { resolve } from "node:path";
import {
  arg,
  bbox,
  features,
  region,
  type Feature,
  type Tags,
  type Vertex,
} from "./source";
import {
  round,
  project,
  originLat,
  originLon,
  centroid,
  eachCell,
  bboxOf,
  simplify,
  clipLine,
  clipRing,
  overlaps,
} from "./geometry";
import {
  heroLandmarks,
  type Hub,
} from "../../apps/web/src/engine/freeRoam/heroLandmarks";
import {
  extent,
  tileKey,
  widths,
  dist,
  inside,
  nearest,
  roadAt,
  type XY,
  type Manifest,
  type Line,
  type CityTile,
  type Building,
  type Label,
  type Road,
} from "../../apps/web/src/engine/freeRoam/mapData";

const size = Number(arg("tile-size") ?? 500);
if (!Number.isFinite(size) || size < 100 || size > 3000)
  throw Error("Expected a tile size of 100–3000 metres");
const [s, w, n, e] = bbox,
  sw = project(s, w),
  ne = project(n, e);
const boundsM = { minX: sw.x, minZ: ne.z, maxX: ne.x, maxZ: sw.z };
const output = resolve(arg("output") ?? "apps/web/public/maps/bengaluru");
const bridges=new Set<Road>();
const roads: Road[] = [],
  water: Line[] = [],
  parks: Line[] = [],
  metro: Line[] = [],
  labels: Label[] = [],
  buildings: Building[] = [],
  pois: CityTile["pois"] = [];
const anchors = heroLandmarks
  .map(([id, name, lat, lon, exclusionRadiusM, pattern]) => ({
    id,
    name,
    exclusionRadiusM,
    original: project(lat, lon),
    match: new RegExp("^(?:" + pattern + ")", "i"),
    best: Infinity,
    point: project(lat, lon),
    snapped: "",
  }))
  .filter((a) => inside(a.original, boundsM));
const seen = new Set<string>();
function rings(f: Feature): Vertex[][] {
  if (f.geometry) return [f.geometry];
  if (!f.members) return [];
  const parts = f.members
    .filter((m) => m.role !== "inner" && m.geometry?.length)
    .map((m) => m.geometry!);
  const out: Vertex[][] = [];
  const eq = (a: Vertex, b: Vertex) => a.lat === b.lat && a.lon === b.lon;
  while (parts.length) {
    const ring = parts.pop()!.slice();
    while (!eq(ring[0], ring.at(-1)!)) {
      const j = parts.findIndex(
        (p) => eq(ring.at(-1)!, p[0]) || eq(ring.at(-1)!, p.at(-1)!),
      );
      if (j < 0) break;
      const p = parts.splice(j, 1)[0];
      if (eq(ring.at(-1)!, p.at(-1)!)) p.reverse();
      ring.push(...p.slice(1));
    }
    if (eq(ring[0], ring.at(-1)!)) out.push(ring);
  }
  return out;
}
function building(t: Tags, p: Line, id: number): Building {
  const kind = t.building,
    retail = kind === "retail" || !!t.shop;
  const facade: Building["facade"] =
    t.historic ||
    /^(church|temple|palace|cathedral|mosque|government)$/.test(kind)
      ? "heritage"
      : retail
        ? "mall_commercial"
        : /^(commercial|office|hotel)$/.test(kind) || t.office
          ? "glass_tower"
          : kind === "apartments"
            ? "apartment"
            : "residential";
  const base = {
    glass_tower: 14,
    mall_commercial: 10,
    apartment: 12,
    heritage: 10,
    residential: 7,
  }[facade];
  const r = (Math.imul(id, 2654435761) >>> 0) / 4294967296;
  const h =
    parseFloat(t.height) ||
    parseFloat(t["building:levels"]) * 3.2 ||
    base + r * (base === 7 ? 5 : base);
  return {
    p,
    height: round(Math.max(2, Math.min(350, h))),
    facade,
    name: t.name,
  };
}
function collect(f: Feature, p: Line) {
  const t = f.tags!,
    name = t["name:en"] || t.name || "";
  const highway = t.highway as Road["highway"];
  const isRoad =
    Object.hasOwn(widths, highway) &&
    t.access !== "private" &&
    t.service !== "parking_aisle";
  const center = p.length > 4 ? centroid(p) : { x: p[0], z: p[1], area: 0 };
  if (name) {
    const normalized = name
      .replace(/&/g, " ")
      .replace(/[.]/g, "")
      .replace(/\s+/g, " ");
    for (const a of anchors) {
      if (!a.match.test(normalized)) continue;
      if (a.id === "mg-road-metro" && t.railway !== "station") continue;
      if (a.id === "yelahanka-new-town" && !t.place) continue;
      if (a.id === "church-street" && !isRoad) continue;
      // Area names refer to a neighbourhood by the shore, never the middle of a lake.
      if (t.natural === "water" || t.water) continue;
      const q = isRoad ? nearest(p, a.original) : center;
      if (!inside(q, boundsM, 5)) continue;
      const d = dist(q, a.original);
      if (d < 800 && d < a.best) {
        a.best = d;
        a.point = { x: round(q.x), z: round(q.z) };
        a.snapped = name;
      }
    }
    if (inside(center, boundsM)) {
      const label = { x: center.x, z: center.z, name };
      if (t.place) labels.push(label);
      if (
        t.shop === "mall" ||
        /^(pub|bar|nightclub|cafe|restaurant|biergarten)$/.test(t.amenity)
      )
        pois.push({
          ...label,
          kind:
            t.shop === "mall"
              ? "mall"
              : /^(cafe|restaurant)$/.test(t.amenity)
                ? "cafe"
                : "pub",
        });
    }
  }
  if (p.length < 4) return;
  if (isRoad) {
    for (const path of clipLine(p, boundsM)){
      roads.push({
        p: path,
        highway,
        name,
        oneway:
          t.oneway === "-1"
            ? -1
            : /^(yes|1|true)$/.test(t.oneway) || t.junction === "roundabout"
              ? 1
              : 0,
        widthM: widths[highway],
      });
      if(t.bridge && t.bridge!=="no" && Number(t.layer??1)>0 && !t.tunnel && /^(motorway|trunk|primary|secondary|tertiary)/.test(highway))bridges.add(roads.at(-1)!);
    }
    return;
  }
  if (
    /^(subway|rail|light_rail)$/.test(t.railway) &&
    (t.bridge === "yes" || t.layer === "1")
  )
    metro.push(...clipLine(p, boundsM));
  if (p.length < 6 || !center.area) return;
  if (t.building && t.building !== "no") {
    if (center.area >= 25 && inside(center, boundsM)) {
      const ring = simplify(p, 1);
      if (ring.length >= 6 && centroid(ring).area >= 25)
        buildings.push(building(t, ring, f.id));
    }
  } else if (t.natural === "water" || t.water === "pond" || t.water === "lake")
    water.push(clipRing(simplify(p, 0.85), boundsM));
  else if (
    t.leisure === "park" ||
    /^(forest|grass|recreation_ground)$/.test(t.landuse)
  )
    parks.push(clipRing(simplify(p, 1), boundsM));
}
for await (const f of features()) {
  const id = f.type + f.id;
  if (seen.has(id) || !f.tags) continue;
  seen.add(id);
  if (f.lat != null && f.lon != null) {
    const { x, z } = project(f.lat, f.lon);
    collect(f, [x, z]);
  } else
    for (const ring of rings(f)) {
      const p: Line[] = [];
      for (const node of ring) {
        if (!node) continue;
        const { x, z } = project(node.lat, node.lon);
        if (x !== p.at(-1)?.[0] || z !== p.at(-1)?.[1]) p.push([x, z]);
      }
      if (p.length >= 2) collect(f, p.flat());
    }
}
if (!roads.length)
  throw Error("No drivable roads in source for this bounding box");
const segments = new Map<string, Road[]>();
for (const road of roads)
  for (let i = 2; i < road.p.length; i += 2) {
    const seg = { ...road, p: road.p.slice(i - 2, i + 2) };
    eachCell(
      extent(seg.p),
      64,
      (k) => {
        if (!segments.has(k)) segments.set(k, []);
        segments.get(k)!.push(seg);
      },
      seg.widthM / 2 + 2,
    );
  }
function nearby(q: XY, r: number) {
  const nearby = new Set<Road>();
  eachCell(bboxOf(q, r), 64, (k) =>
    segments.get(k)?.forEach((road) => nearby.add(road)),
  );
  return [...nearby];
}
function clear(p: Line) {
  let valid = true;
  eachCell(extent(p), 64, (k) => {
    if (
      valid &&
      segments.get(k)?.some((seg) => overlaps(p, seg.p, seg.widthM * 0.5 + 1.5))
    )
      valid = false;
  });
  return valid;
}
// Find a road-facing lot inside each exclusion area, separate from the real
// pin. Even hubs that are OSM street centrelines leave the asphalt clear.
const heroes: Hub[] = [];
for (const a of anchors) {
  const q = a.point;
  const local = nearby(q, a.exclusionRadiusM + 120);
  const road = roadAt(local, q) ?? roadAt(roads, q)!;
  const yaw = road.yaw;
  const side =
    (q.x - road.x) * Math.cos(yaw) + (q.z - road.z) * Math.sin(yaw) < 0
      ? -1
      : 1;
  const sx = side * Math.cos(yaw),
    sz = side * Math.sin(yaw);
  const offset = road.road.widthM / 2 + 5.6;
  let sign = {
    x: round(road.x + sx * offset),
    z: round(road.z + sz * offset),
    yaw: -yaw - side * 0.64,
  };
  for (const ahead of [0, 6, -6, 12, -12, 18, -18]) {
    const target = {
      ...sign,
      x: round(sign.x + ahead * Math.sin(yaw)),
      z: round(sign.z - ahead * Math.cos(yaw)),
    };
    if (
      local.every((r) => nearest(r.p, target).distance >= r.widthM * 0.5 + 2.8)
    ) {
      sign = target;
      break;
    }
  }
  let model = { x: q.x, z: q.z, yaw: -yaw - (side * Math.PI) / 2, size: 3 };
  let best = 0;
  for (let i = 0; i <= 260; i++) {
    const r = Math.sqrt(i / 260) * a.exclusionRadiusM * 0.88;
    const x = round(q.x + r * Math.sin(i * 2.4)),
      z = round(q.z + r * Math.cos(i * 2.4)),
      p = { x, z };
    if (!inside(p, boundsM, 5)) continue;
    let size = Math.min(42, a.exclusionRadiusM - r, dist(p, sign) - 3);
    for (const other of heroes)
      size = Math.min(size, dist(p, other.model) - other.model.size - 1);
    for (const seg of local) {
      const d = nearest(seg.p, p).distance - seg.widthM / 2 - 1.7;
      size = Math.min(size, d);
      if (size < best) break;
    }
    const score = size - 0.13 * r;
    if (score > best) {
      model = {
        x,
        z,
        yaw: Math.atan2(road.x - x, road.z - z),
        size: Math.floor(size * 10) / 10,
      };
      best = score;
    }
  }
  console.log(
    a.id,
    a.snapped
      ? "matched " + a.snapped + " (" + Math.round(a.best) + " m)"
      : "supplied anchor",
    "clear radius",
    model.size,
  );
  heroes.push({
    id: a.id,
    name: a.name,
    exclusionRadiusM: a.exclusionRadiusM,
    ...q,
    sign,
    model,
  });
}
bakeElevations(roads,bridges);
const tiles = new Map<string, CityTile>();
function tile(key: string) {
  if (!tiles.has(key))
    tiles.set(key, {
      roads: [],
      buildings: [],
      water: [],
      parks: [],
      metro: [],
      pois: [],
    });
  return tiles.get(key)!;
}
function partition(
  p: Line,
  area: boolean,
  add: (t: CityTile, p: Line) => void,
) {
  if (p.length < (area ? 6 : 4)) return;
  eachCell(extent(p), size, (k) => {
    const [tx, tz] = k.split("_").map(Number);
    const limits = {
      minX: tx * size,
      minZ: tz * size,
      maxX: (tx + 1) * size,
      maxZ: (tz + 1) * size,
    };
    if (area) {
      const ring = clipRing(p, limits);
      if (ring.length >= 6 && centroid(ring).area > 2) add(tile(k), ring);
    } else for (const l of clipLine(p, limits)) add(tile(k), l);
  });
}
for (const r of roads)
  partition(r.p, false, (t, p) => t.roads.push({ ...r, p,heights:clippedHeights(r,p) }));
for (const line of metro) partition(line, false, (t, p) => t.metro.push(p));
for (const ring of water) partition(ring, true, (t, p) => t.water.push(p));
for (const ring of parks) partition(ring, true, (t, p) => t.parks.push(p));
for (const poi of pois) tile(tileKey(poi, size)).pois.push(poi);
let kept = 0;
for (const b of buildings) {
  const q = centroid(b.p);
  if (heroes.some((h) => dist(h, q) < h.exclusionRadiusM) || !clear(b.p))
    continue;
  tile(tileKey(q, size)).buildings.push(b);
  kept++;
}

const compactLabels: Label[] = [];
for (const label of labels)
  if (compactLabels.every((l) => dist(label, l) > 650))
    compactLabels.push(label);
const lakes = water
  .filter((p) => centroid(p).area > 14000)
  .map((p) => simplify(p, 13).map(Math.round))
  .filter((p) => p.length >= 6);
const main = roads.filter((r) =>
  /^(motorway|primary|secondary|trunk)$/.test(r.highway),
);
const overview = { heroes, labels: compactLabels, lakes, roads: [] as Line[] };
for (const tol of [4, 8, 16, 32, 64, 100, 180, 320, 500, 1000, 2000]) {
  overview.roads = main
    .map((r) => simplify(r.p, tol).map(Math.round))
    .filter(
      (p) => p.length > 4 || Math.hypot(p[2] - p[0], p[3] - p[1]) >= tol * 0.55,
    );
  if (Buffer.byteLength(JSON.stringify(overview)) < 249000) break;
}
const manifest: Manifest = {
  originLat,
  originLon,
  tileSize: size,
  boundsM,
  heroes,
  region: arg("bbox") ? "custom" : region,
  availableTiles: [...tiles.keys()].sort(),
};
mkdirSync(output + "/tiles", { recursive: true });
function write(name: string, value: unknown) {
  const json = JSON.stringify(value),
    file = output + "/" + name + ".json";
  if (!existsSync(file) || readFileSync(file, "utf8") !== json)
    writeFileSync(file, json);
}
for (const [key, data] of tiles) write("tiles/t_" + key, data);
const network = bakeNetwork(
  roads,
  parks
    .filter((p) => p.length >= 6 && centroid(p).area > 2300)
    .map((p) => simplify(p, 5).map(Math.round))
    .filter((p) => p.length >= 6),
);
write("routes", network);
console.log(
  "Street vertices",
  network.coords.length / 2,
  "disconnected",
  network.islands.length,
);
write("overview", overview);
write("manifest", manifest);
console.log({
  tiles: tiles.size,
  roads: roads.length,
  buildings: kept,
  water: water.filter((r) => r.length >= 6).length,
  parks: parks.filter((r) => r.length >= 6).length,
  metro: metro.length,
  pois: pois.length,
  overviewBytes: Buffer.byteLength(JSON.stringify(overview)),
});
