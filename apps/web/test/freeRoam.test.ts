import { vehicleSpec } from "@gravelday/shared";
import { test, expect } from "vitest";
import {
  Blocks,
  FreeRoamPhysics,
} from "../src/engine/freeRoam/FreeRoamPhysics";
import {
  tileKey,
  roadAt,
  nearest,
  pointIn,
} from "../src/engine/freeRoam/mapData";
import {
  project,
  clipLine,
  clipRing,
  overlaps,
  centroid,
} from "../../../scripts/free-roam/geometry";

const bounds = { minX: -1000, maxX: 1000, minZ: -1000, maxZ: 1000 };
const controls = { throttle: 1, brake: 0, steer: 0, handbrake: 0 };
test("local projection and tile splits stay continuous across zero and negative coordinates", () => {
  expect(project(13.04, 77.6)).toEqual({ x: 0, z: 0 });
  const pt = project(13.045, 77.605);
  expect(pt.x).toBeGreaterThan(500);
  expect(pt.z).toBeLessThan(-500);
  expect(tileKey(pt, 500)).toBe("1_-2");
  const line = [-1700, 5, 1100, 5];
  expect(clipLine(line, bounds)).toEqual([[-1000, 5, 1000, 5]]);
  expect(clipLine(line, { ...bounds, maxX: 0 })[0].slice(-2)).toEqual(
    clipLine(line, { ...bounds, minX: 0 })[0].slice(0, 2),
  );
  expect(
    centroid(clipRing([-3, -4, 3, -4, 3, 4, -3, 4], { ...bounds, minX: 0 }))
      .area,
  ).toBe(24);
});
test("footprints crossing road buffers are rejected even when the endpoints are outside", () => {
  const ring = [-5, -5, 5, -5, 5, 5, -5, 5];
  expect(overlaps(ring, [-19, 1, 19, 1], 1)).toBe(true);
  expect(overlaps(ring, [-19, 7, 19, 7], 2.5)).toBe(true);
  expect(overlaps(ring, [-19, 9, 19, 9], 2.5)).toBe(false);
  expect(pointIn(ring, 0, 0)).toBe(true);
  expect(nearest(ring, { x: 0, z: 0 }, true).distance).toBe(5);
  const r = roadAt(
    [
      {
        p: [-10, 4, 10, 4],
        name: "Test",
        highway: "tertiary",
        widthM: 9,
        oneway: -1,
      },
    ],
    { x: 1, z: 9 },
  )!;
  expect(r.x).toBeCloseTo(1);
  expect(r.z).toBe(4);
  expect(Math.sin(r.yaw)).toBeCloseTo(-1);
});
test("a glancing impact slides along a wall, clears the corner and never moves the reset odometer", () => {
  const physics = new FreeRoamPhysics(bounds);
  const wall = [0, -50, 25, -50, 25, 0, 0, 0];
  const blocks = new Blocks([wall]);
  physics.reset({ x: -4, z: -2, yaw: 0.34 });
  let contact = false;
  for (let i = 0; i < 300; i++) {
    physics.step(controls, new Map(), blocks);
    contact ||= physics.car.hit;
    expect(pointIn(wall, physics.car.x, physics.car.z)).toBe(false);
    expect(physics.car.y).toBe(0);
  }
  expect(contact).toBe(true);
  expect(physics.car.z).toBeLessThan(-50);
  expect(physics.car.x).toBeGreaterThan(0);
  const km = physics.distance;
  physics.reset({ x: 11, z: -7, yaw: 0 });
  expect(physics.distance).toBe(km);
  physics.step(controls, new Map(), blocks);
  expect(pointIn(wall, physics.car.x, physics.car.z)).toBe(false);
});
test("unlimited cruising bounces inside all four bounds and stays separate from lap logic", () => {
  const sim = new FreeRoamPhysics(bounds),
    none = new Blocks([]);
  for (let i = 0; i < 4; i++) {
    sim.reset({ x: 0, z: 0, yaw: (i * Math.PI) / 2 });
    for (let tick = 0; tick < 2300; tick++) sim.step(controls, new Map(), none);
    expect(sim.boundary).toBe(true);
    expect(
      Math.max(Math.abs(sim.car.x), Math.abs(sim.car.z)),
    ).toBeLessThanOrEqual(998);
  }
  expect(sim.distance).toBeGreaterThan(500);
});

test("300 km/h impacts cannot tunnel through a thin wall", () => {
  const sim = new FreeRoamPhysics(bounds),
    wall = new Blocks([[-8, -0.1, 8, -0.1, 8, 0, -8, 0]]);
  sim.spec = vehicleSpec(0, { topSpeedKmh: 300 });
  sim.reset({ x: 0, z: 2, yaw: 0 });
  sim.car.vz = -300 / 3.6;
  sim.step(controls, new Map(), wall);
  expect(sim.car.hit).toBe(true);
  expect(sim.telemetry.impactIntensity).toBe(1);
  expect(sim.car.z).toBeGreaterThan(1.3);
  expect(sim.car.vz).toBeGreaterThan(0);
  expect(sim.car.speedKmh).toBeLessThan(55);
});
test("Monsoon grip is optional and live setup changes don't reset the car", () => {
  const sim = new FreeRoamPhysics(bounds),
    none = new Blocks([]);
  sim.step(controls, new Map(), none, true);
  expect(sim.telemetry.surface).toBe("asphalt_wet");
  sim.spec = vehicleSpec(0, {
    monsoon: false,
    topSpeedKmh: 300,
    handling: "Pro",
    drivetrain: "RWD",
  });
  const z = sim.car.z;
  sim.step(controls, new Map(), none, true);
  expect(sim.telemetry.surface).toBe("asphalt_dry");
  expect(sim.telemetry.topSpeedKmh).toBe(300);
  expect(sim.car.z).toBeLessThan(z);
});
