import { buildHome, collectHomeMaterials, PORCH } from "./SharedHome";
import * as T from "three";
import { VisibleProps } from "./VisibleProps";
import {
  tileKey,
  base,
  roadAt,
  dist,
  type CityTile,
  type XY,
  type Manifest,
  type Road,
} from "./mapData";
import { Blocks, type Loaded } from "./FreeRoamPhysics";
import type { Graphics } from "../Renderer";
import type { CityTileBuilder } from "./CityTileBuilder";

export class FreeRoamStreamer {
  readonly loaded = new Map<string, Loaded & { root: T.Group }>();
  private props = new VisibleProps();
  private available: Set<string>;
  private cache = new Map<string, CityTile>();
  private pending = new Map<string, AbortController>();
  private failed = new Map<string, number>();
  private queue: string[] = [];
  private center = "";
  private quality?: Graphics;
  private live = true;
  error = "";
  constructor(
    public manifest: Manifest,
    private builder: CityTileBuilder,
    private mobile = false,
  ) {
    this.available = new Set(manifest.availableTiles);
  }
  private request(k: string) {
    const controller = new AbortController();
    this.pending.set(k, controller);
    fetch(base + "tiles/t_" + k + ".json", { signal: controller.signal })
      .then((r) => {
        if (!r.ok) throw Error(r.statusText);
        return r.json() as Promise<CityTile>;
      })
      .then((data) => {
        if (!this.live || controller.signal.aborted) return;
        if (!data || !Array.isArray(data.roads))
          throw Error("Invalid map tile");
        this.cache.set(k, data);
        while (this.cache.size > (this.mobile ? 18 : 40))
          this.cache.delete(this.cache.keys().next().value!);
        this.failed.delete(k);
        if (!this.failed.size) this.error = "";
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        this.failed.set(k, performance.now() + 5000);
        this.error = "A map tile is unavailable. Retrying…";
      })
      .finally(() => {
        if (this.pending.get(k) === controller) this.pending.delete(k);
      });
  }
  update(pos: XY, quality: Graphics) {
    const center = tileKey(pos, this.manifest.tileSize);
    if (center !== this.center || quality !== this.quality) {
      const [tx, tz] = center.split("_").map(Number),
        radius =
          !this.mobile && (quality === "High" || quality === "Ultra") ? 2 : 1;
      const cells: { key: string; distance: number }[] = [];
      for (let x = -radius; x <= radius; x++)
        for (let z = -radius; z <= radius; z++) {
          const key = tx + x + "_" + (tz + z);
          if (this.available.has(key))
            cells.push({ key, distance: x * x + z * z });
        }
      this.queue = cells
        .sort((a, b) => a.distance - b.distance)
        .map((c) => c.key);
      for (const [k, entry] of this.loaded) {
        if (this.queue.includes(k) && quality === this.quality) continue;
        this.builder.unload(entry.root);
        this.loaded.delete(k);
      }
      for (const [k, controller] of this.pending)
        if (!this.queue.includes(k)) {
          controller.abort();
          this.pending.delete(k);
          this.failed.delete(k);
        }
      for (const k of this.failed.keys())
        if (!this.queue.includes(k)) this.failed.delete(k);
      if (!this.failed.size) this.error = "";
      this.center = center;
      this.quality = quality;
    }
    let built = false;
    for (const k of this.queue) {
      if (this.loaded.has(k) || this.pending.has(k)) continue;
      const data = this.cache.get(k);
      if (!data) {
        if (
          this.pending.size < 5 &&
          (this.failed.get(k) ?? 0) < performance.now()
        )
          this.request(k);
      } else if (!built) {
        this.cache.delete(k);
        this.cache.set(k, data);
        const { root, polygons, parked, paintZones } = this.builder.build(
          data,
          quality,
        );
        if (k === tileKey(PORCH, this.manifest.tileSize)) {
          buildHome(root, polygons);
          collectHomeMaterials(root, this.builder.homeMaterials);
        }
        // Gate rendering only. The full collidable neighbourhood stays live.
        // Include overhanging buildings and Metro spans outside the tile.
        const bounds = new T.Box3().setFromObject(root);
        root.userData.bounds = bounds;
        root.updateMatrixWorld(true);
        root.traverse((o) => {
          if (!o.userData.dynamicHomePart) o.matrixAutoUpdate = false;
        });
        this.props.invalidate();
        this.loaded.set(k, {
          root,
          data,
          blocks: new Blocks(polygons),
          parked,
          paintZones,
        });
        built = true;
      }
    }
  }
  cull(
    pos: XY,
    quality: Graphics,
    density: number,
    camera: T.PerspectiveCamera,
  ) {
    const far = Math.max(
      175,
      2.32 /
        Math.max(
          density,
          quality === "Potato" || quality === "Low"
            ? 0.0046
            : quality === "Medium"
              ? 0.0036
              : 0.0028,
        ),
    );
    const refresh =
      (quality === "Low" || quality === "Potato" || quality === "Medium") &&
      this.props.update(camera, far);
    for (const { root } of this.loaded.values()) {
      const b = root.userData.bounds as T.Box3;
      const x = Math.max(0, b.min.x - pos.x, pos.x - b.max.x);
      const z = Math.max(0, b.min.z - pos.z, pos.z - b.max.z);
      root.visible = x * x + z * z < (far + 32) ** 2;
      if (refresh && root.visible)
        for (const mesh of root.children)
          if (mesh instanceof T.InstancedMesh && !mesh.userData.parked)
            this.props.filter(mesh);
    }
    return far;
  }
  get ready() {
    return this.queue.every((k) => this.loaded.has(k));
  }
  canDrive(p: XY) {
    const k = tileKey(p, this.manifest.tileSize);
    return !this.available.has(k) || this.loaded.has(k);
  }
  nearestRoad(p: XY, named = false) {
    const roads: Road[] = [];
    for (const [key, { data }] of this.loaded) {
      const [x, z] = key.split("_").map(Number),
        s = this.manifest.tileSize;
      if (named && dist(p, { x: (x + 0.5) * s, z: (z + 0.5) * s }) > s * 1.5)
        continue;
      for (const road of data.roads) if (!named || road.name) roads.push(road);
    }
    return roadAt(roads, p);
  }
  dispose() {
    this.live = false;
    for (const controller of this.pending.values()) controller.abort();
    for (const { root } of this.loaded.values()) this.builder.unload(root);
    this.loaded.clear();
    this.cache.clear();
    this.pending.clear();
    this.builder.dispose();
  }
}
