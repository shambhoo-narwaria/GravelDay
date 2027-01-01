import { start } from "./browser.mjs";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
mkdirSync("test-results", { recursive: true });
const { p, end } = await start(false, {
  isMobile: true,
  hasTouch: true,
  viewport: { width: 844, height: 390 },
});
const tap = (name) =>
  p.getByRole("button", { name, exact: true }).first().tap();
const shot = (name) =>
  p.screenshot({ path: "test-results/kia-" + name + ".png" });
p.setDefaultTimeout(45000);
try {
  await tap("Free Roam");
  const select = (key) => p.getByRole("combobox", { name: key, exact: true });
  await select("Start").selectOption("Sadahalli Toll Plaza");
  await select("Destination").selectOption("KIA · Cargo Road");
  await shot("map");
  await tap("Start driving");
  await p.waitForFunction(
    () => game.roam?.traffic?.flow.cars.length && !game.roam.loading,
  );
  await shot("toll");
  const result = await p.evaluate(async () => {
    const r = game.roam;
    const route = r.route;
    const visits = [];
    for (const h of r.atlas.manifest.heroes.slice(-5)) {
      r.travel(h);
      while (r.loading) await new Promise(requestAnimationFrame);
      visits.push({
        id: h.id,
        distance: Math.hypot(h.x - r.car.x, h.z - r.car.z),
        road: r.streamer.nearestRoad(r.car).distance,
        tiles: r.streamer.loaded.size,
        cache: r.streamer.cache.size,
        active: r.heroes.active.has(h.id),
      });
    }
    return { length: route.length, visits };
  });
  console.log(result);
  assert(result.length > 6600 && result.length < 7100);
  for (const v of result.visits)
    assert(
      v.active &&
        v.distance <
          (v.id === "kia-terminal" || v.id === "sadahalli-toll" ? 55 : 10) &&
        v.tiles <= 9 &&
        v.cache <= 18 &&
        v.road < 0.15,
    );
  await shot("terminal");
  for (const y of [7.4, 0]) {
    const actual = await p.evaluate(async (height) => {
      const r = game.roam;
      r.travel({ x: 6649.434, z: -17815.574, y: height });
      while (r.loading) await new Promise(requestAnimationFrame);
      for (let n = 0; n < 5; n++) await new Promise(requestAnimationFrame);
      return r.car.y;
    }, y);
    assert(Math.abs(actual - y) < 0.15, "Trumpet level " + actual);
    await shot(y ? "deck" : "underpass");
  }
} catch (e) {
  await shot("error");
  throw e;
} finally {
  await end();
}
