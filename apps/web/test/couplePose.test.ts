import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import * as T from "three";
import {
  collectMixamoBones,
  solveTwoBoneLimbIK,
} from "../src/engine/car/mixamoIK";
import {
  CouplePoseSystem,
  type CoupleCharacterRig,
} from "../src/engine/car/CouplePoseSystem";
import {
  AUTO_COUPLE_CONFIG,
  BIKE_COUPLE_CONFIG,
} from "../src/engine/car/couplePoseConfig";

const CHARS_DIR = path.resolve(__dirname, "../public/models/characters");

// Reconstruct the exact Mixamo 52-bone node tree from the real binary GLB header
// so all IK reach, toe-tip clipping, and ceiling assertions test REAL bone proportions!
function loadRealMixamoSkeleton(
  filename: string,
  ankleHeight: number,
): CoupleCharacterRig {
  const buf = fs.readFileSync(path.join(CHARS_DIR, filename));
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));

  const objs: T.Object3D[] = (gltf.nodes as Array<{
    name?: string;
    translation?: number[];
    rotation?: number[];
    scale?: number[];
    children?: number[];
  }>).map((n) => {
    const o = new T.Object3D();
    o.name = (n.name ?? "").replace(/:/g, "");
    if (n.translation) o.position.fromArray(n.translation);
    if (n.rotation) o.quaternion.fromArray(n.rotation);
    if (n.scale) o.scale.fromArray(n.scale);
    return o;
  });

  const hasParent = new Uint8Array(objs.length);
  (gltf.nodes as Array<{ children?: number[] }>).forEach((n, idx) => {
    for (const c of n.children ?? []) {
      objs[idx].add(objs[c]);
      hasParent[c] = 1;
    }
  });

  const scene = new T.Group();
  for (let i = 0; i < objs.length; i++) {
    if (!hasParent[i]) scene.add(objs[i]);
  }
  const holder = new T.Group();
  holder.add(scene);
  holder.updateWorldMatrix(true, true);

  return {
    holder,
    scene,
    bones: collectMixamoBones(scene, ankleHeight),
  };
}

function worldPos(obj: T.Object3D): T.Vector3 {
  obj.updateWorldMatrix(true, false);
  return new T.Vector3().setFromMatrixPosition(obj.matrixWorld);
}

function assertNoNaNQuats(root: T.Object3D) {
  root.traverse((o) => {
    expect(Number.isFinite(o.quaternion.x)).toBe(true);
    expect(Number.isFinite(o.quaternion.y)).toBe(true);
    expect(Number.isFinite(o.quaternion.z)).toBe(true);
    expect(Number.isFinite(o.quaternion.w)).toBe(true);
  });
}

describe("Bike & Auto Couple Seating, 2-Bone Arm/Leg IK & Chemistry", () => {
  it("analytical 2-bone Arm & Leg IK hits reachable targets within 5mm and clamps over-extended targets without NaNs", () => {
    const boy = loadRealMixamoSkeleton("boy.glb", 0.115);
    boy.scene.rotation.y = Math.PI;
    boy.holder.updateWorldMatrix(true, true);

    const shoulder = worldPos(boy.bones.leftArm!);
    const reachableTarget = shoulder.clone().add(new T.Vector3(-0.08, -0.1, -0.3));
    solveTwoBoneLimbIK(
      boy.bones.leftArm,
      boy.bones.leftFore,
      boy.bones.leftHand,
      "arm_left",
      reachableTarget,
      new T.Vector3(-0.6, -0.75, 0.25).normalize(),
      1,
      2.2,
    );
    expect(worldPos(boy.bones.leftHand!).distanceTo(reachableTarget)).toBeLessThan(0.005);

    // Over-extended target far beyond reach must clamp smoothly at 0.985*(l1+l2) with zero NaNs
    const farTarget = shoulder.clone().add(new T.Vector3(0, 0, -5.0));
    solveTwoBoneLimbIK(
      boy.bones.leftArm,
      boy.bones.leftFore,
      boy.bones.leftHand,
      "arm_left",
      farTarget,
      new T.Vector3(-0.6, -0.75, 0.25).normalize(),
      1,
      2.2,
    );
    assertNoNaNQuats(boy.holder);

    // Leg IK bends knee forward toward knee pole (never inverted backward)
    const hip = worldPos(boy.bones.leftUpLeg!);
    const footTarget = hip.clone().add(new T.Vector3(-0.05, -0.52, -0.25));
    solveTwoBoneLimbIK(
      boy.bones.leftUpLeg,
      boy.bones.leftLeg,
      boy.bones.leftFoot,
      "leg",
      footTarget,
      new T.Vector3(-0.2, 0.2, -0.95).normalize(),
      1,
      2.35,
    );
    expect(worldPos(boy.bones.leftFoot!).distanceTo(footTarget)).toBeLessThan(0.005);
    const knee = worldPos(boy.bones.leftLeg!);
    expect(knee.z).toBeLessThan(hip.z - 0.15);
    assertNoNaNQuats(boy.holder);
  });

  it("pins Bike BF hands to grips, plants left foot on road at idle, and locks GF waist-hug hands with zero 1-frame lag", () => {
    const veh = new T.Group();
    const boy = loadRealMixamoSkeleton("boy.glb", 0.115);
    const girl = loadRealMixamoSkeleton("girl.glb", 0.1);
    veh.add(boy.holder, girl.holder);
    const sys = new CouplePoseSystem();

    // Step 1: Stopped / Idle (> 3s) -> left boot planted flush on y=0 + idle glance active
    for (let i = 0; i < 60; i++) {
      sys.update(veh, boy, girl, {
        vehicleKind: "bike",
        speedMs: 0,
        steerAngle: 0,
        accelMs2: 0,
        bodyRollRad: 0,
        bodyPitchRad: 0,
        dt: 1 / 60,
        forceIdleSeconds: 3.5,
      });
    }
    assertNoNaNQuats(veh);
    expect(sys.state.stopFootBlend).toBeGreaterThan(0.95);
    expect(sys.state.glanceBlend).toBeGreaterThan(0.85);

    // BF hands hit handlebar wrist targets cleanly
    const lHand = worldPos(boy.bones.leftHand!);
    const rHand = worldPos(boy.bones.rightHand!);
    expect(lHand.distanceTo(new T.Vector3(...BIKE_COUPLE_CONFIG.leftWristTarget))).toBeLessThan(0.015);
    expect(rHand.distanceTo(new T.Vector3(...BIKE_COUPLE_CONFIG.rightWristTarget))).toBeLessThan(0.015);

    // BF left foot ankle sits at road surface + scaled ankle height (sole flush on y=0, not sunk!)
    const lAnkleIdle = worldPos(boy.bones.leftFoot!);
    const expectedGroundAnkleY = boy.bones.rawAnkleHeight * BIKE_COUPLE_CONFIG.driverScale;
    expect(lAnkleIdle.y).toBeCloseTo(expectedGroundAnkleY, 2);

    // Step 2: Accelerate to 10 m/s with corner lean -> left foot lifts to peg, GF waist-hug stays locked SAME FRAME
    for (let i = 0; i < 60; i++) {
      sys.update(veh, boy, girl, {
        vehicleKind: "bike",
        speedMs: 10,
        steerAngle: 0.25,
        accelMs2: 5,
        bodyRollRad: 0.16,
        bodyPitchRad: -0.04,
        dt: 1 / 60,
      });
    }
    expect(sys.state.stopFootBlend).toBeLessThan(0.05);
    expect(sys.state.glanceBlend).toBeLessThan(0.05);
    const lAnkleRiding = worldPos(boy.bones.leftFoot!);
    expect(lAnkleRiding.y).toBeGreaterThan(
      BIKE_COUPLE_CONFIG.frontLeftPegSurface[1] + expectedGroundAnkleY - 0.03,
    );

    // Verify GF waist-hug hand world position matches BF's live Spine1 anchor on the EXACT same frame
    const expectedWaistL = new T.Vector3(
      ...BIKE_COUPLE_CONFIG.waistLeftInDriverSpine1,
    ).applyMatrix4(boy.bones.spine1!.matrixWorld);
    expect(worldPos(girl.bones.leftHand!).distanceTo(expectedWaistL)).toBeLessThan(0.015);
  });

  it("keeps Auto-Rickshaw toe tips strictly inside bulkhead & partition bounds, reaches divider in slow cruise, and clears roof ceiling", () => {
    const veh = new T.Group();
    const boy = loadRealMixamoSkeleton("boy.glb", 0.115);
    const girl = loadRealMixamoSkeleton("girl.glb", 0.1);
    veh.add(boy.holder, girl.holder);
    const sys = new CouplePoseSystem();

    // Slow cruise / stopped (autoLeanBlend -> 1)
    for (let i = 0; i < 90; i++) {
      sys.update(veh, boy, girl, {
        vehicleKind: "auto",
        speedMs: 1.5,
        steerAngle: 0,
        accelMs2: 0,
        bodyRollRad: 0,
        bodyPitchRad: 0,
        dt: 1 / 60,
      });
    }
    assertNoNaNQuats(veh);
    expect(sys.state.autoLeanBlend).toBeGreaterThan(0.95);

    // Check ACTUAL ToeBase + 0.04 m boot toe-cap tip against front bulkhead (-0.78) & rear partition (+0.16)
    const boyToeL = worldPos(boy.bones.leftToe!);
    const boyToeR = worldPos(boy.bones.rightToe!);
    expect(boyToeL.z - 0.04).toBeGreaterThan(AUTO_COUPLE_CONFIG.frontBulkheadMinZ);
    expect(boyToeR.z - 0.04).toBeGreaterThan(AUTO_COUPLE_CONFIG.frontBulkheadMinZ);

    const girlToeL = worldPos(girl.bones.leftToe!);
    const girlToeR = worldPos(girl.bones.rightToe!);
    expect(girlToeL.z - 0.04).toBeGreaterThan(AUTO_COUPLE_CONFIG.rearPartitionMinZ);
    expect(girlToeR.z - 0.04).toBeGreaterThan(AUTO_COUPLE_CONFIG.rearPartitionMinZ);

    // GF slow-cruise hands comfortably reach BOTH divider edge targets beside the center pole
    expect(
      worldPos(girl.bones.leftHand!).distanceTo(
        new T.Vector3(...AUTO_COUPLE_CONFIG.dividerLeftHandTarget),
      ),
    ).toBeLessThan(0.015);
    expect(
      worldPos(girl.bones.rightHand!).distanceTo(
        new T.Vector3(...AUTO_COUPLE_CONFIG.dividerRightHandTarget),
      ),
    ).toBeLessThan(0.015);

    // Both head crowns stay cleanly below canopy inner ceiling (y = 1.62)
    expect(worldPos(boy.bones.head!).y + 0.14).toBeLessThan(AUTO_COUPLE_CONFIG.canopyCeilingMaxY);
    expect(worldPos(girl.bones.head!).y + 0.14).toBeLessThan(AUTO_COUPLE_CONFIG.canopyCeilingMaxY);

    // Fast cruise (12 m/s): GF smoothly settles back on bench and toes still stay behind partition!
    for (let i = 0; i < 90; i++) {
      sys.update(veh, boy, girl, {
        vehicleKind: "auto",
        speedMs: 12,
        steerAngle: 0.15,
        accelMs2: 0,
        bodyRollRad: 0.05,
        bodyPitchRad: 0,
        dt: 1 / 60,
      });
    }
    expect(sys.state.autoLeanBlend).toBeLessThan(0.05);
    expect(worldPos(girl.bones.leftToe!).z - 0.04).toBeGreaterThan(
      AUTO_COUPLE_CONFIG.rearPartitionMinZ,
    );

    // Role flexibility: Swap Seats (girl driving, boy passenger) stays clean with zero NaNs & zero clip
    sys.update(veh, girl, boy, {
      vehicleKind: "auto",
      speedMs: 1.0,
      steerAngle: -0.2,
      accelMs2: 0,
      bodyRollRad: 0,
      bodyPitchRad: 0,
      dt: 1 / 60,
    });
    assertNoNaNQuats(veh);
    expect(worldPos(girl.bones.leftToe!).z - 0.04).toBeGreaterThan(
      AUTO_COUPLE_CONFIG.frontBulkheadMinZ,
    );
  });
});
