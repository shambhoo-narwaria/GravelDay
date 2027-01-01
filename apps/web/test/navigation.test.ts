import { test, expect } from "vitest";
import { readFileSync } from "node:fs";
import { Streets, track } from "../src/engine/freeRoam/Navigation";
import type { Manifest, Road } from "../src/engine/freeRoam/mapData";
import { bakeNetwork } from "../../../scripts/free-roam/network";

function loop(oneway: number) {
  const roads: Road[] = [
    { name: "Main", p: [0, 0, 100, 0], oneway, highway: "primary", widthM: 14 },
    {
      name: "Cross",
      p: [100, 0, 100, 100, 0, 100, 0, 0],
      oneway: 0,
      highway: "residential",
      widthM: 6.5,
    },
    {
      name: "Island",
      p: [40, -20, 40, 20],
      oneway: 0,
      highway: "service",
      widthM: 4.5,
    },
  ];
  return new Streets(bakeNetwork(roads, []));
}

test("partial segments respect one-way direction and isolated crossings stay disconnected", () => {
  const a = { x: 20, z: 2 },
    b = { x: 80, z: -1 };
  for (const sign of [1, -1]) {
    const map = loop(sign),
      [s, t] = sign > 0 ? [a, b] : [b, a];
    expect(map.route(s, t)?.length).toBeCloseTo(60);
    const long = map.route(t, s)!;
    expect(long.length).toBeCloseTo(340);
    expect(long.turns).toHaveLength(4);
    expect(long.turns[0].street).toBe("Cross");
    expect(long.turns[0].action).toBe(sign > 0 ? "Turn right" : "Turn left");
    expect(map.snap({ x: 40, z: 10 })?.z).toBe(0);
    expect(map.route(a, a)).toBeUndefined();
  }
  expect(loop(0).route(b, a)?.length).toBeCloseTo(60);
});

test("tracking follows the current leg, can reverse, and reports lateral error", () => {
  const route = loop(1).route({ x: 80, z: 0 }, { x: 20, z: 0 })!;
  const turn = track(route, { x: 95, z: 45 }, 16);
  expect(turn.meters).toBeCloseTo(65);
  expect(turn.distance).toBeCloseTo(5);
  expect(track(route, { x: 97, z: 12 }, turn.meters).meters).toBeCloseTo(32);
  expect(track(route, { x: 150, z: 70 }, turn.meters).distance).toBeGreaterThan(
    20,
  );
  expect(track(route, route.end, 0).meters).toBeLessThan(100);
  expect(track(route, route.end, 330).meters).toBeCloseTo(route.length);
});

test("every baked hub has a two-way connection to every other hub", () => {
  const read = (file: string) =>
    JSON.parse(
      readFileSync(
        new URL("../public/maps/bengaluru/" + file + ".json", import.meta.url),
        "utf8",
      ),
    );
  const map = new Streets(read("routes"));
  const { heroes, region }: Manifest = read("manifest");
  expect(region).toBe("airport");
  expect(heroes).toHaveLength(22);
  const toll = heroes.find((h) => h.id === "sadahalli-toll")!;
  const cargo = heroes.find((h) => h.id === "kia-cargo")!;
  const airport = map.route(toll, cargo)!;
  expect(airport.length).toBeGreaterThan(6750);
  expect(airport.length).toBeLessThan(6950);
  expect(airport.turns[0].street).toContain("Trumpet");
  expect(airport.points.some((p) => p.street === "KIAL Entry Road")).toBe(true);
  for (const a of heroes)
    for (const b of heroes) {
      if (a.id === b.id) continue;
      const route = map.route(a, b)!;
      expect(route?.length, a.id + " → " + b.id).toBeGreaterThan(0);
      expect(Number.isFinite(route.start.yaw)).toBe(true);
      expect(
        route.points.every((p, i, pts) => !i || p.meters > pts[i - 1].meters),
      ).toBe(true);
      expect(
        route.turns.every(
          (turn, i, all) => !i || turn.meters > all[i - 1].meters,
        ),
      ).toBe(true);
    }
}, 90000);
