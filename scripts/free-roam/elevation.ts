import { type Road,type Line,nearest } from "../../apps/web/src/engine/freeRoam/mapData";
import {round} from "./geometry";

// OSM layer is stacking order, not surveyed altitude. Ease each raised
// approach along actual graph connections, never through an XY crossing.
const deck=7.4, ramp=155;
const key=(x:number,z:number)=>Math.round(x*10)*1000000+Math.round(z*10);
export function bakeElevations(roads:Road[],bridges:Set<Road>){
 const adjacent=new Map<number,number[]>(),distance=new Map<number,number>();
 const queue:number[]=[];
 function edge(a:number,b:number,length:number){
   const list=adjacent.get(a);
   if(list)list.push(b,length);else adjacent.set(a,[b,length]);
 }
 for(const r of roads){
   const p=r.p;
   for(let i=0;i<p.length;i+=2){
     const a=key(p[i],p[i+1]);
     if(bridges.has(r)&&!distance.has(a)){distance.set(a,0);queue.push(a)}
     if(!i)continue;
     const b=key(p[i-2],p[i-1]),length=Math.hypot(p[i]-p[i-2],p[i+1]-p[i-1]);
     edge(a,b,length);edge(b,a,length);
   }
 }
 for(let i=0;i<queue.length;i++){
   const a=queue[i],list=adjacent.get(a)!;
   for(let j=0;j<list.length;j+=2){
     const b=list[j],d=distance.get(a)!+list[j+1];
     if(d<(distance.get(b)??ramp)){distance.set(b,d);queue.push(b)}
   }
 }
 const height=(d:number)=>{
    const t=Math.max(0,1-d/ramp);
    return Math.round(100*deck*t*t*(3-2*t))/100;
 };
 for(const r of roads){
   const p=r.p,at=(i:number)=>distance.get(key(p[i],p[i+1]))??ramp;
   if(!p.some((_,i)=>i%2===0&&at(i)<ramp))continue;
   const path=[p[0],p[1]],y=[height(at(0))];
   for(let i=2;i<p.length;i+=2){
     const a=at(i-2),b=at(i),x=p[i-2],z=p[i-1],dx=p[i]-x,dz=p[i+1]-z,len=Math.hypot(dx,dz);
     // Extra vertices only on sloping segments. Keep level spans compact.
     const n=a===b?1:Math.ceil(len/10);
     for(let j=1;j<n;j++){
       const t=j/n;
       path.push(round(x+dx*t),round(z+dz*t));
       y.push(height(Math.min(a+t*len,b+(1-t)*len)));
     }
     path.push(p[i],p[i+1]);y.push(height(b));
   }
   r.p=path;r.heights=y;
 }
 console.log("Raised spans",bridges.size,"roads including approaches",roads.filter(r=>r.heights).length);
}
export function clippedHeights(r:Road,p:Line){
 if(!r.heights)return;
 const y=[];
 for(let i=0;i<p.length;i+=2){
   const q=nearest(r.p,{x:p[i],z:p[i+1]});
   const a=r.heights[q.segment],b=r.heights[q.segment+1];
   y.push(Math.round((a+(b-a)*q.fraction)*100)/100);
 }
 return y;
}
