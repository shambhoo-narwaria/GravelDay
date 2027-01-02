import * as T from "three";
import {
  cloneCharacterScene,
  findMixamoBone,
  solveTwoBoneArmIK,
  type CharacterRole,
} from "./CharacterActor";
import { BORROWED_CABINS } from "../car/CabinOccupants";
import type { TrafficGlbSlot } from "./Traffic";
import type { Driver } from "./TrafficFlow";

const OUTFIT_COLORS = [
  0xffa370, 0x65bed2, 0xe7dac7, 0xca6379, 0x739bea, 0x97c988, 0x746c84,
  0xe3ac39,
];
const PATROL_UNIFORM = 0x1a2c4e;
const MAX_DRIVERS = 64;

const _axisX = new T.Vector3(1, 0, 0);
const _axisY = new T.Vector3(0, 1, 0);
const _qParent = new T.Quaternion();
const _qWorld = new T.Quaternion();
const _qDelta = new T.Quaternion();
const _vTargetL = new T.Vector3();
const _vTargetR = new T.Vector3();
const _vPoleL = new T.Vector3();
const _vPoleR = new T.Vector3();

function rotBone(bone: T.Object3D | undefined, axis: T.Vector3, rad: number) {
  if (!bone?.parent || Math.abs(rad) < 1e-6) return;
  bone.updateWorldMatrix(true, false);
  bone.parent.getWorldQuaternion(_qParent);
  bone.getWorldQuaternion(_qWorld);
  _qDelta.setFromAxisAngle(axis, rad);
  _qWorld.premultiply(_qDelta);
  bone.quaternion.copy(_qParent.invert().multiply(_qWorld));
  bone.updateMatrixWorld(true);
}

// Pose a 52-bone city-boy/city-girl skeleton cleanly into either a seated car driver
// (row 0) or straddling motorcycle/scooter rider (row 1), anchored at local hips (0,0,0) facing -Z.
function poseDriverSkeleton(
  scene: T.Group,
  restPose: Map<T.Object3D, T.Quaternion>,
  isDriverBoy: boolean,
  straddle: boolean,
) {
  for (const [b, q] of restPose) b.quaternion.copy(q);
  scene.position.set(0, 0, 0);
  scene.rotation.set(0, Math.PI, 0);
  scene.scale.setScalar(isDriverBoy ? 0.88 : 0.85);
  scene.updateMatrixWorld(true);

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

  if (straddle) {
    rotBone(leftUpLeg, _axisX, 1.04);
    rotBone(rightUpLeg, _axisX, 1.04);
    rotBone(leftUpLeg, _axisY, 0.34);
    rotBone(rightUpLeg, _axisY, -0.34);
    rotBone(leftLeg, _axisX, -1.18);
    rotBone(rightLeg, _axisX, -1.18);
    rotBone(spine, _axisX, -0.18);
    rotBone(spine1, _axisX, -0.06);
    rotBone(neck, _axisX, 0.22);
  } else {
    rotBone(leftUpLeg, _axisX, 1.66);
    rotBone(rightUpLeg, _axisX, 1.66);
    rotBone(leftUpLeg, _axisY, 0.04);
    rotBone(rightUpLeg, _axisY, -0.04);
    rotBone(leftLeg, _axisX, -0.88);
    rotBone(rightLeg, _axisX, -0.88);
    rotBone(spine, _axisX, 0.08);
    rotBone(spine1, _axisX, 0.04);
    rotBone(neck, _axisX, -0.1);
  }

  if (hips) {
    scene.updateMatrixWorld(true);
    const hp = new T.Vector3().setFromMatrixPosition(hips.matrixWorld);
    scene.position.set(-hp.x, (straddle ? 0.01 : 0.04) - hp.y, (straddle ? 0 : -0.01) - hp.z);
    scene.updateMatrixWorld(true);
  }

  if (leftArm && leftFore && leftHand && rightArm && rightFore && rightHand) {
    if (straddle) {
      _vTargetL.set(-0.31, 0.23, -0.44);
      _vTargetR.set(0.31, 0.23, -0.44);
    } else {
      _vTargetL.set(-0.165, 0.36, -0.35);
      _vTargetR.set(0.165, 0.36, -0.35);
    }
    _vPoleL.set(-0.55, -0.82, 0.25).normalize();
    _vPoleR.set(0.55, -0.82, 0.25).normalize();
    solveTwoBoneArmIK(leftArm, leftFore, leftHand, "left", _vTargetL, _vPoleL, 1, 1.8);
    solveTwoBoneArmIK(rightArm, rightFore, rightHand, "right", _vTargetR, _vPoleR, 1, 1.8);
  }
  scene.updateMatrixWorld(true);
}

async function bakeDriverModel(role: CharacterRole) {
  const { scene } = await cloneCharacterScene(role, true);
  const mesh = scene.getObjectByProperty(
    "isSkinnedMesh",
    true,
  ) as T.SkinnedMesh;
  const { bones, boneInverses } = mesh.skeleton;
  const restPose = new Map<T.Object3D, T.Quaternion>();
  for (const b of bones) restPose.set(b, b.quaternion.clone());

  // 2 rows in poseAtlas: row 0 = seated car driver, row 1 = straddling bike/scooter rider
  const rows = 2;
  const matrices = new Float32Array(16 * bones.length * rows);
  const m = new T.Matrix4();
  const rootInv = new T.Matrix4();

  for (let r = 0; r < rows; r++) {
    poseDriverSkeleton(scene, restPose, role === "boy", r === 1);
    // Keep baked geometry in hips-anchored car-seat space (including scene position/rotation/scale)
    rootInv.identity();
    bones.forEach((bone, i) =>
      m
        .multiplyMatrices(bone.matrixWorld, boneInverses[i])
        .multiply(mesh.bindMatrix)
        .toArray(matrices, (r * bones.length + i) * 16),
    );
  }

  const texture = new T.DataTexture(
    matrices,
    bones.length * 4,
    rows,
    T.RGBAFormat,
    T.FloatType,
  );
  texture.needsUpdate = true;

  const material = new T.MeshLambertMaterial({ side: T.DoubleSide });
  const poseRow = new T.InstancedBufferAttribute(
    new Float32Array(MAX_DRIVERS),
    1,
  ).setUsage(T.DynamicDrawUsage);
  const geometry = mesh.geometry.clone();
  geometry.setAttribute("poseRow", poseRow);
  const diffuse = (mesh.material as T.MeshStandardMaterial).map;

  material.onBeforeCompile = (s) => {
    s.uniforms.poseAtlas = { value: texture };
    s.uniforms.outfit = { value: diffuse };
    s.vertexShader =
      `
   uniform highp sampler2D poseAtlas;
   uniform highp sampler2D outfit;
   attribute vec4 skinIndex;
   attribute vec4 skinWeight;
   attribute float poseRow;
   mat4 pose(float joint){
     int x=int(joint)*4; int y=int(poseRow);
     return mat4(texelFetch(poseAtlas,ivec2(x,y),0),texelFetch(poseAtlas,ivec2(x+1,y),0),texelFetch(poseAtlas,ivec2(x+2,y),0),texelFetch(poseAtlas,ivec2(x+3,y),0));
   }
  ` +
      s.vertexShader
        .replace(
          "#include <beginnormal_vertex>",
          `
    mat4 skin=pose(skinIndex.x)*skinWeight.x+pose(skinIndex.y)*skinWeight.y+pose(skinIndex.z)*skinWeight.z+pose(skinIndex.w)*skinWeight.w;
    vec3 objectNormal=mat3(skin)*normal;
  `,
        )
        .replace(
          "#include <begin_vertex>",
          "vec3 transformed=(skin*vec4(position,1.)).xyz;",
        )
        .replace(
          "#include <color_vertex>",
          `
     vec3 fabric=textureLod(outfit,uv,1.5).rgb;
     float coat=smoothstep(.83,.94,position.y)*(1.-smoothstep(1.32,1.45,position.y));
     vColor.rgb=mix(fabric*1.6+.018,instanceColor*(.175+dot(fabric,vec3(.5,1.45,.35))),coat*.9);
   `,
        );
  };

  const batch = new T.InstancedMesh(geometry, material, MAX_DRIVERS);
  batch.name = "Traffic drivers · " + role;
  batch.frustumCulled = false;
  batch.setColorAt(0, new T.Color(0xffffff));
  batch.instanceColor!.setUsage(T.DynamicDrawUsage);
  batch.count = 0;
  batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
  return { batch, texture, poseRow };
}

type DriverBatch = Awaited<ReturnType<typeof bakeDriverModel>>;

export function driverSeedOf(v: Driver): number {
  return Math.abs(Math.imul(v.paint + 3, 2654435761) ^ Math.round(v.cruise * 100));
}

export function driverOutfitColor(seed: number, isPatrol: boolean): number {
  if (isPatrol) return PATROL_UNIFORM;
  return OUTFIT_COLORS[(seed * 3 + Math.floor(seed / 4)) % OUTFIT_COLORS.length];
}

// Renders live NPC drivers inside every moving street vehicle (and riding every moving
// rider-free motorcycle/scooter) in just 2 GPU draw calls using city-boy.glb & city-girl.glb.
export class TrafficDrivers {
  private models: DriverBatch[] = [];
  private live = true;
  private loading = false;
  private matVeh = new T.Matrix4();
  private matSeat = new T.Matrix4();
  private matLean = new T.Matrix4();
  private color = new T.Color();

  constructor(private parent: T.Group) {}

  begin() {
    if (!this.loading && typeof window !== "undefined") {
      this.loading = true;
      for (const role of ["boy", "girl"] as const) {
        void bakeDriverModel(role)
          .then((model) => {
            if (!this.live) {
              this.releaseBatch(model);
              return;
            }
            if (role === "boy") this.models.unshift(model);
            else this.models.push(model);
            this.parent.add(model.batch);
          })
          .catch((err) => {
            if (import.meta.env.DEV)
              console.warn("Traffic driver rig load failed", err);
          });
      }
    }
    for (const m of this.models) m.batch.count = 0;
  }

  add(v: Driver, slot: TrafficGlbSlot, lean = 0) {
    if (!this.models.length || v.parked || v.driverEjected) return;
    const layout = BORROWED_CABINS[slot];
    if (!layout) return;
    const seed = v.driverSeed ?? driverSeedOf(v);
    // Respect locked driverGender weights from vehicleRegistryConfig (patrol stays uniformed)
    const modelIdx =
      v.role === "patrol"
        ? 0
        : v.driverGender === "city_girl"
          ? Math.min(1, this.models.length - 1)
          : v.driverGender === "city_boy"
            ? 0
            : slot === "bus" || slot === "auto"
              ? 0
              : seed % this.models.length;
    const { batch, poseRow } = this.models[modelIdx];
    if (batch.count >= MAX_DRIVERS) return;

    const dx = layout.driverX ?? -layout.seatX;
    const dy = layout.seatY;
    const dz = layout.seatZ;
    const s = layout.scale;

    this.matVeh.makeRotationY(-v.yaw);
    if (v.pitch) this.matVeh.multiply(this.matLean.makeRotationX(v.pitch));
    if (lean) this.matVeh.multiply(this.matLean.makeRotationZ(lean));
    this.matVeh.setPosition(v.x, (v.y ?? 0) + 0.03, v.z);

    this.matSeat.makeScale(s, s, s).setPosition(dx, dy, dz);
    this.matVeh.multiply(this.matSeat);

    const idx = batch.count++;
    batch.setMatrixAt(idx, this.matVeh);
    batch.setColorAt(
      idx,
      this.color.setHex(driverOutfitColor(seed, v.role === "patrol")),
    );
    poseRow.setX(idx, layout.straddle ? 1 : 0);
  }

  end() {
    for (const { batch, poseRow } of this.models) {
      batch.visible = batch.count > 0;
      if (!batch.visible) continue;
      batch.instanceMatrix.needsUpdate = true;
      poseRow.needsUpdate = true;
      if (batch.instanceColor) batch.instanceColor.needsUpdate = true;
    }
  }

  private releaseBatch({ batch, texture }: DriverBatch) {
    batch.removeFromParent();
    batch.dispose();
    batch.geometry.dispose();
    batch.material.dispose();
    texture.dispose();
  }

  dispose() {
    this.live = false;
    for (const m of this.models) this.releaseBatch(m);
    this.models.length = 0;
  }
}
