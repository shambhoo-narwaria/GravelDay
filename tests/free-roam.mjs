import { start } from "./browser.mjs";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
mkdirSync("test-results", { recursive: true });
for (const [width, height, graphics] of [
  [1366, 768, "High"],
  [390, 844, "Low"],
  [844, 390, "Potato"],
]) {
  const mobile = width !== 1366;
  const { p, browser, end } = await start(false, {
    hasTouch: mobile,
    isMobile: mobile,
    viewport: { width, height },
  });
  const photo = (label) =>
    p.screenshot({ path: "test-results/free-" + width + "-" + label + ".png" });
  const tap = (loc) => (mobile ? loc.tap() : loc.click());
  const click = (title) =>
    tap(p.getByRole("button", { name: title, exact: true }).first());
  const rejected = [];
  p.on("request", (r) => {
    if (new URL(r.url()).hostname !== new URL(p.url()).hostname)
      rejected.push(r.url());
  });
  p.on("response", (r) => {
    if (r.status() >= 400) rejected.push(r.url());
  });
  try {
    if (mobile)
      await p.evaluate(() => {
        const style = document.documentElement.style;
        const portrait = innerHeight > innerWidth;
        for (const [k, v] of Object.entries(
          portrait
            ? { st: 47, sb: 34, sl: 0, sr: 0 }
            : { st: 0, sb: 21, sl: 47, sr: 47 },
        ))
          style.setProperty("--" + k, v + "px");
      });
    await p.getByTitle("Settings").click();
    await click(graphics);
    await p.locator("header button").click();
    await photo("home");
    await click("Free Roam");
    await p.locator(".city-map canvas").waitFor();
    await click("Zoom in");
    await click("Fit city");
    await photo("map");
    await click("Phoenix Mall of Asia");
    await click("Start driving");
    await p.locator(".roam-radar").waitFor();
    await p.waitForFunction(
      () => game.roam.spots > 0 && game.roam.streamer.ready,
    );
    const state = () =>
      p.evaluate(() => {
        const r = game.roam,
          { x, z } = r.car;
        return [
          r.streamer.loaded.size,
          r.location,
          x,
          z,
          r.spots,
          r.physics.distance,
          game.renderer.gl.info.render.calls,
          r.streamer.cache.size,
        ];
      });
    const first = await state();
    console.log(width, "Phoenix", first);
    assert.equal(first[0], graphics === "High" ? 25 : 9);
    await photo("mall");
    const collisions = await p.evaluate(() => {
      const keys = [
        ".cruise-stats",
        ".roam-radar",
        ".roam-nav",
        ".roaming .moods",
        ".current-place",
        ".roaming .speed",
        ".roaming .osm-credit",
        ".steering-pad",
        ".pedal-pad",
      ];
      const rects = keys.map((k) =>
        document.querySelector(k)?.getBoundingClientRect(),
      );
      const problems = [];
      const side =
        parseInt(
          getComputedStyle(document.documentElement).getPropertyValue("--sl"),
        ) || 0;
      rects.forEach((r, i) => {
        if (!r) return;
        if (
          r.left < side - 1 ||
          r.right > innerWidth - side + 1 ||
          r.top < 0 ||
          r.bottom > innerHeight
        )
          problems.push(keys[i] + " clipped");
        for (let j = i + 1; j < rects.length; j++) {
          const b = rects[j];
          if (
            b &&
            b.left < r.right &&
            b.right > r.left &&
            b.bottom > r.top &&
            b.top < r.bottom
          )
            problems.push([keys[i], keys[j]]);
        }
      });
      return problems;
    });
    assert.deepEqual(collisions, []);
    await p.evaluate(() => {
      window.scene = [...game.roam.streamer.loaded.values()].map((t) => t.root);
    });
    if (mobile) await click("More");
    for (const name of ["Monsoon Dusk", "Morning Mist", "Friday Night"]) {
      await click(name);
      await p.waitForFunction(
        (name) => game.mood.target === name && game.mood.start === -Infinity,
        name,
      );
      assert(
        await p.evaluate(() =>
          window.scene.every((r) => r.parent === game.roam.root),
        ),
      );
    }
    if (mobile) {
      await click("More");
      const gas = await p.locator(".pad-gas").boundingBox();
      const cdp = await p.context().newCDPSession(p);
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x: gas.x + 15, y: gas.y + 15, id: 1 }],
      });
      await p.waitForFunction(() => game.roam.physics.distance > 2);
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
      await click("More");
      await tap(p.getByTitle("Reset to road"));
      await tap(p.locator(".roam-radar"));
    } else {
      await p.keyboard.down("w");
      await p.waitForFunction(() => game.roam.physics.distance > 25);
      await p.keyboard.up("w");
      await p.keyboard.press("r");
      await p.keyboard.press("m");
    }
    assert(
      await p.evaluate(
        () => game.roam.streamer.nearestRoad(game.roam.car).distance < 0.01,
      ),
    );
    await click("Church Street");
    await click("Set GPS Pin");
    await p.locator(".gps-arrow").waitFor();
    assert(
      await p.evaluate(
        () =>
          game.roam.beacon.visible && game.roam.gps.name === "Church Street",
      ),
    );
    await photo("gps");
    await tap(p.getByTitle("City map"));
    await click("Church Street");
    await click("Fast Travel");
    await p.locator(".roam-radar").waitFor();
    await p.waitForFunction(() => game.roam.found.has("church-street"));
    await photo("church");
    const before = await state();
    if (!mobile) {
      const issues = await p.evaluate(async () => {
        const r = game.roam,
          issues = [];
        for (const h of r.atlas.manifest.heroes) {
          r.travel(h);
          while (r.loading) await new Promise(requestAnimationFrame);
          const d = Math.hypot(h.x - r.car.x, h.z - r.car.z);
          if (
            !r.found.has(h.id) ||
            d > 120 ||
            !r.heroes.active.has(h.id) ||
            r.streamer.cache.size > 40 ||
            r.streamer.nearestRoad(r.car).distance > 0.05
          )
            issues.push([
              h.id,
              d,
              r.found.has(h.id),
              r.streamer.nearestRoad(r.car).distance,
            ]);
        }
        return issues;
      });
      console.log("All hubs", await state(), issues);
      assert.deepEqual(issues, []);
      // Drive across a loaded tile edge on a real road, with ordinary throttle.
      const check = await p.evaluate(async () => {
        const r = game.roam,
          keys = [...r.streamer.loaded.keys()],
          s = r.streamer.manifest.tileSize;
        const key = ({ x, z }) => Math.floor(x / s) + "_" + Math.floor(z / s);
        const center = key(r.car),
          data = r.streamer.loaded.get(center).data;
        for (const road of data.roads) {
          for (const p of [
            road.p,
            road.p
              .slice()
              .reverse()
              .map((v, i, a) => a[i % 2 ? i - 1 : i + 1]),
          ]) {
            if (p[0] % s && p[1] % s) continue;
            const dx = p[0] - p[2],
              dz = p[1] - p[3],
              length = Math.hypot(dx, dz);
            if (length < 10) continue;
            const dest = key({ x: p[0] + dx * 0.1, z: p[1] + dz * 0.1 });
            if (center === dest || !keys.includes(dest)) continue;
            r.physics.reset({
              x: p[0] - (3 * dx) / length,
              z: p[1] - (3 * dz) / length,
              yaw: Math.atan2(dx, -dz),
            });
            game.input.keys.add("KeyW");
            for (let i = 0; i < 180 && key(r.car) === center; i++)
              await new Promise(requestAnimationFrame);
            game.input.clear();
            for (let i = 0; i < 120 && !r.streamer.ready; i++)
              await new Promise(requestAnimationFrame);
            return [
              center,
              key(r.car),
              r.streamer.loaded.size,
              r.streamer.cache.size,
            ];
          }
        }
      });
      console.log("Driving across tile edge", check);
      assert(
        check && check[0] !== check[1] && check[2] === 25 && check[3] <= 40,
      );
    } else console.log("Phone", width, before);
    await tap(p.getByTitle("Pause"));
    await click("Main menu");
    await p.locator(".go").waitFor();
    await click("DO A LAP");
    assert(
      await p.evaluate(
        () =>
          !game.roam &&
          game.mode === "race" &&
          game.scenery.city.kit.root.parent === game.renderer.world,
      ),
    );
    await p.reload();
    await p.waitForFunction(() => window.game?.last > 0);
    assert(
      await p.evaluate(() =>
        JSON.parse(localStorage.getItem("gd.roam.spots")).includes(
          "church-street",
        ),
      ),
    );
    assert.deepEqual(rejected, []);
    await end();
  } finally {
    await browser.close();
  }
}
