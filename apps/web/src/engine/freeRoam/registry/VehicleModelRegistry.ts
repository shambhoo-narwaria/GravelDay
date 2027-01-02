import * as T from "three";
import { loadSharedCarGlb } from "../../car/HeroCarBuilder";
import {
  MATERIAL_HEURISTICS,
  VEHICLE_CONFIGS,
  VEHICLE_TYPES,
  type VehicleRegistryEntry,
  type VehicleTypeId,
} from "./vehicleRegistryConfig";

export type ColliderBounds = {
  width: number;
  height: number;
  length: number;
  centerOffset: [number, number, number];
};

export type MaterialSlotTarget = {
  meshIndex: number;
  materialIndex: number; // -1 for non-array material
  slot: "primary" | "secondary" | "accent";
};

export type NormalizedVehicleTemplate = {
  type: VehicleTypeId;
  config: VehicleRegistryEntry;
  scene: T.Group;
  collider: ColliderBounds;
  scaleApplied: number;
  meshList: T.Mesh[];
  slotTargets: MaterialSlotTarget[];
  baseMaterials: {
    primary?: T.Material;
    secondary?: T.Material;
    accent?: T.Material;
  };
  wheelNodeNames: string[];
  lightNodeNames: string[];
  driverSeatAnchor: T.Object3D;
  exitAnchor: T.Object3D;
};

export function classifyMaterialSlot(
  matName: string,
  meshName: string,
  cfg: VehicleRegistryEntry,
): "primary" | "secondary" | "accent" | "ignored" {
  const exact = matName.trim();
  // Explicit per-vehicle lists always win
  if (cfg.materialSlots.ignored.includes(exact)) return "ignored";
  if (cfg.materialSlots.primary.includes(exact)) return "primary";
  if (cfg.materialSlots.secondary.includes(exact)) return "secondary";
  if (cfg.materialSlots.accent.includes(exact)) return "accent";

  const combined = (matName + " " + meshName).toLowerCase();
  // Exclude/ignore heuristic ALWAYS takes highest priority
  for (const token of MATERIAL_HEURISTICS.ignore) {
    if (combined.includes(token)) return "ignored";
  }
  for (const token of MATERIAL_HEURISTICS.accent) {
    if (combined.includes(token)) return "accent";
  }
  for (const token of MATERIAL_HEURISTICS.secondary) {
    if (combined.includes(token)) return "secondary";
  }
  for (const token of MATERIAL_HEURISTICS.primary) {
    if (combined.includes(token)) return "primary";
  }
  return "ignored";
}

export function normalizeVehicleScene(
  type: VehicleTypeId,
  rawScene: T.Group,
  maxRoadLaneWidth = 2.55,
): NormalizedVehicleTemplate {
  const config = VEHICLE_CONFIGS[type];
  const root = new T.Group();
  root.name = `VehicleTemplate:${type}`;

  const orient = new T.Group();
  orient.name = "Orient";
  orient.add(rawScene);
  if (config.rotationOffsetY) orient.rotation.y = config.rotationOffsetY;
  root.add(orient);
  root.updateMatrixWorld(true);

  const rawBox = new T.Box3().setFromObject(orient, true);
  const rawSize = rawBox.getSize(new T.Vector3());
  const rawLength = Math.max(0.01, rawSize.z);
  const rawWidth = Math.max(0.01, rawSize.x);

  // Uniform scale driven by targetLength, clamped so width stays inside road lane width
  let scale = config.targetLength / rawLength;
  if (rawWidth * scale > maxRoadLaneWidth) {
    scale = maxRoadLaneWidth / rawWidth;
  }

  const center = rawBox.getCenter(new T.Vector3());
  orient.position.set(-center.x * scale, -rawBox.min.y * scale, -center.z * scale);
  orient.scale.setScalar(scale);
  root.updateMatrixWorld(true);

  const finalBox = new T.Box3().setFromObject(root, true);
  const finalSize = finalBox.getSize(new T.Vector3());
  const finalCenter = finalBox.getCenter(new T.Vector3());

  // Re-zero min.y to exact 0.000 if floating-point rounding introduced drift
  if (Math.abs(finalBox.min.y) > 1e-4) {
    orient.position.y -= finalBox.min.y;
    root.updateMatrixWorld(true);
    finalBox.setFromObject(root, true);
    finalBox.getCenter(finalCenter);
  }

  const meshList: T.Mesh[] = [];
  const slotTargets: MaterialSlotTarget[] = [];
  const baseMaterials: NormalizedVehicleTemplate["baseMaterials"] = {};
  const wheelNodeNames: string[] = [];
  const lightNodeNames: string[] = [];

  root.traverse((o) => {
    const low = o.name.toLowerCase();
    if (/wheel|tire|tyre|rim/.test(low)) wheelNodeNames.push(o.name);
    if (/light|lamp|headlight|taillight|brake/.test(low))
      lightNodeNames.push(o.name);
    if (!(o instanceof T.Mesh)) return;
    const meshIndex = meshList.length;
    meshList.push(o);
    o.castShadow = true;
    o.receiveShadow = true;

    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach((m, idx) => {
      if (!m) return;
      if (type === "hero_car" && m instanceof T.MeshStandardMaterial) {
        if (m.name === "Glass_Gray") {
          m.color.setHex(0x080d12);
          m.transparent = true;
          m.opacity = 0.32;
          m.depthWrite = false;
          m.roughness = 0.08;
          m.metalness = 0.12;
          m.needsUpdate = true;
        } else if (m.name === "Tires") {
          m.roughness = 0.86;
          m.metalness = 0;
          m.needsUpdate = true;
        }
      }
      const slot = classifyMaterialSlot(m.name || "", o.name || "", config);
      if (slot === "ignored") return;
      slotTargets.push({
        meshIndex,
        materialIndex: Array.isArray(o.material) ? idx : -1,
        slot,
      });
      if (!baseMaterials[slot]) baseMaterials[slot] = m;
    });
  });

  const driverSeatAnchor = new T.Object3D();
  driverSeatAnchor.name = "DriverSeatAnchor";
  driverSeatAnchor.position.set(...config.driverSeat.position);
  driverSeatAnchor.rotation.set(...config.driverSeat.rotation);
  driverSeatAnchor.scale.setScalar(config.driverSeat.scale);
  root.add(driverSeatAnchor);

  const exitAnchor = new T.Object3D();
  exitAnchor.name = "EntryExitAnchor";
  exitAnchor.position.set(...config.entryExitPoint.position);
  root.add(exitAnchor);

  root.updateMatrixWorld(true);

  return {
    type,
    config,
    scene: root,
    collider: {
      width: finalSize.x,
      height: finalSize.y,
      length: finalSize.z,
      centerOffset: [finalCenter.x, finalCenter.y, finalCenter.z],
    },
    scaleApplied: scale,
    meshList,
    slotTargets,
    baseMaterials,
    wheelNodeNames,
    lightNodeNames,
    driverSeatAnchor,
    exitAnchor,
  };
}

async function fetchGlbScene(url: string): Promise<T.Group> {
  // Reuse HeroCarBuilder's deduplicated GLB cache when loading from /models/cars/
  // so hero-car-mobile.glb and traffic GLBs are never fetched or decoded twice.
  if (url.startsWith("/models/cars/")) {
    const file = url.slice("/models/cars/".length);
    return (await loadSharedCarGlb(file)).clone(true);
  }
  const [{ GLTFLoader }, { DRACOLoader }, { MeshoptDecoder }] =
    await Promise.all([
      import("three/examples/jsm/loaders/GLTFLoader.js"),
      import("three/examples/jsm/loaders/DRACOLoader.js"),
      import("three/examples/jsm/libs/meshopt_decoder.module.js"),
    ]);
  const draco = new DRACOLoader().setDecoderPath("/draco/");
  try {
    const gltf = await new GLTFLoader()
      .setDRACOLoader(draco)
      .setMeshoptDecoder(MeshoptDecoder)
      .loadAsync(url);
    return gltf.scene;
  } finally {
    draco.dispose();
  }
}

export class VehicleModelRegistry {
  private readonly loaded = new Map<VehicleTypeId, NormalizedVehicleTemplate>();
  private readonly pending = new Map<
    VehicleTypeId,
    Promise<NormalizedVehicleTemplate>
  >();

  registerTemplate(template: NormalizedVehicleTemplate) {
    this.loaded.set(template.type, template);
  }

  get(type: VehicleTypeId): NormalizedVehicleTemplate | undefined {
    return this.loaded.get(type);
  }

  hasAll(): boolean {
    return VEHICLE_TYPES.every((t) => this.loaded.has(t));
  }

  load(type: VehicleTypeId): Promise<NormalizedVehicleTemplate> {
    const existing = this.loaded.get(type);
    if (existing) return Promise.resolve(existing);
    const inFlight = this.pending.get(type);
    if (inFlight) return inFlight;

    const cfg = VEHICLE_CONFIGS[type];
    const task = fetchGlbScene(cfg.filePath)
      .then((scene) => {
        const template = normalizeVehicleScene(type, scene);
        this.loaded.set(type, template);
        return template;
      })
      .finally(() => {
        this.pending.delete(type);
      });

    this.pending.set(type, task);
    return task;
  }

  async preloadAll(
    onProgress?: (loadedCount: number, total: number) => void,
  ): Promise<Map<VehicleTypeId, NormalizedVehicleTemplate>> {
    let done = 0;
    const total = VEHICLE_TYPES.length;
    await Promise.all(
      VEHICLE_TYPES.map(async (type) => {
        await this.load(type);
        done++;
        onProgress?.(done, total);
      }),
    );
    return this.loaded;
  }
}

export const vehicleModelRegistry = new VehicleModelRegistry();
