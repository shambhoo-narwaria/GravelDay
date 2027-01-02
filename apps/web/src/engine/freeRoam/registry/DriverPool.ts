import * as T from "three";
import { clone as skeletonClone } from "three/examples/jsm/utils/SkeletonUtils.js";
import {
  VEHICLE_CONFIGS,
  type DriverTypeId,
  type PoseType,
  type VehicleTypeId,
} from "./vehicleRegistryConfig";
import {
  applyProceduralDriverPose,
  captureMixamoRestPose,
  type DriverBoneRest,
  type DriverModelRegistry,
  type NormalizedDriverTemplate,
} from "./DriverModelRegistry";

export type PooledDriverInstance = {
  driverId: DriverTypeId;
  holder: T.Group;
  scene: T.Group;
  restPose: DriverBoneRest;
  normalizedScale: number;
  currentPose: PoseType | null;
  active: boolean;
};

export class DriverPool {
  private readonly free: Record<DriverTypeId, PooledDriverInstance[]> = {
    city_girl: [],
    city_boy: [],
  };
  private readonly activeSet = new Set<PooledDriverInstance>();
  private createdCount = 0;

  constructor(private readonly registry: DriverModelRegistry) {}

  pickDriverId(
    vehicleType: VehicleTypeId,
    rng: () => number = Math.random,
  ): DriverTypeId {
    const weights = VEHICLE_CONFIGS[vehicleType].driverGenderWeights;
    const total = weights.city_girl + weights.city_boy;
    const r = rng() * total;
    return r < weights.city_girl ? "city_girl" : "city_boy";
  }

  private createInstance(template: NormalizedDriverTemplate): PooledDriverInstance {
    // Always use SkeletonUtils.clone for skinned meshes so bone bindings stay intact
    // while sharing underlying geometries & textures with zero duplication.
    const cloned = (
      template.hasSkin ? skeletonClone(template.scene) : template.scene.clone(true)
    ) as T.Group;
    cloned.traverse((o) => {
      if (o instanceof T.Mesh) {
        o.castShadow = false;
        o.receiveShadow = true;
        o.frustumCulled = false;
      }
    });
    const holder = new T.Group();
    holder.name = `PooledDriver:${template.id}`;
    holder.add(cloned);
    const restPose = captureMixamoRestPose(cloned);
    this.createdCount++;
    return {
      driverId: template.id,
      holder,
      scene: cloned,
      restPose,
      normalizedScale: template.normalizedScale,
      currentPose: null,
      active: false,
    };
  }

  acquire(
    driverId: DriverTypeId,
    poseType: PoseType,
  ): PooledDriverInstance | null {
    const template = this.registry.get(driverId);
    if (!template) return null;

    const bucket = this.free[driverId];
    const inst = bucket.pop() ?? this.createInstance(template);
    inst.active = true;
    inst.holder.visible = true;
    if (inst.currentPose !== poseType) {
      applyProceduralDriverPose(
        inst.holder,
        inst.scene,
        poseType,
        inst.restPose,
        inst.normalizedScale,
      );
      inst.currentPose = poseType;
    }
    this.activeSet.add(inst);
    return inst;
  }

  release(instance: PooledDriverInstance | null | undefined) {
    if (!instance || !instance.active) return;
    instance.active = false;
    instance.holder.removeFromParent();
    instance.holder.visible = false;
    this.activeSet.delete(instance);
    this.free[instance.driverId].push(instance);
  }

  stats() {
    return {
      active: this.activeSet.size,
      pooled: this.free.city_girl.length + this.free.city_boy.length,
      totalCreated: this.createdCount,
    };
  }

  clearPool() {
    for (const inst of this.activeSet) {
      inst.holder.removeFromParent();
      inst.active = false;
    }
    this.activeSet.clear();
    this.free.city_girl.length = 0;
    this.free.city_boy.length = 0;
  }
}
