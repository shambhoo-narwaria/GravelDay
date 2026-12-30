import { test, expect } from "vitest";
import { dayMs, stage, generate, utc } from "@gravelday/shared";
import { MoodTransition, beamStrength, moods } from "../src/engine/moodPresets";
import { districtFor, nightlife } from "../src/engine/nightlifeCatalog";
import {
  planLots,
  clearOfRoad,
  separated,
  sample,
} from "../src/engine/roadside";

test("lighting blends from the visible frame even when a transition is interrupted", () => {
  const [night, rain, morning] = moods;
  const transition = new MoodTransition(night);
  const state = transition.sample(rain, 120);
  expect(state.stars).toBe(1);
  expect(state.wet).toBe(0);
  expect(transition.sample(rain, 370)).toBe(state);
  expect(state.wet).toBeCloseTo(0.5);
  const sky = state.zenith.clone();
  transition.sample(morning, 370);
  expect(state.zenith.equals(sky)).toBe(true);
  expect(state.wet).toBeCloseTo(0.5);
  transition.sample(morning, 870);
  expect([state.wet, state.lamps, state.glass, state.dawn]).toEqual([
    0, 0, 0, 1,
  ]);
  expect(beamStrength("Auto", state)).toBe(0);
  expect(beamStrength("On", state)).toBe(1);
  transition.sample(night, 920);
  transition.sample(night, 1420);
  expect(beamStrength("Off", state)).toBe(0);
  expect(beamStrength("Auto", state)).toBe(1);
});

test("each Bengaluru district has a local scene, 16 alternating signs and unobstructed roadside lots", () => {
  const places = new Set<string>();
  expect(nightlife).toHaveLength(16);
  expect(nightlife.map((s) => s[0])).toEqual([
    "CHURCH STREET",
    "BRIGADE ROAD",
    "MG ROAD",
    "UB CITY",
    "LAVELLE ROAD",
    "GARUDA MALL",
    "KORAMANGALA 5TH BLOCK",
    "NEXUS MALL",
    "INDIRANAGAR 100FT RD",
    "INDIRANAGAR 12TH MAIN",
    "HSR 27TH MAIN",
    "VV PURAM",
    "ORION MALL",
    "PHOENIX MALL OF ASIA",
    "PHOENIX MARKETCITY",
    "KAMMANAHALLI",
  ]);
  for (let day = 0; day < 26; day++) {
    const course = generate(stage(utc(Date.UTC(2026, 0, 1) + day * dayMs)));
    const before = JSON.stringify(course);
    const { used, spots, bridge, arches, lamps } = planLots(course);
    expect(JSON.stringify(course)).toBe(before);
    const district = districtFor(course.name);
    expect(district).toBeDefined();
    places.add(district![2]);
    expect(bridge).toBeDefined();
    expect(arches).toHaveLength(7);
    expect(lamps.length).toBeGreaterThanOrEqual(24);
    expect(spots).toHaveLength(16);
    for (const [i, spot] of spots.entries()) {
      expect(spot.t).toBe((5 + i * 6) / 100);
      expect(spot.side).toBe(i % 2 ? 1 : -1);
      const p = sample(course, spot.t);
      const x = spot.sign.x - p.x,
        z = spot.sign.z - p.z;
      expect(x * Math.sin(p.h) - z * Math.cos(p.h)).toBeCloseTo(0);
      expect(Math.sign(x * Math.cos(p.h) + z * Math.sin(p.h))).toBe(spot.side);
    }
    expect(used.every((lot) => clearOfRoad(course, lot))).toBe(true);
    expect(
      used.every((a, i) => used.slice(i + 1).every((b) => separated(a, b))),
    ).toBe(true);
  }
  expect(places.size).toBe(26);
}, 20000);
