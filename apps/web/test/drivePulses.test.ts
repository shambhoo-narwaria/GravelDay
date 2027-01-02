import { test, expect } from "vitest";
import { spawn } from "@gravelday/shared";
import { DrivePulses } from "../src/engine/DrivePulses";
test("bus pedals signal more strongly than scooter pedals without repeated buzzing",()=>{
  function pedals(slot:"bus"|"scooter"){
    const p=new DrivePulses(), s=car();
    s.gas=1;
    const launch=p.sample(s,0,false,slot);
    s.gas=0;
    s.speedMs=14;
    s.isBraking=true;
    const brake=p.sample(s,1,false,slot);
    expect(p.sample(s,2,false,slot)).toBe(0);
    return {launch,brake};
  }
  const heavy=pedals("bus"),light=pedals("scooter");
  expect(light.brake).toBeGreaterThan(0);
  expect(heavy.brake).toBeGreaterThan(light.brake);
  expect(heavy.launch).toBeGreaterThan(light.launch);
});
const car = () =>
  spawn({ x: 0, y: 0, z: 0, h: 0, width: 7, bank: 0, curve: 0 });
test("vibration marks launches, shifts and changes in grip without continuous buzzing", () => {
  const p = new DrivePulses(),
    s = car();
  expect(p.sample(s, 0, true)).toBe(0);
  s.gas = 1;
  expect(p.sample(s, 0.01, false)).toBeGreaterThan(0);
  expect(p.sample(s, 0.31, false)).toBe(0);
  s.speedMs = 20;
  s.justShifted = "up";
  expect(p.sample(s, 0.35, false)).toBeGreaterThan(0);
  s.justShifted = null;
  s.absActive = true;
  expect(p.sample(s, 0.6, false)).toBeGreaterThan(0);
  expect(p.sample(s, 0.9, false)).toBe(0);
  s.absActive = false;
  s.driftIntensity = 0.7;
  expect(p.sample(s, 1, false)).toBeGreaterThan(0);
  expect(p.sample(s, 1.2, false)).toBe(0);
  s.impactIntensity = 0.8;
  expect(p.sample(s, 1.22, false)).toBeGreaterThan(30);
  expect(p.sample(s, 1.24, false)).toBe(0);
});
test("cobble feedback is spaced out, respects reset and ends on pavement", () => {
  const p = new DrivePulses(),
    s = car();
  s.speedMs = 13;
  s.surface = "asphalt_dry";
  let n = 0;
  for (let i = 0; i < 180; i++) if (p.sample(s, i / 60, true)) n++;
  expect(n).toBeGreaterThan(1);
  expect(n).toBeLessThan(10);
  expect(p.sample(s, 4, false)).toBe(0);
  expect(p.sample(s, 0, true)).toBeGreaterThan(0);
  s.speedMs = 0;
  expect(p.sample(s, 1, true)).toBe(0);
});
