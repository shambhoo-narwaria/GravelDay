import { start } from "./browser.mjs";
import assert from "node:assert/strict";
const { p, browser, end } = await start();
try {
  await p.screenshot({ path: "test-results/home.png" });
  await p.getByText("DO A LAP").click();
  await p.keyboard.down("w");
  await p.waitForFunction(() => game.sim.tick > 10);
  await p.keyboard.up("w");
  await p.getByTitle("Tuning").click();
  await p.getByText(/UNRANKED •/).waitFor();
  await p.getByLabel("Engine torque").press("ArrowRight");
  assert(await p.evaluate(() => game.sim.tuning.engine > 1));
  await p.getByText("Reset", { exact: true }).click();
  assert(await p.evaluate(() => game.sim.tuning.engine === 1));
  await p.getByText("Exit tuning").click();
  await p.keyboard.press("r");
  assert(await p.evaluate(() => game.sim.tick === 0));
  const hash = await p.evaluate(() => {
    for (let i = 0; i < 6500 && game.mode === "race"; i++) game.tick(true);
    return JSON.parse(localStorage.getItem("gd.pb." + game.track.date))
      .finalHash;
  });
  console.log("Saved PB", hash);
  await p.keyboard.press("r");
  assert(
    await p.evaluate(async () => {
      // Use the live Vite module, including its hot-reload timestamp.
      const loaded = performance
        .getEntriesByType("resource")
        .find((r) => new URL(r.name).pathname === "/src/store/index.ts");
      const { ghost } = await import(loaded?.name ?? "/src/store/index.ts");
      for (let i = 0; i < 220; i++) game.tick(true);
      return (
        ghost.ghost.tick === game.sim.tick &&
        ghost.ghost.stateHash === game.sim.stateHash
      );
    }),
  );
  await end();
} finally {
  await browser.close();
}
