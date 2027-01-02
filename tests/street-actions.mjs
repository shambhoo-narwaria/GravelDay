import { start } from "./browser.mjs";
import assert from "node:assert/strict";
const {p,end}=await start(false,{viewport:{width:844,height:390},isMobile:true,hasTouch:true});
const tap=name=>p.getByRole("button",{name,exact:true}).first().tap();
try{
 await tap("Free Roam");
 await p.getByRole("combobox",{name:"Start",exact:true}).selectOption("Church Street");
 await tap("Start driving");
 await p.waitForFunction(()=>game.roam?.onFoot&&!game.roam.loading);
 for(const slot of ["suv","bike"]){
 await tap("Exit Car");
 await p.waitForFunction(()=>game.roam.onFoot.phase==="on_foot"&&game.roam.onFoot.cooldown<=0);
 const ok=await p.evaluate(slot=>{
 const r=game.roam,f=r.onFoot,c=r.car;
 const step=()=>f.step(1/120,{moveX:0,moveY:0,sprint:false},c,r.streamer.loaded,[],[],r.atlas);
 if(slot==="suv"){
 for(let i=0;i<3;i++){
 if(!f.startStrike(false)||f.melee.combo!==i+1)throw Error("combo");
 while(f.attack>0)step();
 }
 f.evade();f.melee.hit(15);if(f.melee.counter<=0)throw Error("dodge");
 for(let i=0;i<130;i++)step();
 }
 const x=c.x+Math.cos(c.yaw)*3,z=c.z+Math.sin(c.yaw)*3;
 const driver={kind:slot==="bike"?"bike":"car",driverSeed:slot==="bike"?42:92,paint:0,x,z,yaw:c.yaw,speed:0,brake:false};
 f.nearbyCar={kind:"traffic",slot,label:slot,x,z,yaw:c.yaw,distance:2,driver};
 r.toggleOnFoot();
 for(let i=0;i<220&&f.phase==="entering";i++)step();
 return driver.driverEjected&&!driver.boarding&&f.phase==="driving";
 },slot);
 assert.ok(ok);
 await p.waitForFunction(s=>game.roam.borrowedShell?.name==="BorrowedVehicle-"+s,slot);
 await p.screenshot({path:"test-results/entry-"+slot+".png"});
 }
 console.log("Combo, timed dodge, car and bike takeovers passed with seeded drivers");
}finally{await end()}
