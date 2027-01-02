import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import * as T from "three";
import { spawn } from "@gravelday/shared";
import {
  findMixamoBone,
  makeInPlaceClip,
  matchAnimationClip,
  solveTwoBoneArmIK,
  stepCompanionAI,
} from "../src/engine/freeRoam/CharacterActor";
import {
  BORROWED_CABINS,
  HERO_CABIN,
  poseSeatedGlb,
} from "../src/engine/car/CabinOccupants";
import { CameraRig } from "../src/engine/CameraRig";
import {
  CAFE_NARWARIA_SPOT,
  findSafeDoorSpot,
  OnFootController,
} from "../src/engine/freeRoam/OnFootController";
import { Blocks, type Loaded } from "../src/engine/freeRoam/FreeRoamPhysics";
import type { Atlas } from "../src/engine/freeRoam/mapData";
import type { Driver } from "../src/engine/freeRoam/TrafficFlow";
import { nightlife } from "../src/engine/freeRoam/nightlife";

const mockAtlas = {
  manifest: {
    boundsM: { minX: -2000, maxX: 2000, minZ: -2000, maxZ: 9000 },
    heroes: [],
    tileSize: 256,
    availableTiles: [],
  },
  overview: { roads: [], lakes: [], labels: [] },
} as unknown as Atlas;

describe("GTA-style On-Foot Mode & Companion AI", () => {
  it("bundles matching rigged Photoreal GLB couple and shared Mixamo skeletal locomotion clips", () => {
    for (const file of ["boy.glb", "girl.glb"]) {
      const buf = readFileSync("public/models/characters/" + file);
      expect(buf.subarray(0, 4).toString("utf8")).toBe("glTF");
      const jsonLen = buf.readUInt32LE(12);
      const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));
      expect((gltf.skins ?? []).length).toBeGreaterThanOrEqual(1);
      const boneNames = (gltf.nodes ?? []).map(
        (n: { name?: string }) => n.name || "",
      );
      expect(boneNames).toContain("mixamorig:Hips");
    }

    const loadedClips: T.AnimationClip[] = [];
    for (const file of ["idle.glb", "walk.glb", "run.glb", "emote.glb"]) {
      const buf = readFileSync("public/models/characters/anims/" + file);
      expect(buf.subarray(0, 4).toString("utf8")).toBe("glTF");
      const jsonLen = buf.readUInt32LE(12);
      const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));
      expect((gltf.animations ?? []).length).toBeGreaterThanOrEqual(1);
      for (const a of gltf.animations) {
        loadedClips.push(new T.AnimationClip(a.name, 1, []));
      }
    }
    expect(matchAnimationClip(loadedClips, "idle")?.name).toBe("standing_idle");
    expect(matchAnimationClip(loadedClips, "walk", "boy")?.name).toBe(
      "standard_walk",
    );
    expect(matchAnimationClip(loadedClips, "walk", "girl")?.name).toBe(
      "standard_walk",
    );
    expect(matchAnimationClip(loadedClips, "run")?.name).toBe("jogging");
    expect(matchAnimationClip(loadedClips, "emote")?.name).toBe(
      "two_hand_wave",
    );
  });

  it("preserves vertical hip bounce on in-place clips while stripping forward root-motion drift", () => {
    const inPlace = new T.AnimationClip("jogging", 1, [
      new T.VectorKeyframeTrack(
        "mixamorig:Hips.position",
        [0, 0.5, 1],
        [0, 0, -0.99, 0.03, 0.02, -0.89, 0, 0, -0.99],
      ),
    ]);
    const cleanInPlace = makeInPlaceClip(inPlace);
    // Vertical Z bounce (-0.99 -> -0.89 -> -0.99) must NOT be flattened
    expect(cleanInPlace.tracks[0].values[5]).toBeCloseTo(-0.89, 5);

    const drifting = new T.AnimationClip("root_run", 1, [
      new T.VectorKeyframeTrack(
        "mixamorig:Hips.position",
        [0, 0.5, 1],
        [0, 0, -0.99, 0, 1.5, -0.89, 0, 3.0, -0.99],
      ),
    ]);
    const cleanDrift = makeInPlaceClip(drifting);
    // Forward Y drift (0 -> 3.0) is stripped while Z bounce stays intact
    expect(cleanDrift.tracks[0].values[7]).toBeCloseTo(0, 5);
    expect(cleanDrift.tracks[0].values[5]).toBeCloseTo(-0.89, 5);
  });

  it("picks a safe door exit spot and falls back when the preferred side is blocked", () => {
    const car = { x: 10, z: 20, yaw: 0 };
    const open = findSafeDoorSpot(car, 1, () => false);
    expect(open.x).toBeGreaterThan(car.x + 1);

    // Block right side (+X) -> falls back to left side (-X)
    const fallback = findSafeDoorSpot(car, 1, (x) => x > car.x);
    expect(fallback.x).toBeLessThan(car.x - 1);
  });

  it("keeps braking, airborne movement and both landings stable across frame rates", () => {
    const simulate = (hz: number) => {
      const ctrl = new OnFootController(
        new T.Group(),
        mockAtlas.manifest.boundsM,
        false,
      );
      const car = spawn({
        x: 0,
        z: 0,
        y: 0,
        h: 0,
        bank: 0,
        width: 10,
        curve: 0,
      });
      const loaded = new Map<string, Loaded>();
      ctrl.exitCar(car, loaded);
      const advance = (seconds: number, moveY: number) => {
        for (let i = 0; i < Math.round(hz * seconds); i++)
          ctrl.step(
            1 / hz,
            { moveX: 0, moveY, sprint: true },
            car,
            loaded,
            [],
            [],
            mockAtlas,
          );
      };
      advance(1.2, 0);
      advance(1, 1);
      const start = ctrl.boy.z;
      let landings = 0;
      ctrl.onLand = () => landings++;
      ctrl.jump();
      advance(0.3, 0);
      expect(ctrl.boy.z).toBeLessThan(start - 0.8);
      for (const actor of [ctrl.boyActor, ctrl.girlActor])
        expect(actor.root.position.y).toBeGreaterThan(0.18);
      advance(0.7, 0);
      expect(landings).toBe(1);
      expect(ctrl.boyActor.root.position.y).toBe(0);
      expect(ctrl.girlActor.root.position.y).toBe(0);
      expect(ctrl.boy.speed).toBeLessThan(0.02);
      return ctrl.boy.z;
    };
    expect(Math.abs(simulate(30) - simulate(60))).toBeLessThan(0.06);
  });

  it("matches ground cadence and sprint distance on 30/60 Hz and stops at walls", () => {
    const run = (hz: number, sprint: boolean) => {
      const ctrl = new OnFootController(
        new T.Group(),
        mockAtlas.manifest.boundsM,
        false,
      );
      const car = spawn({
        x: 0,
        z: 0,
        y: 0,
        h: 0,
        bank: 0,
        width: 10,
        curve: 0,
      });
      const tiles = new Map();
      ctrl.exitCar(car, tiles);
      const advance = (sec: number, moveY: number) => {
        for (let i = 0; i < hz * sec; i++)
          ctrl.step(
            1 / hz,
            { moveX: 0, moveY, sprint },
            car,
            tiles,
            [],
            [],
            mockAtlas,
          );
      };
      advance(2, 0);
      let steps = 0;
      ctrl.onFootstep = () => steps++;
      advance(4, 1);
      const distance = -ctrl.boy.z;
      expect(
        Math.hypot(ctrl.girl.x - ctrl.boy.x, ctrl.girl.z - ctrl.boy.z),
      ).toBeLessThan(3);
      const before = steps;
      ctrl.resolveCollision = () => ({ x: ctrl.boy.x, z: ctrl.boy.z });
      advance(1, 1);
      expect(ctrl.boy.speed).toBe(0);
      expect(steps).toBe(before);
      ctrl.dispose();
      return { distance, steps };
    };
    for (const sprint of [false, true]) {
      const a = run(30, sprint),
        b = run(60, sprint);
      expect(a.distance).toBeCloseTo(b.distance, 4);
      expect(a.steps).toBe(b.steps);
      console.log(sprint ? "sprint" : "walk", a, b);
    }
  });

  it("prevents high-speed exit, walks with companion AI, detects parked cars and Cafe Narwaria", () => {
    const root = new T.Group();
    const ctrl = new OnFootController(root, mockAtlas.manifest.boundsM, false);
    const car = spawn({ x: 0, z: 0, y: 0, h: 0, bank: 0, width: 10, curve: 0 });
    const loaded = new Map<string, Loaded>();

    // Cannot exit at 60 km/h
    car.speedKmh = 60;
    expect(ctrl.exitCar(car, loaded)).toBe(false);

    // Exit cleanly when stopped — start from the two cabin seats
    car.speedKmh = 0;
    expect(ctrl.exitCar(car, loaded)).toBe(true);
    expect(ctrl.active).toBe(true);
    const spawnGap = Math.hypot(
      ctrl.boy.x - ctrl.girl.x,
      ctrl.boy.z - ctrl.girl.z,
    );
    expect(spawnGap).toBeGreaterThanOrEqual(0.6);
    expect(spawnGap).toBeLessThan(1.2);

    expect(ctrl.phase).toBe("exiting");
    for (let i = 0; i < 68; i++)
      ctrl.step(
        1 / 60,
        { moveX: 0, moveY: 0, sprint: false },
        car,
        loaded,
        [],
        [],
        mockAtlas,
      );
    expect(ctrl.phase).toBe("on_foot");
    // Stroll forward for 2 seconds without sprint -> natural walking speed (~2.75 m/s, NOT auto-sprint!)
    let steps = 0;
    ctrl.onFootstep = () => steps++;
    const startZ = ctrl.boy.z;
    const girlStartZ = ctrl.girl.z;
    for (let i = 0; i < 120; i++) {
      ctrl.step(
        1 / 60,
        { moveX: 0, moveY: 1, sprint: false },
        car,
        loaded,
        [],
        [],
        mockAtlas,
      );
    }
    expect(ctrl.boy.speed).toBeCloseTo(2.75, 2);
    expect(ctrl.boy.speed).toBeLessThan(2.85);
    expect(ctrl.boy.z).toBeLessThan(startZ - 2.8);
    expect(ctrl.girl.z).toBeLessThan(girlStartZ - 2.5);
    const walkGap = Math.hypot(
      ctrl.boy.x - ctrl.girl.x,
      ctrl.boy.z - ctrl.girl.z,
    );
    expect(walkGap).toBeGreaterThanOrEqual(0.5);
    expect(walkGap).toBeLessThan(0.95);
    expect(ctrl.holdingHands).toBe(true);
    expect(ctrl.handHoldBlend).toBeGreaterThan(0.85);
    expect(steps).toBeGreaterThan(3);

    // Hold sprint for 1.5 seconds -> smoothly releases hands and jogs (~6.0 m/s) with comfortable spacing
    for (let i = 0; i < 90; i++) {
      ctrl.step(
        1 / 60,
        { moveX: 0, moveY: 1, sprint: true },
        car,
        loaded,
        [],
        [],
        mockAtlas,
      );
    }
    expect(ctrl.holdingHands).toBe(false);
    expect(ctrl.handHoldBlend).toBeLessThan(0.05);
    expect(ctrl.boy.speed).toBeGreaterThan(3.6);
    expect(ctrl.boy.speed).toBeCloseTo(6, 2);
    const runGap = Math.hypot(
      ctrl.boy.x - ctrl.girl.x,
      ctrl.boy.z - ctrl.girl.z,
    );
    expect(runGap).toBeGreaterThan(0.75);
    expect(runGap).toBeLessThan(1.85);

    // 360-degree camera orbit frames the couple cleanly from every angle (behind, front, left, right)
    const cam = new T.PerspectiveCamera(55, 16 / 9, 0.1, 500);
    for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      ctrl.camYaw = yaw;
      ctrl.positionCamera(cam, loaded, 1 / 60, true);
      const camDist = Math.hypot(
        cam.position.x - ctrl.boy.x,
        cam.position.z - ctrl.boy.z,
      );
      expect(camDist).toBeGreaterThan(2.0);
      expect(camDist).toBeLessThan(4.0);
    }

    // Detects nearby street-parked car for GTA-style vehicle switching
    const parkedCar = {
      kind: "car",
      x: ctrl.boy.x + 1.8,
      z: ctrl.boy.z,
      yaw: 0,
      parked: true,
      detach: () => {},
    } as unknown as Driver;
    ctrl.step(
      1 / 60,
      { moveX: 0, moveY: 0, sprint: false },
      car,
      loaded,
      [],
      [parkedCar],
      mockAtlas,
    );
    expect(ctrl.nearbyCar?.kind).toBe("parked");

    // Detects Cafe Narwaria & Church Street venues when standing outside them
    ctrl.boy.x = CAFE_NARWARIA_SPOT.x;
    ctrl.boy.z = CAFE_NARWARIA_SPOT.z;
    ctrl.step(
      1 / 60,
      { moveX: 0, moveY: 0, sprint: false },
      car,
      loaded,
      [],
      [],
      mockAtlas,
    );
    expect(ctrl.nearbyVenue?.isCafeNarwaria).toBe(true);

    const club = nightlife[0];
    ctrl.boy.x = (club.edge[0] + club.edge[2]) * 0.5;
    ctrl.boy.z = (club.edge[1] + club.edge[3]) * 0.5;
    ctrl.step(
      1 / 60,
      { moveX: 0, moveY: 0, sprint: false },
      car,
      loaded,
      [],
      [],
      mockAtlas,
    );
    expect(ctrl.nearbyVenue?.name).toBe(club.name);

    // Building collision prevents walking inside a solid building block
    const wall = [50, 50, 60, 50, 60, 60, 50, 60];
    loaded.set("0_0", {
      data: { roads: [], buildings: [], parks: [], water: [] },
      blocks: new Blocks([wall]),
      parked: [],
      paintZones: [],
    });
    const pushed = ctrl.resolveCollision(55, 55, 0.36, loaded, car, []);
    expect(
      pushed.x < 50 || pushed.x > 60 || pushed.z < 50 || pushed.z > 60,
    ).toBe(true);

    // Companion snaps near leader after long-distance teleport
    const gf = { x: 0, z: 0, yaw: 0, speed: 0 };
    stepCompanionAI(
      gf,
      { x: 100, z: 100, yaw: 0, speed: 0 },
      1 / 60,
      (x, z) => ({ x, z }),
    );
    expect(Math.hypot(gf.x - 100, gf.z - 100)).toBeLessThan(3);

    ctrl.dispose();
  });

  it("seats the exact same boy.glb and girl.glb rigs cleanly inside the car cabin (with GLTFLoader sanitized bone names)", () => {
    const buildRigFromGlb = (file: string) => {
      const buf = readFileSync("public/models/characters/" + file);
      const jsonLen = buf.readUInt32LE(12);
      const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));
      const nodes: T.Object3D[] = gltf.nodes.map(
        (n: {
          name?: string;
          translation?: number[];
          rotation?: number[];
          scale?: number[];
        }) => {
          const o = new T.Object3D();
          // Mirror Three.js GLTFLoader sanitization: "mixamorig:Hips" -> "mixamorigHips"
          o.name = T.PropertyBinding.sanitizeNodeName(n.name || "");
          if (n.translation) o.position.fromArray(n.translation);
          if (n.rotation) o.quaternion.fromArray(n.rotation);
          if (n.scale) o.scale.fromArray(n.scale);
          return o;
        },
      );
      const roots = new Set(nodes.keys());
      gltf.nodes.forEach((n: { children?: number[] }, i: number) => {
        (n.children ?? []).forEach((c) => {
          nodes[i].add(nodes[c]);
          roots.delete(c);
        });
      });
      const scene = new T.Group();
      for (const r of roots) scene.add(nodes[r]);
      return scene;
    };

    const boyRig = poseSeatedGlb(buildRigFromGlb("boy.glb"), true, HERO_CABIN);
    const girlRig = poseSeatedGlb(
      buildRigFromGlb("girl.glb"),
      false,
      HERO_CABIN,
    );
    expect(boyRig.head).toBeTruthy();
    expect(boyRig.leftHand).toBeTruthy();
    expect(girlRig.head).toBeTruthy();

    const pos = (obj: T.Object3D | undefined) => {
      obj!.updateWorldMatrix(true, false);
      return new T.Vector3().setFromMatrixPosition(obj!.matrixWorld);
    };

    // Head height fits cleanly under cabin roof (~0.50-0.63m above seat base)
    const boyHead = pos(boyRig.head);
    const girlHead = pos(girlRig.head);
    expect(boyHead.y).toBeGreaterThan(0.45);
    expect(boyHead.y).toBeLessThan(0.65);
    expect(girlHead.y).toBeGreaterThan(0.42);
    expect(girlHead.y).toBeLessThan(0.6);

    // Knees bent forward (not standing straight down!) and feet stay above car floor
    const boyKnee = pos(findMixamoBone(boyRig.scene, "LeftLeg"));
    const boyFoot = pos(findMixamoBone(boyRig.scene, "LeftFoot"));
    expect(boyKnee.z).toBeLessThan(-0.25);
    expect(HERO_CABIN.seatY + boyFoot.y * HERO_CABIN.scale).toBeGreaterThan(
      0.18,
    );

    // Driver hands reach forward toward the steering wheel (negative Z)
    const boyLHand = pos(boyRig.leftHand);
    const boyRHand = pos(boyRig.rightHand);
    expect(boyLHand.z).toBeLessThan(-0.25);
    expect(boyRHand.z).toBeLessThan(-0.25);
    expect(boyLHand.x).toBeLessThan(-0.08);
    expect(boyRHand.x).toBeGreaterThan(0.08);

    // Girlfriend hands rest comfortably in her lap inside the passenger seat
    const girlLHand = pos(girlRig.leftHand);
    const girlRHand = pos(girlRig.rightHand);
    expect(girlLHand.y).toBeGreaterThan(0.04);
    expect(girlLHand.y).toBeLessThan(0.25);
    expect(Math.abs(girlLHand.x)).toBeLessThan(0.2);
    expect(Math.abs(girlRHand.x)).toBeLessThan(0.2);

    // Boy and girl hips align cleanly side-by-side (girl not shoved behind backrest)
    const boyHips = pos(findMixamoBone(boyRig.scene, "Hips"));
    const girlHips = pos(findMixamoBone(girlRig.scene, "Hips"));
    expect(Math.abs(boyHips.z - girlHips.z)).toBeLessThan(0.04);
    expect(Math.abs(boyHips.y - girlHips.y)).toBeLessThan(0.03);

    // Pure 1-axis Mixamo elbow bend on both seated rigs (zero forearm X/Y twist)
    const bForeE = new T.Euler().setFromQuaternion(
      boyRig.leftFore!.quaternion,
      "XYZ",
    );
    const gForeE = new T.Euler().setFromQuaternion(
      girlRig.leftFore!.quaternion,
      "XYZ",
    );
    expect(Math.abs(bForeE.x)).toBeLessThan(0.01);
    expect(Math.abs(bForeE.y)).toBeLessThan(0.01);
    expect(Math.abs(gForeE.x)).toBeLessThan(0.01);
    expect(Math.abs(gForeE.y)).toBeLessThan(0.01);
  });

  it("brings boy.RightHand and girl.LeftHand palm-to-palm via 2-bone arm IK on sanitized rigs", () => {
    const loadRig = (file: string, height: number) => {
      const buf = readFileSync("public/models/characters/" + file);
      const jsonLen = buf.readUInt32LE(12);
      const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));
      const nodes: T.Object3D[] = gltf.nodes.map(
        (n: {
          name?: string;
          translation?: number[];
          rotation?: number[];
          scale?: number[];
        }) => {
          const o = new T.Object3D();
          o.name = T.PropertyBinding.sanitizeNodeName(n.name || "");
          if (n.translation) o.position.fromArray(n.translation);
          if (n.rotation) o.quaternion.fromArray(n.rotation);
          if (n.scale) o.scale.fromArray(n.scale);
          return o;
        },
      );
      const roots = new Set(nodes.keys());
      gltf.nodes.forEach((n: { children?: number[] }, i: number) => {
        (n.children ?? []).forEach((c) => {
          nodes[i].add(nodes[c]);
          roots.delete(c);
        });
      });
      const root = new T.Group();
      const scene = new T.Group();
      for (const r of roots) scene.add(nodes[r]);
      scene.rotation.y = Math.PI;
      root.add(scene);
      root.updateMatrixWorld(true);
      const head = findMixamoBone(scene, "Head")!;
      const headY =
        new T.Vector3().setFromMatrixPosition(head.matrixWorld).y + 0.17;
      scene.scale.setScalar(height / headY);
      root.updateMatrixWorld(true);
      return { root, scene };
    };

    const boy = loadRig("boy.glb", 1.8);
    const girl = loadRig("girl.glb", 1.7);
    boy.root.position.set(0, 0, 0);
    girl.root.position.set(0.56, 0, 0.0);
    boy.root.updateMatrixWorld(true);
    girl.root.updateMatrixWorld(true);

    const boyS = new T.Vector3().setFromMatrixPosition(
      findMixamoBone(boy.scene, "RightArm")!.matrixWorld,
    );
    const girlS = new T.Vector3().setFromMatrixPosition(
      findMixamoBone(girl.scene, "LeftArm")!.matrixWorld,
    );
    const clasp = boyS.clone().add(girlS).multiplyScalar(0.5);
    clasp.y = (boyS.y + girlS.y) * 0.5 - 0.51;
    clasp.z -= 0.07;

    const boyWristTarget = clasp
      .clone()
      .add(new T.Vector3(-0.015, 0.09, 0.015));
    const girlWristTarget = clasp
      .clone()
      .add(new T.Vector3(0.015, 0.075, 0.015));

    const boyFore = findMixamoBone(boy.scene, "RightForeArm")!;
    const girlFore = findMixamoBone(girl.scene, "LeftForeArm")!;

    solveTwoBoneArmIK(
      findMixamoBone(boy.scene, "RightArm")!,
      boyFore,
      findMixamoBone(boy.scene, "RightHand")!,
      "right",
      boyWristTarget,
      new T.Vector3(0.15, -0.1, 1),
      1,
    );
    solveTwoBoneArmIK(
      findMixamoBone(girl.scene, "LeftArm")!,
      girlFore,
      findMixamoBone(girl.scene, "LeftHand")!,
      "left",
      girlWristTarget,
      new T.Vector3(-0.15, -0.1, 1),
      1,
    );

    // Pure 1-axis Z-hinge elbow flexion: ZERO sideways or axial elbow twist!
    const bForeE = new T.Euler().setFromQuaternion(boyFore.quaternion, "XYZ");
    const gForeE = new T.Euler().setFromQuaternion(girlFore.quaternion, "XYZ");
    expect(Math.abs(bForeE.x)).toBeLessThan(0.01);
    expect(Math.abs(bForeE.y)).toBeLessThan(0.01);
    expect(bForeE.z).toBeLessThan(-0.1);
    expect(Math.abs(gForeE.x)).toBeLessThan(0.01);
    expect(Math.abs(gForeE.y)).toBeLessThan(0.01);
    expect(gForeE.z).toBeGreaterThan(0.1);

    // Palms (Middle1) meet cleanly within 5cm!
    const bPalm = new T.Vector3().setFromMatrixPosition(
      findMixamoBone(boy.scene, "RightHandMiddle1")!.matrixWorld,
    );
    const gPalm = new T.Vector3().setFromMatrixPosition(
      findMixamoBone(girl.scene, "LeftHandMiddle1")!.matrixWorld,
    );
    expect(bPalm.distanceTo(gPalm)).toBeLessThan(0.05);
  });

  it("orbits 360 degrees around the car and rotates cockpit head view when dragging in drive mode", () => {
    const cam = new T.PerspectiveCamera(55, 16 / 9, 0.1, 500);
    const rig = new CameraRig(cam);
    const car = spawn({ x: 0, z: 0, y: 0, h: 0, bank: 0, width: 10, curve: 0 });
    const dummyRace = { track: { points: [] }, progress: 0 } as never;

    // Default chase camera sits behind car (+Z)
    rig.draw(car, dummyRace, 0, 0, false, 1 / 60);
    expect(cam.position.z).toBeGreaterThan(4);

    // Dragging 180 deg around the car moves camera to the front (-Z) and holds while parked
    rig.lookActive = true;
    rig.addLook(Math.PI, 0.1);
    rig.lookActive = false;
    for (let i = 0; i < 60; i++) {
      rig.draw(car, dummyRace, 0, i / 60, false, 1 / 60);
    }
    expect(cam.position.z).toBeLessThan(-4);
    expect(Math.abs(rig.lookYaw)).toBeGreaterThan(2.9);

    // Driving forward smoothly auto-recenters behind the car after the hold timer expires
    car.speedKmh = 45;
    for (let i = 0; i < 300; i++) {
      rig.draw(car, dummyRace, 0, i / 60, false, 1 / 60);
    }
    expect(Math.abs(rig.lookYaw)).toBeLessThan(0.25);
    expect(cam.position.z).toBeGreaterThan(4);

    // Cockpit mode supports looking right toward the passenger seat
    const driver = new T.Object3D();
    driver.position.set(-0.35, 1.02, 0.06);
    rig.draw(car, dummyRace, 3, 0, false, 1 / 60, driver);
    const forwardQ = cam.quaternion.clone();
    rig.addLook(Math.PI / 2, 0);
    rig.draw(car, dummyRace, 3, 0.02, false, 1 / 60, driver);
    expect(cam.quaternion.angleTo(forwardQ)).toBeGreaterThan(1.3);
  });

  it("lets players hijack any stopped or slow street traffic vehicle (bus, auto, scooter, SUV) while ignoring speeding traffic", () => {
    const root = new T.Group();
    const ctrl = new OnFootController(root, mockAtlas.manifest.boundsM, false);
    const car = spawn({ x: 0, z: 0, y: 0, h: 0, bank: 0, width: 10, curve: 0 });
    const loaded = new Map<string, Loaded>();
    car.speedKmh = 0;
    expect(ctrl.exitCar(car, loaded)).toBe(true);
    // Finish exiting transition
    for (let i = 0; i < 80; i++) {
      ctrl.step(
        1 / 60,
        { moveX: 0, moveY: 0, sprint: false },
        car,
        loaded,
        [],
        [],
        mockAtlas,
      );
    }
    expect(ctrl.phase).toBe("on_foot");
    // Move away from player's own car
    ctrl.boy.x = 30;
    ctrl.boy.z = 30;

    // Fast-moving traffic (> 6.5 m/s) cannot be hijacked mid-sprint
    const fastBus = {
      kind: "bus",
      paint: 0,
      x: 33,
      z: 30,
      y: 0,
      yaw: 0,
      speed: 14,
      brake: false,
    } as unknown as Driver;
    ctrl.step(
      1 / 60,
      { moveX: 0, moveY: 0, sprint: false },
      car,
      loaded,
      [fastBus],
      [],
      mockAtlas,
    );
    expect(ctrl.nearbyCar).toBeNull();

    // Slow/stopped BMTC City Bus within door radius becomes enterable
    const slowBus = { ...fastBus, speed: 1.5 };
    ctrl.step(
      1 / 60,
      { moveX: 0, moveY: 0, sprint: false },
      car,
      loaded,
      [slowBus],
      [],
      mockAtlas,
    );
    expect(ctrl.nearbyCar?.kind).toBe("traffic");
    if (ctrl.nearbyCar?.kind === "traffic") {
      expect(ctrl.nearbyCar.slot).toBe("bus");
      expect(ctrl.nearbyCar.label).toBe("BMTC City Bus");
    }

    // Pressing F halts the bus while Dante & Layla approach and fires onApproach + onBoard
    let approached = "";
    let boarded = "";
    ctrl.onApproach = (v) => {
      approached = v.label;
    };
    ctrl.onBoard = (v) => {
      boarded = v.label;
    };
    const entered = ctrl.enterCar(loaded);
    expect(entered?.kind).toBe("traffic");
    expect(slowBus.speed).toBe(0);
    expect(slowBus.brake).toBe(true);
    for (let i = 0; i < 120; i++) {
      ctrl.step(
        1 / 60,
        { moveX: 0, moveY: 0, sprint: false },
        car,
        loaded,
        [slowBus],
        [],
        mockAtlas,
      );
    }
    expect(approached).toBe("BMTC City Bus");
    expect(boarded).toBe("BMTC City Bus");
    expect(ctrl.active).toBe(false);

    // Passing motorcycles/scooters up to ~35 km/h (9.5 m/s) within 4.8m are hijackable too!
    ctrl.reset();
    car.speedKmh = 0;
    expect(ctrl.exitCar(car, loaded)).toBe(true);
    for (let i = 0; i < 80; i++) {
      ctrl.step(
        1 / 60,
        { moveX: 0, moveY: 0, sprint: false },
        car,
        loaded,
        [],
        [],
        mockAtlas,
      );
    }
    ctrl.boy.x = 60;
    ctrl.boy.z = 60;
    const passingBike = {
      kind: "bike",
      paint: 0,
      x: 64.2,
      z: 60,
      y: 0,
      yaw: 0,
      speed: 10.5,
      brake: false,
    } as unknown as Driver;
    ctrl.step(
      1 / 60,
      { moveX: 0, moveY: 0, sprint: false },
      car,
      loaded,
      [passingBike],
      [],
      mockAtlas,
    );
    expect(ctrl.nearbyCar?.kind).not.toBe("traffic");
    passingBike.speed=7.9;
    ctrl.step(1/60,{moveX:0,moveY:0,sprint:false},car,loaded,[passingBike],[],mockAtlas);
    expect(ctrl.nearbyCar?.kind).toBe("traffic");
    if (ctrl.nearbyCar?.kind === "traffic") {
      expect(ctrl.nearbyCar.slot).toBe("bike");
      expect(ctrl.nearbyCar.label).toBe("Superbike");
    }

    ctrl.enterCar(loaded);
    expect(passingBike.boarding).toBe(true);
    ctrl.cancel();
    expect(passingBike.boarding).toBe(false);
    expect(passingBike.brake).toBe(false);

    // Rider-free ride-bike.glb and ride-scooter.glb exist, grounded at y=0, and straddle pose works cleanly
    for (const rideFile of ["ride-bike.glb", "ride-scooter.glb"]) {
      const buf = readFileSync("public/models/cars/" + rideFile);
      expect(buf.subarray(0, 4).toString("utf8")).toBe("glTF");
      const jLen = buf.readUInt32LE(12);
      const gltf = JSON.parse(buf.subarray(20, 20 + jLen).toString("utf8"));
      const posAcc =
        gltf.accessors[gltf.meshes[0].primitives[0].attributes.POSITION];
      expect(Math.abs(posAcc.min[1])).toBeLessThan(0.02);
    }
    expect(BORROWED_CABINS.bike.straddle).toBe(true);
    expect(BORROWED_CABINS.auto.passengerZ).toBeGreaterThan(
      BORROWED_CABINS.auto.seatZ,
    );

    ctrl.dispose();
  });

  it("keeps parked personal car and abandoned vehicles collidable and re-enterable on foot", () => {
    const root = new T.Group();
    const ctrl = new OnFootController(root, mockAtlas.manifest.boundsM, false);
    const bikeVehicle = spawn({
      x: 100,
      z: 100,
      y: 0,
      h: 0,
      bank: 0,
      width: 10,
      curve: 0,
    });
    const loaded = new Map<string, Loaded>();
    ctrl.slot = "bike";
    ctrl.playerVehicleLabel = "Commuter Bike";
    ctrl.exitCar(bikeVehicle, loaded);
    for (let i = 0; i < 68; i++)
      ctrl.step(
        1 / 60,
        { moveX: 0, moveY: 0, sprint: false },
        bikeVehicle,
        loaded,
        [],
        [],
        mockAtlas,
      );
    expect(ctrl.phase).toBe("on_foot");

    const extraVehicles = [
      {
        kind: "personal" as const,
        label: "Your Car",
        x: 10,
        y: 0,
        z: 10,
        yaw: 0,
      },
      {
        kind: "abandoned" as const,
        id: 7,
        slot: "auto" as const,
        label: "Auto Rickshaw",
        x: 40,
        y: 0,
        z: 40,
        yaw: 0,
      },
    ];

    // Solid capsule collision prevents walking straight through the parked personal car
    const pushed = ctrl.resolveCollision(
      10,
      10,
      0.36,
      loaded,
      bikeVehicle,
      [],
      extraVehicles,
    );
    expect(Math.hypot(pushed.x - 10, pushed.z - 10)).toBeGreaterThan(1.2);

    // Walking near the parked personal car detects it and re-boards via car doors
    ctrl.boy.x = 12.1;
    ctrl.boy.z = 10;
    ctrl.step(
      1 / 60,
      { moveX: 0, moveY: 0, sprint: false },
      bikeVehicle,
      loaded,
      [],
      [],
      mockAtlas,
      extraVehicles,
    );
    expect(ctrl.nearbyCar?.kind).toBe("personal");
    expect(ctrl.nearbyCar?.label).toBe("Your Car");

    let approachedKind = "";
    let boardedKind = "";
    ctrl.onApproach = (v) => {
      approachedKind = v.kind;
    };
    ctrl.onBoard = (v) => {
      boardedKind = v.kind;
    };
    expect(ctrl.enterCar(loaded)?.kind).toBe("personal");
    for (let i = 0; i < 120; i++)
      ctrl.step(
        1 / 60,
        { moveX: 0, moveY: 0, sprint: false },
        bikeVehicle,
        loaded,
        [],
        [],
        mockAtlas,
        extraVehicles,
      );
    expect(approachedKind).toBe("personal");
    expect(boardedKind).toBe("personal");
    expect(ctrl.phase).toBe("driving");

    // Stepping out and walking near an abandoned auto detects it cleanly
    ctrl.slot = undefined;
    ctrl.exitCar(bikeVehicle, loaded);
    for (let i = 0; i < 90; i++)
      ctrl.step(
        1 / 60,
        { moveX: 0, moveY: 0, sprint: false },
        bikeVehicle,
        loaded,
        [],
        [],
        mockAtlas,
        extraVehicles,
      );
    ctrl.boy.x = 41.8;
    ctrl.boy.z = 40;
    ctrl.step(
      1 / 60,
      { moveX: 0, moveY: 0, sprint: false },
      bikeVehicle,
      loaded,
      [],
      [],
      mockAtlas,
      extraVehicles,
    );
    expect(ctrl.nearbyCar?.kind).toBe("abandoned");
    if (ctrl.nearbyCar?.kind === "abandoned") {
      expect(ctrl.nearbyCar.id).toBe(7);
      expect(ctrl.nearbyCar.slot).toBe("auto");
    }

    ctrl.dispose();
  });
});
