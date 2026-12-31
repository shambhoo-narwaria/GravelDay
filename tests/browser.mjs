import { chromium } from "playwright";
import { existsSync } from "node:fs";
import assert from "node:assert/strict";
export async function start(production = false, options = {}) {
  const browser = await chromium.launch({
    executablePath: [
      process.env.CHROME,
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
      "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    ].find((p) => p && existsSync(p)),
    args: [
      "--enable-unsafe-swiftshader",
      "--disable-dev-shm-usage",
      "--autoplay-policy=no-user-gesture-required",
    ],
  });
  const p = await browser.newPage({
      viewport: { width: 1366, height: 768 },
      ...options,
    }),
    errors = [];
  p.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e);
  });
  p.on("console", (m) => {
    if (m.type() === "error") {
      errors.push(m.text());
      console.error(m.text(), m.location());
    }
  });
  p.setDefaultTimeout(120000);
  await p.goto(process.env.GAME_URL || "http://127.0.0.1:5173/");
  if (production) await p.getByText("DO A LAP").waitFor();
  else await p.waitForFunction(() => window.game?.last > 0);
  return {
    p,
    browser,
    errors,
    async end() {
      await browser.close();
      assert.deepEqual(errors, []);
    },
  };
}
