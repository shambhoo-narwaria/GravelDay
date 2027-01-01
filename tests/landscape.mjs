import { start } from "./browser.mjs";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
mkdirSync("test-results", { recursive: true });
const { p, browser, end } = await start(false, {
  viewport: { width: 714, height: 278 },
  hasTouch: true,
  isMobile: true,
});
try {
  const sizes = [
    [714, 278],
    [708, 339],
    [844, 390],
    [568, 320],
    [390, 844],
  ];
  async function shots(phase) {
    for (const [width, height] of sizes) {
      await p.setViewportSize({ width, height });
      await p.evaluate(() => document.fonts.ready);
      await p.waitForTimeout(200);
      await p.screenshot({ path: "test-results/" + phase + width + ".png" });
      const check = await p.evaluate((phase) => {
        const elements = [
          ...document.querySelectorAll(
            phase === "home"
              ? ".home .go,.home .pace-link,.home .dock,.home h1,.home .top,.home .moods"
              : phase === "planner"
                ? ".route-inputs,.route-title,.roam-actions,.city-map,.route-summary"
                : ".roam-nav,.current-place,.cruise-stats,.moods,.roam-progress [role='status'],.gps-arrow,.speed.instruments,.roam-radar,.pad-hb,.pad-gas,.pad-brake,.steering-pad,.osm-credit",
          ),
        ]
          .map((e) => [e.className, e.getBoundingClientRect()])
          .filter(([n, b]) => b.width && b.height);
        const errors = [];
        elements.forEach(([name, r], i) => {
          if (
            r.top < -0.5 ||
            r.left < -0.5 ||
            r.right > innerWidth + 0.5 ||
            r.bottom > innerHeight + 0.5
          )
            errors.push([name, "bounds"]);
          for (const [k, b] of elements.slice(i + 1))
            if (
              Math.min(b.right, r.right) - Math.max(b.left, r.left) > 1 &&
              Math.min(b.bottom, r.bottom) - Math.max(b.top, r.top) > 1
            )
              errors.push([name, k]);
        });
        return errors;
      }, phase);
      assert.deepEqual(check, [], phase + " at " + width);
    }
    await p.setViewportSize({ width: 714, height: 278 });
  }
  await shots("home");
  await p
    .getByRole("button", { name: "Free Roam", exact: true })
    .first()
    .click({ timeout: 7000 });
  await p
    .getByLabel("Destination", { exact: true })
    .selectOption("MG Road Metro");
  await shots("planner");
  await p.getByRole("button", { name: "Start driving", exact: true }).click();
  await p.waitForFunction(() => game.roam?.streamer.ready && game.roam?.route);
  await p.waitForTimeout(350);
  await shots("driving");
  await p.waitForTimeout(300);
  await p.getByRole("button", { name: "Open map" }).click();
  await p
    .getByLabel("Destination", { exact: true })
    .selectOption("Kling Brewery");
  await p.getByRole("button", { name: "Fit route" }).click();
  await p.screenshot({ path: "test-results/swap714.png" });
  await p.getByRole("button", { name: "Set GPS Pin" }).click();
  await p.waitForTimeout(450);
  assert.deepEqual(
    await p.evaluate(() => ({
      to: game.roam.gps?.name,
      range: game.roam.ribbon.material.uniforms.ahead.value,
    })),
    { to: "Kling Brewery", range: 360 },
  );
  await end();
} finally {
  await browser.close();
}
