import { it, expect } from "vitest";
import {
  impulse,
  Recovery,
  Suspension,
} from "../src/engine/freeRoam/GroundedPhysics";
it("weights collisions by vehicle and settles the boarding spring", () => {
  const a = new Recovery(),
    s = new Suspension();
  s.v = -0.8;
  expect(impulse(5, "bus")).toBeGreaterThan(impulse(5, "bike"));
  a.impact(1, 0, impulse(5, "bus"));
  a.tick(0.4);
  expect(a.tilt).toBeGreaterThan(1);
  for (let i = 0; i < 240; i++) {
    a.tick(1 / 120);
    s.step(1 / 120);
  }
  expect(a.tilt).toBe(0);
  expect(s.y).toBeCloseTo(0, 5);
});
