// Run with node --import tsx tests/moods.mjs against pnpm dev.
import assert from "node:assert/strict";
import { verifyReplay } from "../packages/shared/src/index.ts";
import { start } from "./browser.mjs";
import { mkdirSync } from "node:fs";
mkdirSync("test-results", { recursive: true });
const names = ["Friday Night", "Monsoon Dusk", "Morning Mist"];
for (const mobile of [false, true]) {
  const { p, browser, end } = await start(
    false,
    mobile
      ? {
          viewport: { width: 390, height: 844 },
          hasTouch: true,
          isMobile: true,
        }
      : {},
  );
  p.setDefaultTimeout(80000);
  const photo = (name) =>
    p.screenshot({ path: "test-results/" + name + ".png" });
  const choose = async (parent, index) => {
    const drawer = mobile && parent === ".hud";
    if (drawer) await p.getByTitle("More").tap();
    const b = p
      .locator(parent + " .moods")
      .getByRole("button", { name: names[index] });
    if (mobile) await b.tap();
    else await b.click();
    await p.waitForFunction(
      (name) => game.mood.target === name && game.mood.start === -Infinity,
      names[index],
    );
    assert.equal(await b.getAttribute("aria-pressed"), "true");
    if (drawer) await p.getByTitle("More").tap();
  };
  const safe = async () => {
    const overlap = await p.evaluate(() => {
      const rect = document
        .querySelector(".hud .quick-actions")
        .getBoundingClientRect();
      const errors = [];
      const safeX = innerWidth > innerHeight ? 47 : 0;
      if (
        rect.x < safeX ||
        rect.right > innerWidth - safeX ||
        rect.top < (safeX ? 0 : 47)
      )
        errors.push("notch");
      for (const el of document.querySelectorAll(
        ".pedals button, .top nav button, .rotate-tip, .stage-caption, .timer, .section, .position, .speed",
      )) {
        const b = el.getBoundingClientRect();
        if (
          b.width > 0 &&
          b.left < rect.right &&
          b.right > rect.left &&
          b.top < rect.bottom &&
          b.bottom > rect.top
        )
          errors.push(el.className + " " + el.title);
      }
      return errors;
    });
    assert.deepEqual(overlap, []);
  };
  try {
    await p.evaluate(() => document.fonts.ready);
    assert.equal(await p.evaluate(() => game.settings.mood), names[0]);
    await photo(mobile ? "moods-phone-home" : "moods-home");
    await p.getByTitle("Settings").click();
    await choose(".dialog", 2);
    const lens = p.getByLabel("Headlights");
    assert.equal(await lens.inputValue(), "Auto");
    assert.equal(await p.evaluate(() => game.headlights), 0);
    await lens.selectOption("On");
    assert.equal(await p.evaluate(() => game.headlights), 1);
    await lens.selectOption("Auto");
    await p.reload();
    await p.waitForFunction(() => window.game?.last > 0);
    assert.equal(await p.evaluate(() => game.settings.mood), names[2]);
    await p.getByTitle("Settings").click();
    for (const level of ["Potato", "Low", "High"]) {
      await p.getByRole("button", { name: level, exact: true }).click();
      await choose(".dialog", ["Potato", "Low", "High"].indexOf(level));
      const [signs, street, detail, shadows, ink, beams, boards] =
        await p.evaluate(() => {
          const { signs, street, detail } = game.scenery.city.kit.tiers;
          return [
            signs.visible,
            street.visible,
            detail.visible,
            game.renderer.gl.shadowMap.enabled,
            game.renderer.world
              .getObjectsByProperty("name", "ink")
              .some((o) => o.visible),
            game.scenery.lighting.uniforms.headlights.value,
            signs.getObjectByName("signboards").geometry.index.count / 6,
          ];
        });
      assert.deepEqual(
        [signs, street, detail, shadows, ink, beams, boards],
        [
          true,
          level !== "Potato",
          level === "High",
          level !== "Potato",
          level !== "Potato",
          0,
          16,
        ],
      );
    }
    await choose(".dialog", 0);
    await p.locator("header button").click();
    if (mobile)
      await p.evaluate(() => {
        const root = document.documentElement.style;
        root.setProperty("--st", "47px");
        root.setProperty("--sb", "34px");
      });
    await p.locator(".go").click();
    await p.waitForFunction(() => game.sim.tick > 0);
    await p.evaluate(() => {
      const road = game.renderer.world.getObjectByName("road");
      const city = game.scenery.city;
      const matrices = city.kit.root
        .getObjectsByProperty("isInstancedMesh", true)
        .map((m) => [m, m.instanceMatrix.array.slice()]);
      window.checkScene = () =>
        city === game.scenery.city &&
        road === game.renderer.world.getObjectByName("road") &&
        matrices.every(
          ([m, a]) =>
            m.parent && a.every((v, i) => m.instanceMatrix.array[i] === v),
        );
    });
    await choose(".hud", 1);
    assert(
      await p.evaluate(
        () => !game.paused && game.sim.tick > 5 && window.checkScene(),
      ),
    );
    if (mobile) {
      await photo("moods-portrait");
      await safe();
      await p.getByTitle("Pause").tap();
      await choose(".finish", 0);
      await p.getByRole("button", { name: "Resume" }).tap();
      await p.setViewportSize({ width: 844, height: 390 });
      await p.evaluate(() => {
        const root = document.documentElement.style;
        for (const [key, val] of Object.entries({
          st: 0,
          sb: 21,
          sl: 47,
          sr: 47,
        }))
          root.setProperty("--" + key, val + "px");
      });
      await choose(".hud", 2);
      await photo("moods-landscape");
      await safe();
      await p.getByTitle("Pause").tap();
      await photo("moods-pause");
      await choose(".finish", 1);
      await p.getByRole("button", { name: "Resume" }).tap();
    } else {
      // Freeze only the simulation clock for identical-pose comparisons.
      await p.evaluate(() => {
        game.start();
        game.speed = 0;
        for (
          let i = 0;
          i < 1600 && game.sim.progress < 0.05 - 25 / game.track.length;
          i++
        )
          game.tick(true);
      });
      for (const i of [0, 1, 2]) {
        await choose(".hud", i);
        await photo("moods-" + i);
        const state = await p.evaluate(() => [
          window.checkScene(),
          game.headlights,
          game.scenery.lighting.uniforms.wetRoad.value,
        ]);
        assert.deepEqual(state, [true, i === 2 ? 0 : 1, i === 1 ? 1 : 0]);
      }
      for (const [t, id] of [
        [0.17, 0],
        [0.23, 1],
        [0.71, 0],
        [0.77, 2],
        [0.95, 0],
      ]) {
        await p.evaluate((t) => {
          for (
            let i = 0;
            i < 3500 &&
            game.mode === "race" &&
            game.sim.progress < t - 28 / game.track.length;
            i++
          )
            game.tick(true);
          game.rig.last = -1;
        }, t);
        await choose(".hud", id);
        await photo("moods-" + Math.round(t * 100));
      }
      const replay = await p.evaluate(() => {
        if (!window.checkScene()) throw Error("Scenery changed");
        for (let i = 0; i < 7000 && game.mode === "race"; i++) game.tick(true);
        return game.lastReplay;
      });
      const verified = verifyReplay(replay);
      assert(verified.verified, verified.reason);
      console.log("Replay verified after mood switches", verified);
      await p.evaluate(() => {
        game.start(game.track, game.lastReplay);
        game.speed = 0;
        game.seek(780);
      });
      await choose(".replay", 2);
      assert.equal(
        await p.evaluate(() => {
          for (let i = 0; i < 7000 && !game.paused; i++) game.tick();
          return game.sim.stateHash;
        }),
        verified.stateHash,
      );
    }
    console.log(mobile ? "Phone portrait + landscape" : "Desktop", "OK");
    await end();
  } finally {
    await browser.close();
  }
}
