import { start } from "./browser.mjs";
import assert from "node:assert/strict";
for (const [width, height, hasTouch] of [
  [1280, 720, false],
  [390, 844, true],
  [844, 390, true],
]) {
  const { p, browser, end } = await start(false, {
    viewport: { width, height },
    hasTouch,
    isMobile: hasTouch,
    deviceScaleFactor: 1,
  });
  p.setDefaultTimeout(18000);
  const photo = (name) =>
    p.screenshot({
      path: "test-results/gravelday-" + width + "-" + name + ".png",
    });
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  const check = async (label) => {
    const errors = await p.evaluate(() => {
      const problems = [];
      for (const el of document.querySelectorAll(
        "html,.dialog,.garage,.replay-bar,.results,.hud,.home,.dock",
      )) {
        if (el.scrollWidth > el.clientWidth + 2)
          problems.push(
            el.className + " overflow " + el.scrollWidth + "/" + el.clientWidth,
          );
      }
      for (const el of document.querySelectorAll(
        ".dock, .hero h1, .hero .go, .hero .pace-link, .touch .top nav button, .pedals button, .stage-caption, .garage",
      )) {
        const b = el.getBoundingClientRect();
        if (
          b.width &&
          (b.left < -1 ||
            b.right > innerWidth + 1 ||
            b.top < -1 ||
            b.bottom > innerHeight + 1)
        )
          problems.push(el.className + " clipped");
      }
      return problems;
    });
    assert.deepEqual(errors, [], width + " " + label + " " + errors.join());
  };
  try {
    const today = await (
      await p.request.get(new URL("/api/stages/today", p.url()).href)
    ).json();
    await p.evaluate(() => document.fonts.ready);
    if (hasTouch) {
      await p.evaluate(() => {
        const portrait = innerHeight > innerWidth;
        const root = document.documentElement.style;
        root.setProperty("--st", portrait ? "47px" : "0px");
        root.setProperty("--sb", portrait ? "34px" : "21px");
        root.setProperty("--sl", portrait ? "0px" : "47px");
        root.setProperty("--sr", portrait ? "0px" : "47px");
      });
    }
    await photo("home");
    assert.equal(await p.title(), "GRAVELDAY.IO • Daily Rally");
    assert.equal(await p.locator(".logo").textContent(), "GRAVELDAY.IO");
    const manifest = await (
      await p.request.get(new URL("/manifest.json", p.url()).href)
    ).json();
    assert.equal(manifest.name, await p.title());
    assert.equal(manifest.short_name, "Gravelday");
    assert.equal(await p.locator("h1").getAttribute("aria-label"), today.name);
    assert((await p.locator(".stats").textContent()).includes(today.tagline));
    await check("home");
    if (hasTouch) {
      for (const title of [
        "Standings",
        "Archive",
        "Friends",
        "Online",
        "My clips",
        "Pace cars",
        "How to play",
        "Settings",
      ]) {
        if (["Settings", "How to play"].includes(title))
          await p.getByTitle(title).click();
        else await click(title);
        const dialog = p.getByRole("dialog");
        await dialog.waitFor();
        await check(title);
        if (title === "Settings") {
          await dialog.evaluate((el) => (el.scrollTop = el.scrollHeight));
          await photo("settings");
        }
        await p.locator("header button").click();
      }
      await click("Garage");
      await click("Paints");
      await photo("garage");
      await check("garage");
      const before = await p.evaluate(() => game.rig.orbit);
      const cdp = await p.context().newCDPSession(p);
      const finger = (type, x) =>
        cdp.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: x ? [{ x: width * x, y: height * 0.3, id: 1 }] : [],
        });
      await finger("touchStart", 0.65);
      await finger("touchMove", 0.85);
      await finger("touchEnd");
      assert.notEqual(await p.evaluate(() => game.rig.orbit), before);
      await click("Close");
    }
    await click("DO A LAP");
    await p.locator(".stage-caption").waitFor();
    assert(
      (await p.locator(".stage-caption").textContent()).includes(today.name),
    );
    assert.equal(await p.locator(".pedals").isVisible(), hasTouch);
    await check("race");
    if (hasTouch) {
      assert(await p.evaluate(() => game.renderer.gl.getPixelRatio() <= 1.5));
      if (width < height) {
        await p.locator(".rotate-tip").tap();
        await p.locator(".rotate-tip").waitFor({ state: "hidden" });
      }
      const point = async (name, id) => {
        const b = await p.locator(".pad-" + name).boundingBox();
        return { x: b.x + b.width / 2, y: b.y + b.height / 2, id };
      };
      const cdp = await p.context().newCDPSession(p);
      const touch = (type, touchPoints) =>
        cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
      const gas = await point("gas", 1),
        left = await point("left", 2),
        right = await point("right", 2);
      assert(left.x < gas.x);
      await touch("touchStart", [gas, left]);
      await p.waitForFunction(
        () => game.input.touch.steer === -1 && game.input.touch.held("gas"),
      );
      await touch("touchMove", [gas, right]);
      await p.waitForFunction(
        () => game.input.touch.steer === 1 && game.input.touch.held("gas"),
      );
      await touch("touchCancel", []);
      await p.waitForFunction(
        () => game.input.touch.steer === 0 && !game.input.touch.held("gas"),
      );
      await touch("touchStart", [gas]);
      await p.evaluate(() => game.action("KeyR"));
      assert(await p.evaluate(() => !game.input.touch.held("gas")));
      await touch("touchEnd", []);
      await p.getByTitle("Pause").tap();
      await click("Main menu");
      await p.getByTitle("Settings").tap();
      await click("Drag slider");
      for (const key of [
        "Left-handed layout",
        "Handbrake button",
        "Auto-accelerate",
      ])
        await p.getByLabel(key).check();
      await p.getByLabel("Button size").press("End");
      await p.getByLabel("Button opacity").press("Home");
      await p.getByLabel("Button opacity").press("End");
      await p.locator("header button").tap();
      await click("DO A LAP");
      await p.waitForSelector(".pad-hb");
      const drag = await point("drag", 4),
        hb = await point("hb", 5);
      assert(drag.x > (await point("gas", 1)).x);
      assert(
        await p.evaluate(
          () => game.settings.size === 150 && game.settings.opacity === 100,
        ),
      );
      await touch("touchStart", [{ ...drag, x: drag.x + 32 }, hb]);
      await p.waitForFunction(
        () =>
          game.frames.at(-1)?.steer > 0 &&
          game.frames.at(-1).throttle === 1 &&
          game.frames.at(-1).handbrake === 1,
      );
      await photo("custom");
      await check("custom");
      await touch("touchEnd", []);
      await p.waitForFunction(() => Math.abs(game.input.steer) < 0.01);
      await p.evaluate(() => game.start());
    }
    await p.evaluate(() => {
      for (let i = 0; i < 7100 && game.mode === "race"; i++) game.tick(true);
    });
    await p.waitForSelector(".results");
    await check("results");
    await click("Replay");
    await p.waitForSelector(".replay-bar");
    assert(
      (await p.locator(".stage-caption").textContent()).includes(today.tagline),
    );
    await check("replay");
    assert(
      await p
        .locator(".timeline span")
        .first()
        .evaluate((el) => el.clientHeight < 24),
    );
    await photo("replay");
    await click("Exit");
    if (hasTouch) {
      await p.getByTitle("Settings").tap();
      await p.getByLabel("Language").selectOption("kn");
      await p.locator("header button").tap();
      await p.evaluate(() => document.fonts.ready);
      await photo("kn");
      await check("Kannada");
    }
    console.log(width, height, today.name, "passed");
    await end();
  } catch (e) {
    await photo("failure");
    throw e;
  } finally {
    await browser.close();
  }
}
