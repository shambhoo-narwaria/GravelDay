import * as T from "three";
// r180 uses HDRLoader for RGBE (.hdr). The old RGBELoader emits a warning.
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
declare const __PBR_FILES__: string[];
const files = new Set(
  typeof __PBR_FILES__ === "undefined" ? [] : __PBR_FILES__,
);
let reported = false;
function fallback() {
  if (!reported)
    console.info(
      "GRAVELDAY.IO uses local procedural materials. Run pnpm assets:fetch:pbr for Poly Haven photographs.",
    );
  reported = true;
}
export async function skies(full: boolean) {
  if (!files.size || !navigator.onLine) {
    fallback();
    return;
  }
  const loader = new HDRLoader();
  const maps: T.DataTexture[] = [];
  try {
    for (const mood of ["friday-night", "monsoon-dusk", "morning-mist"]) {
      const path = "env/" + mood + (full ? "" : "-1k") + ".hdr";
      if (!files.has(path)) throw Error();
      const texture = await loader.loadAsync("/" + path);
      texture.mapping = T.EquirectangularReflectionMapping;
      maps.push(texture);
    }
    return maps;
  } catch {
    maps.forEach((m) => m.dispose());
    fallback();
  }
}

type SetMaps = {
  map: T.CanvasTexture;
  normalMap: T.CanvasTexture;
  roughnessMap: T.CanvasTexture;
};
const source = {
  asphalt: "asphalt_worn",
  pavers: "pavers_interlock",
  curb: "concrete_weathered",
  facade: "plaster_urban",
  steel: "metal_galvanized",
  bark: "bark_dark",
  concrete: "concrete_weathered",
};
// Blend the photographs into the generated canvases once. The material keeps
// its maps, markings, puddle mask and UVs throughout loading and mood changes.
export async function photograph(
  kind: keyof typeof source,
  maps: SetMaps,
  n: number,
) {
  if (!files.size || !navigator.onLine) {
    fallback();
    return;
  }
  const prefix = "textures/pbr/" + source[kind] + "/" + (n > 1024 ? "" : "1k/");
  const read = async (key: string) => {
    const path = prefix + key + ".jpg";
    if (!files.has(path)) throw Error();
    const bitmap = await createImageBitmap(
      await (await fetch("/" + path)).blob(),
      { resizeWidth: n, resizeHeight: n, colorSpaceConversion: "none" },
    );
    const c = document.createElement("canvas");
    c.width = c.height = n;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    return ctx.getImageData(0, 0, n, n).data;
  };
  try {
    const [diff, norm, rough, ao] = await Promise.all(
      ["albedo", "normal", "roughness", "ao"].map(read),
    );
    const canvas = (t: T.CanvasTexture) =>
      (t.image as HTMLCanvasElement).getContext("2d", {
        willReadFrequently: true,
      })!;
    const color = canvas(maps.map),
      normal = canvas(maps.normalMap),
      surface = canvas(maps.roughnessMap);
    const albedo = color.getImageData(0, 0, n, n),
      bump = normal.getImageData(0, 0, n, n),
      rm = surface.getImageData(0, 0, n, n);
    const asphalt = kind === "asphalt",
      architectural = kind === "facade" || kind === "curb";
    let mean = 0;
    for (let i = 0; i < diff.length; i += 128) mean += diff[i];
    const multiplier = asphalt
      ? 66 / Math.max(20, (mean * 128) / diff.length)
      : 1;
    const a = albedo.data,
      b = bump.data,
      r = rm.data;
    for (let j = 0; j < diff.length; j += 4) {
      if ((asphalt && a[j] > 146) || (kind === "facade" && r[j + 1] < 165))
        continue;
      const ratio = architectural ? 0.29 : asphalt ? 0.65 : 0.9;
      for (let i = j; i < j + 3; i++) {
        a[i] =
          (a[i] * (1 - ratio) + diff[i] * multiplier * ratio) *
          (0.66 + (0.34 * ao[j]) / 255);
        b[i] = b[i] * (1 - ratio) + norm[i] * ratio;
      }
      r[j + 1] = asphalt
        ? Math.min(240, Math.max(195, rough[j]))
        : 0.5 * r[j + 1] + 0.5 * rough[j];
    }
    color.putImageData(albedo, 0, 0);
    normal.putImageData(bump, 0, 0);
    surface.putImageData(rm, 0, 0);
    for (const t of [maps.map, maps.normalMap, maps.roughnessMap])
      t.needsUpdate = true;
  } catch {
    fallback();
  }
}
