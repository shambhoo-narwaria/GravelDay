import { test, expect } from "vitest";
import { readFileSync } from "node:fs";
import {
  churchApproaches,
  dressChurch,
  isChurch,
} from "../src/engine/freeRoam/ChurchStreet";
import {
  nearest,
  type CityTile,
  type Line,
} from "../src/engine/freeRoam/mapData";
import type { Items } from "../src/engine/freeRoam/StreetLife";
const dir = "public/maps/bengaluru/";
const { heroes, tileSize } = JSON.parse(
  readFileSync(dir + "manifest.json", "utf8"),
);
test("Church Street keeps the driving corridor and junctions clear on both tiles", () => {
  const styles = new Set<number>();
  for (const x of [0, 1]) {
    const data: CityTile = JSON.parse(
      readFileSync(dir + "tiles/t_" + x + "_14.json", "utf8"),
    );
    const copy = JSON.stringify(data.roads);
    const surfaces = churchApproaches(data.roads);
    expect(JSON.stringify(data.roads)).toBe(copy);
    for (const road of surfaces) {
      expect(road.p.length).toBeGreaterThanOrEqual(4);
      expect(road.p.every(Number.isFinite)).toBe(true);
    }
    const lots: Line[] = [],
      readers: Items[] = [[], [], []];
    dressChurch(
      data,
      heroes,
      [],
      [],
      [],
      [],
      [],
      lots,
      (_a, _b, id, blade) => {
        if (!blade) styles.add(id);
      },
      false,
      false,
      readers,
      tileSize,
    );
    expect(lots.length).toBeGreaterThan(5);
    expect(readers.flat().length).toBeGreaterThan(5);
    for (const [x, , z] of readers.flat())
      for (const road of data.roads)
        expect(nearest(road.p, { x, z }).distance).toBeGreaterThan(
          isChurch(road) ? 3 : road.widthM / 2,
        );
    for (const lot of lots)
      for (let j = 0; j < 8; j += 2) {
        for (const road of data.roads)
          expect(
            nearest(road.p, { x: lot[j], z: lot[j + 1] }).distance,
          ).toBeGreaterThan(road.widthM / 2);
      }
  }
  expect([...styles]).toContain(0);
  expect([...styles]).toContain(1);
});

import { nightlife } from "../src/engine/freeRoam/nightlife";
import { pubFronts } from "../src/engine/freeRoam/PubFronts";
import { TrafficFlow } from "../src/engine/freeRoam/TrafficFlow";
import { Streets } from "../src/engine/freeRoam/Navigation";
test("Friday Night venues are attached to mapped walls and accessible from Church Street", () => {
  const streets = new Streets(
    JSON.parse(readFileSync(dir + "routes.json", "utf8")),
  );
  const traffic = new TrafficFlow(streets);
  traffic.step(nightlife[0], -1.33, 0.04, 19);
  expect(
    traffic.lights.some((j) => Math.hypot(j.x - 302.2, j.z - 7132.8) < 1),
  ).toBe(false);
  const signs = new Set<number>();
  for (const tile of [0, 1]) {
    const data: CityTile = JSON.parse(
      readFileSync(dir + "tiles/t_" + tile + "_14.json", "utf8"),
    );
    const guests: Items[] = [[], [], []];
    pubFronts(data, [], [], [], guests, (_a, _b, height, _h, id, blade) => {
      if (!blade && id < nightlife.length) {
        expect(height).toBeCloseTo(nightlife[id].floor * 3.65);
        signs.add(id);
      }
    });
    for (const [x, , z] of guests.flat()) {
      const nearestRoad = Math.min(
        ...data.roads.map(
          (r) => nearest(r.p, { x, z }).distance - r.widthM / 2,
        ),
      );
      expect(nearestRoad).toBeGreaterThan(0.15);
    }
    for (const venue of nightlife.filter(
      (v) => Math.floor(v.x / tileSize) === tile,
    )) {
      expect(
        Math.min(
          ...data.roads
            .filter(isChurch)
            .map((r) => nearest(r.p, venue).distance),
        ),
      ).toBeLessThan(0.7);
      expect(streets.route(heroes[0], venue)).toBeDefined();
    }
  }
  expect(signs.size).toBe(nightlife.length);
});
