import { start } from "./browser.mjs";
import assert from "node:assert/strict";
const { p, end, browser } = await start(false, {
  viewport: { width: 1280, height: 720 },
});
const initial = !!process.env.BASELINE;
try {
  await p.getByRole("button", { name: "Free Roam", exact: true }).click();
  await p
    .getByRole("combobox", { name: "Start", exact: true })
    .selectOption("Church Street");
  await p.getByRole("button", { name: "Start driving", exact: true }).click();
  await p.waitForFunction(
    () =>
      game.roam?.onFoot &&
      !game.roam.loading &&
      game.model.root.userData.modelName,
  );
  await p.evaluate(() => {
    game.settings.reducedMotion = true;
    game.cam = 0;
  });
  const outputs = await p.evaluate(async () => {
    const { CarAudio } = await import("/src/engine/audio/CarAudio.ts");
    const { sounds } = await import("/src/engine/audio/EngineVoices.ts");
    const levels = [];
    for (const id of Object.keys(sounds)) {
      const ctx = new OfflineAudioContext(1, 12000, 24000);
      const audio = new CarAudio(ctx, ctx.destination);
      audio.setVoice(id);
      audio.update({
        ...game.roam.physics.telemetry,
        rpm: 3600,
        gas: 0.6,
        speedMs: 8,
      });
      const samples = (await ctx.startRendering()).getChannelData(0);
      levels.push({
        id,
        rms: Math.sqrt(
          samples.reduce((acc, x) => acc + x * x, 0) / samples.length,
        ),
        peak: samples.reduce((acc, x) => Math.max(acc, Math.abs(x)), 0),
      });
    }
    return levels;
  });
  for (const v of outputs)
    assert(v.rms > 0.001 && v.peak < 1, JSON.stringify(v));
  console.log("Rendered", outputs.length, "engine voices");
  const sheets = [];
  p.setDefaultTimeout(65000);
  for (const slot of [
    "hero",
    "bike",
    "scooter",
    "auto",
    "bus",
    "hatch",
    "sedan",
    "suv",
    "patrol",
    "stock",
  ]) {
    if (slot === "stock") {
      await p.evaluate(async () => {
        const r = game.roam;
        r.callCar();
        const { buildCar } = await import("/src/engine/CarBuilder.ts");
        game.model.root.removeFromParent();
        game.model = buildCar(1, 1, false, true);
        game.renderer.world.add(game.model.root);
      });
    } else if (slot !== "hero") {
      if (initial)
        await p.evaluate((s) => game.roam.mountBorrowedShell(s), slot);
      else {
        console.log("exit for", slot);
        await p.evaluate(() => {
          game.roam.toggleOnFoot();
          if (game.roam.onFoot.phase !== "exiting")
            throw Error("exit failed " + game.roam.car.speedKmh);
        });
        await p.evaluate(() => {
          const r = game.roam,
            f = r.onFoot;
          for (let i = 0; i < 145 && f.phase === "exiting"; i++)
            f.step(
              1 / 120,
              { moveX: 0, moveY: 0, sprint: false },
              r.car,
              r.streamer.loaded,
              [],
              [],
              r.atlas,
            );
        });
        await p.waitForFunction(() => game.roam.onFoot.phase === "on_foot");
        await p.waitForFunction(() => game.roam.onFoot.cooldown <= 0);
        await p.evaluate((s) => {
          const r = game.roam,
            f = r.onFoot,
            c = r.car;
          const v = {
            x: c.x,
            z: c.z,
            yaw: c.yaw,
            kind: "traffic",
            slot: s,
            label: s,
            distance: 2,
            driver: { speed: 0, brake: false, x: c.x, z: c.z, yaw: c.yaw },
          };
          f.nearbyCar = v;
          r.toggleOnFoot();
          if (f.phase !== "entering")
            throw Error("boarding failed " + f.cooldown);
          for (let i = 0; i < 210 && f.phase === "entering"; i++)
            f.step(
              1 / 120,
              { moveX: 0, moveY: 0, sprint: false },
              c,
              r.streamer.loaded,
              [],
              [],
              r.atlas,
            );
        }, slot);
        await p.waitForFunction(
          (s) =>
            game.roam.borrowedShell?.name === "BorrowedVehicle-" + s &&
            game.roam.onFoot.phase === "driving",
          slot,
        );
      }
    }
    if (slot === "stock")
      assert(await p.evaluate(() => !game.model.root.userData.modelName));
    const row = [];
    await p.evaluate(() => {
      game.paused = false;
    });
    for (const [cam, angle] of [
      [0, 0],
      [0, 1.57],
      [0, 2.7],
      [3, 0],
    ]) {
      await p.evaluate(
        ([cam, a]) => {
          game.cam = cam;
          game.rig.last = cam;
          game.rig.lookActive = true;
          game.rig.lookYaw = a;
          game.rig.lookPitch = a ? -0.16 : 0;
          game.roam.onFoot.blendTime = 0;
        },
        [cam, angle],
      );
      await p.evaluate(
        () =>
          new Promise((r) =>
            requestAnimationFrame(() => requestAnimationFrame(() => r(true))),
          ),
      );
      row.push(
        (
          await p.screenshot({
            type: "jpeg",
            quality: 82,
            path: "test-results/fleet-" + slot + "-" + row.length + ".jpg",
          })
        ).toString("base64"),
      );
    }
    sheets.push(row);
    console.log(
      slot,
      await p.evaluate(() =>
        game.renderer.camera.position.toArray().map((n) => n.toFixed(2)),
      ),
    );
    if (slot === "patrol" && !initial) {
      await p.evaluate(() => game.roam.callCar());
      assert(
        await p.evaluate(
          () =>
            !game.roam.borrowedSlot &&
            !game.roam.personal &&
            game.model.root.userData.modelName !== undefined,
        ),
      );
    }
    if (sheets.length === 5) {
      const page = await browser.newPage();
      await page.setViewportSize({ width: 1200, height: 845 });
      page.setDefaultTimeout(90000);
      await page.setContent(
        '<body style="margin:0;line-height:0">' +
          sheets
            .flat()
            .map(
              (x) =>
                '<img width="300" height="169" src="data:image/jpeg;base64,' +
                x +
                '">',
            )
            .join(""),
      );
      await page.screenshot({
        path:
          "test-results/" +
          (initial ? "before" : "after") +
          "-" +
          slot +
          ".jpg",
        quality: 93,
        type: "jpeg",
      });
      await page.close();
      await p.bringToFront();
      await p.evaluate(() => {
        game.paused = false;
      });
      sheets.length = 0;
    }
  }
} catch (err) {
  console.error(err);
  console.log(
    await p.evaluate(() => [
      game.roam.onFoot.phase,
      game.paused,
      game.roam.borrowedSlot,
      game.roam.onFoot.cooldown,
    ]),
  );
  throw err;
} finally {
  await end();
}
