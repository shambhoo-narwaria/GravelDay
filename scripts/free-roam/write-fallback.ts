import { mkdirSync, writeFileSync } from "node:fs";
import { heroLandmarks } from "../../apps/web/src/engine/freeRoam/heroLandmarks";
import { originLat, originLon, project, clipLine, eachCell } from "./geometry";
import { extent } from "../../apps/web/src/engine/freeRoam/mapData";

const tileSize = 500;
// Keep the tiny synthetic fixture isolated from the real city bake.
const output = "test-results/roam-sample";
const boundsM = { minX: -2750, maxX: 2750, minZ: -2750, maxZ: 2750 };
const heroes = heroLandmarks
  .map(([id, name, lat, lon, exclusionRadiusM]) => {
    const point = project(lat, lon);
    return {
      id,
      name,
      x: point.x,
      z: point.z,
      exclusionRadiusM,
      model: { ...point, yaw: 0, size: Math.max(18, exclusionRadiusM * 0.22) },
      sign: { x: point.x + 18, z: point.z + 12, yaw: 0 },
    };
  })
  .filter(
    ({ x, z }) =>
      x >= boundsM.minX &&
      x <= boundsM.maxX &&
      z >= boundsM.minZ &&
      z <= boundsM.maxZ,
  );

const roads: Array<{
  p: number[];
  highway: string;
  widthM: number;
  name: string;
  oneway: number;
}> = [];
const names = ["Bellary Rd", "Hebbal Flyover", "New BEL Rd", "Mall of Asia Rd"];
for (let i = -5; i <= 5; i++) {
  roads.push({
    p: [-2750, i * 500, 2750, i * 500],
    highway: i === 0 ? "primary" : "residential",
    widthM: i === 0 ? 14 : 6.5,
    name: i === 0 ? names[0] : names[3],
    oneway: 0,
  });
  roads.push({
    p: [i * 500, -2750, i * 500, 2750],
    highway: i === 0 ? "secondary" : "residential",
    widthM: i === 0 ? 11 : 6.5,
    name: i === 0 ? names[2] : "Local Road",
    oneway: 0,
  });
}

const tiles = new Map<
  string,
  {
    roads: typeof roads;
    buildings: never[];
    water: number[][];
    parks: number[][];
    metro: number[][];
    pois: never[];
  }
>();
for (const road of roads) {
  eachCell(extent(road.p), tileSize, (key) => {
    const [i, j] = key.split("_").map(Number);
    const pieces = clipLine(road.p, {
      minX: i * tileSize,
      maxX: (i + 1) * tileSize,
      minZ: j * tileSize,
      maxZ: (j + 1) * tileSize,
    });
    if (!pieces.length) return;
    const tile = tiles.get(key) ?? {
      roads: [],
      buildings: [],
      water: [],
      parks: [],
      metro: [],
      pois: [],
    };
    for (const p of pieces) tile.roads.push({ ...road, p });
    tiles.set(key, tile);
  });
}

const manifest = {
  originLat,
  originLon,
  tileSize,
  boundsM,
  availableTiles: [...tiles.keys()].sort(),
  heroes,
  region: "quick-fallback",
};
const overview = {
  heroes,
  labels: [
    { x: -850, z: 850, name: "Hebbal" },
    { x: 850, z: -750, name: "Bengaluru North" },
  ],
  lakes: [],
  roads: roads
    .filter((road) => road.highway !== "residential")
    .map((road) => road.p),
};

mkdirSync(`${output}/tiles`, { recursive: true });
writeFileSync(`${output}/manifest.json`, JSON.stringify(manifest));
writeFileSync(`${output}/overview.json`, JSON.stringify(overview));
for (const [key, tile] of tiles)
  writeFileSync(`${output}/tiles/t_${key}.json`, JSON.stringify(tile));
