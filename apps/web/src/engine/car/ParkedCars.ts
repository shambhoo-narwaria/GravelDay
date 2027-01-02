import * as T from "three";
import type { Driver } from "../freeRoam/TrafficFlow";
import {
  getLoadedTrafficAsset,
  loadTrafficAsset,
  selectTrafficGlbSlot,
  trafficPaintTint,
  type LoadedTrafficAsset,
  type TrafficGlbSlot,
} from "../freeRoam/Traffic";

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
  rows: ParkedRow[];
};

const HIDDEN_MATRIX = new T.Matrix4().makeScale(0, 0, 0);

// Warm up parked vehicle GLBs once in the browser so first-loaded tiles attach real models immediately.
if (typeof window !== "undefined" && navigator.onLine) {
  for (const [slot, emptyRide] of [
    ["auto", false],
    ["hatch", false],
    ["suv", false],
    ["sedan", false],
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
  return {
    x,
    z,
    yaw: -yaw - Math.PI,
    kind: driverKind,
    paint: Math.abs(seed) % 15,
    at: 0,
    index: 0,
    speed: 0,
    cruise: 0,
    brake: false,
    path: [],
    parked: true,
  };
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
    const key = emptyRide ? "empty-" + slot : slot;
    let batch = this.batches.get(key);
    if (!batch) {
      batch = { slot, emptyRide, rows: [] };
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
        const mesh = new T.InstancedMesh(
          asset.geometry,
          asset.material,
          batch.rows.length,
        );
        mesh.name = "parked-" + (batch.emptyRide ? "empty-" : "") + batch.slot;
        mesh.userData.parked = true;
        mesh.matrixAutoUpdate = false;
        const color = new T.Color();
        batch.rows.forEach((row, i) => {
          row.hide = () => {
            mesh.setMatrixAt(i, HIDDEN_MATRIX);
            mesh.instanceMatrix.needsUpdate = true;
          };
          mesh.setMatrixAt(i, row.detached ? HIDDEN_MATRIX : row.matrix);
          mesh.setColorAt(i, color.setHex(row.tint));
        });
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.castShadow = mesh.receiveShadow = true;
        root.add(mesh);
      };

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
