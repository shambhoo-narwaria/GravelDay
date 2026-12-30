import { start } from "./browser.mjs";
import assert from "node:assert/strict";
const { p, browser, end } = await start();
try {
  await p.screenshot({ path: "test-results/start.png" });
  assert(
    await p.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => {
            const gl = game.renderer.gl.getContext(),
              data = new Uint8Array(64 * 64 * 4);
            gl.readPixels(300, 250, 64, 64, gl.RGBA, gl.UNSIGNED_BYTE, data);
            resolve(new Set(data).size > 6);
          }),
        ),
    ),
  );
  await p.keyboard.press("Enter");
  await p.keyboard.down("w");
  await p.waitForFunction(() => game.sim.tick > 45);
  await p.keyboard.down("a");
  await p.keyboard.down("Space");
  await p.waitForFunction(
    () => game.sim.car.braking && game.sim.car.steerAngle < 0,
  );
  await p.keyboard.up("Space");
  await p.keyboard.up("a");
  await p.keyboard.press("c");
  const s = await p.evaluate(() => [
    game.sim.car.forwardSpeedKmh,
    game.sim.progress,
    game.cam,
  ]);
  console.log(s);
  assert(s[0] > 0 && s[1] > 0 && s[2] === 1);
  await p.screenshot({ path: "test-results/drive.png" });
  await p.keyboard.press("r");
  assert(await p.evaluate(() => game.sim.tick === 0));
  await end();
} finally {
  await browser.close();
}
