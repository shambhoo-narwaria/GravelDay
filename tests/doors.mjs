import { start } from "./browser.mjs";
import assert from "node:assert/strict";
for (const mobile of [true, false]) {
  const { p, end } = await start(false, {
    isMobile: mobile,
    hasTouch: mobile,
    viewport: { width: mobile ? 844 : 1200, height: mobile ? 390 : 680 },
  });
  const shot = (tag) =>
    p.screenshot({
      path: "test-results/doors-" + tag + (mobile ? "-mobile" : "") + ".png",
    });
  try {
    p.setDefaultTimeout(35000);
    p.on("console", (m) => {
      if (
        m.type() === "warning" &&
        /crowd|pedestrian|door|rig|shader/i.test(m.text())
      )
        console.log(m.text());
    });
    await p.getByRole("button", { name: "Free Roam", exact: true }).click();
    await p
      .getByRole("combobox", { name: "Start", exact: true })
      .selectOption("Church Street");
    await p.getByRole("button", { name: "Start driving", exact: true }).click();
    await p.waitForFunction(() => game.roam?.onFoot && !game.roam.loading);
    await p.waitForFunction(
      () =>
        game.roam.life.crowd.models.length === 2 &&
        game.model.root
          .getObjectByName("hero body")
          ?.getObjectByName("Driver door"),
    );
    await p.waitForTimeout(1000);
    await shot("street");
    assert(
      await p.evaluate(() => {
        const crowd = game.roam.life.crowd;
        return (
          crowd.count > 1 &&
          crowd.models.every(({ batch }) => {
            for (let i = 0; i < batch.count; i++)
              if (!(batch.instanceMatrix.array[i * 16 + 5] > 0.85))
                return false;
            return true;
          })
        );
      }),
      "Pedestrians stand upright after drawing their ground shadows",
    );
    // Verify the skinned geometry too. An upright instance matrix alone
    // cannot catch a horizontal pose baked into the animation atlas.
    const heights = await p.evaluate(() =>
      game.roam.life.crowd.models.map(({ batch, texture }) => {
        const { position, skinIndex, skinWeight } = batch.geometry.attributes;
        const { width, height, data } = texture.image;
        let shortest = Infinity;
        for (let frame = 0; frame < height; frame++) {
          let low = Infinity,
            high = -Infinity;
          for (let i = 0; i < position.count; i += 5) {
            let y = 0;
            for (let j = 0; j < 4; j++) {
              const a = frame * width * 4 + skinIndex.getComponent(i, j) * 16;
              y +=
                skinWeight.getComponent(i, j) *
                (data[a + 1] * position.getX(i) +
                  data[a + 5] * position.getY(i) +
                  data[a + 9] * position.getZ(i) +
                  data[a + 13]);
            }
            low = Math.min(low, y);
            high = Math.max(high, y);
          }
          shortest = Math.min(shortest, high - low);
        }
        return shortest;
      }),
    );
    console.log("Minimum standing heights", heights);
    assert(heights.every((h) => h > 1.4 && h < 2.1));
    const stopAt = async (t) =>
      p.evaluate((time) => {
        const foot = game.roam.onFoot;
        const step = Object.getPrototypeOf(foot).step;
        foot.step = function (...args) {
          if (this.clock < time) step.apply(this, args);
        };
        game.roam.toggleOnFoot();
      }, t);
    await stopAt(0.46);
    await p.waitForFunction(() => game.roam.onFoot.clock >= 0.46);
    await shot("open");
    const angles = () =>
      p.evaluate(() =>
        ["Driver door", "Passenger door"].map(
          (n) =>
            game.model.root.getObjectByName("hero body").getObjectByName(n)
              .rotation.z || 0,
        ),
      );
    const [left, right] = await angles();
    assert(left < -0.9 && right > 0.9);
    await p.evaluate(() => delete game.roam.onFoot.step);
    await p.waitForFunction(
      () => game.roam.onFoot.phase === "on_foot" && game.roam.onFoot.nearbyCar,
    );
    assert.deepEqual(await angles(), [0, 0]);
    await shot("walk");
    await stopAt(0.72);
    await p.waitForFunction(() => game.roam.onFoot.clock >= 0.72);
    await shot("enter");
    await p.evaluate(() => delete game.roam.onFoot.step);
    await p.waitForFunction(() => game.roam.onFoot.phase === "driving");
    assert.deepEqual(await angles(), [0, 0]);
    console.log(
      await p.evaluate(() => [
        game.model.root.userData.modelName,
        game.roam.life.crowd.models.map((m) => m.batch.count),
      ]),
    );
  } finally {
    await end();
  }
}
