import { test, expect } from "vitest";
import { axleScrub, gripCurve } from "../src/physics/handling";
import {
  FIXED_DT,
  ratios,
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
  expect(run(30)).toStrictEqual(run(60));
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

// Rolling starts use the same gear, wheel RPM and initial pedal state for
// every run. Only the first 60 Hz input changes between scenarios.
function rolling(
  kmh: number,
  gear: number,
  settings: Partial<DriveSettings> = {},
  surface: Surface = "asphalt_dry",
) {
  const d = drive(settings, surface);
  Object.assign(d.car, {
    vz: -kmh / 3.6,
    gear,
    speedKmh: kmh,
    forwardSpeedKmh: kmh,
    speedMs: kmh / 3.6,
    rpm: (kmh / 3.6) * d.spec.rpmPerMs * ratios[gear],
  });
  return d;
}

test("50 km/h city right angle stays tight on power with all tyres loaded", () => {
  const { car, step } = rolling(50, 2);
  let ticks = 0,
    peak = 0,
    minLoad = Infinity;
  while (car.yaw < Math.PI / 2 && ticks < 150) {
    step({ ...gas, steer: 1 });
    ticks++;
    peak = Math.max(peak, Math.abs(car.slipAngleDeg));
    minLoad = Math.min(minLoad, ...car.normalLoad);
  }
  console.log(
    "City 90° seconds, forward metres, peak slip°",
    ticks / 60,
    -car.z,
    peak,
  );
  expect(car.yaw).toBeGreaterThanOrEqual(Math.PI / 2);
  expect(ticks / 60).toBeLessThan(1.85);
  expect(-car.z).toBeLessThan(19);
  expect(car.speedKmh).toBeGreaterThan(48);
  expect(peak).toBeLessThan(13);
  expect(minLoad).toBeGreaterThan(0);
  expect(car.bodyRollRad).toBeGreaterThan(0);
  expect(car.bodyRollRad).toBeLessThan(0.09);
});

test("240 km/h 100 ms button tap settles in one direction without oscillation", () => {
  const { car, step } = rolling(240, 6, { topSpeedKmh: 300 });
  let lastX = 0,
    minRate = 0,
    peakHeading = 0;
  for (let n = 0; n < 60; n++) {
    step({ ...gas, steer: n < 6 ? 1 : 0 });
    expect(car.x).toBeGreaterThanOrEqual(lastX);
    lastX = car.x;
    minRate = Math.min(minRate, car.yawRate);
    peakHeading = Math.max(peakHeading, car.yaw);
    if (n > 35) expect(Math.abs(car.yawRate)).toBeLessThan(0.005);
  }
  console.log(
    "Highway tap metres, heading°, yaw rad/s",
    car.x,
    (car.yaw * 180) / Math.PI,
    car.yawRate,
  );
  expect(car.x).toBeGreaterThan(0.45);
  expect(car.x).toBeLessThan(1.25);
  expect(peakHeading).toBeLessThan(0.03);
  expect(minRate).toBeGreaterThan(-0.035);
  expect(Math.abs(car.slipAngleDeg)).toBeLessThan(0.05);
  expect(car.steer).toBe(0);
});

function slide(handling: DriveSettings["handling"]) {
  const { car, step } = rolling(85, 3, { handling });
  let peak = 0,
    exit = 0,
    recovery = 0;
  for (let n = 0; n < 108; n++) {
    step({
      steer: n < 18 ? 1 : n < 30 ? -0.45 : 0,
      throttle: n < 18 ? 0.4 : 0.7,
      handbrake: n < 18 ? 1 : 0,
    });
    peak = Math.max(peak, Math.abs(car.slipAngleDeg));
    if (n === 17) exit = car.speedKmh;
    // First tick that stays settled through the rest of the test.
    if (
      n >= 18 &&
      (Math.abs(car.slipAngleDeg) > 1 || Math.abs(car.yawRate) > 0.04)
    )
      recovery = (n + 2 - 18) / 60;
  }
  return { peak, exit, recovery, car };
}

test("85 km/h handbrake slide carries speed and countersteers cleanly", () => {
  const { peak, exit, recovery, car } = slide("Balanced");
  console.log(
    "Handbrake peak slip°, release km/h, recovery seconds",
    peak,
    exit,
    recovery,
  );
  expect(peak).toBeGreaterThanOrEqual(12);
  expect(peak).toBeLessThan(26);
  expect(exit).toBeGreaterThan(80);
  expect(recovery).toBeLessThan(0.75);
  expect(Math.abs(car.yawRate)).toBeLessThan(0.01);
  expect(Math.abs(car.slipAngleDeg)).toBeLessThan(0.1);
  const easy = slide("Easy"),
    pro = slide("Pro");
  expect(easy.recovery).toBeLessThan(recovery);
  expect(easy.peak).toBeLessThan(peak);
  expect(pro.peak).toBeGreaterThan(peak);
  expect(pro.peak).toBeLessThan(45);
});

test("lifting and trail braking increase turn-in, even with ABS", () => {
  function turn(throttle: number, brake: number) {
    const { car, step } = rolling(65, 3);
    for (let n = 0; n < 18; n++) step({ throttle, brake, steer: 0.6 });
    return car;
  }
  const power = turn(1, 0),
    lift = turn(0, 0),
    trail = turn(0, 0.28),
    hard = turn(0, 1);
  expect(lift.yaw).toBeGreaterThan(power.yaw);
  expect(trail.yaw).toBeGreaterThan(lift.yaw);
  expect(trail.yawRate).toBeGreaterThan(power.yawRate * 1.15);
  expect(hard.absActive).toBe(true);
  expect(hard.yaw).toBeGreaterThan(power.yaw);
  expect(trail.bodyPitchRad).toBeLessThan(0);
  expect(power.bodyPitchRad).toBeGreaterThan(0);
});

test.each(["asphalt_dry", "asphalt_wet"] as const)(
  "160 km/h sustained handbrake remains catchable on %s",
  (surface) => {
    const { car, step } = rolling(160, 4, { topSpeedKmh: 300 }, surface);
    let peak = 0;
    for (let i = 0; i < 126; i++) {
      step({ throttle: 0.4, steer: i < 36 ? 1 : 0, handbrake: i < 36 ? 1 : 0 });
      peak = Math.max(peak, Math.abs(car.slipAngleDeg));
    }
    expect(peak).toBeLessThan(24);
    expect(Math.abs(car.slipAngleDeg)).toBeLessThan(0.1);
    expect(Math.abs(car.yawRate)).toBeLessThan(0.01);
  },
);

test("monsoon stops take longer and ABS never adds speed", () => {
  const stop = (surface: Surface) => {
    const { car, step } = drive({}, surface);
    for (let i = 0; i < 600 && car.speedKmh < 100; i++) step(gas);
    const z = car.z;
    for (let i = 0; i < 360 && car.speedKmh > 0; i++) {
      const before = car.speedKmh;
      step(brake);
      expect(car.speedKmh).toBeLessThanOrEqual(before + 0.0001);
    }
    expect(car.speedKmh).toBe(0);
    return z - car.z;
  };
  const dry = stop("asphalt_dry");
  expect(dry).toBeGreaterThan(33);
  expect(dry).toBeLessThan(38);
  expect(stop("asphalt_wet")).toBeGreaterThan(dry + 1.5);
});

test("tyre peak, drift plateau and scrub feedback stay aligned", () => {
  const force = (degrees: number) => gripCurve((degrees * Math.PI) / 180);
  expect(force(10)).toBeGreaterThan(force(8));
  expect(force(10)).toBeGreaterThan(force(12));
  expect(force(12)).toBeGreaterThan(force(20));
  expect(force(20)).toBeGreaterThan(force(30));
  expect(force(30)).toBeGreaterThan(0.85);
  const scrub = (degrees: number) => axleScrub((degrees * Math.PI) / 180, 0, 0);
  expect(scrub(6)).toBe(0);
  expect(scrub(7)).toBeGreaterThan(0);
  expect(scrub(10)).toBeLessThan(0.25);
  expect(scrub(12)).toBeCloseTo(1);
  expect(scrub(-14)).toBe(1);
});

test("analogue steering tracks the stick directly while digital steering eases in", () => {
  const analog = rolling(50, 2),
    digital = rolling(50, 2);
  for (const steer of [0.35, 0.75, -0.5, 0]) {
    analog.step({ steer, analog: true });
    expect(analog.car.steer).toBe(steer);
  }
  digital.step({ steer: 1 });
  expect(digital.car.steer).toBeGreaterThan(0);
  expect(digital.car.steer).toBeLessThan(0.15);
  for (let n = 0; n < 15; n++) digital.step({ steer: 1 });
  expect(digital.car.steer).toBeGreaterThan(0.98);
  for (let n = 0; n < 12; n++) digital.step();
  expect(digital.car.steer).toBeLessThan(0.001);
});

test("a mild bend with short lifts does not make the automatic hunt", () => {
  const { car, step } = rolling(85, 3);
  let last = 3,
    shifts = 0;
  for (let n = 0; n < 240; n++) {
    step({ throttle: n % 60 < 8 ? 0 : 0.86, steer: 0.06 * Math.sin(n / 30) });
    expect(car.gear).toBeGreaterThanOrEqual(last);
    if (car.gear !== last) shifts++;
    last = car.gear;
  }
  expect(shifts).toBeGreaterThan(0);
  expect(shifts).toBeLessThanOrEqual(3);
});

test("rear drive slides more on power, front drive and AWD keep a planted exit", () => {
  const peak = (drivetrain: DriveSettings["drivetrain"]) => {
    const { car, step } = rolling(65, 3, { drivetrain });
    let slip = 0;
    for (let n = 0; n < 60; n++) {
      step({ steer: 0.6, ...gas });
      slip = Math.max(slip, Math.abs(car.slipAngleDeg));
    }
    expect(car.speedKmh).toBeGreaterThan(60);
    return slip;
  };
  const rear = peak("RWD");
  expect(rear).toBeGreaterThan(peak("FWD") + 2);
  expect(rear).toBeGreaterThan(peak("AWD") + 2);
});

test("the sprung chassis filters curb vibration and settles back on asphalt", () => {
  const { car, step, spec } = rolling(45, 2, {}, "curb");
  let peak = 0;
  for (let n = 0; n < 60; n++) {
    step(gas);
    peak = Math.max(peak, Math.abs(car.heave));
  }
  expect(peak).toBeGreaterThan(0.0005);
  expect(peak).toBeLessThan(0.02);
  for (let n = 0; n < 60; n++)
    stepCar(
      car,
      { steer: 0, throttle: 0, brake: 0, handbrake: 0 },
      plane,
      ranked,
      spec,
      "asphalt_dry",
    );
  expect(Math.abs(car.heave)).toBeLessThan(0.0001);
  expect(car.rumble).toBe(0);
});
