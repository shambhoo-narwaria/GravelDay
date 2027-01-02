import { it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import * as T from "three";
import type { Vehicle } from "@gravelday/shared";
import {
  DRIVEWAY,
  furnish,
  roomAt,
  rooms,
} from "../src/engine/freeRoam/Safehouse";
import {
  COMPOUND_GATE,
  FRONT_DOOR_INSIDE,
  FRONT_DOOR_OUTSIDE,
  PORCH,
  buildHome,
  disposeHomeFromTile,
  getHomeDoorStates,
  isHomeInteriorVisible,
  setHomeInteriorVisible,
  updateHomeDoors,
} from "../src/engine/freeRoam/SharedHome";
import { OnFootController } from "../src/engine/freeRoam/OnFootController";
import { HOME_SPOTS, toWorld } from "../src/engine/freeRoam/HomeLife";
import type { Atlas } from "../src/engine/freeRoam/mapData";

it("keeps the corridor and driveway clear, with three interior batches", () => {
  const root = new T.Group(),
    polygons: number[][] = [];
  furnish(root, polygons, PORCH.x, PORCH.z);
  expect(root.children).toHaveLength(3);
  for (const item of root.children) {
    const mesh = item as T.InstancedMesh;
    expect(mesh.count).toBeLessThanOrEqual(mesh.instanceMatrix.count);
  }
  const clear = (x: number, z: number, r: number) =>
    !polygons.some(
      (p) => x + r > p[0] && x - r < p[2] && z + r > p[1] && z - r < p[5],
    );
  for (let z = 2; z < 11; z += 0.1)
    expect(clear(PORCH.x, PORCH.z + z, 0.38)).toBe(true);
  expect(clear(DRIVEWAY.x, DRIVEWAY.z, 2.6)).toBe(true);
  for (const [id, spot] of Object.entries(rooms))
    expect(roomAt(spot.x, spot.z)).toBe(id);
  expect(roomAt(0, 12)).toBeUndefined();
});

it("installs player-house.glb and cleanly toggles GTA exterior GLB vs walkable Safehouse interior", () => {
  const glbPath = path.resolve(
    __dirname,
    "../public/models/buildings/player-house.glb",
  );
  expect(fs.existsSync(glbPath)).toBe(true);
  expect(fs.statSync(glbPath).size).toBeGreaterThan(100_000);

  // Stub document.createElement('canvas') for headless Node test of nameplate
  const origDoc = globalThis.document;
  (globalThis as unknown as { document: unknown }).document = {
    createElement: () => ({
      width: 512,
      height: 128,
      getContext: () => ({
        fillStyle: "",
        textAlign: "",
        font: "",
        fillRect: () => {},
        fillText: () => {},
      }),
    }),
  };

  try {
    setHomeInteriorVisible(false);
    const root = new T.Group();
    const polygons: number[][] = [];
    buildHome(root, polygons);

    const ext = root.getObjectByName("SharedHomeExterior")!;
    const int = root.getObjectByName("SharedHomeInterior")!;
    expect(ext).toBeDefined();
    expect(int).toBeDefined();
    expect(ext.visible).toBe(true);
    expect(int.visible).toBe(false);
    expect(isHomeInteriorVisible()).toBe(false);

    setHomeInteriorVisible(true);
    expect(ext.visible).toBe(false);
    expect(int.visible).toBe(true);
    expect(isHomeInteriorVisible()).toBe(true);

    // Front door outside & inside points are clear of walls; front wall separates them
    const clear = (x: number, z: number, r: number) =>
      !polygons.some(
        (p) => x + r > p[0] && x - r < p[2] && z + r > p[1] && z - r < p[5],
      );
    expect(clear(FRONT_DOOR_OUTSIDE.x, FRONT_DOOR_OUTSIDE.z, 0.35)).toBe(true);
    expect(clear(FRONT_DOOR_INSIDE.x, FRONT_DOOR_INSIDE.z, 0.35)).toBe(true);
    expect(clear(PORCH.x, PORCH.z + 2.54, 0.1)).toBe(false);
    expect(clear(DRIVEWAY.x, DRIVEWAY.z, 2.6)).toBe(true);

    // Verify motorized compound gate opens when car/player approach and closes when away,
    // and hinged teak front door swings open when walking up to the porch!
    setHomeInteriorVisible(false);
    const far = { x: PORCH.x, z: PORCH.z - 30 };
    for (let i = 0; i < 40; i++) updateHomeDoors(far, far, 1 / 60);
    expect(getHomeDoorStates().gateOpen).toBeLessThan(0.05);
    expect(getHomeDoorStates().doorOpen).toBeLessThan(0.05);

    const atGate = { x: COMPOUND_GATE.x, z: COMPOUND_GATE.z - 2 };
    for (let i = 0; i < 90; i++) updateHomeDoors(atGate, far, 1 / 60);
    expect(getHomeDoorStates().gateOpen).toBeGreaterThan(0.9);
    expect(getHomeDoorStates().doorOpen).toBeLessThan(0.05);

    const atDoor = { x: FRONT_DOOR_OUTSIDE.x, z: FRONT_DOOR_OUTSIDE.z };
    for (let i = 0; i < 90; i++) updateHomeDoors(atDoor, far, 1 / 60);
    expect(getHomeDoorStates().doorOpen).toBeGreaterThan(0.9);

    for (let i = 0; i < 120; i++) updateHomeDoors(far, far, 1 / 60);
    expect(getHomeDoorStates().gateOpen).toBeLessThan(0.05);
    expect(getHomeDoorStates().doorOpen).toBeLessThan(0.05);

    setHomeInteriorVisible(false);
    disposeHomeFromTile(root, new Set());
  } finally {
    (globalThis as unknown as { document: unknown }).document = origDoc;
  }
});

it("auto-enters and auto-exits when walking through the home doorway while still keeping E prompts", () => {
  const atlas = {
    manifest: {
      boundsM: { minX: -5000, maxX: 5000, minZ: -5000, maxZ: 5000 },
      heroes: [],
      tileSize: 200,
    },
    overview: { roads: [], labels: [] },
  } as unknown as Atlas;

  const ctrl = new OnFootController(
    new T.Group(),
    { minX: -5000, maxX: 5000, minZ: -5000, maxZ: 5000 },
    false,
  );
  const farCar = {
    x: PORCH.x - 40,
    y: 0,
    z: PORCH.z - 40,
    yaw: 0,
    speedKmh: 0,
    vx: 0,
    vz: 0,
  } as unknown as Vehicle;
  ctrl.exitCar(farCar, new Map());
  for (let i = 0; i < 90; i++) {
    ctrl.step(1 / 60, { moveX: 0, moveY: 0, sprint: false }, farCar, new Map(), [], [], atlas);
  }

  const events: ("enter" | "exit")[] = [];
  ctrl.onHomeDoor = (action) => {
    events.push(action);
    if (action === "enter") ctrl.enterHomeInterior();
    else ctrl.exitHomeInterior();
  };

  // Place player on the front porch facing +Z (toward the open front door)
  ctrl.boy.x = PORCH.x;
  ctrl.boy.z = FRONT_DOOR_OUTSIDE.z;
  ctrl.camYaw = Math.PI; // forward (moveY = 1) moves along +Z into the house
  ctrl.step(1 / 60, { moveX: 0, moveY: 0, sprint: false }, farCar, new Map(), [], [], atlas);
  // E prompt is available on the porch before crossing the threshold
  expect(ctrl.insideHome).toBe(false);
  expect(ctrl.nearbyVenue?.action).toBe("Enter Home");

  // Walk forward into the open front doorway -> automatically enters interior
  for (let i = 0; i < 45 && !ctrl.insideHome; i++) {
    ctrl.step(1 / 60, { moveX: 0, moveY: 1, sprint: false }, farCar, new Map(), [], [], atlas);
  }
  expect(ctrl.insideHome).toBe(true);
  expect(events).toEqual(["enter"]);
  expect(ctrl.nearbyVenue?.action).toBe("Exit Home");

  // Cooldown prevents immediate bounce back out even if player holds reverse
  for (let i = 0; i < 20; i++) {
    ctrl.step(1 / 60, { moveX: 0, moveY: -1, sprint: false }, farCar, new Map(), [], [], atlas);
  }
  expect(ctrl.insideHome).toBe(true);

  // Wait past the 1s doorway cooldown, then walk toward the interior exit door (-Z)
  for (let i = 0; i < 65; i++) {
    ctrl.step(1 / 60, { moveX: 0, moveY: 0, sprint: false }, farCar, new Map(), [], [], atlas);
  }
  ctrl.boy.x = PORCH.x;
  ctrl.boy.z = FRONT_DOOR_INSIDE.z;
  ctrl.camYaw = 0; // forward (moveY = 1) moves along -Z toward the exit door
  for (let i = 0; i < 45 && ctrl.insideHome; i++) {
    ctrl.step(1 / 60, { moveX: 0, moveY: 1, sprint: false }, farCar, new Map(), [], [], atlas);
  }
  expect(ctrl.insideHome).toBe(false);
  expect(events).toEqual(["enter", "exit"]);
  expect(ctrl.nearbyVenue?.action).toBe("Enter Home");
});

it("runs girl's autonomous indoor routine (bed -> sofa -> coffee) and supports boy sitting, lying, making coffee & asking girl for coffee", () => {
  const atlas = {
    manifest: {
      boundsM: { minX: -5000, maxX: 5000, minZ: -5000, maxZ: 5000 },
      heroes: [],
      tileSize: 200,
    },
    overview: { roads: [], labels: [] },
  } as unknown as Atlas;

  const ctrl = new OnFootController(
    new T.Group(),
    { minX: -5000, maxX: 5000, minZ: -5000, maxZ: 5000 },
    false,
  );
  const farCar = {
    x: PORCH.x - 40,
    y: 0,
    z: PORCH.z - 40,
    yaw: 0,
    speedKmh: 0,
    vx: 0,
    vz: 0,
  } as unknown as Vehicle;
  ctrl.exitCar(farCar, new Map());
  for (let i = 0; i < 90; i++) {
    ctrl.step(1 / 60, { moveX: 0, moveY: 0, sprint: false }, farCar, new Map(), [], [], atlas);
  }

  let coffeeServed = 0;
  ctrl.onHomeCoffeeReady = () => {
    coffeeServed++;
  };
  ctrl.enterHomeInterior();
  expect(ctrl.insideHome).toBe(true);
  expect(ctrl.boyActivity).toBe("roaming");

  // Girl autonomously walks to bedroom bed and lies down while boy stays where he is
  const seen = new Set<string>();
  const boyStartX = ctrl.boy.x;
  const boyStartZ = ctrl.boy.z;
  for (let i = 0; i < 60 * 48; i++) {
    ctrl.step(1 / 30, { moveX: 0, moveY: 0, sprint: false }, farCar, new Map(), [], [], atlas);
    seen.add(ctrl.girlRoutine.activity);
    if (
      seen.has("lying_bed") &&
      seen.has("sitting_sofa") &&
      seen.has("making_coffee")
    ) {
      break;
    }
  }
  expect(seen.has("lying_bed")).toBe(true);
  expect(seen.has("sitting_sofa")).toBe(true);
  expect(seen.has("making_coffee")).toBe(true);
  expect(ctrl.boy.x).toBeCloseTo(boyStartX, 2);
  expect(ctrl.boy.z).toBeCloseTo(boyStartZ, 2);
  expect(ctrl.holdingHands).toBe(false);

  // Boy walks to lounge sofa -> prompt offers "Sit on sofa", sits, then WASD stands him back up
  const sofaSpot = toWorld(HOME_SPOTS.sofaApproach);
  ctrl.boy.x = sofaSpot.x - 0.6;
  ctrl.boy.z = sofaSpot.z;
  ctrl.step(1 / 60, { moveX: 0, moveY: 0, sprint: false }, farCar, new Map(), [], [], atlas);
  expect(ctrl.nearbyVenue?.homeAction).toBe("sit_sofa");
  ctrl.sitBoyOnSofa();
  expect(ctrl.boyActivity).toBe("sitting_sofa");
  ctrl.step(1 / 60, { moveX: 0, moveY: 0, sprint: false }, farCar, new Map(), [], [], atlas);
  expect(ctrl.nearbyVenue?.homeAction).toBe("stand_up");
  // Holding movement stands boy up smoothly
  for (let i = 0; i < 20; i++) {
    ctrl.step(1 / 30, { moveX: 0, moveY: 1, sprint: false }, farCar, new Map(), [], [], atlas);
  }
  expect(ctrl.boyActivity).toBe("roaming");

  // Boy walks to bedroom bed -> lies down -> gets up cleanly
  const bedSpot = toWorld(HOME_SPOTS.bedApproach);
  ctrl.boy.x = bedSpot.x - 0.5;
  ctrl.boy.z = bedSpot.z;
  ctrl.step(1 / 60, { moveX: 0, moveY: 0, sprint: false }, farCar, new Map(), [], [], atlas);
  expect(ctrl.nearbyVenue?.homeAction).toBe("lie_bed");
  ctrl.lieBoyOnBed();
  expect(ctrl.boyActivity).toBe("lying_bed");
  ctrl.standUpBoy();
  expect(ctrl.boyActivity).toBe("roaming");

  // Boy goes to kitchen -> makes & drinks coffee himself
  const kitchenSpot = toWorld(HOME_SPOTS.kitchenBoy);
  ctrl.boy.x = kitchenSpot.x;
  ctrl.boy.z = kitchenSpot.z;
  ctrl.step(1 / 60, { moveX: 0, moveY: 0, sprint: false }, farCar, new Map(), [], [], atlas);
  expect(ctrl.nearbyVenue?.homeAction).toBe("make_coffee");
  ctrl.makeBoyCoffee();
  expect(ctrl.boyActivity).toBe("making_coffee");
  for (let i = 0; i < 90; i++) {
    ctrl.step(1 / 30, { moveX: 0, moveY: 0, sprint: false }, farCar, new Map(), [], [], atlas);
  }
  expect(ctrl.boyActivity).toBe("drinking_coffee");
  ctrl.standUpBoy();

  // Boy asks girl to prepare coffee -> she walks to kitchen, brews, and serves him a cup!
  ctrl.girlRoutine.reset(ctrl.girl);
  ctrl.boy.x = sofaSpot.x;
  ctrl.boy.z = sofaSpot.z;
  expect(ctrl.askGirlForCoffee()).toBe(true);
  for (let i = 0; i < 60 * 25 && coffeeServed === 0; i++) {
    ctrl.step(1 / 30, { moveX: 0, moveY: 0, sprint: false }, farCar, new Map(), [], [], atlas);
  }
  expect(coffeeServed).toBe(1);
  expect(ctrl.boyActivity).toBe("drinking_coffee");
});
