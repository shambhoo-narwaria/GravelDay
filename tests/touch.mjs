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
  if (await p.evaluate(() => window.isSecureContext)) {
    await p.getByTitle("Pause").tap();
    await tap("Main menu");
    // Exercise the permission/gesture path without using real hardware.
    await p.evaluate(() => {
      window.probes = { requests: 0, locks: 0, vibrations: [] };
      DeviceOrientationEvent.requestPermission = async () => {
        probes.requests++;
        return "granted";
      };
      Object.defineProperties(navigator, {
        wakeLock: {
          value: {
            request: async () => {
              probes.locks++;
              return {
                released: false,
                async release() {
                  probes.locks--;
                  this.released = true;
                },
              };
            },
          },
        },
        vibrate: { value: (ms) => probes.vibrations.push(ms) },
      });
    });
    await p.getByTitle("Settings").tap();
    await tap("Tilt");
    await p.getByLabel("Haptic vibration").check();
    const orient = (gamma) =>
      p.evaluate((gamma) => {
        window.dispatchEvent(
          new DeviceOrientationEvent("deviceorientation", { gamma, beta: 0 }),
        );
      }, gamma);
    await p.setViewportSize({ width: 390, height: 844 });
    await orient(3);
    await tap("Calibrate");
    await p.locator("header button").tap();
    await tap("DO A LAP");
    await p.waitForFunction(
      () =>
        probes.locks === 1 &&
        probes.requests === 1 &&
        probes.vibrations.includes(12),
    );
    await orient(23);
    assert(await p.evaluate(() => game.input.tilt.read(5) > 0.5));
    assert(!(await p.locator(".pad-left").isVisible()));
    await p.evaluate(() => window.dispatchEvent(new Event("blur")));
    await p.waitForFunction(() => game.paused && probes.locks === 0);
    await p.evaluate(() => window.dispatchEvent(new Event("focus")));
    await tap("Resume");
    await p.waitForFunction(() => probes.locks === 1);
    console.log(
      "Simulated tilt permission, calibration, haptics, blur and wake lock passed",
    );
  }
  await end();
} finally {
  await browser.close();
}
