import { test, expect } from "vitest";
import {
  FIXED_DT,
  frameDt,
  vehicleSpec,
  ranked,
  stepCar,
  spawn,
  telemetry,
  verifyReplay,
  generate,
  stage,
  bot,
  capture,
  race,
  decode,
  PHYSICS_VERSION,
  type Input,
  type Query,
  type Surface,
  type DriveSettings,
} from "../src";
const flat: ReturnType<Query> = {
  index: 0,
  t: 0,
  cx: 0,
  cz: 0,
  h: 0,
  y: 0,
  d: 0,
  width: Infinity,
  bank: 0,
  slope: 0,
  curve: 0,
  normal: { x: 0, y: 1, z: 0 },
  surface: "dirt",
};
const plane = () => flat;
const gas = { throttle: 1 },
  brake = { brake: 1 };
function drive(
  config: Partial<DriveSettings> = {},
  surface: Surface = "asphalt_dry",
) {
  const car = spawn({ ...flat, x: 0, z: 0 });
  const spec = vehicleSpec(0, config);
  return {
    car,
    spec,
    step: (i: Partial<Input> = {}) =>
      stepCar(
        car,
        { throttle: 0, steer: 0, brake: 0, handbrake: 0, ...i },
        plane,
        ranked,
        spec,
        surface,
      ),
  };
}
test("ten seconds repeat bit for bit including suspension and all four wheels", () => {
  const run = () => {
    const d = drive();
    for (let i = 0; i < 600; i++)
      d.step({
        throttle: i < 490 ? 0.94 : 0,
        brake: i >= 490 ? 0.6 : 0,
        steer: Math.sin(i * 0.023) * 0.36,
        handbrake: i >= 325 && i < 339 ? 1 : 0,
      });
    return d.car;
  };
  expect(run()).toStrictEqual(run());
});
test.each([80, 120, 185, 230, 300, 320])(
  "settles at %i km/h with no speed wall",
  (topSpeedKmh) => {
    const d = drive({ topSpeedKmh });
    let peak = 0;
    for (let i = 0; i < 12000; i++) {
      d.step(gas);
      peak = Math.max(peak, d.car.speedKmh);
    }
    expect(d.car.gear).toBe(6);
    expect(Math.abs(d.car.speedKmh - topSpeedKmh)).toBeLessThan(1.5);
    expect(peak).toBeLessThan(topSpeedKmh + 1);
    if (topSpeedKmh === 185) console.log("Sport settled km/h", d.car.speedKmh);
  },
);
test("standing start, braking from 100, full stop and reverse", () => {
  const d = drive(),
    c = d.car;
  let ticks = 0;
  while (c.speedKmh < 100 && ticks < 900) {
    d.step(gas);
    ticks++;
  }
  expect(ticks).toBeLessThan(900);
  const start = c.z;
  let abs = false;
  for (let n = 0; n < 450 && c.speedKmh > 0; n++) {
    const before = c.speedKmh;
    d.step(brake);
    abs ||= c.absActive;
    expect(c.speedKmh).toBeLessThanOrEqual(before + 0.001);
    expect(c.gear).toBeGreaterThanOrEqual(1);
  }
  const distance = start - c.z;
  console.log("Sport 0-100 seconds", ticks / 60, "100-0 metres", distance);
  expect(c.speedKmh).toBe(0);
  expect(abs).toBe(true);
  expect(distance).toBeGreaterThan(30);
  expect(distance).toBeLessThan(43);
  for (let i = 0; i < 30; i++) d.step(brake);
  expect(c.gear).toBe(-1);
  expect(c.forwardSpeedKmh).toBeLessThan(-1);
});
test("a stationary car stays still for five seconds", () => {
  const { car, step } = drive();
  for (let i = 0; i < 300; i++) step();
  expect([car.speedKmh, car.x, car.z, car.yaw]).toEqual([0, 0, 0, 0]);
});
test("60 and 144 Hz presentations drive the same 120 Hz solver", () => {
  const run = (fps: number) => {
    const d = drive();
    let acc = 0;
    for (let n = 0; n < 5 * fps; n++) {
      acc += frameDt(1 / fps);
      while (acc + 1e-10 >= FIXED_DT) {
        acc -= FIXED_DT;
        d.step({ throttle: 1, steer: 0.12 });
      }
    }
    return d.car;
  };
  expect(run(60)).toStrictEqual(run(144));
  expect(frameDt(4)).toBe(0.05);
});
test("manual upshift interrupts torque and brakes transfer load forward", () => {
  const d = drive({ transmission: "Manual" });
  for (let i = 0; i < 56; i++) d.step(gas);
  expect(d.car.normalLoad[0]).toBeLessThan(d.car.normalLoad[2]);
  d.step({ ...gas, shift: 1 });
  expect(telemetry(d.car).justShifted).toBe("up");
  expect(d.car.shiftCut).toBeGreaterThan(0.065);
  for (let i = 0; i < 21; i++) d.step(brake);
  expect(d.car.normalLoad[0]).toBeGreaterThan(d.car.normalLoad[2]);
});
test("tire grip depends on the surface and driven axle", () => {
  const dry = drive(),
    wet = drive({}, "asphalt_wet"),
    rwd = drive({ drivetrain: "RWD" });
  let tcs = false;
  for (let i = 0; i < 100; i++) {
    dry.step(gas);
    wet.step(gas);
    rwd.step(gas);
    tcs ||= rwd.car.tcsActive;
  }
  expect(tcs).toBe(true);
  expect(wet.car.speedMs).toBeLessThan(dry.car.speedMs);
  expect(rwd.car.speedMs).toBeLessThan(dry.car.speedMs);
});
test("Current replays reject older physics and ignore local tuning", () => {
  const track = generate(stage("2026-12-30")),
    s = race(track),
    inputs: Input[] = [];
  for (let i = 0; i < 7200 && !s.finished; i++) {
    const input = bot(s);
    inputs.push(input);
    s.step(input);
  }
  const r = capture(s, inputs);
  expect(r.physicsVersion).toBe(PHYSICS_VERSION);
  expect(
    verifyReplay({ ...r, drive: { topSpeedKmh: 80 } } as typeof r).verified,
  ).toBe(true);
  expect(
    verifyReplay({ ...r, physicsVersion: 2 } as unknown as typeof r).reason,
  ).toContain("physics");
  const tuned = race(track, {
    ...ranked,
    drive: { ...vehicleSpec(0, { topSpeedKmh: 80 }) },
  });
  for (const i of decode(r.inputs)) tuned.step(i);
  expect(verifyReplay(capture(tuned, inputs)).verified).toBe(false);
});

test.each([160, 230, 300])(
  "high speed turn, countersteer and release at %i km/h",
  (km) => {
    const d = drive({ topSpeedKmh: 300 }),
      c = d.car;
    c.vz = -km / 3.6;
    c.gear = km > 210 ? 6 : 4;
    for (let n = 0; n < 40; n++) d.step({ ...gas, steer: 1 });
    expect(c.aLat).toBeGreaterThan(10);
    expect(Math.abs(c.slipAngleDeg)).toBeLessThan(6);
    for (let n = 0; n < 20; n++) d.step({ ...gas, steer: -1 });
    expect(c.aLat).toBeLessThan(-5);
    for (let n = 0; n < 60; n++) d.step(gas);
    expect(Math.abs(c.yawRate)).toBeLessThan(0.04);
    expect(Math.abs(c.slipAngleDeg)).toBeLessThan(1);
  },
);
test("a 100ms steering tap at 300 km/h stays within a lane after one second", () => {
  const d = drive({ topSpeedKmh: 300 });
  d.car.vz = -300 / 3.6;
  d.car.gear = 6;
  for (let j = 0; j < 60; j++) d.step({ ...gas, steer: j < 6 ? 1 : 0 });
  expect(d.car.x).toBeGreaterThan(0.35);
  expect(d.car.x).toBeLessThan(1.65);
});

test.each([3, 4, 5, 6])(
  "gear %i picks up under throttle while remaining stable",
  (gear) => {
    const d = drive({ transmission: "Manual", topSpeedKmh: 300 });
    const c = d.car;
    const ratio = [0, 3.45, 2.15, 1.48, 1.12, 0.9, 0.74][gear];
    const speed = Math.min(
      d.spec.vMax * 0.72,
      4800 / (d.spec.rpmPerMs * ratio),
    );
    c.gear = gear;
    c.vz = -speed;
    c.rpm = speed * d.spec.rpmPerMs * ratio;
    for (let i = 0; i < 60; i++) d.step({ throttle: 1, steer: 0.12 });
    expect(c.speedMs).toBeGreaterThan(speed + 0.5);
    expect(c.gear).toBe(gear);
    expect(Math.abs(c.slipAngleDeg)).toBeLessThan(8);
    expect(Number.isFinite(c.yawRate)).toBe(true);
  },
);

test("high torque upgrades increase power and preserve the chosen speed target", () => {
  const stock = drive({ mode: "Custom", topSpeedKmh: 300, power: 1 });
  const extreme = drive({ mode: "Custom", topSpeedKmh: 300, power: 2.5 });
  expect(extreme.spec.torqueNm).toBeCloseTo(stock.spec.torqueNm * 2.5);
  expect(extreme.spec.vMax).toBe(stock.spec.vMax);
  for (let i = 0; i < 240; i++) {
    stock.step(gas);
    extreme.step(gas);
  }
  expect(extreme.car.speedKmh).toBeGreaterThan(stock.car.speedKmh);
  for (let i = 0; i < 12000; i++) extreme.step(gas);
  expect(extreme.car.speedKmh).toBeLessThan(301.5);
});
