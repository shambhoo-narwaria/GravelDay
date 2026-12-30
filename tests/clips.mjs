import { start } from "./browser.mjs";
import assert from "node:assert/strict";
const { p, browser, end } = await start();
try {
  await p.getByText("DO A LAP").click();
  await p.evaluate(() => {
    game.start();
    for (let i = 0; i < 6500 && game.mode === "race"; i++) game.tick(true);
  });
  await p.getByText("Main menu").click();
  await p.getByText("My clips").click();
  await p.getByText("Replay", { exact: true }).click();
  await p.keyboard.press("7");
  await p.waitForFunction(() => game.cam === 6 && game.sim.tick > 0);
  await p.getByText("Vertical 9:16").click();
  const download = p.waitForEvent("download");
  await p.getByText(/Stop ·/).click();
  const file = await download;
  console.log(file.suggestedFilename());
  assert.equal(await file.failure(), null);
  await end();
} finally {
  await browser.close();
}
