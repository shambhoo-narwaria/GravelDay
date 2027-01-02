import { driveSettings, FIXED_DT } from "@gravelday/shared";
import { expect, test } from "vitest";
import {
  Blocks,
  FreeRoamPhysics,
} from "../src/engine/freeRoam/FreeRoamPhysics";
import { mechanics } from "../src/engine/freeRoam/FleetDynamics";
import { fleet } from "../src/engine/freeRoam/FleetProfile";
import { sounds } from "../src/engine/audio/EngineVoices";
type Slot = keyof typeof mechanics;
function run(slot: Slot, rain: boolean) {
  const sim = new FreeRoamPhysics({
    minX: -10000,
    minZ: -10000,
    maxX: 10000,
    maxZ: 10000,
  });
  sim.configure(0, driveSettings({ monsoon: true }), slot);
  expect(sim.spec.mass).toBe(fleet[slot].mass);
  const tiles = new Map(),
    blocks = new Blocks([]);
  const step = (brake: number) =>
    sim.step(
      { throttle: 1 - brake, brake, steer: 0, handbrake: 0 },
      tiles,
      blocks,
      rain,
    );
  let ticks = 0;
  while (sim.car.speedKmh < 60 && ticks++ < 2400) step(0);
  expect(sim.car.speedKmh).toBeGreaterThanOrEqual(60);
  if (slot === "scooter") expect(sim.car.gear).toBe(1);
  const z = sim.car.z;
  for (let i = 0; i < 1200 && sim.car.speedKmh > 0.5; i++) step(1);
  expect(sim.car.speedKmh).toBeLessThanOrEqual(0.5);
  return { seconds: ticks * FIXED_DT, meters: Math.abs(sim.car.z - z) };
}
test("city rides accelerate, stop and lose grip in rain", () => {
  const slots = Object.keys(mechanics) as Slot[];
  const times = new Map<Slot, number>();
  for (const slot of slots) {
    const dry = run(slot, false),
      wet = run(slot, true);
    console.log(
      slot,
      dry.seconds.toFixed(2),
      dry.meters.toFixed(1),
      wet.meters.toFixed(1),
    );
    expect(wet.meters).toBeGreaterThan(dry.meters * 1.08);
    times.set(slot, dry.seconds);
  }
  expect(times.get("bus")!).toBeGreaterThan(10);
  expect(times.get("auto")!).toBeGreaterThan(times.get("scooter")!);
  expect(times.get("bike")!).toBeLessThan(times.get("suv")!);
  expect(times.get("supercar")!).toBeLessThan(times.get("bike")!);
  expect(new Set(Object.values(sounds).map((v) => v.pulse)).size).toBe(
    Object.keys(sounds).length,
  );
});
