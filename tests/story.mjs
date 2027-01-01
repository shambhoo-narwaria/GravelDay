import { start } from "./browser.mjs";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
mkdirSync("test-results", { recursive: true });
const { p, end } = await start(false, {
  viewport: { width: 844, height: 390 },
  isMobile: true,
  hasTouch: true,
});
p.setDefaultTimeout(35000);
const tap = (name) =>
  p.getByRole("button", { name, exact: true }).first().tap();
const shot = (name) =>
  p.screenshot({ path: "test-results/story-" + name + ".png" });
const loaded = () => p.waitForFunction(() => game.roam && !game.roam.loading);
async function free(golden = false) {
  await loaded();
  assert.deepEqual(
    await p.evaluate(() => {
      let r = game.roam;
      return [
        !!r.story,
        !!r.route,
        !!r.gps,
        r.traffic.flow.special.length,
        game.paused,
        r.sunrise,
      ];
    }),
    [false, false, false, 0, false, golden],
  );
  assert.equal(await p.locator(".night-hud,.night-screen").count(), 0);
  await tap("More");
  await tap("Monsoon Dusk");
  await p.getByLabel("Headlights").selectOption("On");
  assert.deepEqual(
    await p.evaluate(() => [
      game.settings.mood,
      game.settings.headlights,
      game.roam.sunrise,
    ]),
    ["Monsoon Dusk", "On", false],
  );
  await p.keyboard.press("Escape");
  console.log("free drive clean", golden);
}
try {
  await shot("landing");
  await p.setViewportSize({ width: 390, height: 844 });
  await shot("portrait");
  await tap("Story Mode");
  await tap("Free Roam — Explore Bengaluru");
  await p.setViewportSize({ width: 844, height: 390 });
  await tap("Start driving");
  await free();
  await tap("Pause");
  await tap("Main menu");
  await tap("Story Mode");
  await p.locator(".episodes").waitFor();
  await shot("timeline");
  assert.equal(await p.locator(".episodes button:disabled").count(), 9);
  await p.locator(".episodes button").first().tap();
  await tap("Drive");
  await loaded();
  await p.waitForFunction(() => game.roam.story.phase === "ACTIVE");
  await p.evaluate(() => (game.roam.story.gates = 1));
  await p.locator(".night-hud aside").waitFor();
  await shot("hud");
  await tap("More");
  assert.equal(await p.locator(".moods").count(), 0);
  await tap("Horn");
  await p.keyboard.press("Escape");
  await tap("Restart");
  await loaded();
  assert.equal(await p.evaluate(() => game.roam.story.gates), 0);
  await tap("Pause");
  await tap("Main Menu");
  // Seed progression in this isolated browser context without enabling debug in game.
  await p.evaluate(async () => {
    const { save } = await import("/src/engine/story/SaveManager.ts");
    save.complete(6, 3, 126, 2000);
    save.buy("engine");
    save.data.story.highestUnlockedMission = 10;
    save.persist();
  });
  await p.reload();
  await p.waitForFunction(() => window.game?.last > 0);
  for (const i of [2, 3, 4, 5, 6, 7, 8, 9, 10]) {
    await tap("Story Mode");
    await p
      .locator(".episodes button")
      .nth(i - 1)
      .tap();
    await tap("Drive");
    await loaded();
    await p.evaluate(() => {
      game.roam.story.countdown = 0.05;
    });
    await p.waitForFunction(() => game.roam.story.phase === "ACTIVE");
    console.log(
      "mission",
      i,
      await p.evaluate(() => [
        game.roam.story.m.title,
        game.roam.story.sky.wet,
        game.roam.traffic.flow.special.length,
      ]),
    );
    assert.equal(await p.evaluate(() => game.roam.story.m.id), i);
    if (i === 2) {
      await p.evaluate(() => game.roam.story.hit(1));
      await p.getByText("Run failed").waitFor();
      await tap("Retry");
      await loaded();
      assert.equal(await p.evaluate(() => game.roam.story.damage), 0);
    }
    if (i !== 3 && i !== 10) {
      if (i === 7) await shot("storm");
      await tap("Pause");
      await tap("Main Menu");
      continue;
    }
    if (i === 3) {
      assert.equal(
        await p.evaluate(() => game.roam.traffic.flow.special.length),
        2,
      );
      await p.evaluate(() => {
        const r = game.roam.story;
        window.previousStory = r;
        r.hit(0.5);
        r.dynamic("heavy_crash");
      });
      await tap("Pause");
      await tap("Exit to Free Roam");
      await free();
      assert.deepEqual(
        await p.evaluate(() => [
          previousStory.phase,
          previousStory.ai.actors.length,
          !!previousStory.radio,
          previousStory.queue.length,
          game.roam.crashes.hero.hit.z,
        ]),
        ["IDLE", 0, false, 0, 0],
      );
      await p.evaluate(() => delete window.previousStory);
      await tap("Pause");
      await tap("Main menu");
    } else {
      await p.evaluate(() => {
        const r = game.roam.story;
        r.ai.actors[0].at = 18;
        r.sync = 99.99;
      });
      await p.waitForFunction(() => game.roam.story.sync >= 100);
      await p.evaluate(() => {
        const r = game.roam;
        r.progress = r.route.length;
        r.physics.reset({ ...r.route.end, yaw: r.route.points.at(-1).yaw });
      });
      await p.getByText("The Long Way Home", { exact: true }).waitFor();
      await shot("finale");
      await tap("Continue in Free Roam");
      await free(true);
      await tap("More");
      await tap("Sunrise · Golden Mist");
      assert(await p.evaluate(() => game.roam.sunrise));
      await shot("golden");
      for (const width of [844, 714]) {
        await p.setViewportSize({ width, height: width === 844 ? 390 : 278 });
        await p.waitForTimeout(200);
        assert(
          await p.evaluate(
            () =>
              document.querySelector(".driving-options").getBoundingClientRect()
                .bottom <=
              document.querySelector(".pad-hb").getBoundingClientRect().top,
          ),
        );
      }
      assert.deepEqual(
        await p.evaluate(() => {
          const s = JSON.parse(localStorage.getItem("gd.story.v1"));
          return [
            s.story.storyCompleted,
            s.garage.equippedCarId,
            s.garage.upgrades.engine,
            game.roam.physics.tuning.engine > 1.18,
          ];
        }),
        [true, "custom_matte_coupe", 1, true],
      );
    }
  }
} catch (e) {
  console.error(await p.locator("body").innerText());
  await shot("err");
  throw e;
} finally {
  await end();
}
