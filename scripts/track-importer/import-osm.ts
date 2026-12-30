import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { hash, spline, validateTrack, trackSchema } from "@gravelday/shared";
type Sample = (lon: number, lat: number, index: number) => number;
function grid(
  left: number,
  top: number,
  dx: number,
  dy: number,
  cols: number,
  rows: number,
  values: ArrayLike<number>,
  nodata: number | null,
): Sample {
  return (lon, lat) => {
    const x = Math.floor((lon - left) / dx),
      y = Math.floor((top - lat) / dy),
      v = Number(values[y * cols + x]);
    if (
      x < 0 ||
      x >= cols ||
      y < 0 ||
      y >= rows ||
      !Number.isFinite(v) ||
      v === nodata
    )
      throw Error("No DEM sample at " + [lon, lat]);
    return v;
  };
}
export async function elevation(path: string): Promise<Sample> {
  if (/\.tiff?$/i.test(path)) {
    const { fromFile } = await import("geotiff");
    const file = await fromFile(path);
    try {
      const img = await file.getImage(),
        [left, bottom, right, top] = img.getBoundingBox();
      const w = img.getWidth(),
        h = img.getHeight();
      const values = await img.readRasters({ samples: [0], interleave: true });
      return grid(
        left,
        top,
        (right - left) / w,
        (top - bottom) / h,
        w,
        h,
        values as ArrayLike<number>,
        img.getGDALNoData(),
      );
    } finally {
      await file.close();
    }
  }
  const lines = readFileSync(path, "utf8").trim().split(/\r?\n/);
  if (/^ncols/i.test(lines[0])) {
    const header: Record<string, number> = {};
    while (lines.length && /^\s*[a-z]/i.test(lines[0])) {
      const [k, v] = lines.shift()!.trim().split(/\s+/);
      header[k.toLowerCase()] = Number(v);
    }
    const { ncols, nrows, cellsize: d } = header;
    return grid(
      header.xllcorner ?? header.xllcenter - d / 2,
      (header.yllcorner ?? header.yllcenter - d / 2) + nrows * d,
      d,
      d,
      ncols,
      nrows,
      lines.join(" ").trim().split(/\s+/).map(Number),
      header.nodata_value,
    );
  }
  const values = lines
    .map((s) => Number(s.split(",").at(-1)))
    .filter(Number.isFinite);
  return (_, __, i) => values[i];
}
export function convert(raw: string, sample?: Sample) {
  const obj = JSON.parse(raw) as {
    type: string;
    properties?: { name?: string };
    geometry?: { type: string; coordinates: number[][] | number[][][] };
    coordinates?: number[][] | number[][][];
  };
  const g = obj.geometry ?? obj;
  const points = (
    g.type === "Polygon"
      ? g.coordinates?.[0]
      : g.type === "LineString"
        ? g.coordinates
        : null
  ) as number[][] | null;
  if (!points || points.length < 5 || points.length > 50000)
    throw Error(
      "Expected a GeoJSON LineString or Polygon with 5–50000 vertices",
    );
  if (
    points[0][0] === points.at(-1)?.[0] &&
    points[0][1] === points.at(-1)?.[1]
  )
    points.pop();
  const lon = points.reduce((a, p) => a + p[0], 0) / points.length,
    lat = points.reduce((a, p) => a + p[1], 0) / points.length;
  const nodes = points.map(([x, z, h], i) => ({
    x: (x - lon) * 111320 * Math.cos((lat * Math.PI) / 180),
    z: (lat - z) * 111320,
    y: sample ? sample(x, z, i) : (h ?? 0),
  }));
  const base = Math.min(...nodes.map((p) => p.y));
  for (const p of nodes) p.y = p.y - base + 12;
  const track = trackSchema.parse(
    spline(
      {
        date: "custom",
        name: obj.properties?.name ?? "Custom stage",
        seed: hash(raw),
        biome: 1,
      },
      nodes,
    ),
  );
  validateTrack(track, false);
  return track;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [input, output, dem] = process.argv.slice(2);
  if (!input || !output)
    throw Error(
      "Usage: import-osm.ts circuit.geojson stage.json [heights.csv|dem.asc|dem.tif]",
    );
  const t = convert(
    readFileSync(input, "utf8"),
    dem ? await elevation(dem) : undefined,
  );
  writeFileSync(output, JSON.stringify(t));
  console.log(t.name, Math.round(t.length), "m");
}
