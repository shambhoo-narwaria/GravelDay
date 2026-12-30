import { test, expect } from "vitest";
import {
  race,
  generate,
  bot,
  capture,
  stage,
  utc,
  dayMs,
  validateTrack,
  verifyReplay,
  decode,
  encode,
  countries,
  type Input,
} from "../src";
import { spawn, stepCar } from "../src/physics/vehicle";
import type { Query } from "../src/track/query";
import { ranked } from "../src/physics/tuning";
const tracks = Array.from({ length: 30 }, (_, i) =>
  generate(stage(utc(Date.parse("2026-12-30") + dayMs * i))),
);
test("30 days of drivable closed tracks", () => {
  expect(new Set(countries).size).toBe(250);
  for (const t of tracks) validateTrack(t);
});
test("Free Roam performance can reach 250 km/h without changing rally limits", () => {
  const flat: ReturnType<Query> = {
    index: 0,
    t: 0,
    cx: 0,
    cz: 0,
    h: 0,
    y: 0,
    d: 0,
    width: Infinity,
    bank: 0,
    slope: 0,
    curve: 0,
    normal: { x: 0, y: 1, z: 0 },
    surface: "dirt",
  };
  const car = spawn({ x: 0, z: 0, y: 0, h: 0, bank: 0, width: 1, curve: 0 });
  const input: Input = { throttle: 1, brake: 0, steer: 0, handbrake: 0 };
  for (let i = 0; i < 6000; i++)
    stepCar(car, input, () => flat, ranked, {
      engineScale: 4.3,
      dragScale: 1,
      maxForwardSpeedMps: 250 / 3.6,
    });
  expect(car.forwardSpeedKmh).toBeGreaterThan(249);
  expect(car.forwardSpeedKmh).toBeLessThanOrEqual(250);
});
test("2000 ticks repeat exactly", () => {
  function run() {
    const s = race(tracks[0]);
    for (let j = 0; j < 2000; j++)
      s.step({
        throttle: 1,
        steer: Math.sin(j / 60),
        brake: 0,
        handbrake: j % 80 === 0 ? 1 : 0,
      });
    return [s.stateHash, s.lapTimeMs];
  }
  expect(run()).toEqual(run());
});
test("bot completes all tracks and byte edits fail verification", () => {
  for (const t of tracks) {
    const s = race(t),
      inputs: Input[] = [];
    while (!s.finished && s.tick < 7200) {
      const i = bot(s);
      inputs.push(i);
      s.step(i);
    }
    expect(s.finished, t.name + " " + s.progress).toBe(true);
    const r = capture(s, inputs);
    expect(verifyReplay(r).verified).toBe(true);
    const decoded = decode(r.inputs);
    decoded[40].throttle = 1 / 255;
    expect(verifyReplay({ ...r, inputs: encode(decoded) }).verified).toBe(
      false,
    );
  }
}, 30000);
