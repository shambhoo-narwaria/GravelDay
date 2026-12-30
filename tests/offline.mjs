import { start } from "./browser.mjs";
import assert from "node:assert/strict";
process.env.GAME_URL ??= "http://127.0.0.1:4173/";
const { p, browser, end } = await start(true);
try {
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await p.waitForFunction(() => !!navigator.serviceWorker.controller);
  await p.context().setOffline(true);
  await p.reload({ waitUntil: "domcontentloaded" });
  await p.getByText(/Timing offline/).waitFor();
  await p.getByText("DO A LAP").click();
  await p.keyboard.down("w");
  await p.waitForFunction(
    () => Number(document.querySelector(".speed span")?.textContent) > 10,
  );
  await p.keyboard.up("w");
  await p.getByTitle("Tuning").click();
  assert(await p.getByText("Unranked test laps").isVisible());
  console.log("Offline reload, solo driving and tuning passed");
  await end();
} finally {
  await browser.close();
}
