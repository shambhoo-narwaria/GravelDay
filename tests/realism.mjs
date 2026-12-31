// Run with node --import tsx tests/realism.mjs against pnpm dev.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { verifyReplay } from "../packages/shared/src/index.ts";
import { start } from "./browser.mjs";
mkdirSync("test-results", { recursive: true });
const { p, browser, end } = await start(false, {
  viewport: { width: 640, height: 360 },
});
try {
  const warnings = [];
  p.on("console", (m) => {
    if (
      m.type() === "warning" &&
      /shader|three\.webgl|webgl: invalid/i.test(m.text())
    )
      warnings.push(m.text());
  });
  await p.waitForFunction(
    () => game.renderer.world.environment?.image.height >= 1024,
  );
  await p.evaluate(() => {
    game.start();
    game.speed = 0;
    for (let i = 0; i < 800; i++) game.tick(true);
    cancelAnimationFrame(game.raf);
    let clock = game.last;
    // Step the existing presentation loop at known wall times. Polling frame
    // rate is unreliable on CI and a 500ms fade must be tested mid-transition.
    window.renderOnce = (advance = 50) => {
      clock += advance;
      game.loop(clock);
      cancelAnimationFrame(game.raf);
    };
    window.renderOnce();
  });
  for (const tier of ["High", "Potato", "Low", "Ultra", "High"]) {
    const sample = await p.evaluate((level) => {
      const r = game.renderer,
        gl = r.gl;
      game.settings.graphics = level;
      game.resize();
      const results = [];
      for (const m of ["Friday Night", "Monsoon Dusk", "Morning Mist"]) {
        game.settings.mood = m;
        window.renderOnce();
        const transition = game.mood.start !== -Infinity;
        if (transition) window.renderOnce(250);
        const middle = gl.toneMappingExposure;
        window.renderOnce(270);
        const lamps = game.scenery.lighting.uniforms;
        results.push([
          +gl.toneMappingExposure.toFixed(3),
          middle,
          lamps.mirrorOn.value,
          r.cinema?.bloom.strength ?? 0,
        ]);
      }

      return {
        results,
        glError: gl.getContext().getError(),
        samples: r.cinema?.chain.renderTarget1.samples,
        shadow: gl.shadowMap.enabled ? r.sun.shadow.mapSize.width : 0,
        mirror: r.mirror?.target.width ?? 0,
        probe: r.probe?.target.width ?? 0,
        rooms:
          r.world.children.some((c) => c.material?.userData?.interior) ||
          !!game.scenery.city.kit?.glass?.userData.interior,
        ao: !!r.cinema?.ao,
        mem: { ...gl.info.memory },
      };
    }, tier);
    console.log(tier, JSON.stringify(sample));
    const ultra = tier === "Ultra",
      high = tier === "High" || ultra;
    assert.equal(sample.shadow, high ? 2048 : tier === "Low" ? 1024 : 0);
    assert.equal(sample.mirror, ultra ? 320 : high ? 224 : 0);
    assert.equal(sample.probe, ultra ? 256 : high ? 128 : 0);
    assert.equal(sample.ao, ultra);
    assert.equal(sample.glError, 0);
    assert.equal(sample.rooms, high);
    assert.deepEqual(
      sample.results.map((v) => v[0]),
      [1.05, 0.98, 0.92],
    );
    assert.deepEqual(
      sample.results.map((v) => v[2]),
      high ? [1, 1, 0] : [0, 0, 0],
    );
    assert(sample.results[1][1] < 1.05 && sample.results[1][1] > 0.98);
  }
  const run = await p.evaluate(() => {
    const cams = [];
    for (let i = 0; i < 5; i++) {
      game.action("KeyC");
      cams.push(game.cam);
    }
    for (let i = 0; i < 7000 && game.mode === "race"; i++) game.tick(true);
    const replay = game.lastReplay;
    game.start(game.track, replay);
    game.seek(780);
    game.action("KeyP");
    const before = game.sim.tick;
    game.tick();
    window.renderOnce();
    const frozen = game.sim.tick === before && game.photo != null;
    game.action("Escape");
    for (let i = 0; i < 7000 && !game.paused; i++) game.tick();
    return { cams, frozen, replay, state: game.sim.stateHash };
  });
  assert.deepEqual(run.cams, [1, 2, 3, 4, 0]);
  assert(run.frozen);
  const verify = verifyReplay(run.replay);
  assert(verify.verified, verify.reason);
  assert.equal(run.state, verify.stateHash);
  console.log("Replay verified", verify.stateHash);
  await p.evaluate(() => {
    game.settings.graphics = "Low";
    game.resize();
    game.start();
    game.action("Escape");
    window.renderOnce();
  });
  await p.getByRole("button", { name: "Photo mode" }).click();
  for (const [width, height] of [
    [390, 844],
    [844, 390],
  ]) {
    await p.setViewportSize({ width, height });
    await p.evaluate(() => {
      game.resize();
      window.renderOnce();
    });
    await p.getByRole("button", { name: "Save PNG" }).waitFor();
    await p.screenshot({ path: "test-results/photo-" + width + ".png" });
    const valid = await p.evaluate(() =>
      [
        ...document.querySelectorAll(
          ".photo-studio button,.photo-studio input",
        ),
      ].every((b) => {
        const r = b.getBoundingClientRect();
        return (
          r.x >= 0 &&
          r.y >= 0 &&
          r.right <= innerWidth + 1 &&
          r.bottom <= innerHeight + 1
        );
      }),
    );
    assert(valid);
  }
  await p.getByRole("button", { name: "Headlights" }).click();
  await p.getByRole("button", { name: "Save PNG" }).click();
  const received = p.waitForEvent("download");
  await p.evaluate(() => window.renderOnce());
  const dl = await received;
  await dl.saveAs("test-results/daily-photo.png");
  const png = readFileSync("test-results/daily-photo.png");
  assert.equal(png.readUInt32BE(16), 844);
  assert.equal(png.readUInt32BE(20), 390);
  await p.keyboard.press("Escape");
  assert(await p.evaluate(() => game.paused && !game.photo));
  assert.deepEqual(warnings, []);
  await end();
} finally {
  await browser.close();
}
