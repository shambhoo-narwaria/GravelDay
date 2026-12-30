import { test, expect } from "vitest";
import { readFileSync } from "node:fs";
import { convert } from "./import-osm";
test("imports closed WGS84 loop and rejects impossible grades", () => {
  const geo = readFileSync("sample.geojson", "utf8");
  expect(convert(geo).points).toHaveLength(512);
  expect(() => convert(geo, (_, __, i) => (i % 2) * 90)).toThrow(/Slope/);
});
