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
const tracks = Array.from({ length: 30 }, (_, i) =>
  generate(stage(utc(Date.parse("2026-12-30") + dayMs * i))),
);
test("30 days of drivable closed tracks", () => {
  expect(new Set(countries).size).toBe(250);
  for (const t of tracks) validateTrack(t);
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
