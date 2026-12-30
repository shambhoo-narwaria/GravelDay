import { start } from "./browser.mjs";
import assert from "node:assert/strict";
const { p, browser, end } = await start(false, {
  hasTouch: true,
  isMobile: true,
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 1,
});
try {
  const tap = async (name) =>
    p.getByRole("button", { name, exact: true }).tap();
  await tap("DO A LAP");
  await p.waitForSelector(".pedals");
  const point = async (name, id) => {
    const b = await p.getByRole("button", { name, exact: true }).boundingBox();
    assert(b && b.width > 0 && b.height > 0);
    return { x: b.x + b.width / 2, y: b.y + b.height / 2, id };
  };
  const gas = await point("Gas", 1),
    brake = await point("Brake", 2);
  const cdp = await p.context().newCDPSession(p);
  const touch = (type, touchPoints) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  await touch("touchStart", [gas]);
  await p.waitForFunction(() => game.sim.car.forwardSpeedKmh > 22);
  await touch("touchStart", [gas, brake]);
  await p.waitForFunction(() => game.frames.at(-1)?.handbrake === 1);
  await p.screenshot({ path: "test-results/touch.png" });
  await touch("touchEnd", []);
  await p.waitForFunction(
    () => game.frames.at(-1)?.throttle === 0 && game.frames.at(-1)?.brake === 0,
  );
  await p.getByTitle("Pause").tap();
  await tap("Resume");
  await p.setViewportSize({ width: 844, height: 390 });
  await p.waitForTimeout(350);
  await p.screenshot({ path: "test-results/touch-wide.png" });
  await p.getByTitle("Restart").tap();
  assert(await p.evaluate(() => game.sim.checkpoint === 0));
  console.log(
    "Touch acceleration, two-pedal slide, release, pause, rotation and retry passed",
  );
  await end();
} finally {
  await browser.close();
}
