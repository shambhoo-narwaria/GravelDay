import { start } from "./browser.mjs";
import assert from "node:assert/strict";
const { p, browser, end } = await start();
const click = (label) =>
  p.getByRole("button", { name: label, exact: true }).first().click();
const close = () => p.locator("header button").click();
const id = "r" + Date.now();
const finish = () =>
  p.evaluate(() => {
    for (let i = 0; i < 7000 && game.mode === "race"; i++) game.tick(true);
    return game.sim.stateHash;
  });
try {
  await p.screenshot({ path: "test-results/desktop.png" });
  await click("DO A LAP");
  await p.keyboard.down("w");
  await p.waitForFunction(() => game.sim.tick > 15);
  await p.keyboard.up("w");
  await p.keyboard.press("r");
  await p.evaluate(() => game.start());
  await finish();
  await click("Main menu");
  await click("Sign in");
  await click("Create account");
  await p.getByLabel("Username").fill(id);
  await p.getByLabel("Email", { exact: true }).fill(id + "@example.org");
  await p.getByLabel("Password").fill("local-pw-0123");
  await click("Register");
  await p.getByText(id, { exact: true }).waitFor();
  console.log("Registered");
  await click("DO A LAP");
  const saved = p.waitForResponse((r) => r.url().endsWith("/api/laps"));
  const hash = await finish();
  const res = await saved;
  const data = await res.json();
  assert(data.verified, JSON.stringify(data));
  console.log("Verified browser replay", hash, data.lapTimeMs);
  await click("Main menu");
  await click("Standings");
  await click("Race ghost");
  await p.waitForFunction(() => game.mode === "race");
  await p.keyboard.press("Escape");
  await click("Main menu");
  for (const title of [
    "Archive",
    "My clips",
    "Online",
    "Friends",
    "Standings",
  ]) {
    console.log(title);
    await click(title);
    await p.getByRole("dialog").waitFor();
    await close();
  }
  await click("Friends");
  await click("Host a race");
  await p.getByText("Copy invite").waitFor();
  await click("Leave");
  console.log("Hosted room");
  await click("Garage");
  await click("Shop");
  await p.getByText(/Refresh in/).waitFor();
  await click("Crates");
  await p.getByText("300 coins").waitFor();
  await close();
  await p.getByTitle("How to play").click();
  await close();
  await p.getByTitle("Settings").click();
  await click("Potato");
  await p.getByLabel("Language").selectOption("ar");
  assert.equal(await p.locator("html").getAttribute("dir"), "rtl");
  await close();
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForTimeout(500);
  await p.screenshot({ path: "test-results/arabic.png" });
  await p.getByTitle("Settings").click();
  await p.getByLabel("Language").selectOption("en");
  await close();
  await p.screenshot({ path: "test-results/mobile.png" });
  await p.setViewportSize({ width: 1366, height: 768 });
  await click(id);
  p.once("dialog", (d) => d.accept());
  const gone = p.waitForResponse((r) => r.url().endsWith("/api/auth/account"));
  await click("Delete account");
  assert.equal((await gone).status(), 200);
  console.log("Navigation, room, RTL, deletion passed");
  await end();
} catch (e) {
  await p.request
    .delete(new URL("/api/auth/account", p.url()).href)
    .catch(() => {});
  await p.screenshot({ path: "test-results/error.png" });
  throw e;
} finally {
  await browser.close();
}
