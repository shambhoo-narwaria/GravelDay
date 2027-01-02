import { chromium } from "playwright";
import { existsSync } from "node:fs";
const browser = await chromium.launch({
  executablePath: [
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  ].find(existsSync),
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await browser.newPage({ viewport: { width: 1100, height: 740 } });
  p.on("pageerror", console.error);
  await p.goto(
    (process.env.GAME_URL ?? "http://127.0.0.1:5173/") + "?debug=couple-pose",
  );
  await p.getByText(/Ready — Live/).waitFor({ timeout: 60000 });
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  const shots = [];
  for (const ride of ["BIKE", "AUTO"]) {
    await click(ride);
    for (const mode of ["idle", "fast", "slow"]) {
      await click(mode);
      await p.waitForTimeout(1100);
      const soles = await p.evaluate(() => window.__coupleDebug.soleErrors());
      if (soles.length !== 4 || !soles.every((e) => Math.abs(e) < 0.015))
        throw Error("Shoe height " + soles.join(","));
      console.log(
        ride,
        mode,
        "max sole error (mm)",
        Math.max(...soles.map(Math.abs)) * 1000,
      );
      for (const view of mode === "idle"
        ? ["Side", "Front-3/4", "Rear-3/4", "Grips", "Footwell", "Hug/Divider"]
        : ["Side", "Footwell", "Hug/Divider"]) {
        await click(view);
        await p.waitForTimeout(300);
        shots.push(
          (
            await p.screenshot({
              path:
                "test-results/" +
                ride +
                "-" +
                mode +
                "-" +
                view.replace("/", "") +
                ".jpg",
              quality: 89,
            })
          ).toString("base64"),
        );
      }
    }
  }
  const sheet = await browser.newPage({
    viewport: { width: 1280, height: 1272 },
  });
  await sheet.setContent(
    '<body style="margin:0;line-height:0">' +
      shots
        .map(
          (x) =>
            '<img width="320" height="212" src="data:image/jpeg;base64,' +
            x +
            '">',
        )
        .join(""),
  );
  await sheet.screenshot({ path: "test-results/pose-grid.jpg" });
} finally {
  await browser.close();
}
