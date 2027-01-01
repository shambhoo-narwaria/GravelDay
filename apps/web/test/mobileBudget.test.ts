import { describe, expect, it } from "vitest";
import { readdirSync, statSync } from "node:fs";
import { Group } from "three";
import { MobileBudget } from "../src/engine/MobileBudget";
import { graphicsProfile } from "../src/engine/Renderer";
import { CrashEffects } from "../src/engine/freeRoam/CrashEffects";
describe("mobile resolution", () => {
  it("steps down for persistent load, ignores a pause and recovers gradually", () => {
    const b = new MobileBudget();
    let t = 1;
    const frames = (delta: number, n: number) => {
      for (let i = 0; i < n; i++) b.sample((t += delta), 30, true);
      return b.scale;
    };
    b.sample(t, 30, true);
    expect(frames(70, 23)).toBe(0.85);
    expect(frames(70, 23)).toBe(0.72);
    expect(frames(1500, 1)).toBe(0.72);
    expect(frames(16, 300)).toBe(0.85);
    expect(frames(16, 300)).toBe(1);
    frames(70, 23);
    expect(b.sample(t + 1, 30, false)).toBe(1);
  });
  it("keeps native canvas resolution at the 30fps target", () => {
    const b = new MobileBudget();
    for (let i = 1; i <= 300; i++) b.sample(i * 33.33, 30, true);
    expect(b.scale).toBe(1);
  });
});

describe("graphics tiers and airport tile budgets", () => {
  it("scales DPR, shadows, traffic, sparks and adaptive scaling cleanly across Low / Medium / High", () => {
    const low = graphicsProfile("Low", true);
    const med = graphicsProfile("Medium", true);
    const high = graphicsProfile("High", false);
    const ultra = graphicsProfile("Ultra", false);

    expect(low.adaptive).toBe(true);
    expect(med.adaptive).toBe(true);
    expect(med.defaultFps).toBe(60);
    expect(med.shadowSize).toBe(1024);
    expect(high.shadowSize).toBe(2048);
    expect(low.dpr).toBeLessThan(med.dpr);
    expect(med.dpr).toBeLessThan(high.dpr);
    expect(high.dpr).toBeLessThan(ultra.dpr);
    expect(low.sparkMax).toBeLessThan(med.sparkMax);
    expect(med.sparkMax).toBeLessThan(high.sparkMax);
    expect(low.trafficMax).toBeLessThan(med.trafficMax);
  });

  it("caps CrashEffects sparks by graphics tier and stays idle when no sparks are active", () => {
    const root = new Group();
    const fx = new CrashEffects(root, true);
    const car = { x: 0, z: 0, yaw: 0 };
    const hit = {
      x: 1,
      z: 2,
      nx: 0,
      nz: 1,
      power: 0.9,
      slide: 12,
      kind: "car" as const,
      target: {} as never,
    };

    // Potato emits zero sparks
    fx.strike(hit, car, false, "Potato");
    fx.draw(new Group(), 1 / 60);
    expect((root.children[0] as { count: number }).count).toBe(0);

    // Low caps spark bursts <= 18
    fx.strike(hit, car, false, "Low");
    fx.draw(new Group(), 1 / 60);
    const lowCount = (root.children[0] as { count: number }).count;
    expect(lowCount).toBeGreaterThan(0);
    expect(lowCount).toBeLessThanOrEqual(18);

    // After sparks expire, mesh count returns to 0
    fx.draw(new Group(), 2);
    expect((root.children[0] as { count: number }).count).toBe(0);
  });

  it("keeps every baked Bengaluru and Airport map tile lightweight for mobile streaming", () => {
    const dir = "public/maps/bengaluru/tiles";
    const files = readdirSync(dir).filter((f) => f.endsWith(".json"));
    expect(files.length).toBeGreaterThan(1000);
    let maxBytes = 0;
    for (const file of files) {
      const size = statSync(dir + "/" + file).size;
      if (size > maxBytes) maxBytes = size;
    }
    // Single tile stays well under 150 KB so 3x3 mobile loads stay smooth
    expect(maxBytes).toBeLessThan(150 * 1024);
  });
});
