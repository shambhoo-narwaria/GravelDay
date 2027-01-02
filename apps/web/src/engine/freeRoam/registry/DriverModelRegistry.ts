import * as T from "three";
import {
  findMixamoBone,
  loadCityCharacterGltf,
  solveTwoBoneArmIK,
  type CharacterRole,
} from "../CharacterActor";
import {
  DRIVER_CONFIGS,
  DRIVER_TYPES,
  type DriverRegistryEntry,
  type DriverTypeId,
  type PoseType,
} from "./vehicleRegistryConfig";

export type NormalizedDriverTemplate = {
  id: DriverTypeId;
  config: DriverRegistryEntry;
  scene: T.Group;
  hasSkin: boolean;
  boneCount: number;
  embeddedClips: string[];
  normalizedScale: number;
  sharedMaterial: T.Material;
};

const _axisX = new T.Vector3(1, 0, 0);
const _axisY = new T.Vector3(0, 1, 0);
const _qParent = new T.Quaternion();
const _qWorld = new T.Quaternion();
const _qDelta = new T.Quaternion();
const _qRef = new T.Quaternion();
const _vAxis = new T.Vector3();
const _vTargetL = new T.Vector3();
const _vTargetR = new T.Vector3();
const _vPoleL = new T.Vector3();
const _vPoleR = new T.Vector3();

function rotBoneInRef(
  bone: T.Object3D | undefined,
  axis: T.Vector3,
  rad: number,
  ref: T.Object3D,
) {
  if (!bone?.parent || Math.abs(rad) < 1e-6) return;
  bone.updateWorldMatrix(true, false);
  ref.updateWorldMatrix(true, false);
  ref.getWorldQuaternion(_qRef);
  _vAxis.copy(axis).applyQuaternion(_qRef).normalize();
  bone.parent.getWorldQuaternion(_qParent);
  bone.getWorldQuaternion(_qWorld);
  _qDelta.setFromAxisAngle(_vAxis, rad);
  _qWorld.premultiply(_qDelta);
  bone.quaternion.copy(_qParent.invert().multiply(_qWorld));
  bone.updateMatrixWorld(true);
}

export type DriverBoneRest = Map<T.Object3D, T.Quaternion>;

export function captureMixamoRestPose(scene: T.Object3D): DriverBoneRest {
  const rest: DriverBoneRest = new Map();
  for (const name of [
    "Hips",
    "LeftUpLeg",
    "RightUpLeg",
    "LeftLeg",
    "RightLeg",
    "Spine",
    "Spine1",
    "Neck",
    "Head",
    "LeftArm",
    "LeftForeArm",
    "RightArm",
    "RightForeArm",
  ]) {
    const b = findMixamoBone(scene, name);
    if (b) rest.set(b, b.quaternion.clone());
  }
  return rest;
}

const POSE_PARAMS: Record<
  PoseType,
  {
    thighPitch: number;
    kneeSpread: number;
    kneeBend: number;
    spinePitch: number;
    neckPitch: number;
    hipY: number;
    hipZ: number;
    handX: number;
    handY: number;
    handZ: number;
  }
> = {
  car_seat: {
    thighPitch: 1.66,
    kneeSpread: 0.04,
    kneeBend: -0.88,
    spinePitch: 0.08,
    neckPitch: -0.1,
    hipY: 0.04,
    hipZ: -0.01,
    handX: 0.165,
    handY: 0.36,
    handZ: -0.35,
  },
  bus_seat: {
    thighPitch: 1.54,
    kneeSpread: 0.06,
    kneeBend: -1.16,
    spinePitch: 0.04,
    neckPitch: -0.06,
    hipY: 0.04,
    hipZ: -0.01,
    handX: 0.21,
    handY: 0.34,
    handZ: -0.38,
  },
  auto_seat: {
    thighPitch: 1.52,
    kneeSpread: 0.1,
    kneeBend: -1.18,
    spinePitch: -0.04,
    neckPitch: 0.04,
    hipY: 0.03,
    hipZ: -0.01,
    handX: 0.22,
    handY: 0.28,
    handZ: -0.4,
  },
  bike_straddle: {
    thighPitch: 1.04,
    kneeSpread: 0.34,
    kneeBend: -1.18,
    spinePitch: -0.2,
    neckPitch: 0.22,
    hipY: 0.01,
    hipZ: 0,
    handX: 0.32,
    handY: 0.24,
    handZ: -0.44,
  },
  scooter_seat: {
    thighPitch: 1.5,
    kneeSpread: 0.09,
    kneeBend: -1.22,
    spinePitch: -0.08,
    neckPitch: 0.1,
    hipY: 0.02,
    hipZ: 0,
    handX: 0.26,
    handY: 0.26,
    handZ: -0.42,
  },
};

export function applyProceduralDriverPose(
  holder: T.Group,
  scene: T.Group,
  poseType: PoseType,
  restPose: DriverBoneRest,
  normalizedScale: number,
) {
  for (const [b, q] of restPose) b.quaternion.copy(q);
  scene.position.set(0, 0, 0);
  scene.rotation.set(0, Math.PI, 0);
  scene.scale.setScalar(normalizedScale);
  holder.updateWorldMatrix(true, true);

  const p = POSE_PARAMS[poseType];
  const byName = (n: string) => findMixamoBone(scene, n);
  const leftUpLeg = byName("LeftUpLeg");
  const rightUpLeg = byName("RightUpLeg");
  const leftLeg = byName("LeftLeg");
  const rightLeg = byName("RightLeg");
  const spine = byName("Spine");
  const spine1 = byName("Spine1");
  const neck = byName("Neck");
  const hips = byName("Hips");
  const leftArm = byName("LeftArm");
  const leftFore = byName("LeftForeArm");
  const leftHand = byName("LeftHand");
  const rightArm = byName("RightArm");
  const rightFore = byName("RightForeArm");
  const rightHand = byName("RightHand");

  rotBoneInRef(leftUpLeg, _axisX, p.thighPitch, holder);
  rotBoneInRef(rightUpLeg, _axisX, p.thighPitch, holder);
  rotBoneInRef(leftUpLeg, _axisY, p.kneeSpread, holder);
  rotBoneInRef(rightUpLeg, _axisY, -p.kneeSpread, holder);
  rotBoneInRef(leftLeg, _axisX, p.kneeBend, holder);
  rotBoneInRef(rightLeg, _axisX, p.kneeBend, holder);
  rotBoneInRef(spine, _axisX, p.spinePitch, holder);
  rotBoneInRef(spine1, _axisX, p.spinePitch * 0.4, holder);
  rotBoneInRef(neck, _axisX, p.neckPitch, holder);

  // Anchor hips cleanly to seat socket origin in holder-local space
  if (hips) {
    holder.updateWorldMatrix(true, true);
    const hpWorld = new T.Vector3().setFromMatrixPosition(hips.matrixWorld);
    const hpLocal = holder.worldToLocal(hpWorld);
    scene.position.set(
      -hpLocal.x,
      p.hipY - hpLocal.y,
      p.hipZ - hpLocal.z,
    );
    holder.updateWorldMatrix(true, true);
  }

  if (leftArm && leftFore && leftHand && rightArm && rightFore && rightHand) {
    holder.updateWorldMatrix(true, true);
    holder.getWorldQuaternion(_qRef);
    _vTargetL.set(-p.handX, p.handY, p.handZ).applyMatrix4(holder.matrixWorld);
    _vTargetR.set(p.handX, p.handY, p.handZ).applyMatrix4(holder.matrixWorld);
    _vPoleL.set(-0.55, -0.82, 0.25).applyQuaternion(_qRef).normalize();
    _vPoleR.set(0.55, -0.82, 0.25).applyQuaternion(_qRef).normalize();
    solveTwoBoneArmIK(leftArm, leftFore, leftHand, "left", _vTargetL, _vPoleL, 1, 1.8);
    solveTwoBoneArmIK(rightArm, rightFore, rightHand, "right", _vTargetR, _vPoleR, 1, 1.8);
  }
  holder.updateWorldMatrix(true, true);
}

export class DriverModelRegistry {
  private readonly loaded = new Map<DriverTypeId, NormalizedDriverTemplate>();
  private readonly pending = new Map<
    DriverTypeId,
    Promise<NormalizedDriverTemplate>
  >();

  registerTemplate(template: NormalizedDriverTemplate) {
    this.loaded.set(template.id, template);
  }

  get(id: DriverTypeId): NormalizedDriverTemplate | undefined {
    return this.loaded.get(id);
  }

  hasAll(): boolean {
    return DRIVER_TYPES.every((id) => this.loaded.has(id));
  }

  load(id: DriverTypeId): Promise<NormalizedDriverTemplate> {
    const existing = this.loaded.get(id);
    if (existing) return Promise.resolve(existing);
    const inFlight = this.pending.get(id);
    if (inFlight) return inFlight;

    const cfg = DRIVER_CONFIGS[id];
    const role: CharacterRole = id === "city_girl" ? "girl" : "boy";
    const task = (async () => {
      // Reuse the single deduplicated city-girl/city-boy GLB + girl/boy GPU material
      // cache shared with Crowd.ts and TrafficDrivers.ts (zero duplicate fetches/textures).
      const city = await loadCityCharacterGltf(role);
      const scene = city.scene;
      const dstSkinned = scene.getObjectByProperty(
        "isSkinnedMesh",
        true,
      ) as T.SkinnedMesh | undefined;
      const sharedMaterial = city.sharedMaterial;

      scene.updateMatrixWorld(true);
      const box = new T.Box3().setFromObject(scene, true);
      const rawH = Math.max(0.1, box.max.y - box.min.y);
      const normalizedScale = cfg.targetHeight / rawH;
      const boneCount = dstSkinned?.skeleton?.bones.length ?? 0;

      const template: NormalizedDriverTemplate = {
        id,
        config: cfg,
        scene,
        hasSkin: !!dstSkinned?.skeleton,
        boneCount,
        embeddedClips: [],
        normalizedScale,
        sharedMaterial,
      };
      this.loaded.set(id, template);
      return template;
    })().finally(() => {
      this.pending.delete(id);
    });

    this.pending.set(id, task);
    return task;
  }

  async preloadAll(): Promise<Map<DriverTypeId, NormalizedDriverTemplate>> {
    await Promise.all(DRIVER_TYPES.map((id) => this.load(id)));
    return this.loaded;
  }
}

export const driverModelRegistry = new DriverModelRegistry();
