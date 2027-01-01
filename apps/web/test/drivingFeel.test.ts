import { test, expect, vi } from "vitest";
import { generate, race, stage } from "@gravelday/shared";
import { PerspectiveCamera, Scene, Vector3 } from "three";
import { CameraRig } from "../src/engine/CameraRig";
import { DrivePulses } from "../src/engine/DrivePulses";
import { Effects } from "../src/engine/Effects";

// The chase views and tyre marks can be exercised without a WebGL context.
vi.mock("../src/engine/TrackBuilder", () => ({ xyz: vi.fn() }));
vi.mock("../src/engine/Renderer", () => ({ texture: () => null }));
const track = generate(stage("2026-12-30"));
test("chase anticipates a bend, eases back at speed and respects reduced motion", () => {
  const s = race(track),
    c = s.car;
  const camera = new PerspectiveCamera(55, 2);
  const rig = new CameraRig(camera);
  c.yaw = 0;
  c.suspensionRoll = 0;
  rig.draw(c, s, 0, 0);
  const position = camera.position.clone(),
    rotation = camera.quaternion.clone();
  Object.assign(c, {
    speedKmh: 144,
    speedMs: 40,
    yawRate: 0.25,
    aLong: 6,
    bodyPitchRad: 0.02,
    suspensionPitch: 0.02,
    tireSlip: 0.6,
    phase: 1,
  });
  for (let n = 0; n < 30; n++) rig.draw(c, s, 0, n / 30, false, 1 / 30);
  expect(camera.getWorldDirection(new Vector3()).x).toBeGreaterThan(0.03);
  expect(camera.position.z).toBeGreaterThan(position.z);
  expect(camera.fov).toBeGreaterThan(58);
  expect(camera.fov).toBeLessThan(63);
  c.impactIntensity = 1;
  c.rumble = 1;
  rig.draw(c, s, 0, 1, true);
  expect(camera.position.distanceTo(position)).toBeLessThan(1e-6);
  expect(camera.quaternion.angleTo(rotation)).toBeLessThan(1e-6);
  expect(camera.fov).toBe(55);
});

test("light braking stays clean, tyre slip draws marks and pulses once", () => {
  const fx = new Effects(new Scene(), "#ffffff", true);
  const p = new DrivePulses();
  const c = race(track).car;
  c.speedMs = 20;
  c.forwardSpeedKmh = 72;
  c.braking = true;
  fx.update(c);
  expect(fx.skids.count).toBe(0);
  expect(p.sample(c, 0, false)).toBe(0);
  c.rearScrub = c.tireSlip = 0.7;
  fx.update(c);
  expect(fx.skids.count).toBe(2);
  expect(p.sample(c, 0.1, false)).toBeGreaterThan(0);
  expect(p.sample(c, 0.5, false)).toBe(0);
});
