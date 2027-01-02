import {Group} from "three";
import {spawn} from "@gravelday/shared";
import {OnFootController} from "../src/engine/freeRoam/OnFootController";
import { it, expect } from "vitest";
import { stage, driverReaction } from "../src/engine/freeRoam/VehicleHijack";
it("commits occupied vehicles at ejection and keeps parked approach interruptible", () => {
  expect(stage(0.3, true)).toBe("approach");
  expect(stage(0.4, true)).toBe("eject");
  expect(stage(0.4, false)).toBe("approach");
  expect(stage(0.6, true)).toBe("driver");
  expect(stage(1, true)).toBe("passenger");
  expect([42, 61, 99].map(driverReaction)).toEqual([
    "flee",
    "confront",
    "shocked",
  ]);
});
it("bails to separate door anchors with the passenger and clears momentum on travel",()=>{
 const foot=new OnFootController(new Group(),{minX:-100,minZ:-100,maxX:100,maxZ:100},false);
 const car=spawn({x:0,z:0,y:0,h:0,bank:0,width:10,curve:0});
 car.speedMs=12;car.forwardSpeedKmh=car.speedKmh=43.2;
 expect(foot.bail(car,new Map())).toBe(true);
 expect(foot.phase).toBe("on_foot");
 expect(foot.boy.x*foot.girl.x).toBeLessThan(0);
 expect(foot.melee.hp).toBeLessThan(100);
 expect(foot.partnerRecovery.remaining).toBeGreaterThan(1);
 foot.reset();expect(foot.coasting).toBe(false);expect(foot.recovery.remaining).toBe(0);
 foot.dispose();
})
