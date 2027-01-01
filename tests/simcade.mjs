import { start } from "./browser.mjs";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
mkdirSync("test-results", { recursive: true });
const mobile = process.argv.includes("--mobile");
const sizes = mobile
  ? [
      [844, 390],
      [390, 844],
    ]
  : [[1200, 720]];
const { p, browser, end } = await start(false, {
  viewport: { width: sizes[0][0], height: sizes[0][1] },
  hasTouch: mobile,
  isMobile: mobile,
});
const click = async (name) =>
  p.getByRole("button", { name, exact: true }).first().click();
const save = async (s) =>
  p.screenshot({ path: "test-results/drive-" + s + ".png" });
try {
  await click("Free Roam");
  await p
    .getByLabel("Destination", { exact: true })
    .selectOption("MG Road Metro");
  await click("Start driving");
  await p.locator(".gps-arrow").waitFor();
  await p.waitForFunction(() => game.roam?.streamer.ready);
  if (mobile) await click("More");
  await click("Cycle speed mode");
  if (mobile) await click("More");
  await p.waitForFunction(() => game.roam.physics.spec.topSpeedKmh === 230);
  await p.getByTitle("Pause").click();
  await click("Drive settings");
  await p.getByLabel("Top speed", { exact: true }).press("End");
  await p.waitForFunction(() => game.roam.physics.spec.topSpeedKmh === 320);
  for (let n = 0; n < 4; n++)
    await p.getByLabel("Top speed", { exact: true }).press("ArrowLeft");
  await p.getByLabel("Drivetrain").selectOption("RWD");
  await p.getByLabel("Transmission").selectOption("Manual");
  await click("Pro / Realistic");
  await p.getByText("Advanced assists").click();
  await p.getByLabel("Realistic Monsoon Grip", { exact: false }).uncheck();
  await p.getByText("Advanced assists").click();
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height });
    await p.locator(".drive-dialog").evaluate((el) => (el.scrollTop = 0));
    await save("settings-" + width);
    assert(
      await p
        .locator(".drive-dialog")
        .evaluate((e) => e.clientWidth + 1 >= e.scrollWidth),
    );
  }
  await click("Resume");
  const spec = await p.evaluate(() => game.roam.physics.spec);
  assert.deepEqual(
    [
      spec.topSpeedKmh,
      spec.drivetrain,
      spec.handling,
      spec.transmission,
      spec.monsoon,
    ],
    [300, "RWD", "Pro", "Manual", false],
  );
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height });
    await p.waitForTimeout(450);
    await save("roam-" + width);
    const clashes = await p.evaluate(() => {
      const nodes = [
        ...document.querySelectorAll(
          ".pedals button,.osm-credit,.instruments,.roam-radar,.roam-nav,.cruise-stats,.roaming > .moods,.gps-arrow,.current-place",
        ),
      ];
      const list = [];
      for (let j = 0; j < nodes.length; j++) {
        const a = nodes[j].getBoundingClientRect();
        if (
          a.left < 0 ||
          a.top < 0 ||
          a.right > innerWidth + 1 ||
          a.bottom > innerHeight + 1
        )
          list.push(nodes[j].className + " outside");
        for (const other of nodes.slice(j + 1)) {
          const b = other.getBoundingClientRect();
          if (
            Math.min(a.right, b.right) > Math.max(a.left, b.left) + 1 &&
            Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top) + 1
          )
            list.push([nodes[j].className, other.className]);
        }
      }
      return list;
    });
    console.log(width, "overlaps", JSON.stringify(clashes));
    assert.deepEqual(clashes, []);
  }
  if (mobile) await p.getByRole("button", { name: "Shift up" }).tap();
  else await p.keyboard.press("e");
  await p.waitForFunction(() => game.roam.car.gear === 2);
  await p.waitForFunction(() => !game.roam.car.shiftCut);
  if (mobile) await p.getByRole("button", { name: "Shift down" }).tap();
  else await p.keyboard.press("q");
  await p.waitForFunction(() => game.roam.car.gear === 1);
  await p.keyboard.down("w");
  await p.waitForFunction(() => game.roam.car.speedKmh > 15);
  await p.keyboard.up("w");
  await p.reload();
  await p.waitForFunction(() => window.game?.last > 0);
  assert.equal(await p.evaluate(() => game.drive.topSpeedKmh), 300);
  await p.getByText("DO A LAP").click();
  await p.waitForFunction(() => game.sim.tick >= 5);
  assert(
    await p.evaluate(
      () =>
        !game.sim.tuning.drive &&
        !game.manual &&
        game.sim.car.topSpeedKmh === 230,
    ),
  );
  await save("daily-" + sizes.at(-1)[0]);
  if (mobile) await click("More");
  await p.getByTitle("Tuning").click();
  await click("Drive");
  await p.waitForFunction(() => game.sim.car.topSpeedKmh === 300);
  if (mobile) await click("More");
  await p.getByTitle("Tuning").click();
  await click("Exit tuning");
  await p.waitForFunction(() => game.sim.tick > 2);
  assert.equal(await p.evaluate(() => game.sim.car.topSpeedKmh), 230);
  console.log(
    "Live setup, manual shifting, reload, ranked lock and practice passed",
  );
  await end();
} finally {
  await browser.close();
}
