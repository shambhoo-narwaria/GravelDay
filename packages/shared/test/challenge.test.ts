import { test, expect } from "vitest";
import {
  stage,
  makeTargets,
  generate,
  earned,
  utc,
  dayMs,
  verifyReplay,
  decode,
  race,
  LapStats,
  GATES,
  paceNotes,
  upcoming,
} from "../src";
const track = generate(stage("2026-12-30"));
test("30 days of correctly ordered, drivable targets", () => {
  for (let i = 0; i < 30; i++) {
    const t = generate(stage(utc(Date.parse(track.date) + dayMs * i)));
    const goals = makeTargets(t);
    expect(goals).toHaveLength(3);
    expect(earned(goals, goals[0].ms + 1)).toBe(0);
    goals.forEach((g, j) => {
      expect(earned(goals, g.ms)).toBe(j + 1);
      expect(verifyReplay(g.replay).verified).toBe(true);
    });
  }
}, 45000);
test("All sector times add up and result telemetry does not change the replay", () => {
  const goal = makeTargets(track)[1],
    r = race(track),
    stats = new LapStats();
  for (const frame of decode(goal.replay.inputs)) {
    r.step(frame);
    stats.step(r);
  }
  expect(stats.cleanCount).toBe(GATES);
  expect(stats.sectors.reduce((n, s) => n + s.ms, 0)).toBe(goal.ms);
  expect(r.stateHash).toBe(goal.replay.finalHash);
  expect(stats.topSpeed).toBeGreaterThan(70);
});
test("A real clean exit banks the slide, off-track excursions reset chains and reversing never earns drift distance", () => {
  const run = race(track),
    stats = new LapStats();
  function move(distance: number, slip: number, hit = false) {
    run.tick++;
    run.car.forwardSpeedKmh = 63;
    run.car.slipAngleDeg = slip;
    run.car.hit = hit;
    run.progress += distance / track.length;
    run.checkpoint = Math.floor(run.progress * GATES);
    stats.step(run);
  }
  for (let j = 0; j < 20; j++) move(0.4, 10);
  for (let j = 0; j < 14; j++) move(0.3, 1);
  expect(stats.bestDrift).toBeGreaterThanOrEqual(7);
  const best = stats.bestDrift;
  move(120, 0);
  expect(stats.streak).toBe(1);
  move(5, 12, true);
  move(127, 0);
  expect(stats.streak).toBe(0);
  move(-50, 15);
  move(50, 15);
  for (let j = 0; j < 14; j++) move(0.3, 1);
  expect(stats.bestDrift).toBe(best);
});
test("Bend calls look ahead, face the turn and expire at its apex", () => {
  const notes = paceNotes(track);
  expect(notes.length).toBeGreaterThan(3);
  const note = notes[0];
  expect(upcoming(notes, note.at - 27, 100)).toEqual({ ...note, metres: 30 });
  expect(upcoming(notes, note.at, 100)?.at).not.toBe(note.at);
  expect(upcoming(notes, note.at - 90, 60)).toBeUndefined();
});
