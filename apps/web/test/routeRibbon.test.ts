import { test, expect } from "vitest";
import { guidePoints, RouteRibbon } from "../src/engine/freeRoam/RouteRibbon";
import { track, type Route } from "../src/engine/freeRoam/Navigation";

const points = [
  { x: 0, z: 0, yaw: 0, meters: 0, street: "Start" },
  { x: 0, z: -100, yaw: Math.PI / 2, meters: 100, street: "Next" },
  { x: 500, z: -100, yaw: Math.PI / 2, meters: 600, street: "Next" },
];
const route: Route = {
  start: points[0],
  end: points[2],
  length: 600,
  points,
  turns: [],
};
test("long routes submit only the visible segments, including when reversing", () => {
  const points = Array.from({ length: 1001 }, (_, i) => ({
    ...route.start,
    meters: i * 10,
    z: -i * 10,
  }));
  const long = {
    ...route,
    points,
    start: points[0],
    end: points[1000],
    length: 10000,
  };
  const ribbon = new RouteRibbon();
  ribbon.setRoute(long);
  for (const at of [0, 5000, 10000, 400]) {
    ribbon.update(at, 0);
    const { start, count } = ribbon.geometry.drawRange;
    expect(start).toBe(Math.max(0, at / 10 - 1) * 6);
    expect(start + count).toBe(Math.min(1000, at / 10 + 36) * 6);
    expect(track(long, { x: 0, z: -at }, at).meters).toBe(at);
  }
  ribbon.geometry.dispose();
  ribbon.material.dispose();
});
test("guidance rounds the bend without altering GPS progress", () => {
  const path = guidePoints(route);
  expect(path[0]).toBe(route.start);
  expect(path.at(-1)).toBe(route.end);
  expect(path.length).toBeGreaterThan(points.length);
  for (let i = 1; i < path.length; i++)
    expect(path[i].meters).toBeGreaterThan(path[i - 1].meters);
  const turn = path.find((p) => p.meters === 100)!;
  expect(Math.hypot(turn.x, turn.z + 100)).toBeLessThan(1.5);
  expect(turn.x).toBeGreaterThan(0);
});
test("route visibility extends with speed and clears at destination", () => {
  const ribbon = new RouteRibbon();
  ribbon.setRoute(route);
  ribbon.update(35, 0, 0);
  const u = ribbon.material.uniforms;
  expect(u.ahead.value).toBe(360);
  expect(u.phase.value).toBe(0);
  ribbon.update(100, 1.2, 70);
  expect(u.ahead.value).toBe(480);
  expect(u.progress.value).toBe(100);
  expect(u.end.value).toBe(600);
  expect(ribbon.geometry.attributes.position.array.every(Number.isFinite)).toBe(
    true,
  );
  ribbon.setRoute();
  expect(ribbon.visible).toBe(false);
  ribbon.material.dispose();
  ribbon.geometry.dispose();
});
