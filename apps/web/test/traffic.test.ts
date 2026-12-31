import { test, expect } from "vitest";
import { Streets } from "../src/engine/freeRoam/Navigation";
import {
  TrafficFlow,
  phase,
  type Junction,
  type Driver,
} from "../src/engine/freeRoam/TrafficFlow";
import { spawn } from "@gravelday/shared";
import { readFileSync } from "node:fs";

const junction: Junction = {
  id: 0,
  x: 0,
  z: 0,
  arms: [
    { width: 10, yaw: 0 },
    { width: 10, yaw: Math.PI / 2 },
  ],
  radius: 8,
};
test("cross directions never both get green and all-red clearance lasts a second", () => {
  for (let i = 0; i < 48; i++) {
    const a = phase(junction, 0, i / 2),
      b = phase(junction, Math.PI / 2, i / 2);
    expect(a === "red" || b === "red").toBe(true);
    expect(phase(junction, Math.PI, i / 2)).toBe(a);
  }
  expect(phase(junction, 0, 9)).toBe("amber");
  expect(phase(junction, 0, 11)).toBe("red");
  expect(phase(junction, 0, 24)).toBe("green");
});
const routes = JSON.parse(
  readFileSync("public/maps/bengaluru/routes.json", "utf8"),
);
const { heroes } = JSON.parse(
  readFileSync("public/maps/bengaluru/manifest.json", "utf8"),
);
const streets = new Streets(routes);
test("local traffic runs at all 17 hubs within the mobile budget", () => {
  for (const hub of heroes) {
    const sim = new TrafficFlow(streets),
      at = streets.snap(hub)!;
    sim.step(at, 0, 0.05, 19);
    expect(sim.cars.length).toBeGreaterThan(0);
    expect(sim.cars.length).toBeLessThanOrEqual(19);
    const car = sim.cars[0];
    const before = car.at;
    for (let i = 0; i < 100; i++) sim.step(at, 0, 0.05, 19);
    expect(sim.cars.length).toBeLessThanOrEqual(19);
    expect(sim.cars.some((c) => c.at > 9) || car.at > before).toBe(true);
  }
}, 15000);
function approach(): Driver {
  return {
    kind: "bus",
    paint: 0,
    x: 0,
    z: 40,
    yaw: 0,
    at: 0,
    index: 0,
    speed: 9,
    cruise: 10,
    brake: false,
    path: [
      { x: 0, z: 40, id: 1, at: 0, yaw: 0 },
      { x: 0, z: 0, id: 0, at: 40, yaw: 0, junction },
      { x: 0, z: -100, id: 2, at: 140, yaw: 0 },
    ],
  };
}
test("a full bus stops before the junction, waits, then drives through green", () => {
  const f = new TrafficFlow(streets),
    p = { x: 50, z: 0 };
  f.step(p, 0, 0, 0);
  const bus = approach();
  f.cars.push(bus);
  f.time = 12;
  for (let n = 0; n < 220; n++) f.step(p, 0, 0.05, 1);
  expect(bus.z).toBeCloseTo(12.7, 1);
  expect(bus.speed).toBe(0);
  expect(bus.brake).toBe(true);
  for (let n = 0; n < 140; n++) f.step(p, 0, 0.05, 1);
  expect(bus.z).toBeLessThan(0);
  expect(bus.speed).toBeGreaterThan(0);
});
test("the player cannot tunnel through a stopped bus", () => {
  const f = new TrafficFlow(streets);
  const bus = approach();
  bus.speed = 0;
  f.cars.push(bus);
  const car = spawn({
    x: 0,
    z: 46.5,
    y: 0,
    h: 0,
    width: 10,
    curve: 0,
    bank: 0,
  });
  car.vz = -83.33;
  f.contact(car);
  expect(car.hit).toBe(true);
  expect(car.vz).toBeGreaterThan(0);
  expect(bus.brake).toBe(true);
});
