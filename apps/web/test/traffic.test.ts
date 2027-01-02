import { test, expect } from "vitest";
import { Streets } from "../src/engine/freeRoam/Navigation";
import {
  TrafficFlow,
  sizes,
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
test("local traffic runs at all city and airport hubs within the mobile budget", () => {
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

function rearEnd(
  kind: Driver["kind"],
  player: number,
  traffic: number,
  mass = 1060,
) {
  const flow = new TrafficFlow(streets);
  const v = approach();
  v.kind = kind;
  v.speed = traffic;
  flow.cars.push(v);
  const car = spawn({
    x: 0,
    z: 40 + sizes[kind] / 2 + 2,
    y: 0,
    h: 0,
    width: 10,
    curve: 0,
    bank: 0,
  });
  car.vz = -player;
  flow.contact(car, mass);
  return { car, v, flow };
}
test("equal speed and separating contacts do not trigger a crash", () => {
  for (const speed of [7, 10]) {
    const { car, v } = rearEnd("car", speed, 10);
    expect(car.hit).toBe(false);
    expect(car.vz).toBe(-speed);
    expect(v.speed).toBe(10);
    expect(v.brake).toBe(false);
  }
});
test("a rear end impact transfers momentum in proportion to mass", () => {
  const losses = (["bike", "auto", "car", "bus"] as const).map((kind) => {
    const { car, v } = rearEnd(kind, 15, 5);
    expect(v.speed).toBeGreaterThan(5);
    expect(car.hit).toBe(true);
    expect(car.impactIntensity).toBeGreaterThan(0);
    expect(car.pitchRate).toBeLessThan(0);
    return 15 + car.vz;
  });
  console.log("speed loss in m/s for bike, auto, car, bus", losses);
  expect(losses[0]).toBeLessThan(losses[1]);
  expect(losses[1]).toBeLessThan(losses[2]);
  expect(losses[2]).toBeLessThan(losses[3]);
  expect(15 + rearEnd("car", 15, 5, 1920).car.vz).toBeLessThan(losses[2]);
});
test("traffic hitting a stationary player from behind pushes them forward", () => {
  const { flow, car, v } = rearEnd("car", 0, 0);
  car.z = 36;
  v.speed = 9;
  flow.contact(car);
  expect(car.vz).toBeLessThan(-2);
  expect(v.speed).toBeLessThan(9);
  expect(car.hit).toBe(true);
});
test("a glancing hit preserves forward speed and deflects both vehicles", () => {
  const { flow, car, v } = rearEnd("car", 0, 0);
  car.x = -1.7;
  car.z = 42;
  car.vx = 2;
  car.vz = -18;
  flow.contact(car);
  expect(car.vz).toBeLessThan(-17);
  expect(Math.abs(car.yawRate)).toBeGreaterThan(0.01);
  expect(v.motion!.vx).toBeGreaterThan(0);
  expect(v.motion!.spin).not.toBe(0);
});
test("traffic rolls into bends, slows down in rain and recovers after impact", () => {
  function run(wet: boolean) {
    const f = new TrafficFlow(streets),
      p = { x: 50, z: 0 };
    f.step(p, 0, 0, 0);
    const v = approach();
    v.kind = "bike";
    v.path[1].junction = undefined;
    v.speed = 0;
    f.cars.push(v);
    for (let n = 0; n < 100; n++) f.step(p, 0, 1 / 60, 1, wet);
    const initial = v.speed;
    v.motion!.vx = 4;
    v.motion!.spin = 2;
    for (let n = 0; n < 180; n++) f.step(p, 0, 1 / 60, 1, wet);
    expect(Math.abs(v.motion!.x)).toBeLessThan(0.01);
    expect(Math.abs(v.motion!.turn)).toBeLessThan(0.01);
    v.path[1].yaw = 1;
    let lean = 0;
    for (let n = 0; n < 240; n++) {
      f.step(p, 0, 1 / 60, 1, wet);
      lean = Math.max(lean, Math.abs(v.motion!.lean));
    }
    expect(lean).toBeGreaterThan(0.04);
    return initial;
  }
  expect(run(true)).toBeLessThan(run(false));
});

import { Group } from "three";
import { ParkedCars } from "../src/engine/car/ParkedCars";
import { moveParked } from "../src/engine/freeRoam/TrafficDynamics";
import {
  BIKE_COLORS,
  SUPERCAR_COLORS,
  SUV_COLORS,
  TRAFFIC_GLB_FILES,
  selectTrafficGlbSlot,
  trafficPaintTint,
  upcomingTurnSide,
  type TrafficGlbSlot,
} from "../src/engine/freeRoam/Traffic";

test("street autos detach once and roll away from a strike", () => {
  const { flow, car, v } = rearEnd("auto", 0, 0);
  flow.cars.length = 0;
  flow.parked.push(v);
  v.parked = true;
  let detached = 0,
    hits = 0;
  v.detach = () => detached++;
  flow.onImpact = (s) => {
    expect(s.target).toBe(v);
    hits++;
  };
  car.z = 40 + sizes.auto / 2 + 1.9;
  car.vz = -22;
  flow.contact(car);
  expect(detached).toBe(1);
  expect(hits).toBe(1);
  expect(v.dent!.level).toBeGreaterThan(0.5);
  expect(car.vz).toBeLessThan(-10);
  const initial = v.z;
  for (let i = 0; i < 60; i++) moveParked(v, 1 / 120);
  expect(v.z).toBeLessThan(initial - 1);
});
test("clean close passes chain and following a vehicle builds draft", () => {
  const { flow, car, v } = rearEnd("car", 0, 0);
  car.forwardSpeedKmh = 100;
  v.speed = 12;
  const step = () => flow.prepare(car, new Map(), 1 / 120);
  car.z = 51;
  step();
  expect(flow.draft).toBeGreaterThan(0);
  for (let i = 1; i <= 2; i++) {
    const other = { ...v, z: 40, cooldown: undefined };
    flow.cars[0] = other;
    car.x = 2.1;
    car.z = 41;
    step();
    car.z = 34;
    step();
    step();
    expect(flow.combo).toBe(i);
  }
});

test("fleet profiles clear doors and match shell dimensions", async () => {
  const { fleet, portal } = await import("../src/engine/freeRoam/FleetProfile");
  const { BORROWED_CABINS } = await import("../src/engine/car/CabinOccupants");
  for (const slot of Object.keys(fleet) as TrafficGlbSlot[]) {
    const spec = fleet[slot],
      c = BORROWED_CABINS[slot];
    for (const side of [-1, 1] as const) {
      const point = portal({ x: 0, z: 0, yaw: 0 }, slot, side, () => false);
      expect(Math.abs(point.x)).toBeGreaterThan(spec.radius + 0.35);
      if (slot === "bus") {
        expect(point.x).toBeLessThan(-1.25);
        expect(point.z).toBeLessThan(-2.5);
      }
    }
    expect(spec.eye[1] - c.seatY).toBeGreaterThan(0.48);
    expect(spec.eye[0]).toBe(c.driverX ?? -c.seatX);
    expect(spec.chase[0]).toBeGreaterThan(spec.length);
    expect(Math.abs(spec.eye[2])).toBeLessThan(spec.length / 2);
  }
});

test("bundles all 6 lightweight real-city traffic GLBs grounded at y=0 with lane-safe dimensions", () => {
  const slots = Object.entries(TRAFFIC_GLB_FILES) as [TrafficGlbSlot, string][];
  expect(slots.length).toBe(6);
  for (const [slot, url] of slots) {
    const file = "public" + url;
    const buf = readFileSync(file);
    expect(buf.subarray(0, 4).toString("utf8")).toBe("glTF");
    // Mobile-friendly size cap (< 450 KB per vehicle GLB; rider-free bikes & scooters)
    expect(buf.length).toBeLessThan(450 * 1024);
    const jLen = buf.readUInt32LE(12);
    const g = JSON.parse(buf.subarray(20, 20 + jLen).toString("utf8"));
    expect(g.meshes?.length).toBe(1);
    const posAcc = g.accessors[g.meshes[0].primitives[0].attributes.POSITION];
    // Grounded cleanly at y=0 and sized within lane-safe width bounds
    expect(Math.abs(posAcc.min[1])).toBeLessThan(0.02);
    const width = posAcc.max[0] - posAcc.min[0];
    const length = posAcc.max[2] - posAcc.min[2];
    expect(width).toBeLessThanOrEqual(slot === "bus" ? 2.6 : 2.0);
    expect(length).toBeGreaterThan(1.7);
  }

  // Fleet selection maps kinds, variants, and patrol roles cleanly
  const sample = approach();
  expect(selectTrafficGlbSlot({ ...sample, kind: "bus" })).toBe("bus");
  expect(selectTrafficGlbSlot({ ...sample, kind: "auto" })).toBe("auto");
  expect(selectTrafficGlbSlot({ ...sample, kind: "bike", paint: 0 })).toBe(
    "bike",
  );
  expect(selectTrafficGlbSlot({ ...sample, kind: "bike", paint: 1 })).toBe(
    "scooter",
  );
  expect(selectTrafficGlbSlot({ ...sample, kind: "car", paint: 0 })).toBe(
    "suv",
  );
  expect(selectTrafficGlbSlot({ ...sample, kind: "car", paint: 1 })).toBe(
    "suv",
  );
  expect(selectTrafficGlbSlot({ ...sample, kind: "car", paint: 2 })).toBe(
    "suv",
  );
  expect(selectTrafficGlbSlot({ ...sample, kind: "car", paint: 3 })).toBe(
    "supercar",
  );
  expect(selectTrafficGlbSlot({ ...sample, kind: "car", role: "patrol" })).toBe(
    "patrol",
  );

  // Turn indicator triggers when approaching a junction turn within 18m
  const turning: Driver = {
    ...sample,
    kind: "car",
    at: 30,
    yaw: 0,
    path: [
      { x: 0, z: 40, id: 1, at: 0, yaw: 0 },
      { x: 0, z: 0, id: 0, at: 40, yaw: 0, junction },
      { x: 50, z: 0, id: 2, at: 90, yaw: Math.PI / 2 },
    ],
  };
  expect(upcomingTurnSide(turning)).toBe(1);
  expect(upcomingTurnSide({ ...turning, at: 5 })).toBe(0);
});

test("parked roadside vehicles wire detach synchronously and match GLB slots and tints 1:1", () => {
  const parked = new ParkedCars();
  expect(parked.place("auto", 10, 20, 0.4, 3)).toBe(true);
  expect(parked.place("sedan", 15, 25, 0.8, 1)).toBe(true);
  expect(parked.place("bike", 20, 30, 1.2, 4)).toBe(true);
  expect(parked.place("bike", 22, 30, 1.2, 5)).toBe(true);
  expect(parked.place("bus", 30, 40, -0.5, 2)).toBe(true);
  expect(parked.vehicles).toHaveLength(5);

  const root = new Group();
  parked.build(root);
  for (const v of parked.vehicles) {
    expect(v.parked).toBe(true);
    expect(typeof v.detach).toBe("function");
  }

  // Exact yaw match between ParkedCars matrix (yaw + PI) and Traffic.push (-v.yaw)
  expect(-parked.vehicles[0].yaw).toBeCloseTo(0.4 + Math.PI, 6);
  expect(selectTrafficGlbSlot(parked.vehicles[0])).toBe("auto");
  expect(selectTrafficGlbSlot(parked.vehicles[1])).toBe("suv");
  expect(selectTrafficGlbSlot(parked.vehicles[2])).toBe("bike");
  expect(selectTrafficGlbSlot(parked.vehicles[3])).toBe("scooter");
  expect(selectTrafficGlbSlot(parked.vehicles[4])).toBe("bus");

  // Iconic vehicles keep true untinted colors while SUV (3 colors) and Superbike (5 colors) cycle cleanly
  expect(trafficPaintTint("auto", 3)).toBe(0xffffff);
  expect(trafficPaintTint("bus", 2)).toBe(0xffffff);
  expect(trafficPaintTint("patrol", 4)).toBe(0xffffff);
  expect(trafficPaintTint("scooter", 1)).toBe(0xffffff);
  const suvTints = new Set(
    [0, 1, 2].map((i) => trafficPaintTint("suv", i)),
  );
  expect(suvTints.size).toBe(SUV_COLORS.length);
  expect(SUV_COLORS.length).toBe(3);
  const bikeTints = new Set(
    [0, 2, 4, 6, 8].map((i) => trafficPaintTint("bike", i)),
  );
  expect(bikeTints.size).toBe(BIKE_COLORS.length);
  expect(BIKE_COLORS.length).toBe(5);
});

test("parked personal and abandoned vehicles in extraParked provide solid car-to-car collision", () => {
  const { flow, car, v } = rearEnd("car", 0, 0);
  flow.cars.length = 0;
  v.parked = true;
  v.detach = undefined;
  flow.extraParked.push(v);
  car.z = 40 + sizes.car / 2 + 1.9;
  car.vz = -16;
  flow.contact(car);
  expect(car.hit).toBe(true);
  expect(car.vz).toBeGreaterThan(-16);
  const startZ = v.z;
  for (let i = 0; i < 30; i++) flow.prepare(car, new Map(), 1 / 60);
  expect(v.z).toBeLessThan(startZ - 0.1);
});

test("multi-color primary supercar copies map cleanly across 7 clearcoat colors", () => {
  const sample = approach();
  expect(selectTrafficGlbSlot({ ...sample, kind: "car", paint: 3 })).toBe(
    "supercar",
  );
  expect(selectTrafficGlbSlot({ ...sample, kind: "car", paint: 7 })).toBe(
    "supercar",
  );
  const colors = new Set(
    [3, 7, 11, 15, 19, 23, 27].map((p) => trafficPaintTint("supercar", p)),
  );
  expect(colors.size).toBe(SUPERCAR_COLORS.length);
  expect(SUPERCAR_COLORS.length).toBe(7);
});
