import { start } from "./browser.mjs";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
mkdirSync("test-results", { recursive: true });
for (const [width, height] of [
  [390, 844],
  [844, 390],
  [1366, 768],
]) {
  const mobile = width !== 1366;
  const { p, browser, end } = await start(false, {
    hasTouch: mobile,
    isMobile: mobile,
    viewport: { width, height },
  });
  const photo = (label) =>
    p.screenshot({
      path: "test-results/route-" + width + "-" + label + ".png",
    });
  const tap = (loc) => (mobile ? loc.tap() : loc.click());
  const click = (name) =>
    tap(p.getByRole("button", { name, exact: true }).first());
  const from = p.getByRole("combobox", { name: "Start", exact: true }),
    to = p.getByRole("combobox", { name: "Destination", exact: true });
  try {
    if (mobile)
      await p.evaluate(() => {
        const css = document.documentElement.style;
        const portrait = innerHeight > innerWidth;
        for (const [name, n] of Object.entries(
          portrait
            ? { st: 47, sb: 34, sl: 0, sr: 0 }
            : { st: 0, sb: 21, sl: 47, sr: 47 },
        ))
          css.setProperty("--" + name, n + "px");
      });
    await click("Free Roam");
    await from.waitFor();
    assert.equal(await from.locator(":scope > option").count(), 22);
    assert.equal(await to.locator(":scope > option").count(), 23);
    assert.equal(await from.inputValue(), "Church Street");
    await to.selectOption("Church Street");
    assert(await p.getByRole("button", { name: "Start driving" }).isDisabled());
    const canvas = p.locator(".city-map canvas");
    const size = await canvas.boundingBox();
    const pin = async (x, y) => {
      const pos = { position: { x: x * size.width, y: y * size.height } };
      if (mobile) await canvas.tap(pos);
      else await canvas.click(pos);
    };
    await click("Fit city");
    await click("Pick start on map");
    await pin(0.46, 0.48);
    assert((await from.inputValue()) !== "Church Street");
    await click("Fit city");
    await click("Pick destination on map");
    // The airport extension leaves the southeast corner outside the
    // mapped road corridor. Pick the central street grid on wide canvases.
    await pin(mobile ? 0.57 : 0.43, mobile ? 0.67 : 0.72);
    assert((await to.inputValue()) !== "Church Street");
    await from.selectOption("MG Road Metro");
    await to.selectOption("Church Street");
    await click("Swap start and destination");
    assert.equal(await from.inputValue(), "Church Street");
    assert.equal(await to.inputValue(), "MG Road Metro");
    await click("Fit route");
    await photo("plan");
    await click("Start driving");
    await p.locator(".gps-arrow").waitFor();
    await p.waitForFunction(() => game.roam.streamer.ready && game.roam.route);
    const init = await p.evaluate(() => {
      const r = game.roam;
      return {
        length: r.route.length,
        angle: Math.cos(r.car.yaw - r.route.start.yaw),
        turn: r.route.turns[0].action,
        spot: r.gps.name,
      };
    });
    assert(init.length > 1000 && init.angle > 0.99);
    assert.equal(init.turn, "Turn right");
    assert.equal(init.spot, "MG Road Metro");
    await photo("drive");
    const bounds = await p.locator(".gps-arrow").boundingBox();
    assert(bounds && bounds.x >= 0 && bounds.x + bounds.width <= width);
    const overlaps = await p.evaluate(() => {
      const nav = document.querySelector(".gps-arrow").getBoundingClientRect();
      return [
        ".current-place",
        ".roam-nav",
        ".roaming .moods",
        ".steering-pad",
        ".pedal-pad",
      ].filter((s) => {
        const b = document.querySelector(s)?.getBoundingClientRect();
        return (
          b &&
          b.left < nav.right &&
          b.right > nav.left &&
          b.top < nav.bottom &&
          b.bottom > nav.top
        );
      });
    });
    assert.deepEqual(overlaps, []);
    await tap(p.locator(".roam-radar"));
    await photo("edit");
    assert.equal(await from.inputValue(), "Current position");
    await to.selectOption("UB City");
    const position = () => p.evaluate(() => [game.roam.car.x, game.roam.car.z]);
    const before = await position();
    await click("Set GPS Pin");
    assert.deepEqual(await position(), before);
    assert.equal(await p.evaluate(() => game.roam.gps.name), "UB City");
    if (!mobile) {
      await p.keyboard.down("w");
      await p.waitForFunction(() => game.roam.progress > 12);
      await p.keyboard.up("w");
      // Reproduce a missed turn by relocating to a different street in the
      // same tile, then validate automatic replanning and the arrival banner.
      await p.evaluate(() => {
        const r = game.roam;
        window.oldRoute = r.route;
        const h = r.atlas.manifest.heroes.find((h) => h.id === "mg-road-metro");
        const snap = r.atlas.streets.snap(h);
        r.physics.reset({ ...snap, yaw: 0 });
      });
      await p.waitForFunction(
        () => game.roam.route && game.roam.route !== window.oldRoute,
      );
      assert.equal(await p.evaluate(() => game.roam.gps.name), "UB City");
      await p.evaluate(() => {
        const r = game.roam;
        r.progress = r.route.length - 20;
        r.physics.reset({ ...r.route.end, yaw: 0 });
      });
      await p.waitForFunction(
        () => !game.roam.gps && !game.roam.route && !game.roam.beacon.visible,
      );
      assert.match(
        await p.locator(".roam-progress").textContent(),
        /Arrived at UB City/,
      );
    } else {
      await tap(p.locator(".roam-radar"));
      await click("Clear GPS");
      await p.locator(".gps-arrow").waitFor({ state: "hidden" });
    }
    console.log(width, "route, directions and in-session updates passed");
    await end();
  } finally {
    await browser.close();
  }
}
