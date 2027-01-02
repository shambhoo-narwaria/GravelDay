import { describe, expect, it } from "vitest";
import * as T from "three";
import type { Vehicle } from "@gravelday/shared";
import { TrafficFlow, type Driver } from "../src/engine/freeRoam/TrafficFlow";
import type { Loaded } from "../src/engine/freeRoam/FreeRoamPhysics";
import type { Streets } from "../src/engine/freeRoam/Navigation";
import { OnFootController } from "../src/engine/freeRoam/OnFootController";
import type { Atlas } from "../src/engine/freeRoam/mapData";
import { FreeRoam } from "../src/engine/freeRoam/FreeRoam";
import { createParkedDriver } from "../src/engine/car/ParkedCars";
import { selectTrafficGlbSlot } from "../src/engine/freeRoam/Traffic";
import {
  VEHICLE_CONFIGS,
  vehicleMaterialPool,
  vehicleModelRegistry,
} from "../src/engine/freeRoam/registry";

const EMPTY_STREETS = {
  edges: [],
  junctions: [],
  byStart: new Map(),
} as unknown as Streets;

const DUMMY_ATLAS = {
  manifest: {
    boundsM: { minX: -500, maxX: 500, minZ: -500, maxZ: 500 },
    heroes: [],
    tileSize: 200,
  },
  overview: { roads: [], labels: [] },
} as unknown as Atlas;

function makeParkedAuto(x: number, z: number): Driver {
  let detached = false;
  return {
    x,
    z,
    yaw: 0,
    kind: "auto",
    paint: 2,
    at: 0,
    index: 0,
    speed: 0,
    cruise: 0,
    brake: false,
    path: [],
    parked: true,
    detach: () => {
      detached = true;
      void detached;
    },
  };
}

function makeVehicle(x: number, z: number): Vehicle {
  return {
    x,
    y: 0,
    z,
    yaw: 0,
    vx: 0,
    vz: 0,
    yawRate: 0,
    speedMs: 0,
    speedKmh: 0,
    forwardSpeedKmh: 0,
    hit: 0,
  } as unknown as Vehicle;
}

describe("Parked vehicle borrow & zero-flash Hero Car fixes", () => {
  it("never re-adds or collides with a stolen parked vehicle on subsequent prepare() ticks", () => {
    const flow = new TrafficFlow(EMPTY_STREETS);
    const parkedAuto = makeParkedAuto(10, 12);
    const tile = { parked: [parkedAuto] } as unknown as Loaded;
    const tiles = new Map<string, Loaded>([["0,0", tile]]);
    const car = makeVehicle(10, 12);

    // Before stealing, prepare() includes the parked auto
    flow.prepare(car, tiles, 1 / 60);
    expect(flow.parked).toHaveLength(1);

    // Simulate stealing a parked vehicle: detach + mark stolen + remove from tile.parked
    parkedAuto.stolen = true;
    parkedAuto.detach?.();
    parkedAuto.detach = undefined;
    const ti = tile.parked!.indexOf(parkedAuto);
    if (ti >= 0) tile.parked!.splice(ti, 1);

    // Subsequent prepare() ticks must NEVER re-insert the stolen vehicle
    flow.prepare(car, tiles, 1 / 60);
    expect(flow.parked).toHaveLength(0);

    // Even if a stale tile reference still held a stolen driver, prepare() & contact() skip it
    tile.parked!.push(parkedAuto);
    flow.prepare(car, tiles, 1 / 60);
    expect(flow.parked).toHaveLength(0);

    flow.parked.push(parkedAuto);
    flow.contact(car);
    expect(car.x).toBe(10);
    expect(car.z).toBe(12);
    expect(car.hit).toBe(0);
  });

  it("ignores stolen parked vehicles in OnFootController nearby detection", () => {
    const parent = new T.Group();
    const ctrl = new OnFootController(
      parent,
      { minX: -500, maxX: 500, minZ: -500, maxZ: 500 },
      false,
    );
    const car = makeVehicle(-100, -100);
    ctrl.exitCar(car, new Map());
    for (let i = 0; i < 90; i++) {
      ctrl.step(
        1 / 60,
        { moveX: 0, moveY: 0, sprint: false },
        car,
        new Map(),
        [],
        [],
        DUMMY_ATLAS,
      );
    }

    const farCar = makeVehicle(200, 200);
    const parkedAuto = makeParkedAuto(ctrl.boy.x + 1.2, ctrl.boy.z);
    ctrl.step(
      1 / 60,
      { moveX: 0, moveY: 0, sprint: false },
      farCar,
      new Map(),
      [],
      [parkedAuto],
      DUMMY_ATLAS,
    );
    expect(ctrl.nearbyCar?.kind).toBe("parked");

    // Once marked stolen, OnFootController must no longer offer or collide with it
    parkedAuto.stolen = true;
    ctrl.step(
      1 / 60,
      { moveX: 0, moveY: 0, sprint: false },
      farCar,
      new Map(),
      [],
      [parkedAuto],
      DUMMY_ATLAS,
    );
    expect(ctrl.nearbyCar).toBeNull();
  });

  it("hides Hero Car parts synchronously before async shell load and keeps them hidden across swaps", () => {
    const root = new T.Group();
    const heroBody = new T.Mesh(new T.BoxGeometry(2, 1, 4));
    heroBody.name = "HeroBody";
    const heroWheels = new T.Group();
    heroWheels.name = "HeroWheels";
    const occGroup = new T.Group();
    occGroup.name = "Occupants";
    root.add(heroBody, heroWheels, occGroup);
    root.userData.occupants = {
      group: occGroup,
      applyLayout: () => {},
    };

    const fakeFreeRoam = Object.create(FreeRoam.prototype) as Record<
      string,
      unknown
    >;
    fakeFreeRoam.shellVersion = 0;
    fakeFreeRoam.hiddenCarParts = [];
    fakeFreeRoam.eye = new T.Object3D();
    fakeFreeRoam.game = {
      model: { root },
      audio: { car: { setVoice: () => {} } },
      pulses: { reset: () => {} },
    };
    fakeFreeRoam.onFoot = {
      slot: undefined,
      playerVehicleLabel: "Your Car",
      playerVehicleReach: 3.7,
    };
    fakeFreeRoam.traffic = { flow: { playerShape: undefined } };

    // Call mountBorrowedShell (returns a Promise, but must hide hero car SYNCHRONOUSLY before awaiting!)
    const mountFn = (
      FreeRoam.prototype as unknown as {
        mountBorrowedShell: (
          slot: string,
          paint?: number,
          variantId?: string,
        ) => Promise<void>;
        clearBorrowedShell: (restoreHero?: boolean) => void;
      }
    ).mountBorrowedShell;
    const clearFn = (
      FreeRoam.prototype as unknown as {
        clearBorrowedShell: (restoreHero?: boolean) => void;
      }
    ).clearBorrowedShell;

    // Even before awaiting (same synchronous frame!), Hero Car MUST already be invisible
    const pending = mountFn.call(fakeFreeRoam, "auto", 0);
    expect(heroBody.visible).toBe(false);
    expect(heroWheels.visible).toBe(false);
    expect(occGroup.visible).toBe(true);

    // Switching straight to another borrowed vehicle must NOT unhide Hero Car
    const pending2 = mountFn.call(fakeFreeRoam, "bike", 1);
    expect(heroBody.visible).toBe(false);
    expect(heroWheels.visible).toBe(false);

    // Returning to personal car (clearBorrowedShell(true)) restores Hero Car cleanly
    clearFn.call(fakeFreeRoam, true);
    expect(heroBody.visible).toBe(true);
    expect(heroWheels.visible).toBe(true);

    // Avoid unhandled rejection if test env cannot load GLB over HTTP
    void pending.catch(() => {});
    void pending2.catch(() => {});
  });

  it("assigns matching registry variantId & shared pool material to every parked vehicle so hijacking preserves exact color", () => {
    vehicleMaterialPool.buildAll(vehicleModelRegistry);
    const cases: Array<["auto" | "sedan" | "bike" | "bus", number]> = [
      ["auto", 11],
      ["auto", 42],
      ["bike", 4], // bike slot (even paint)
      ["bike", 5], // scooter slot (odd paint)
      ["sedan", 8], // suv slot (paint % 4 !== 3)
      ["bus", 7],
    ];
    for (const [kind, seed] of cases) {
      const driver = createParkedDriver(kind, 12, 18, 0.5, seed);
      const slot = selectTrafficGlbSlot(driver);
      const regType = slot === "suv" ? "car" : slot;
      expect(regType).not.toBe("supercar");
      expect(driver.variantId).toBeDefined();
      const variants = VEHICLE_CONFIGS[regType as "car" | "bus" | "auto" | "bike" | "scooter"].variants;
      expect(variants.some((v) => v.id === driver.variantId)).toBe(true);
      const cached = vehicleMaterialPool.get(
        regType as "car" | "bus" | "auto" | "bike" | "scooter",
        driver.variantId!,
      );
      expect(cached?.primary).toBeDefined();
    }

    // Parked supercar copy leaves variantId unset and uses consistent SUPERCAR_COLORS paint index
    const supercar = createParkedDriver("sedan", 12, 18, 0.5, 3);
    expect(selectTrafficGlbSlot(supercar)).toBe("supercar");
    expect(supercar.variantId).toBeUndefined();
  });
});
