import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
} from "node:fs";
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";
export const cache = fileURLToPath(new URL("./.cache/", import.meta.url));
export type Tags = Record<string, string>;
export type Vertex = { lat: number; lon: number };
export type Feature = {
  type: string;
  id: number;
  tags?: Tags;
  lat?: number;
  lon?: number;
  geometry?: Vertex[];
  members?: { role: string; geometry?: Vertex[] }[];
};
export const regions = {
  north: [12.965, 77.545, 13.115, 77.655],
  quick: [13.03, 77.575, 13.085, 77.61],
};
export const arg = (flag: string) => {
  const i = process.argv.indexOf("--" + flag);
  return i < 0 ? undefined : process.argv[i + 1];
};
export const region = arg("region") ?? "north";
export const bbox =
  arg("bbox")?.split(",").map(Number) ??
  regions[region as keyof typeof regions];
if (
  !bbox ||
  bbox.length !== 4 ||
  !bbox.every(Number.isFinite) ||
  bbox[2] <= bbox[0] ||
  bbox[3] <= bbox[1]
)
  throw Error("Expected --region north|quick or --bbox south,west,north,east");
const filters = [
  'way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|service|motorway_link|trunk_link|primary_link)$"]["access"!="private"]',
  'wr["building"]["building"!="no"]',
  'wr["natural"="water"]',
  'wr["water"~"^(lake|pond)$"]',
  'wr["leisure"="park"]',
  'wr["landuse"~"^(grass|forest|recreation_ground)$"]',
  'way["railway"~"^(subway|light_rail|rail)$"]["bridge"="yes"]',
  'way["railway"~"^(subway|light_rail|rail)$"]["layer"="1"]',
  'nw["amenity"~"^(pub|bar|nightclub|cafe|restaurant|biergarten)$"]["name"]',
  'nw["shop"="mall"]["name"]',
  'node["place"~"^(suburb|neighbourhood|quarter|town)$"]["name"]',
  'node["railway"="station"]["name"]',
];
function pieces(area = bbox) {
  const [s, w, n, e] = area,
    boxes: string[] = [];
  for (let i = 0; s + i * 0.025 < n - 1e-9; i++)
    for (let j = 0; w + j * 0.025 < e - 1e-9; j++) {
      boxes.push(
        [
          s + i * 0.025,
          w + j * 0.025,
          Math.min(s + (i + 1) * 0.025, n),
          Math.min(w + (j + 1) * 0.025, e),
        ]
          .map((x) => x.toFixed(6))
          .join(","),
      );
    }
  return boxes;
}
export async function download(queries?: { key: string; query: string }[]) {
  mkdirSync(cache, { recursive: true });
  const boxes =
      queries ??
      pieces().map((box) => ({
        key: "v1-" + box,
        query:
          "[out:json][timeout:120][bbox:" +
          box +
          "];(" +
          filters.join(";") +
          ";);out tags geom;",
      })),
    files: string[] = [];
  const api =
    process.env.OVERPASS_URL || "https://overpass-api.de/api/interpreter";
  let requested = false;
  for (const { key: box, query } of boxes) {
    const file = cache + box + ".json";
    files.push(file);
    if (existsSync(file)) continue;
    for (let attempt = 0; attempt < 5; attempt++) {
      if (requested)
        await sleep(
          attempt ? Math.min(90000, 10000 * 2 ** (attempt - 1)) : 1800,
        );
      requested = true;
      try {
        const r = await fetch(api + "?data=" + encodeURIComponent(query), {
          headers: {
            "User-Agent": "GraveldayMapBake/1.0 (offline Bengaluru game map)",
          },
          signal: AbortSignal.timeout(145000),
        });
        if (!r.ok) throw Error("Overpass HTTP " + r.status);
        const data = (await r.json()) as {
          elements: Feature[];
          remark?: string;
        };
        if (data.remark || !Array.isArray(data.elements))
          throw Error(data.remark || "Invalid response");
        writeFileSync(file + ".tmp", JSON.stringify(data.elements));
        renameSync(file + ".tmp", file);
        console.log(
          files.length + "/" + boxes.length,
          box,
          data.elements.length,
        );
        break;
      } catch (e) {
        console.warn(box, String(e), (e as Error).cause ?? "");
        if (attempt === 4) throw e;
      }
    }
  }
  return files;
}
export async function* features() {
  if (arg("geojsonseq")) {
    const { createInterface } = await import("node:readline");
    const { createReadStream } = await import("node:fs");
    let id = 0;
    const vertices = (ring: number[][]) =>
      ring.map(([lon, lat]) => ({ lat, lon }));
    for await (const raw of createInterface({
      input: createReadStream(arg("geojsonseq")!),
    })) {
      if (!raw.trim()) continue;
      const { geometry: g, properties: tags } = JSON.parse(
        raw.replace(/^\x1e/, ""),
      );
      if (!g) continue;
      if (g.type === "Point")
        yield {
          type: "node",
          id: ++id,
          tags,
          lon: g.coordinates[0],
          lat: g.coordinates[1],
        };
      if (g.type === "LineString")
        yield {
          type: "way",
          id: ++id,
          tags,
          geometry: vertices(g.coordinates),
        };
      if (g.type === "MultiPolygon" || g.type === "Polygon")
        for (const polygon of g.type === "Polygon"
          ? [g.coordinates]
          : g.coordinates)
          yield { type: "way", id: ++id, tags, geometry: vertices(polygon[0]) };
    }
    return;
  }
  const north = regions.north;
  // A cached larger region can also supply an offline crop, including relations.
  const covers =
    bbox[0] >= north[0] &&
    bbox[1] >= north[1] &&
    bbox[2] <= north[2] &&
    bbox[3] <= north[3];
  const all = pieces(north).map((box) => cache + "v1-" + box + ".json");
  const files =
    covers && all.every((p) => existsSync(p)) ? all : await download();
  const relations = new Set<number>();
  for (const file of files) {
    const list = JSON.parse(readFileSync(file, "utf8")) as Feature[];
    for (const f of list) {
      if (f.type === "relation" && !f.members) relations.add(f.id);
      else yield f;
    }
  }
  // 'out tags geom' omits member geometries for relations on some servers.
  const ids = [...relations].sort((a, b) => a - b),
    queries = [];
  const { createHash } = await import("node:crypto");
  for (let i = 0; i < ids.length; i += 80) {
    const query =
      "[out:json][timeout:120];rel(id:" +
      ids.slice(i, i + 80).join(",") +
      ");out body geom;";
    queries.push({
      key:
        "relations-" +
        createHash("sha256").update(query).digest("hex").slice(0, 20),
      query,
    });
  }
  for (const file of await download(queries))
    yield* JSON.parse(readFileSync(file, "utf8")) as Feature[];
}
