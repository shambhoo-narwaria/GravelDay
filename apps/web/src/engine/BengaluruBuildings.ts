import {CityKit, gold, ivory, dark, steel, stone} from "./CityKit";
import {nightlife, type District} from "./nightlifeCatalog";

const aqua=0x36e8d5, pink=0xff4791, brick=0xb84831, blue=0x39a6ff, green=0x00836b, violet=0xa260ff;
const sides=[-1,1];
function plinth(k:CityKit) {
  k.box(steel,22,3.25,11.5,0,-1,0);
  k.box(stone,22,.18,11.5,0,.71,0);
  for(let i=0;i<10;i++)k.box(i%2?dark:gold,2.19,.38,.09,i*2.2-9.9,.53,5.76);
}
function glass(k:CityKit,w:number,h:number,d:number,x:number,y:number,z:number){
  k.part("glass",0xffffff,w,h,d,x,y,z);
}
function block(k:CityKit,x:number,w:number,h:number,color:number,trim:number,z=0){
  k.box(color,w,h,6,x,h/2+.8,z);
  glass(k,w*.92,h*.73,.14,x,h*.48+.7,z+3.03);
  k.box(dark,w+.16,.52,6.4,x,h+.75,z);
  k.strip(trim,w+.2,.18,6.5,x,h+.96,z);
}
function tree(k:CityKit,x:number,z:number,h=5,pinkTree=false){
  k.box(0x503539,.36,h,.36,x,.6+h/2,z,.06);
  for (let i=0;i<3;i++)
    k.part("leaf",pinkTree?[0xbf4d78,0xfc98b5,0xf9659b][i]:[0x164f45,0x398664,0x89ad42][i],
      3.1,2.8,2.5,x+i-1,h+.2+(i===1?1.2:0),z);
}
function stalls(k:CityKit,colors:number[],food=false){
  for(let i=0;i<3;i++){
    const x=(i-1)*6.55,c=colors[i];
    if(!food)block(k,x,6.35,5+i%2*1.5,[brick,steel,stone][i],c,-.3);
    else {
      for(const s of sides){
        k.part("round",dark,.91,.25,.91,x+s*1.7,1.2,3.56,Math.PI/2);
        k.box(steel,.12,2.55,.12,x+s*2.25,2.75,3.2);
      }
      k.box(c,4.9,1.22,2.7,x,2,2.3);
      k.box(ivory,5.1,.12,2.8,x,2.68,2.3);
      for(let j=-1;j<=1;j++) k.part("round",j===1?ivory:steel,.7,.65,.7,x+j,3.04,2.6);
    }
    for(let j=-3;j<=3;j++){
      const shade=j%2?c:ivory;
      k.box(shade,.81,.22,2.36,x+j*.8,4.27,3.54);
      k.box(shade,.81,.47,.12,x+j*.8,4.04,4.7);
    }
    k.light(gold,x-1.92,3.73,4.36,.35);
    k.light(gold,x+1.92,3.73,4.36,.35);
    if(!food) k.ad(["CAFE","FILTER KAAPI","OPEN LATE"][i],4.55,x,5.23,2.84);
  }
}
function arch(k:CityKit,x:number,y:number,z:number,r:number,rise:number,color:number){
  for(let i=0;i<16;i++){
    const a=Math.PI*i/16,b=Math.PI*(i+1)/16;
    const dx=r*(Math.cos(b)-Math.cos(a)),dy=rise*(Math.sin(b)-Math.sin(a));
    k.strip(color,Math.hypot(dx,dy)+.07,.33,.32,x+r*Math.cos(a)+dx/2,y+rise*Math.sin(a)+dy/2,z,Math.atan2(dy,dx));
  }
}
function garden(k:CityKit,blossoms=false){
  for(const s of sides) tree(k,s*8.25,3.1,5.8,blossoms);
}
function cafeDeck(k:CityKit,a:number,b:number) {
  block(k,0,19,6.5,steel,a,-.8);
  k.box(dark,18,.38,5,0,11,-.8);
  for(let i=-3;i<=3;i++){
    k.box(ivory,.16,3.5,.16,i*2.8,9.25,1.3);
    k.light(b,i*2.8,10.32,1.45,.5);
    k.box(stone,.42,1.7,.42,i*2.8,1.62,4.55);
    k.light(b,i*2.8,2.57,4.55,.39);
  }
  k.strip(a,18,.26,5.2,0,11.25,-.8);
  k.ad("ROOFTOP",7,0,9.28,1.8);
}
function lake(k:CityKit){
  k.part("water",0xffffff,21,.14,5.7,0,.9,2.7);
  for(let i=0;i<17;i++) {
    const x=(i-8)*1.18;
    for(let j=0;j<3;j++) k.strip(i%3===1?0x9da989:0x278589,.19+.23*Math.cos(i*3+j)**2,.016,.35+(i*j%5)*.18,x+.15*j,.99,1+j*1.45);
  }
}
function train(k:CityKit,width:number,y:number,z:number) {
  k.box(ivory,width,2.95,3,0,y,z);
  k.box(steel,width-.2,.29,2.72,0,y+1.56,z);
  const n=Math.floor(width/2);
  for(let i=0;i<n;i++) {
    const x=(i-(n-1)/2)*2;
    k.box(dark,1.6,1.24,3.06,x,y+.25,z);
    k.strip(i%4?0xa4cde1:gold,1.4,.12,3.08,x,y+.65,z);
  }
  k.strip(violet,width,.36,3.18,0,y-.73,z);
  k.strip(green,width,.13,3.2,0,y-1.05,z);
}
function deck(k:CityKit,y:number){
  for(const s of sides){
    k.box(stone,1.22,y,2,s*7,y/2,0);
    k.box(stone,3.2,.7,3,s*7,y-1,0);
  }
  k.box(steel,22,1,4.8,0,y,0);
  k.strip(ivory,22,.17,5,0,y+.42,0);
}
export function metroCrossing(k:CityKit){
  k.box(stone,33,1.2,4.8,0,11.8,0);
  k.box(steel,33,.4,5.3,0,12.44,0);
  k.strip(violet,33,.3,5.4,0,12.54,0);
  k.strip(0x23da86,33,.19,5.4,0,11.45,0);
  train(k,27,14.2,0);
}

export function landmark(k:CityKit,index:number){
  const [,,,a,b]=nightlife[index];
  plinth(k);
  switch(index) {
    case 0: // Church Street
      stalls(k,[a,b,a]);
      for (const s of sides) {
        for(let i=0;i<10;i++)k.box(i%2?stone:brick,1.05,.69,1.08,s*8.53,i*.7+1.14,4.94);
        k.strip(a,.16,7,.28,s*8,4.26,5.43);
      }
      arch(k,0,7.75,5,8.55,4.12,a);
      k.ad("FRIDAY NIGHT",9,0,9.08,5.23);
      break;
    case 1: // Brigade Road
      for(let i=0;i<5;i++){
        const x=(i-2)*4.13,h=[9,13,16,8,12][i];
        block(k,x,4.06,h,i%2?brick:steel,i%2?a:b);
        k.strip(i%2?b:a,.32,h,1,x-1.66,h/2+.73,3.54);
        for(let j=4;j<h;j+=3) k.box(ivory,4,.18,.68,x,j,3.16);
      }
      k.ad("LIVE MUSIC",5,-2,6,4.24);
      break;
    case 2:
      for(const s of sides){
        k.box(stone,1.8,11,2,s*8,5.8,1);
        k.box(stone,4.5,1,4.5,s*8,10.6,1);
      }
      k.box(steel,21.5,1.5,5,0,11.82,1);
      k.strip(a,21.6,.29,5.16,0,12,1);
      k.strip(0x3dd671,21.6,.19,5.16,0,11.46,1);
      k.ad("NAMMA METRO",8,0,8.6,2.68);
      k.box(steel,.36,7,.36,0,4,2);
      break;
    case 3: // UB City's tiered crown and spire
      block(k,0,19,6,stone,b,-1);
      for(let i=0;i<5;i++){
        const w=12-i*1.9,y=7+i*6;
        glass(k,w,6,w*.68,0,y+3,-.65);
        k.strip(i<3?a:b,w+.35,.25,w*.68+.35,0,y+5.95,-.65);
        for(const s of sides) k.box(stone,.42,6,.45,s*w*.49,y+3,w*.34-.66);
      }
      k.part("dome",gold,4,5,4,0,37,-.65);
      k.strip(b,.27,7,.27,0,41,-.65);
      k.light(b,0,44.5,-.65,.52);
      break;
    case 4: cafeDeck(k,a,b); break;
    case 5:
      block(k,0,21,11,brick,a,-.7);
      glass(k,8.5,10,2.2,0,5.85,3.3);
      for(let i=-2;i<=2;i++)k.strip(b,.18,10,.27,i*2.06,5.85,4.48);
      k.box(steel,11,3.7,.6,1,13.95,0);
      k.ad("OPEN LATE",10.7,1,13.95,.34);
      break;
    case 6: stalls(k,[a,b,brick]); break;
    case 7:
      for(let i=0;i<3;i++){
        const w=20-i*3;
        k.part("round",steel,w,3.8,10,0,2.68+i*3.83,0);
        k.part("round",ivory,w+.3,.42,10.4,0,4.5+i*3.83,0);
        for(let j=-4;j<=4;j++){
          const r=j*.33;
          k.strip(j%2?a:b,.42,2.6,.32,w*.5*Math.sin(r),2.63+i*3.83,5*Math.cos(r));
        }
      }
      k.strip(a,9,.52,2,0,4.35,4.8);
      break;
    case 8:
      cafeDeck(k,a,b);
      for(const s of sides) {
        k.box(steel,.19,14,.19,9*s,7,3.2);
        k.strip(b,5.6,.45,2,s*6.2,8.8,3);
      }
      for(let j=-8;j<=8;j++)k.light(j%2?a:b,j,12+(j/8)**2*1.75,3.2);
      break;
    case 9:
      for(const s of sides){
        block(k,s*4,7.8,6.7,ivory,b,-1.5);
        for(let j=1;j<=3;j++) k.light(a,s*j*2,6,3.2,.68);
      }
      garden(k);
      break;
    case 10:
      stalls(k,[steel,a,b]);
      for(const s of sides) {
        k.box(dark,1,8,1,s*9.9,4.7,3.6);
        for(let i=0;i<4;i++) k.strip(i%2?a:b,.8,1.65,.24,s*9.9,1.9+i*1.84,4.11);
      }
      break;
    case 11:
      stalls(k,[a,b,green],true);
      for(let i=-8;i<=8;i++)k.light(i%3?a:gold,i,5.3+Math.abs(i)*.09,4.5);
      break;
    case 12:
      block(k,0,20,9,ivory,a,-2.5);
      for(let i=2;i<=9;i+=2) k.strip(i%4?a:b,20,.17,.32,0,i,.65);
      lake(k);break;
    case 13:
      for(let i=0;i<3;i++) {
        const w=21-4*i;
        glass(k,w,4,7,0,3+4*i,0);
        k.strip(i%2?b:a,w+.16,.26,7.24,0,5+4*i,0);
      }
      for(let i=-9;i<=9;i++) k.strip(i%2?a:b,.24,10-Math.abs(i)*.64,.52,i,5.8-Math.abs(i)*.32,3.65);
      arch(k,0,4,4.54,10.5,7.3,a);
      k.ad("WELCOME",7.4,0,8.5,4.97);
      break;
    case 14:
      block(k,0,21,9,stone,a,-2.22);
      for(const s of sides) block(k,8.4*s,4.8,12,steel,b,1.55);
      for(let j=0;j<4;j++) for(let i=-6;i<=6;i++)
        k.light(i%2?a:b,i,6.6+(i/6)**2*1.3,1.37+j*1.19,.28);
      break;
    case 15:
      stalls(k,[a,b,gold]);
      for(let i=0;i<3;i++) {
        k.box(steel,7,1.83,.42,3,8+i*2,.8);
        k.ad(["OPEN LATE","CAFE","LIVE MUSIC"][i],5.45,3,8+i*2,1.04);
      }
      break;
  }
}

// Repeat the local landscape in clear lots between the fixed stops.
export function neighbourhood(k:CityKit,kind:District,i:number){
  plinth(k);
  const height=5+(i*7)%6;
  switch(kind){
    case "boathouse":case "promenade":case "island":case "overpass":
      lake(k);
      for(let j=-2;j<=2;j++) {
        k.box(ivory,.19,1.4,.19,j*5,1.46,5.5);
        k.light(gold,j*5,2.21,5.5,.28);
      }
      k.box(steel,20,.12,.12,0,1.96,5.5);
      tree(k,-7,-3,height);
      if(kind==="boathouse")for(const s of sides)k.part("round",s>0?gold:brick,3,.56,1.4,s*4,1.2,2);
      else tree(k,6,-3,6);
      break;
    case "library":case "glasshouse":case "forest":case "safari":case "grassland":
      k.box(kind==="grassland"?0xb3a859:green,21,.64,10,0,.9,0);
      if(kind!=="grassland"){
        for(let j=-1;j<=1;j++)tree(k,j*7,-1,height+1.45*(1-j*j),kind==="glasshouse"||kind==="library"&&j!==0);
      }
      for(let j=-5;j<=5;j++){
        k.part("leaf",j%2?0x78a83b:0x388250,2.6,2,2,j*1.88,1.17,3.26);
        if(kind==="glasshouse")k.part("leaf",j%2?pink:gold,1.7,.99,1,j*1.87,1.97,3.26);
      }
      break;
    case "hillFort":case "summit":case "rocks":case "quarry":case "bugle":case "fort":
      if(kind==="fort"||kind==="hillFort"){
        k.box(stone,20,4,3,0,2.7,-1);
        for(let j=-6;j<=6;j++) k.box(stone,1,1,3,1.55*j,5,-1);
      } else {
        for(let j=-1;j<=1;j++) k.part("leaf",j?0x96796c:0x796669,8,j?6:height+3,7,j*5.7,2,-1);
      }
      tree(k,7,3,6,kind==="bugle"&&i%2===0);
      if(kind==="bugle"){
        k.box(brick,10,1.22,1,-4,1.3,4.9);
        for(let j=-4;j<=0;j++)k.light(gold,j*2,2.1,4.88,.4);
      }
      break;
    case "airfield":case "toll":case "junction":case "flyover":case "metro":
      if(kind==="airfield"){
        k.box(0xc2d3e3,19,4,7,0,2.7,-.4);
        k.box(steel,14,3.8,.29,0,2.66,3.1);
        for(const s of sides)k.box(0xa9b5bf,10.42,.44,7.5,s*5,6,-.4,-s*.27);
        k.light(0xff3b36,0,7.6,0);
      } else {
        deck(k,6);
        if(kind==="metro"&&i%2===0)train(k,21,8.1,0);
        else for(let j=-3;j<=3;j++) k.strip(j%2?gold:ivory,2.7,.35,.14,j*2.8,6,2.54);
      }
      break;
    case "assembly":case "tech":
      block(k,-5,10,kind==="assembly"?8:height*2,stone,kind==="assembly"?gold:aqua);
      block(k,5,9,kind==="assembly"?8:height+5,kind==="assembly"?stone:steel,ivory);
      if(kind==="assembly")for(let j=-5;j<=5;j++)k.box(ivory,.45,8,.8,j*1.87,4.74,3.43);
      break;
    case "market":case "shops":case "terrace":case "cafes":
      block(k,-5,9,height,kind==="market"?brick:stone,i%2?pink:gold);
      block(k,5,9,height+2,kind==="terrace"?steel:green,aqua);
      for(const s of sides){
        k.box(s<0?brick:green,8.95,.43,2.31,s*5,4.1,3.8);
        k.strip(gold,8.91,.17,.16,s*5,3.91,4.95);
        k.light(ivory,s*5,3.7,4.53,.35);
      }
      if(kind==="shops"||kind==="cafes")tree(k,0,3.5,7,kind==="shops");
      break;
  }
}

// A stage-specific streetscape opposite the local direction sign at the start.
export function districtScene(k:CityKit,kind:District){
  plinth(k);
  switch(kind){
    case "library":case "assembly":{
      const facade=kind==="library"?brick:0xdac497;
      k.box(facade,21,7,7,0,4,0);
      for(let i=-6;i<=6;i++){
        k.box(dark,1,4.6,.2,i*1.51,3.9,3.5);
        k.part("round",ivory,.48,6.4,.48,i*1.51,4,4.2);
      }
      k.box(stone,22,.68,9,0,7.35,0);
      for(const x of [-8,0,8]){
        const y=x===0?10.5:8.66;
        k.box(facade,4.4,y-7,5,x,(y+7)/2,0);
        k.part("dome",ivory,5,6,5,x,y,0);
        k.strip(gold,.17,1.5,.17,x,y+3.35,0);
      }
      k.strip(gold,21,.17,.2,0,7,4.56);
      if(kind==="library")garden(k,true);
      break;
    }
    case "glasshouse":
      glass(k,20,5,7,0,3.32,0);
      for(let i=-9;i<=9;i+=2){
        k.box(ivory,.23,5,.22,i,3.3,3.65);
        k.strip(green,.26,.26,7.3,i,5.9+2.4*(1-Math.abs(i)/10),0);
      }
      for(const s of sides)k.box(0x81bbb0,10.2,.29,7.25,s*5,7,0,-s*.235);
      arch(k,0,5.8,3.75,4,4,ivory);
      garden(k,true);break;
    case "hillFort":case "fort":
      k.box(stone,19,5,5,0,3,0);
      for(const s of sides) {
        k.part("round",kind==="fort"?stone:0x89695e,6,8,7,s*7.6,4.5,0);
        for(let j=-2;j<=2;j++)k.box(stone,.64,1.25,1,s*7.6+j*1.16,8.6,1.25);
      }
      k.box(dark,4,4,.12,0,2.7,2.58);
      arch(k,0,4.2,2.75,2.2,1.8,gold);break;
    case "boathouse":case "promenade":case "island":
      if(kind==="boathouse") {
        k.box(ivory,11,3,4,0,2.3,-2.5);
        k.box(brick,12,.48,5,0,4,-2.5);
        for(const x of [-5,2,6]) k.part("round",x===2?pink:gold,3,.55,1,x,1.25,2.45);
      } else if(kind==="promenade"){
        for(let i=-4;i<=4;i++){
          k.box(steel,.12,3,.12,i*2,2.2,-1);
          k.light(gold,i*2,3.7,-1);
        }
      } else garden(k);
      lake(k);break;
    case "metro":case "flyover":case "junction":case "overpass":
      deck(k,6);
      if(kind==="metro")train(k,21,8.1,0);
      if(kind==="overpass"||kind==="junction")deck(k,11);
      if(kind==="overpass")lake(k);
      if(kind==="flyover")glass(k,14,13,3,1,7,-3.4);
      if(kind==="junction") for(let i=0;i<3;i++)k.light([0xff2717,gold,green][i],6,5-i,4,.63);
      break;
    case "tech":glass(k,11,21,8,-4,11,0);glass(k,10,15,8,5,8,0);
      for(const x of [-9,0,9])k.strip(aqua,.22,14,.3,x,7.8,4);break;
    case "airfield":
      k.part("round",ivory,4,12,4,0,6.6,0);
      glass(k,7,3.6,7,0,13.8,0); k.box(steel,8,.68,8,0,16,0);
      k.strip(gold,.12,4,.12,0,18,0);k.light(0xff3040,0,20,0);break;
    case "toll":
      k.box(steel,22,.8,7,0,6.2,0);
      for(let i=-2;i<=2;i++){
        k.box(green,2,3,3,4*i,2.25,0);k.strip(aqua,.7,.29,.32,4*i,6.21,3.53);
        k.box(stone,.55,4,.5,4*i,4,-1);
      }break;
    case "forest":case "grassland":case "safari":
      for(let i=-4;i<=4;i++){
        if(kind!=="grassland") tree(k,i*2,-1,5+(i*i%3));
        k.box(stone,.22,2.6,.23,i*2,1.85,4);
      }
      k.box(stone,17,.22,.28,0,2.4,4);
      if(kind==="safari")arch(k,0,2.5,4.3,7.5,4,gold);break;
    case "summit":case "quarry":case "rocks":case "bugle":
      for(let i=-2;i<=2;i++){
        const h=kind==="quarry"?5:8-Math.abs(i)*2;
        k.part("leaf",i%2?0x967069:0x856c67,6,h*1.8,7,i*3.9,1.7,0);
      }
      if(kind==="bugle"||kind==="summit"){
        k.box(stone,5.2,2.3,5.32,0,6.39,1);
        k.box(brick,5.36,.4,5.45,0,7.52,1);
        for(const s of sides)k.box(ivory,.53,3,.58,1.66*s,9.1,1);
        k.light(gold,0,10,2,.55);
        k.box(brick,5,.45,5,0,10.6,1);
        k.part("dome",stone,4.3,4,4,0,10.8,1);
      }
      if(kind==="bugle")garden(k);break;
    case "terrace":cafeDeck(k,pink,gold);break;
    case "market":stalls(k,[green,gold,brick],true);break;
    case "cafes":stalls(k,[pink,gold,blue]);break;
    case "shops":stalls(k,[brick,blue,green]);garden(k,true);break;
  }
}
