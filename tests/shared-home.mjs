import { start } from "./browser.mjs";
import assert from "node:assert/strict";
const { p, end } = await start(false, {
  isMobile: true,
  hasTouch: true,
  viewport: { width: 844, height: 390 },
});
const tap = (name) =>
  p.getByRole("button", { name, exact: true }).first().tap();
try {
  await tap("Free Roam");
  await p
    .getByRole("combobox", { name: "Start", exact: true })
    .selectOption("Our Home · New BEL Road");
  await tap("Start driving");
  await p.waitForFunction(() => game.roam?.onFoot && !game.roam.loading);
  await p.waitForFunction(() =>
    game.roam.root.getObjectByName("Shared home · veranda and courtyard"),
  );
  await tap("Exit Car");
  await p.waitForFunction(() => game.roam.onFoot.phase === "on_foot");
  await tap("JUMP");
  await p.waitForFunction(() => game.roam.onFoot.hop >= 0.75);
  for (const partner of [true, false]) {
    await tap("Strike");
    await p.waitForFunction(() => game.roam.onFoot.attack <= 0);
    assert.equal(await p.evaluate(() => game.roam.onFoot.leftJab), partner);
  }
  await p.evaluate(() => {
    const f = game.roam.onFoot;
    Object.assign(f.boy, { x: -3489.6, z: 661.5, yaw: Math.PI });
    Object.assign(f.girl, { x: -3490.2, z: 661.5, yaw: Math.PI });
    f.camYaw = Math.PI;
    f.camPitch = 0.17;
  });
  await p.keyboard.down("w");
  await p.waitForFunction(() => game.roam.onFoot.boy.z > 668, null, {
    timeout: 45000,
  });
  await p.keyboard.up("w");
  await p.screenshot({ path: "test-results/shared-home.png" });
  await p.keyboard.down("w");
  await p.waitForFunction(() => game.roam.onFoot.boy.z > 678, null, {
    timeout: 45000,
  });
  await p.keyboard.up("w");
  await p.waitForTimeout(700);
  await p.screenshot({ path: "test-results/shared-porch.png" });
  await tap("Rest together at home");
  await p.waitForFunction(() => game.roam.onFoot.atHome > 0);
  assert.equal(await p.evaluate(() => game.roam.onFoot.stamina), 1);
  await p.keyboard.down("w");
  await p.waitForFunction(() => game.roam.onFoot.boy.z > 686.2);
  await p.keyboard.up("w");
  for (const [name, label, x, z] of [
    ["lounge", "Chill together", 0, 5],
    ["kitchen", "Make filter coffee", 2.9, 5],
    ["bedroom", "Rest together", 0, 8.7],
  ]) {
    if (name !== "lounge")
      await p.evaluate(
        ({ x, z }) => {
          const f = game.roam.onFoot;
          Object.assign(f.boy, { x: -3489.6 + x, z: 681.8 + z });
          Object.assign(f.girl, { x: -3490.25 + x, z: 681.8 + z });
        },
        { x, z },
      );
    await tap(label);
    await p.waitForFunction(() => game.roam.onFoot.elapsed > 1.4);
    await p.screenshot({ path: "test-results/home-" + name + ".png" });
    await tap("Stand up");
    await p.waitForFunction(() => !game.roam.onFoot.scene);
  }
  await tap("More");
  await tap("Go Home");
  await p.waitForFunction(()=>!game.roam.loading && !game.roam.onFoot.active && Math.abs(game.roam.car.z-666.8)<.8,null,{timeout:20000});
  await p.screenshot({path:"test-results/home-driveway.png"});
  console.log(
    "Home, jump, both strikes, walk-in and three room actions passed",
  );
} catch (e) {
  console.log(await p.evaluate(() => game.roam?.onFoot?.boy));
  throw e;
} finally {
  await end();
}
