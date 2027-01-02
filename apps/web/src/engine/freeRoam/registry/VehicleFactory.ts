import * as T from "three";
import {
  DRIVER_LOD_CONFIG,
  VEHICLE_CONFIGS,
  type AmbientVehicleTypeId,
  type DriverTypeId,
  type VehicleTypeId,
  type VehicleVariantSpec,
} from "./vehicleRegistryConfig";
import type {
  ColliderBounds,
  MaterialSlotTarget,
  NormalizedVehicleTemplate,
  VehicleModelRegistry,
} from "./VehicleModelRegistry";
import type { VehicleMaterialPool } from "./VehicleMaterialPool";
import type { DriverPool, PooledDriverInstance } from "./DriverPool";

export type VehicleOccupancy = "empty" | "npc" | "player";

export type VehicleInstance = {
  id: number;
  type: VehicleTypeId;
  root: T.Group;
  variantId: string;
  occupancy: VehicleOccupancy;
  collider: ColliderBounds;
  enclosed: boolean;
  driverSeatAnchor: T.Object3D;
  exitAnchor: T.Object3D;
  meshes: T.Mesh[];
  slotTargets: MaterialSlotTarget[];
  npcDriver: PooledDriverInstance | null;
  playerDriverMesh: T.Object3D | null;
  active: boolean;
};

export type PickTrafficVariantOptions = {
  zoneId?: string;
  recentVariantIds?: readonly string[];
  rng?: () => number;
};

export type CreateVehicleOptions = {
  variantId?: string;
  withDriver?: boolean;
  driverId?: DriverTypeId;
  zoneId?: string;
  recentVariantIds?: readonly string[];
  rng?: () => number;
};

const _camDelta = new T.Vector3();
const _worldPos = new T.Vector3();
const _worldQuat = new T.Quaternion();
const _worldFwd = new T.Vector3();

export function pickTrafficVariant(
  vehicleType: VehicleTypeId,
  options: PickTrafficVariantOptions = {},
): VehicleVariantSpec {
  const cfg = VEHICLE_CONFIGS[vehicleType];
  if (vehicleType === "hero_car" || !cfg.allowInAmbientTraffic) {
    throw new Error(
      `Vehicle type "${vehicleType}" is excluded from ambient traffic spawning.`,
    );
  }
  const rng = options.rng ?? Math.random;
  const zoneOverrides = options.zoneId
    ? cfg.zoneWeightOverrides?.[options.zoneId]
    : undefined;
  const recent = options.recentVariantIds ?? [];
  // Apply gentle anti-repeat (halve weight of last 1-2 recent variants) for classes
  // with >= 4 variants; skip aggressive anti-repeat on `auto` so 75% classic stays authentic.
  const applyAntiRepeat = vehicleType !== "auto" && cfg.variants.length >= 4;
  const lastTwo = applyAntiRepeat ? recent.slice(-2) : [];

  const weighted = cfg.variants.map((v) => {
    let w = zoneOverrides?.[v.id] ?? v.spawnWeight ?? 1;
    if (lastTwo.includes(v.id)) w *= 0.5;
    return { variant: v, weight: Math.max(0.01, w) };
  });

  const total = weighted.reduce((acc, item) => acc + item.weight, 0);
  let pick = rng() * total;
  for (const item of weighted) {
    pick -= item.weight;
    if (pick <= 0) return item.variant;
  }
  return weighted[weighted.length - 1].variant;
}

export class VehicleFactory {
  private readonly free: Record<VehicleTypeId, VehicleInstance[]> = {
    hero_car: [],
    car: [],
    bus: [],
    auto: [],
    bike: [],
    scooter: [],
  };
  private readonly activeInstances = new Set<VehicleInstance>();
  private nextId = 1;

  constructor(
    private readonly vehicleRegistry: VehicleModelRegistry,
    private readonly materialPool: VehicleMaterialPool,
    private readonly driverPool: DriverPool,
  ) {}

  pickTrafficVariant(
    vehicleType: AmbientVehicleTypeId | VehicleTypeId,
    options?: PickTrafficVariantOptions,
  ): VehicleVariantSpec {
    return pickTrafficVariant(vehicleType, options);
  }

  private cloneVehicleFromTemplate(
    template: NormalizedVehicleTemplate,
  ): VehicleInstance {
    // Clone scene hierarchy sharing all geometries & untouched textures/materials
    const root = template.scene.clone(true);
    root.name = `VehicleInstance:${template.type}:${this.nextId}`;

    const meshes: T.Mesh[] = [];
    root.traverse((o) => {
      if (o instanceof T.Mesh) {
        // Clone material array container only (not materials!) so swapping an element
        // never mutates the shared template's array reference.
        if (Array.isArray(o.material)) o.material = [...o.material];
        meshes.push(o);
      }
    });

    const driverSeatAnchor =
      root.getObjectByName("DriverSeatAnchor") ?? new T.Object3D();
    const exitAnchor =
      root.getObjectByName("EntryExitAnchor") ?? new T.Object3D();

    return {
      id: this.nextId++,
      type: template.type,
      root,
      variantId: template.config.variants[0].id,
      occupancy: "empty",
      collider: template.collider,
      enclosed: template.config.enclosed,
      driverSeatAnchor,
      exitAnchor,
      meshes,
      slotTargets: template.slotTargets,
      npcDriver: null,
      playerDriverMesh: null,
      active: false,
    };
  }

  createVehicleInstance(
    vehicleType: VehicleTypeId,
    options: CreateVehicleOptions = {},
  ): VehicleInstance | null {
    const template = this.vehicleRegistry.get(vehicleType);
    if (!template) return null;

    const bucket = this.free[vehicleType];
    const instance = bucket.pop() ?? this.cloneVehicleFromTemplate(template);
    instance.active = true;
    instance.root.visible = true;
    instance.root.position.set(0, 0, 0);
    instance.root.rotation.set(0, 0, 0);

    const variantId =
      options.variantId ??
      (vehicleType === "hero_car"
        ? (template.config.variants.find((v) => v.isDefault)?.id ??
          template.config.variants[0].id)
        : pickTrafficVariant(vehicleType, {
            zoneId: options.zoneId,
            recentVariantIds: options.recentVariantIds,
            rng: options.rng,
          }).id);

    this.applyVariant(instance, variantId);

    if (options.withDriver) {
      const driverId =
        options.driverId ??
        this.driverPool.pickDriverId(vehicleType, options.rng);
      this.mountDriver(instance, driverId, { role: "npc" });
    } else {
      this.unmountDriver(instance);
    }

    this.activeInstances.add(instance);
    return instance;
  }

  // O(k) material reference swap using pre-built shared VehicleMaterialPool — ZERO allocations.
  applyVariant(instance: VehicleInstance, variantId: string): boolean {
    const cached = this.materialPool.get(instance.type, variantId);
    if (!cached) return false;
    for (const target of instance.slotTargets) {
      const mesh = instance.meshes[target.meshIndex];
      if (!mesh) continue;
      const replacement =
        target.slot === "primary"
          ? cached.primary
          : target.slot === "secondary"
            ? cached.secondary
            : cached.accent;
      if (!replacement) continue;
      if (target.materialIndex >= 0 && Array.isArray(mesh.material)) {
        mesh.material[target.materialIndex] = replacement;
      } else {
        mesh.material = replacement;
      }
      if (
        cached.primary instanceof T.MeshPhysicalMaterial &&
        cached.primary.transparent
      ) {
        mesh.renderOrder = 2;
      }
    }
    instance.variantId = variantId;
    return true;
  }

  mountDriver(
    instance: VehicleInstance,
    driverId: DriverTypeId,
    opts: { role: "npc" | "player"; customMesh?: T.Object3D } = { role: "npc" },
  ): boolean {
    this.unmountDriver(instance);
    const poseType = VEHICLE_CONFIGS[instance.type].driverSeat.poseType;

    if (opts.role === "player" && opts.customMesh) {
      instance.playerDriverMesh = opts.customMesh;
      opts.customMesh.visible = true;
      instance.driverSeatAnchor.add(opts.customMesh);
      instance.occupancy = "player";
      return true;
    }

    const pooled = this.driverPool.acquire(driverId, poseType);
    if (!pooled) return false;
    pooled.holder.position.set(0, 0, 0);
    pooled.holder.rotation.set(0, 0, 0);
    instance.driverSeatAnchor.add(pooled.holder);
    instance.npcDriver = pooled;
    instance.occupancy = opts.role;
    return true;
  }

  unmountDriver(instance: VehicleInstance) {
    if (instance.npcDriver) {
      this.driverPool.release(instance.npcDriver);
      instance.npcDriver = null;
    }
    if (instance.playerDriverMesh) {
      // Detach player character without destroying or disposing it
      instance.playerDriverMesh.removeFromParent();
      instance.playerDriverMesh = null;
    }
    instance.occupancy = "empty";
  }

  swapDriverToPlayer(
    instance: VehicleInstance,
    playerCharacterMesh?: T.Object3D,
  ): { previousDriverId?: DriverTypeId; previousRole: VehicleOccupancy } {
    const previousRole = instance.occupancy;
    const previousDriverId = instance.npcDriver?.driverId;
    this.unmountDriver(instance);
    if (playerCharacterMesh) {
      instance.playerDriverMesh = playerCharacterMesh;
      playerCharacterMesh.visible = true;
      instance.driverSeatAnchor.add(playerCharacterMesh);
    }
    instance.occupancy = "player";
    return { previousDriverId, previousRole };
  }

  getExitWorldTransform(instance: VehicleInstance): {
    position: T.Vector3;
    heading: number;
  } {
    instance.root.updateMatrixWorld(true);
    instance.exitAnchor.getWorldPosition(_worldPos);
    instance.root.getWorldQuaternion(_worldQuat);
    // Vehicle forward is -Z; yaw in FreeRoam convention is atan2(fwd.x, -fwd.z)
    _worldFwd.set(0, 0, -1).applyQuaternion(_worldQuat);
    const heading = Math.atan2(_worldFwd.x, -_worldFwd.z);
    return {
      position: new T.Vector3(_worldPos.x, instance.root.position.y, _worldPos.z),
      heading,
    };
  }

  updateDriverLOD(cameraPos: T.Vector3) {
    const encSq = DRIVER_LOD_CONFIG.enclosedCullMeters ** 2;
    const openSq = DRIVER_LOD_CONFIG.openCullMeters ** 2;
    for (const inst of this.activeInstances) {
      if (!inst.npcDriver) continue;
      // Never cull the player's own vehicle driver
      if (inst.occupancy === "player") {
        inst.npcDriver.holder.visible = true;
        continue;
      }
      _camDelta.subVectors(inst.root.position, cameraPos);
      const distSq = _camDelta.lengthSq();
      inst.npcDriver.holder.visible =
        distSq <= (inst.enclosed ? encSq : openSq);
    }
  }

  releaseVehicleInstance(instance: VehicleInstance | null | undefined) {
    if (!instance || !instance.active) return;
    this.unmountDriver(instance);
    instance.active = false;
    instance.root.removeFromParent();
    instance.root.visible = false;
    this.activeInstances.delete(instance);
    this.free[instance.type].push(instance);
  }

  stats() {
    let pooled = 0;
    for (const list of Object.values(this.free)) pooled += list.length;
    return {
      activeVehicles: this.activeInstances.size,
      pooledVehicles: pooled,
      drivers: this.driverPool.stats(),
    };
  }
}
