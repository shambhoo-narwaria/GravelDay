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
  // Windows Chrome can also share files on localhost. Test the fallback explicitly.
  await p.evaluate(() => {
    Object.defineProperty(navigator, "canShare", {
      configurable: true,
      value: () => false,
    });
  });
  await p.getByText("Vertical 9:16").click();
  const waitForVideo = () => p.getByText(/Stop · [1-9]/).waitFor();
  await waitForVideo();
  const download = p.waitForEvent("download");
  await p.getByText(/Stop ·/).click();
  const file = await download;
  console.log(file.suggestedFilename());
  assert.equal(await file.failure(), null);
  // Emulate a phone that accepts files and verify sharing only occurs on a tap.
  await p.evaluate(() => {
    Object.defineProperties(navigator, {
      canShare: {
        value: ({ files }) => files.length === 1 && files[0].size > 0,
      },
      share: {
        value: async ({ files }) => {
          window.sharedClip = files[0].name;
        },
      },
    });
  });
  await p.getByText("Clip it", { exact: true }).click();
  await waitForVideo();
  await p.getByText(/Stop ·/).click();
  const share = p.getByRole("button", { name: "Share clip" });
  await share.waitFor();
  assert.equal(await p.evaluate(() => window.sharedClip), undefined);
  await share.click();
  assert.match(
    await p.evaluate(() => window.sharedClip),
    /^GRAVELDAY-.*\.(mp4|webm)$/,
  );
  console.log("Share sheet adapter and download fallback passed");
  await end();
} finally {
  await browser.close();
}
