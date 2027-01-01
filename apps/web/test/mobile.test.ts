import { test, afterAll, expect, vi } from "vitest";
import {
  race,
  generate,
  stage,
  capture,
  bot,
  verifyReplay,
  type Input,
} from "@gravelday/shared";
import { TiltInput } from "../src/engine/TouchInput";

vi.stubGlobal("navigator", {
  language: "en",
  maxTouchPoints: 2,
  deviceMemory: 3,
});
vi.stubGlobal("matchMedia", () => ({ matches: false }));
vi.stubGlobal("addEventListener", () => {});
vi.stubGlobal("document", { hidden: false });
const { defaults, InputManager } = await import("../src/engine/InputManager");
const options = { ...defaults, smooth: false };
const manager = () => new InputManager(() => {});
afterAll(() => vi.unstubAllGlobals());

test("slide, pedal chord and individual contact cancellation never release another thumb", () => {
  const m = manager();
  expect(m.mobile).toBe(true);
  expect(defaults.graphics).toBe("Low");
  m.touch.down(1, "left");
  m.touch.down(2, "gas");
  expect(m.read(options)).toMatchObject({ throttle: 1, steer: -1 });
  m.touch.move(1, 0.6);
  m.touch.down(3, "brake");
  expect(m.read(options)).toEqual({
    steer: 1,
    throttle: 1,
    brake: 1,
    handbrake: 1,
  });
  m.touch.release(1);
  m.touch.move(1, -1);
  m.touch.release(3);
  expect(m.read(options)).toEqual({
    steer: 0,
    throttle: 1,
    brake: 0,
    handbrake: 0,
  });
  m.touch.down(4, "gas");
  m.touch.release(2);
  expect(m.read(options).throttle).toBe(1);
  m.touch.down(5, "hb");
  expect(m.read(options).handbrake).toBe(1);
  m.suspend();
  expect(m.read({ ...options, autoGas: true })).toEqual({
    steer: 0,
    throttle: 0,
    brake: 0,
    handbrake: 0,
  });
  m.resume();
  expect(m.read(options).throttle).toBe(0);
});

test("auto gas yields to braking and reversing. A physical two-pedal press still slides", () => {
  const m = manager();
  const auto = { ...options, autoGas: true, leftHanded: true };
  expect(m.read(auto).throttle).toBe(1);
  m.touch.down(7, "brake");
  expect(m.read(auto)).toMatchObject({ throttle: 0, brake: 1, handbrake: 0 });
  m.touch.down(8, "gas");
  expect(m.read(auto).handbrake).toBe(1);
  m.clear();
  m.keys.add("KeyW");
  m.touch.down(2, "gas");
  m.touch.release(2);
  expect(m.read(options).throttle).toBe(1);
});

test("drag clamps and eases home even on Instant", () => {
  const m = manager(),
    drag = { ...options, steering: "drag" as const };
  m.touch.down(4, "drag");
  m.touch.move(4, 1.5);
  expect(m.read(drag).steer).toBe(1);
  m.touch.release(4);
  expect(m.read(drag).steer).toBeCloseTo(0.74);
  for (let i = 0; i < 24; i++) m.read(drag);
  expect(m.steer).toBeLessThan(0.001);
});

test("the button seam rejects jitter and the slider has a neutral zone", () => {
  const m = manager();
  m.touch.down(1, "left");
  m.touch.move(1, 0.025);
  expect(m.read(defaults).steer).toBe(-1);
  m.touch.move(1, 0.11);
  expect(m.read(defaults).steer).toBe(1);
  m.clear();
  const settings = { ...defaults, steering: "drag" as const };
  m.touch.down(2, "drag");
  m.touch.move(2, -0.035);
  expect(m.read(settings).steer).toBe(0);
  m.touch.move(2, 0.52);
  const input = m.read(settings);
  expect(input.analog).toBe(true);
  expect(input.steer).toBeCloseTo(0.5, 10);
});

test("tilt follows screen rotation, dead zone and per-angle neutral", () => {
  const tilt = new TiltInput();
  expect(tilt.calibrate()).toBe(false);
  tilt.update(12, 22, 0);
  expect(tilt.read(5)).toBeCloseTo(0.4);
  tilt.calibrate();
  tilt.update(13, 22, 0);
  expect(tilt.read(5)).toBe(0);
  tilt.update(13, 22, 90);
  expect(tilt.read(5)).toBeCloseTo(0.8);
  tilt.update(13, 22, -90);
  expect(tilt.read(5)).toBeCloseTo(-0.8);
  tilt.update(13, 22, 270);
  expect(tilt.read(10)).toBe(-1);
});

test("mobile drag and pedal input survives the shared 60 Hz replay verifier", () => {
  const s = race(generate(stage("2026-12-30"))),
    m = manager();
  const frames: Input[] = [];
  const drag = { ...options, steering: "drag" as const };
  m.touch.down(1, "drag");
  for (let i = 0; i < 7200 && !s.finished; i++) {
    const target = bot(s);
    m.touch.move(1, target.steer);
    if (target.throttle > 0.5) m.touch.down(2, "gas");
    else m.touch.release(2);
    if (target.brake > 0.5) m.touch.down(3, "brake");
    else m.touch.release(3);
    if (target.handbrake) m.touch.down(4, "hb");
    else m.touch.release(4);
    const input = m.read(drag);
    frames.push(input);
    s.step(input);
  }
  expect(s.finished).toBe(true);
  expect(verifyReplay(capture(s, frames, 0, 1, "mobile"))).toMatchObject({
    verified: true,
    stateHash: s.stateHash,
  });
});
