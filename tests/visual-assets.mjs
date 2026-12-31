// Isolated browser fixtures. No modifications to the user's public model files.
import { start } from "./browser.mjs";
import assert from "node:assert/strict";
function sampleGlb() {
  const nodes = [
    {
      name: "BodyPaint",
      mesh: 0,
      translation: [0, 0.6, 0],
      scale: [1.8, 1, 4.2],
    },
    {
      name: "Windscreen",
      mesh: 0,
      translation: [0, 1.1, 0],
      scale: [1.65, 0.3, 1.8],
    },
  ];
  for (const [suffix, x, z] of [
    ["fl", -1, -1.2],
    ["fr", 1, -1.2],
    ["rl", -1, 1.3],
    ["rr", 1, 1.3],
  ]) {
    for (const label of ["wheel", "disc", "caliper"])
      nodes.push({
        name: label + "_" + suffix,
        mesh: 0,
        translation: [x, 0.33, z],
        scale: [0.2, 0.66, 0.66],
      });
  }
  const bin = Buffer.from(
    new Float32Array([-0.5, -0.5, -0.5, 0.5, -0.5, 0.5, 0, 0.5, 0]).buffer,
  );
  let json = JSON.stringify({
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: nodes.map((_, i) => i) }],
    nodes,
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    buffers: [{ byteLength: bin.length }],
    bufferViews: [{ buffer: 0, byteLength: bin.length }],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: 3,
        type: "VEC3",
        min: [-0.5, -0.5, -0.5],
        max: [0.5, 0.5, 0.5],
      },
    ],
  });
  while (json.length % 4) json += " ";
  const word = (...numbers) => Buffer.from(new Uint32Array(numbers).buffer);
  return Buffer.concat([
    word(0x46546c67, 2, 28 + json.length + bin.length, json.length, 0x4e4f534a),
    Buffer.from(json),
    word(bin.length, 0x004e4942),
    bin,
  ]);
}

const { p, browser, end } = await start(false, {
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
});
try {
  let fixture = false;
  const log = [];
  p.on("console", (m) => log.push(m.text()));
  const optional = [];
  p.on("request", (r) => {
    if (/\/(?:textures\/pbr|env|models\/cars)\//.test(r.url()))
      optional.push(r.url());
  });
  await p.route("**/PbrAssetLoader.ts*", async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace(
      /const files = [^;]+;/,
      "const files = new Set();",
    );
    await route.fulfill({ response, body });
  });
  await p.route("**/HeroCarBuilder.ts*", async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace(
      /const assets = [^;]+;/,
      fixture ? 'const assets = ["hero-car.glb"];' : "const assets = [];",
    );
    await route.fulfill({ response, body });
  });
  await p.route("**/models/cars/hero-car.glb", (route) =>
    route.fulfill({ contentType: "model/gltf-binary", body: sampleGlb() }),
  );
  await p.reload();
  await p.waitForFunction(() => window.game?.last > 0);
  assert.equal(await p.evaluate(() => game.settings.graphics), "Low");
  assert(log.some((t) => t.includes("procedural materials")));
  assert.equal(optional.filter((x) => x.endsWith(".glb")).length, 0);
  await p.evaluate(() => game.start());
  await p.getByRole("button", { name: "Camera", exact: true }).tap();
  await p.getByTitle("Pause").tap();
  await p.getByRole("button", { name: "Photo mode" }).tap();
  await p.locator(".photo-studio").waitFor();
  await p.screenshot({ path: "test-results/phone-studio.png" });
  await p.setViewportSize({ width: 844, height: 390 });
  await p.getByRole("button", { name: "Exit photo mode" }).tap();
  await p.getByRole("button", { name: "Resume" }).tap();
  assert.equal(await p.evaluate(() => game.cam), 1);
  await p.screenshot({ path: "test-results/phone-driving.png" });
  console.log("Touch controls and missing-asset fallback OK");
  fixture = true;
  await p.reload();
  await p.waitForFunction(() =>
    window.game?.model?.root.getObjectByName("Imported car"),
  );
  const rig = await p.evaluate(() => {
    const root = game.model.root;
    return ["fl", "fr", "rl", "rr"].every((c) => {
      const n = (name) => root.getObjectByName(name + "_" + c);
      return (
        n("wheel").parent.name === c + " spin" &&
        n("disc").parent.name === c + " spin" &&
        n("caliper").parent.name === c + " steering"
      );
    });
  });
  assert(rig);
  console.log("GLB auto-rig, brake discs and stationary calipers OK");
  await end();
} finally {
  await browser.close();
}
