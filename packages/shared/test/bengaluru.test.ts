import { test, expect } from "vitest";
import {
  rallyDate,
  midnightIST,
  week,
  archive,
  stage,
  generate,
  validateTrack,
  dayMs,
  hash,
} from "../src";

test("the new rally day and Monday cup open at 00:00 in Bengaluru", () => {
  const boundary = Date.parse("2027-01-03T18:30:00Z");
  expect(midnightIST("2027-01-04")).toBe(boundary);
  expect(rallyDate(boundary - 1)).toBe("2027-01-03");
  expect(rallyDate(boundary)).toBe("2027-01-04");
  expect(week(boundary - 1)).toBe("2026-12-28");
  expect(week(boundary)).toBe("2027-01-04");
  expect(archive(boundary)).toHaveLength(14);
  expect(archive(boundary)[0]).toEqual(stage("2027-01-03"));
  expect(archive(boundary).at(-1)).toEqual(stage("2026-12-21"));
});

test("all 26 Bengaluru locations rotate in order, retaining date-based seeds", () => {
  const days = Array.from({ length: 30 }, (_, i) =>
    rallyDate(midnightIST("2026-01-01") + i * dayMs),
  );
  const stages = days.map(stage);
  expect(stages[0]).toMatchObject({
    name: "Nandi Hills Hairpins",
    tagline: "Sunrise climb",
  });
  expect(stages[25].name).toBe("Basavanagudi Bugle Rock");
  expect(new Set(stages.map((s) => s.name)).size).toBe(26);
  expect(stages[26].name).toBe(stages[0].name);
  for (const s of stages) {
    expect(stage(s.date)).toEqual(s);
    expect(s.tagline.length).toBeGreaterThan(0);
    expect(s.seed).toEqual(hash(s.date));
    validateTrack(generate(s));
  }
});
