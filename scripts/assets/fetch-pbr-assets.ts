import {
  mkdirSync,
  readFileSync,
  existsSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { dirname, resolve } from "node:path";
import { createHash } from "node:crypto";

const source = "https://api.polyhaven.com/files/";
const textures = {
  asphalt_worn: "worn_asphalt",
  pavers_interlock: "interlocking_concrete_pavers",
  concrete_weathered: "concrete_wall_004",
  plaster_urban: "grey_plaster",
  metal_galvanized: "metal_plate_02",
  bark_dark: "bark_brown_01",
};
const env = {
  "friday-night": "modern_buildings_night",
  "monsoon-dusk": "qwantani_dusk_2",
  "morning-mist": "bryanston_park_sunrise",
};
const root = resolve("apps/web/public");
const headers = {
  "User-Agent": "GRAVELDAY.IO/1.0 (Bengaluru driving game local PBR build)",
};
type FileInfo = { url: string; size: number; md5: string };
const manifest: Record<string, string> = {};
async function request(url: string) {
  const u = new URL(url);
  if (
    u.protocol !== "https:" ||
    !["api.polyhaven.com", "dl.polyhaven.org", "dl.polyhaven.com"].includes(
      u.hostname,
    )
  )
    throw Error("Unknown asset host " + u.hostname);
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(120000) });
  if (!r.ok) throw Error(u.pathname + " returned " + r.status);
  return r;
}
function valid(buf: Buffer, f: FileInfo) {
  return (
    buf.length === f.size &&
    createHash("md5").update(buf).digest("hex") === f.md5
  );
}
async function download(f: FileInfo, path: string) {
  if (!f?.url) throw Error("Missing map " + path);
  const dest = resolve(root, path);
  if (!existsSync(dest) || !valid(readFileSync(dest), f)) {
    let reason: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const buf = Buffer.from(await (await request(f.url)).arrayBuffer());
        if (!valid(buf, f)) throw Error("Incomplete asset " + path);
        mkdirSync(dirname(dest), { recursive: true });
        writeFileSync(dest + ".part", buf);
        renameSync(dest + ".part", dest);
        reason = undefined;
        break;
      } catch (error) {
        reason = error;
        await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
      }
    }
    if (reason) throw reason;
  }
  manifest[path] = f.md5;
}
const work: (() => Promise<void>)[] = [];
for (const [name, id] of Object.entries({ ...env, ...textures })) {
  const catalog = await (await request(source + id)).json();
  for (const size of ["2k", "1k"]) {
    if (name in env) {
      work.push(() =>
        download(
          catalog.hdri[size].hdr,
          "env/" + name + (size === "2k" ? "" : "-1k") + ".hdr",
        ),
      );
    } else
      for (const [label, key] of Object.entries({
        albedo: "Diffuse",
        normal: "nor_gl",
        roughness: "Rough",
        ao: "AO",
      })) {
        const path =
          "textures/pbr/" +
          name +
          "/" +
          (size === "2k" ? "" : "1k/") +
          label +
          ".jpg";
        work.push(() => download(catalog[key]?.[size]?.jpg, path));
      }
  }
}
const failures: unknown[] = [];
async function worker() {
  while (work.length) {
    try {
      await work.shift()!();
    } catch (err) {
      failures.push(err);
      console.error(err);
    }
  }
}
await Promise.all([worker(), worker(), worker()]);
if (failures.length)
  throw Error(failures.length + " assets unavailable. Re-run to resume.");
const record = {
  provider: "Poly Haven",
  license: "CC0",
  source,
  env,
  textures,
  files: Object.fromEntries(Object.entries(manifest).sort()),
};
writeFileSync(
  resolve(root, "textures/pbr/manifest.json"),
  JSON.stringify(record, null, 2) + "\n",
);
console.log(
  "Verified",
  Object.keys(manifest).length,
  "local HDR and PBR files from Poly Haven.",
);
