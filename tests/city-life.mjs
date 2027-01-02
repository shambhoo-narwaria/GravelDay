import { start } from "./browser.mjs";
import assert from "node:assert/strict";
const { p, end } = await start(false, {
  isMobile: true,
  hasTouch: true,
  viewport: { width: 844, height: 390 },
});
const tap = (name) =>
  p.getByRole("button", { name, exact: true }).first().tap();
const shot = (name) =>
  p.screenshot({ path: "test-results/life-" + name + ".png" });
try {
  p.setDefaultTimeout(60000);
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForTimeout(500);
  await shot("home-portrait");
  await p.setViewportSize({ width: 844, height: 390 });
  await shot("home");
  await tap("Free Roam");
  await p
    .getByRole("combobox", { name: "Start", exact: true })
    .selectOption("Church Street");
  await tap("Start driving");
  await p.waitForFunction(() => game.roam?.onFoot && !game.roam.loading);
  await shot("drive");
  await tap("Horn");
  await tap("Exit Car");
  await p.waitForFunction(() => game.roam.onFoot.phase === "on_foot");
  await tap("JUMP");
  for (const [width, height] of [
    [844, 390],
    [390, 844],
    [1280, 720],
  ]) {
    await p.setViewportSize({ width, height });
    await p.waitForTimeout(1200);
    await shot(width);
    assert(
      await p.evaluate(() => {
        const controls = Array.from(
          document.querySelectorAll(
            ".roam-radar,.onfoot-actions,.onfoot-stick,.onfoot-prompts,.quick-actions,.current-place",
          ),
        ).map((e) => e.getBoundingClientRect());
        return controls.every((r, i) =>
          controls
            .slice(i + 1)
            .every(
              (b) =>
                Math.min(r.right, b.right) - Math.max(r.left, b.left) <= 1 ||
                Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) <= 1,
            ),
        );
      }),
      "control overlap at " + width,
    );
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  }
  await p.keyboard.press("f");
  await p.waitForFunction(() => game.roam.onFoot.phase === "driving");
  await tap("More");
  await shot("more");
  await p.getByText("City Heat · Off").tap();
  await p.evaluate(() => game.roam.life.heat.raise());
  await p.waitForFunction(() => game.roam.traffic.flow.special.length === 1);
  await p.evaluate(() => game.roam.travel({ x: 735.6, z: 7136.7 }));
  await p.waitForFunction(() => !game.roam.loading);
  console.log(
    await p.evaluate(() => ({
      x: game.roam.car.x,
      z: game.roam.car.z,
      service: game.roam.service,
    })),
  );
  await shot("customs");
  await p.evaluate(() => game.roam.life.heat.raise());
  await tap("Respray & Repair");
  assert.equal(await p.evaluate(() => game.roam.life.heat.stars), 0);
  await p.keyboard.press("f");
  await p.waitForFunction(() => game.roam.onFoot.phase === "on_foot");
  await p.waitForFunction(() => game.roam.life.walkersVisible > 0);
  await p.evaluate(() => {
    const r = game.roam,
      f = r.onFoot,
      w = r.life.walkers[0];
    f.boy.x = w.x + 2;
    f.boy.z = w.z;
    f.boy.speed = 0;
    f.nearbyCar = null;
    f.nearbyVenue = null;
    r.greet();
    if (!r.life.walkers.some((x) => x.greetUntil > r.life.time))
      throw Error("No wave response");
  });
  await p.waitForTimeout(700);
  await shot("wave");
  await tap("Ask a local");
  await p.waitForTimeout(350);
  await shot("tip");
  await tap("Show route");
  assert(await p.evaluate(()=>!!game.roam.gps && !game.roam.life.speaker));
  await p.keyboard.press("m");
  await p.waitForSelector(".city-map");
  await shot("walking-map");
} finally {
  await end();
}
