import {expect,test} from "vitest";
import {driveSettings} from "@gravelday/shared";
import {StreetDanger} from "../src/engine/freeRoam/StreetDanger";
import {Blocks,FreeRoamPhysics} from "../src/engine/freeRoam/FreeRoamPhysics";
test("sweep detects approach, near miss, direct hits, backing up and separate decks",()=>{
 const d=new StreetDanger(),v={x:0,z:0,vx:0,vz:-20,yaw:0};
 d.prepare(v);
 expect(d.check({x:4,z:-8},1)).toBe(1);
 expect(d.check({x:1,z:-13},1)).toBe(2);
 expect(d.check({x:0,z:8},1)).toBe(0);
 d.prepare({...v,z:-9});
 expect(d.check({x:0,z:-4},1.1)).toBe(3);
 d.prepare({...v,z:-9,vz:10});
 expect(d.check({x:0,z:-4},1.2)).toBe(2);
 d.prepare({...v,y:6});
 expect(d.check({x:0,z:0},1.3)).toBe(0);
 d.prepare({...v,vz:0});
 expect(d.check(v,1.4)).toBe(0);
 d.crash({...v,y:6},1,2);
 expect(d.check(v,2)).toBe(0);
 d.crash(v,.8,3);
 expect(d.check(v,3)).toBe(2);
 expect(d.check({x:15,z:0},3)).toBe(1);
 expect(d.check(v,4)).toBe(0);
});
test("bank follows actual turns, relaxes on straights and is limited on scooters and wet roads",()=>{
 function ride(slot:"bike"|"scooter",steer:number,wet=false){
 const sim=new FreeRoamPhysics({minX:-1000,maxX:1000,minZ:-1000,maxZ:1000});
 sim.configure(0,driveSettings(),slot);
 const tiles=new Map(),blocks=new Blocks([]);
 const step=(s:number,t:number)=>sim.step({steer:s,throttle:t,brake:0,handbrake:0},tiles,blocks,wet);
 for(let i=0;i<30;i++)step(steer,0);
 expect(sim.bank).toBe(0);
 for(let i=0;i<650&&sim.car.speedKmh<55;i++)step(0,1);
 for(let i=0;i<56;i++)step(steer,.25);
 const angle=sim.bank;
 console.log(slot,wet,steer,angle*180/Math.PI,sim.car.speedKmh,sim.car.yaw);
 expect(angle*steer).toBeLessThan(-.22);
 expect(Math.abs(angle)).toBeLessThanOrEqual(sim.spec.bankLimit!+.001);
 for(let i=0;i<110;i++)step(0,.1);
 expect(Math.abs(sim.bank)).toBeLessThan(.04);
 return Math.abs(angle);
 }
 const dry=ride("bike",1);
 expect(ride("bike",-1)).toBeCloseTo(dry,2);
 expect(ride("bike",1,true)).toBeLessThan(dry);
 expect(ride("scooter",1)).toBeLessThan(dry);
})
