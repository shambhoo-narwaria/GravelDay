import { describe, expect, it } from "vitest";
import { MobileBudget } from "../src/engine/MobileBudget";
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
