import { start } from "./browser.mjs";
import assert from "node:assert/strict";
const { p, browser, end } = await start();
const click = (name) =>
  p.getByRole("button", { name, exact: true }).first().click();
const photo = (name) => p.screenshot({ path: "test-results/" + name + ".png" });
const drive = async (ticks) =>
  p.evaluate((n) => {
    for (let i = 0; i < n && game.mode === "race"; i++) game.tick(true);
  }, ticks);
try {
  await photo("stage");
  console.log(await p.evaluate(() => game.renderer.gl.info.render));
  await click("Pace cars");
  await photo("targets");
  await click("Race Silver");
  await p.waitForFunction(() => game.mode === "race");
  await drive(480);
  await photo("feedback");
  await drive(6000);
  await p.waitForSelector(".results");
  await p.waitForTimeout(850);
  await photo("podium");
  console.log("Finish", await p.locator(".results").innerText());
  assert(await p.locator(".award").isVisible());
  assert.equal(await p.locator(".sector-line i").count(), 10);
  await click("Split times");
  await photo("splits");
  assert.equal(await p.locator(".split-row").count(), 10);
  await click("Close");
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForTimeout(250);
  await photo("podium-phone");
  await click("Replay");
  await p.waitForFunction(() => game.mode === "replay");
  await p.evaluate(() => {
    for (let i = 0; i < 7000 && !game.sim.finished; i++) game.tick();
  });
  assert(
    await p.evaluate(() => game.sim.stateHash === game.lastReplay.finalHash),
  );
  await click("Exit");
  await p.waitForTimeout(400);
  await photo("stage-phone");
  await click("DO A LAP");
  await drive(565);
  await photo("note-phone");
  await drive(6600);
  await click("Split times");
  await p.getByTitle("Replay · Gate 7").click();
  await p.waitForFunction(
    () => game.mode === "replay" && game.sim.progress > 0.54,
  );
  await p.evaluate(() => {
    game.paused = true;
    game.seek(1400);
  });
  const first = await p.evaluate(() => game.sim.stateHash);
  await p.evaluate(() => {
    game.seek(260);
    game.seek(1400);
  });
  assert.equal(await p.evaluate(() => game.sim.stateHash), first);
  await p.getByRole("slider").press("ArrowRight");
  assert.equal(await p.evaluate(() => game.sim.tick), 1401);
  await click("Exit");
  await p.evaluate(() => localStorage.removeItem("gd.pb." + game.track.date));
  await click("DO A LAP");
  await p.evaluate(() => {
    const input = game.input.read;
    let delay = 60 * 19;
    game.input.read = () => ({ steer: 0, throttle: 0, brake: 0, handbrake: 0 });
    game.countdown = 0;
    while (delay-- > 0) game.tick();
    game.input.read = input;
    while (game.mode === "race" && game.sim.tick < 6500) game.tick(true);
  });
  await p.waitForSelector(".next-target");
  await p.waitForTimeout(700);
  await photo("chase-phone");
  await p.locator(".next-target").click();
  assert(
    await p.evaluate(
      () => game.mode === "race" && game.stats.sectors.length === 0,
    ),
  );
  await drive(6500);
  await click("Retry");
  assert(
    await p.evaluate(
      () => game.mode === "race" && game.stats.sectors.length === 0,
    ),
  );
  await end();
} catch (e) {
  await photo("challenge-error");
  throw e;
} finally {
  await browser.close();
}
