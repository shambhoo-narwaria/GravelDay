import { it, expect } from "vitest";
import { stepCompanionAI } from "../src/engine/freeRoam/CharacterActor";
it("walks hand in hand and drops behind when sprinting", () => {
  const lead = { x: 0, z: 0, yaw: 0, speed: 1.8 },
    partner = { ...lead, x: 1.6 };
  const walk = () => {
    for (let i = 0; i < 180; i++) {
      lead.z -= lead.speed / 120;
      stepCompanionAI(partner, lead, 1 / 120, (x, z) => ({ x, z }));
    }
  };
  walk();
  expect(partner.x).toBeCloseTo(0.69, 1);
  expect(Math.abs(partner.z - lead.z)).toBeLessThan(0.25);
  lead.speed = 4.5;
  walk();
  expect(partner.z - lead.z).toBeGreaterThan(1);
});
