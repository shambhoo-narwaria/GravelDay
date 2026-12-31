import { start } from "./browser.mjs";
import fs from "node:fs";
import assert from "node:assert/strict";
fs.mkdirSync("test-results", { recursive: true });
const mobile = process.argv.includes("--mobile");
const { p, browser, end } = await start(
  false,
  mobile
    ? { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true }
    : { viewport: { width: 986, height: 555 } },
);
try {
  const model = mobile ? "hero-car-mobile.glb" : "hero-car.glb";
  const warnings = [];
  p.on("console", (m) => {
    if (m.type() === "warning" && /shader|webgl|three/i.test(m.text()))
      warnings.push(m.text());
  });
  await p.waitForFunction(() => game.model.root.userData.driver);
  await p.waitForFunction(
    () =>
      game.renderer.world.environment?.image.height >=
      (navigator.maxTouchPoints > 0 ? 512 : 1024),
  );
  const info = await p.evaluate(() => {
    const root = game.model.root;
    const scene = root.getObjectByName("Imported car");
    return [
      root.userData.modelName,
      scene.getObjectsByProperty("name", "Fixed caliper").length,
      scene.getObjectByName("steering_wheel")?.visible,
      game.renderer.gl.info.render,
    ];
  });
  console.log(JSON.stringify(info));
  assert.deepEqual(info.slice(0, 3), [model, 4, true]);
  const save = async (name) => {
    const url = await p.evaluate(() => {
      game.loop(game.last + 61);
      cancelAnimationFrame(game.raf);
      return game.canvas.toDataURL();
    });
    fs.writeFileSync(
      "test-results/" +
        (mobile ? "mobile" : "desktop") +
        "-458-" +
        name +
        ".png",
      Buffer.from(url.split(",")[1], "base64"),
    );
  };
  await p.evaluate(() => {
    cancelAnimationFrame(game.raf);
    game.start();
    game.paused = true;
    game.settings.mood = "Morning Mist";
    game.cam = 3;
    game.loop(game.last + 55);
    cancelAnimationFrame(game.raf);
    game.loop(game.last + 620);
    cancelAnimationFrame(game.raf);
  });
  await save("cockpit");
  await p.evaluate(() => {
    game.action("KeyP");
    game.photo.yaw = game.sim.car.yaw + 2.48;
    game.photo.distance = 5.7;
    game.photo.pitch = 0.155;
  });
  await save("front");
  await p.evaluate(() => {
    game.action("KeyP");
    game.home();
    game.settings.mood = "Monsoon Dusk";
    game.settings.headlights = "On";
    game.cam = 0;
    game.last = performance.now() - 62;
    game.loop(performance.now());
  });
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await click("Free Roam");
  await p
    .getByLabel("Destination", { exact: true })
    .selectOption("MG Road Metro");
  await click("Start driving");
  await p.locator(".gps-arrow").waitFor();
  await p.waitForFunction(() => game.roam?.streamer.ready === true);
  console.log(
    "City",
    await p.evaluate(() => [
      game.roam.streamer.loaded.size,
      [...game.roam.streamer.loaded.values()].filter((t) => t.root.visible)
        .length,
      game.renderer.gl.info.render,
    ]),
  );
  await p.screenshot({
    path: "test-results/" + (mobile ? "mobile" : "desktop") + "-458-route.png",
  });
  await p.evaluate(() => {
    game.cam = 3;
    game.rig.last = -1;
  });
  await p.waitForFunction(() => game.rig.last === 3);
  if (!mobile)
    await p.waitForFunction(
      () => game.model.root.getObjectByName("Mirror insert")?.visible,
    );
  await p.screenshot({
    path:
      "test-results/" + (mobile ? "mobile" : "desktop") + "-458-dashboard.png",
  });
  await p.keyboard.press("p");
  await p.locator(".photo-studio").waitFor();
  await p.evaluate(() => {
    cancelAnimationFrame(game.raf);
    game.photo.distance = 6.25;
    game.photo.pitch = 0.156;
    game.photo.yaw = game.roam.car.yaw + 0.67;
  });
  await save("monsoon");
  await p.evaluate(() => {
    game.photo.yaw = game.roam.car.yaw - 2.48;
    game.settings.mood = "Friday Night";
    game.loop(game.last + 65);
    cancelAnimationFrame(game.raf);
    game.loop(game.last + 650);
    cancelAnimationFrame(game.raf);
  });
  await save("night");
  assert.equal(
    await p.evaluate(() => game.renderer.gl.getContext().getError()),
    0,
  );
  assert.deepEqual(warnings, []);
  await end();
} finally {
  await browser.close();
}
