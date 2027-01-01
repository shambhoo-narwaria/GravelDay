import { start } from "./browser.mjs";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
mkdirSync("test-results", { recursive: true });
const { p, browser, end } = await start(false, {
  viewport: { width: 714, height: 278 },
  isMobile: true,
  hasTouch: true,
});
const tap = (name) =>
  p.getByRole("button", { name, exact: true }).first().tap();
const shot = (name) =>
  p.screenshot({ path: "test-results/controls-" + name + ".png" });
const actions = p.locator(".quick-actions");
const drawer = p.locator(".driving-options");
async function verify(first) {
  await actions.waitFor();
  assert.deepEqual(
    await actions
      .locator("button")
      .evaluateAll((bs) => bs.map((b) => b.getAttribute("aria-label"))),
    [first, "Camera", "Pause", "More"],
  );
  assert.equal(
    await p
      .locator(
        ".hud .moods, .hud .speed-mode, .hud .dial-line, .hud .assist-lights, .hud .slip-angle",
      )
      .count(),
    0,
  );
  assert.equal(await p.locator(".compact-speed > *").count(), 3);
  await tap("More");
  await drawer.waitFor();
  assert(
    await drawer.evaluate((e) => {
      const r = e.getBoundingClientRect();
      return (
        r.top > 0 &&
        r.bottom <=
          document.querySelector(".pad-hb").getBoundingClientRect().top &&
        r.left >= 0 &&
        r.right <= innerWidth &&
        e.scrollWidth <= e.clientWidth &&
        e.scrollHeight <= e.clientHeight
      );
    }),
  );
  await shot(first === "City map" ? "city-more" : "rally-more");
  await tap("Monsoon Dusk");
  await p.getByLabel("Headlights").selectOption("On");
  assert.deepEqual(
    await p.evaluate(() => [game.settings.headlights, game.settings.mood]),
    ["On", "Monsoon Dusk"],
  );
  await p.keyboard.press("Escape");
  assert(!(await drawer.isVisible()));
  assert(!(await p.evaluate(() => game.paused)));
}
try {
  await tap("Free Roam");
  await p
    .getByLabel("Destination", { exact: true })
    .selectOption("MG Road Metro");
  await tap("Start driving");
  await p.waitForFunction(() => game.roam?.streamer.ready && game.roam?.route);
  await verify("City map");
  for (const [width, height] of [
    [568, 320],
    [390, 844],
    [844, 390],
  ]) {
    await p.setViewportSize({ width, height });
    await tap("More");
    await shot("drawer-" + width);
    assert(
      await drawer.evaluate((e) => {
        const pane = e.getBoundingClientRect();
        const pedal = document
          .querySelector(".pad-gas")
          .getBoundingClientRect();
        return (
          pane.bottom <= pedal.top &&
          pane.top >=
            document.querySelector(".gps-arrow").getBoundingClientRect()
              .bottom &&
          e.scrollWidth <= e.clientWidth &&
          e.scrollHeight <= e.clientHeight
        );
      }),
    );
    await tap("More");
  }
  await p.setViewportSize({ width: 714, height: 278 });
  await tap("More");
  await tap("Cycle speed mode");
  assert.equal(await p.evaluate(() => game.roam.physics.spec.topSpeedKmh), 230);
  await tap("Reset to road");
  await tap("More");
  const pad = await p.locator(".pad-left").boundingBox();
  const cdp = await p.context().newCDPSession(p);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: pad.x + 8, y: pad.y + 8, id: 1 }],
  });
  await p.waitForFunction(() => game.input.touch.held("left"));
  assert(!(await drawer.isVisible()));
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await tap("Camera");
  await tap("Pause");
  await tap("Main menu");
  await p.getByText("DO A LAP").first().tap();
  await p.waitForFunction(() => game.sim.tick > 3);
  await shot("rally");
  await verify("Restart");
  await tap("More");
  await tap("Tuning");
  await p.getByRole("dialog", { name: "Practice tuning" }).waitFor();
  await tap("Drive");
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForTimeout(500);
  await shot("portrait");
  await end();
  console.log(
    "Mobile toolbar, actions, lighting, Escape, touch steering and tuning passed",
  );
} finally {
  await browser.close();
}
