import * as T from "three";
import type { Driver } from "../freeRoam/TrafficFlow";
import {
  getLoadedTrafficHero,
  loadTrafficHero,
  type TrafficHeroLayers,
} from "./HeroCarBuilder";
import {
  getLoadedTrafficAsset,
  loadTrafficAsset,
  selectTrafficGlbSlot,
  trafficPaintTint,
  type LoadedTrafficAsset,
  type TrafficGlbSlot,
} from "../freeRoam/Traffic";
import {
  VEHICLE_CONFIGS,
  vehicleMaterialPool,
  vehicleModelRegistry,
  type AmbientVehicleTypeId,
} from "../freeRoam/registry";

export type ParkedKind = "auto" | "sedan" | "bike" | "bus";

type ParkedRow = {
  matrix: T.Matrix4;
  tint: number;
  vehicle: Driver;
  detached: boolean;
  hide?: () => void;
};

type BatchSpec = {
  slot: TrafficGlbSlot;
  emptyRide: boolean;
  regType?: AmbientVehicleTypeId;
  variantId?: string;
  rows: ParkedRow[];
};

function slotToAmbientType(slot: TrafficGlbSlot): AmbientVehicleTypeId | undefined {
  if (slot === "suv") return "car";
  if (slot === "bus" || slot === "auto" || slot === "bike" || slot === "scooter") {
    return slot;
  }
  return undefined;
}

function pickDeterministicVariantId(
  type: AmbientVehicleTypeId,
  seed: number,
): string {
  const variants = VEHICLE_CONFIGS[type].variants;
  const totalWeight = variants.reduce((sum, v) => sum + (v.spawnWeight ?? 0), 0);
  const hash = (Math.imul((seed | 0) ^ 0x9e3779b9, 2654435761) >>> 0);
  if (totalWeight <= 0) {
    return variants[hash % variants.length].id;
  }
  let cursor = hash % totalWeight;
  for (const variant of variants) {
    const w = variant.spawnWeight ?? 0;
    if (cursor < w) return variant.id;
    cursor -= w;
  }
  return variants[0].id;
}

const HIDDEN_MATRIX = new T.Matrix4().makeScale(0, 0, 0);

// Warm up parked vehicle GLBs once in the browser so first-loaded tiles attach real models immediately.
if (typeof window !== "undefined" && navigator.onLine) {
  void loadTrafficHero();
  for (const [slot, emptyRide] of [
    ["auto", false],
    ["suv", false],
    ["bus", false],
    ["bike", true],
    ["scooter", true],
  ] as const) {
    void loadTrafficAsset(slot, emptyRide);
  }
}

export function createParkedDriver(
  kind: ParkedKind,
  x: number,
  z: number,
  yaw: number,
  seed: number,
): Driver {
  const driverKind: Driver["kind"] =
    kind === "auto"
      ? "auto"
      : kind === "bike"
        ? "bike"
        : kind === "bus"
          ? "bus"
          : "car";
  const driver: Driver = {
    x,
    z,
    yaw: -yaw - Math.PI,
    kind: driverKind,
    paint: Math.abs(seed) % 28,
    at: 0,
    index: 0,
    speed: 0,
    cruise: 0,
    brake: false,
    path: [],
    parked: true,
  };
  const slot = selectTrafficGlbSlot(driver);
  const regType = slotToAmbientType(slot);
  if (regType) {
    driver.variantId = pickDeterministicVariantId(regType, seed);
  }
  return driver;
}

export class ParkedCars {
  readonly vehicles: Driver[] = [];
  private batches = new Map<string, BatchSpec>();

  place(
    kind: ParkedKind,
    x: number,
    z: number,
    yaw: number,
    seed: number,
    detailed = true,
  ) {
    if (!detailed && kind === "auto") return false;
    const vehicle = createParkedDriver(kind, x, z, yaw, seed);
    const slot = selectTrafficGlbSlot(vehicle);
    const emptyRide = slot === "bike" || slot === "scooter";
    const regType = slotToAmbientType(slot);
    const baseKey = emptyRide ? "empty-" + slot : slot;
    const key = vehicle.variantId ? `${baseKey}:${vehicle.variantId}` : baseKey;
    let batch = this.batches.get(key);
    if (!batch) {
      batch = {
        slot,
        emptyRide,
        regType,
        variantId: vehicle.variantId,
        rows: [],
      };
      this.batches.set(key, batch);
    }
    this.vehicles.push(vehicle);
    batch.rows.push({
      vehicle,
      matrix: new T.Matrix4()
        .makeRotationY(yaw + Math.PI)
        .setPosition(x, 0.03, z),
      tint: trafficPaintTint(slot, vehicle.paint),
      detached: false,
    });
    return true;
  }

  build(root: T.Group) {
    for (const batch of this.batches.values()) {
      // Wire detach synchronously so OnFootController and TrafficDynamics always
      // see parked vehicles as active immediately, even before async GLBs finish.
      for (const row of batch.rows) {
        const previous = row.vehicle.detach;
        row.vehicle.detach = () => {
          previous?.();
          row.detached = true;
          row.hide?.();
        };
      }

      const mount = (asset: LoadedTrafficAsset, isAsync: boolean) => {
        if (isAsync && !root.parent) return;
        let mat: T.Material = asset.material;
        let usesPoolMaterial = false;
        if (batch.regType && batch.variantId) {
          vehicleMaterialPool.buildAll(vehicleModelRegistry);
          const cached = vehicleMaterialPool.get(batch.regType, batch.variantId);
          if (cached?.primary) {
            mat = cached.primary;
            usesPoolMaterial = true;
          }
        }
        const mesh = new T.InstancedMesh(
          asset.geometry,
          mat,
          batch.rows.length,
        );
        mesh.name =
          "parked-" +
          (batch.emptyRide ? "empty-" : "") +
          batch.slot +
          (batch.variantId ? "-" + batch.variantId : "");
        mesh.userData.parked = true;
        if (usesPoolMaterial) mesh.userData.sharedPoolMaterial = true;
        if (mat instanceof T.MeshPhysicalMaterial && mat.transparent) {
          mesh.renderOrder = 2;
        }
        mesh.matrixAutoUpdate = false;
        const color = new T.Color();
        batch.rows.forEach((row, i) => {
          row.hide = () => {
            mesh.setMatrixAt(i, HIDDEN_MATRIX);
            mesh.instanceMatrix.needsUpdate = true;
          };
          mesh.setMatrixAt(i, row.detached ? HIDDEN_MATRIX : row.matrix);
          if (!usesPoolMaterial) {
            mesh.setColorAt(i, color.setHex(row.tint));
          }
        });
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.castShadow = mesh.receiveShadow = true;
        root.add(mesh);
      };

      if (batch.slot === "supercar") {
        const mountHero = (layers: TrafficHeroLayers, isAsync: boolean) => {
          if (isAsync && !root.parent) return;
          const meshes: T.InstancedMesh[] = [];
          const color = new T.Color();
          for (const [name, geo, mat, tinted] of [
            ["paint", layers.paintGeo, layers.paintMat, true],
            ["glass", layers.glassGeo, layers.glassMat, false],
            ["trim", layers.trimGeo, layers.trimMat, false],
          ] as const) {
            const mesh = new T.InstancedMesh(geo, mat, batch.rows.length);
            mesh.name = "parked-supercar-" + name;
            mesh.userData.parked = true;
            mesh.matrixAutoUpdate = false;
            batch.rows.forEach((row, i) => {
              mesh.setMatrixAt(i, row.detached ? HIDDEN_MATRIX : row.matrix);
              if (tinted) mesh.setColorAt(i, color.setHex(row.tint));
            });
            mesh.instanceMatrix.needsUpdate = true;
            if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
            mesh.castShadow = name !== "glass";
            mesh.receiveShadow = true;
            root.add(mesh);
            meshes.push(mesh);
          }
          batch.rows.forEach((row, i) => {
            row.hide = () => {
              for (const mesh of meshes) {
                mesh.setMatrixAt(i, HIDDEN_MATRIX);
                mesh.instanceMatrix.needsUpdate = true;
              }
            };
          });
        };
        const cachedHero = getLoadedTrafficHero();
        if (cachedHero) {
          mountHero(cachedHero, false);
        } else if (typeof window !== "undefined") {
          void loadTrafficHero().then((layers) => {
            if (layers) mountHero(layers, true);
          });
        }
        continue;
      }

      const cached = getLoadedTrafficAsset(batch.slot, batch.emptyRide);
      if (cached) {
        mount(cached, false);
      } else if (typeof window !== "undefined") {
        void loadTrafficAsset(batch.slot, batch.emptyRide).then((asset) => {
          if (asset) mount(asset, true);
        });
      }
    }
  }
}
