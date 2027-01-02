import { it, expect } from "vitest";
import { MeleeCombatSystem } from "../src/engine/freeRoam/MeleeCombatSystem";
it("chains strikes, rewards timed dodges, blocks and regenerates outside combat", () => {
  const c = new MeleeCombatSystem();
  for (let i = 1; i <= 3; i++) {
    c.begin();
    expect(c.combo).toBe(i);
    c.tick(0.6);
  }
  expect(c.power).toBeGreaterThan(1);
  expect(c.evade()).toBe(true);
  c.tick(0.12);
  expect(c.hit(10)).toBe(0);
  c.begin();
  expect(c.heavy).toBe(true);
  c.tick(1);
  c.guard = true;
  expect(c.hit(10)).toBeCloseTo(2.4);
  c.tick(9);
  expect(c.hp).toBe(100);
  c.guard = false;
  c.hit(120);
  c.tick(12);
  expect(c.hp).toBe(0);
});
