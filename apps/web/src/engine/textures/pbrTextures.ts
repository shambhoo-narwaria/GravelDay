import * as T from "three";
import type {Graphics} from "../Renderer";

type Kind="asphalt"|"facade"|"pavers"|"curb";
type Maps={map:T.CanvasTexture;normalMap:T.CanvasTexture;roughnessMap:T.CanvasTexture;emissiveMap?:T.CanvasTexture};
const cache=new Map<string,Maps>();
let anisotropy=1;
export function setTextureLimit(gl:T.WebGLRenderer){
  anisotropy=Math.min(gl.capabilities.getMaxAnisotropy(),8);
}
function noise(x:number,y:number){
  let a=Math.imul(x,1597334677)^Math.imul(y,3812015801);
  a=Math.imul(a^(a>>>16),0x45d9f3b);
  return ((a^(a>>>15))>>>0)/4294967296;
}
function field(n:number,frequency:number){
  const a=new Float32Array(n*n),f=new Float32Array(n),idx=new Int32Array(n);
  for(let x=0;x<n;x++){
    const s=x*frequency/n, t=s-Math.floor(s);
    idx[x]=Math.floor(s);f[x]=t*t*(3-2*t);
  }
  const row=new Float32Array(frequency+1);
  for(let y=0;y<n;y++){
    for(let j=0;j<=frequency;j++){
      const x=j%frequency;
      row[j]=noise(x,idx[y])*(1-f[y])+noise(x,(idx[y]+1)%frequency)*f[y];
    }
    for(let x=0;x<n;x++)a[y*n+x]=row[idx[x]]*(1-f[x])+row[idx[x]+1]*f[x];
  }
  return a;
}
function bake(kind:Kind,n:number){
  const texture=(color=false)=>{
    const el=document.createElement("canvas");
    el.width=el.height=n;
    const ctx=el.getContext("2d")!;
    const pixels=ctx.createImageData(n,n);
    return {data:pixels.data,finish(){
      ctx.putImageData(pixels,0,0);
      const map=new T.CanvasTexture(el);
      map.userData.sharedPBR=true;
      if(color)map.colorSpace=T.SRGBColorSpace;
      map.wrapS=map.wrapT=T.RepeatWrapping;
      map.anisotropy=Math.min(anisotropy,n===512?4:8);
      return map;
    }};
  };
  const albedo=texture(true),normal=texture(),rough=texture(),emission=kind==="facade"?texture(true):null;
  const height=new Float32Array(n*n),coarse=field(n,9),medium=field(n,29),fine=field(n,102);
  for(let y=0,i=0;y<n;y++)for(let x=0;x<n;x++,i++){
    const j=i*4,u=x/n,v=y/n,grain=noise(x,y),low=coarse[i],mid=medium[i],detail=fine[i];
    let r=152,g=152,b=152,roughness=.86,level=0,patch=0;
    if(kind==="asphalt"){
      // Atlas halves are wide multi-lane streets and narrower neighbourhood roads.
      const lane=(u*2)%1, wide=u<.5;
      const rut=Math.abs(((lane*(wide?4:2))%1)-.5);
      const wear=Math.max(0,1-Math.abs(rut-.234)*7);
      const edge=Math.abs(lane-.5);
      const seam=Math.abs((v+low*.004+mid*.001)-.32)<.0018 && lane>.12&&lane<.79;
      const mineral=grain*grain*36+detail*15+mid*17+low*10;
      const value=49+mineral-11*wear+(edge>.46?10:0)-(seam?28:0);
      level=grain*.19+detail*.13+mid*.07-(seam?.31:0);
      r=value*.96;g=value;b=value*1.04;
      roughness=.68+grain*.15+mid*.09-.045*wear;
      // R is an organic coverage field. G remains the dry roughness map.
      patch=low*.66+mid*.24+detail*.08+grain*.02;
      const line=(wide&&Math.abs(Math.abs(lane-.5)-.008)<.004);
      const white=(Math.abs(edge-.469)<.005)||(wide&&Math.abs(edge-.25)<.0047&&v%0.5<.198);
      if((line||white)&&grain>.084){
        const paint=.79+grain*.16;
        r=249*paint;g=(line?181:247)*paint;b=(line?50:223)*paint;
        level+=.061;roughness=.66;
      }
    }else if(kind==="facade"){
      const cx=Math.floor(u*8),cy=Math.floor(v*8);
      const a=u*8-cx,h=v*8-cy, room=noise(cx+12,cy+32);
      const lintel=h<.062||h>.938, frame=a<.08||a>.92;
      const pane=a>.126&&a<.874&&h>.16&&h<.844;
      const dirt=14*(1-h)*noise(x,cy)+mid*9+low*13;
      r=246-dirt+grain*7;g=r-3;b=r-6;
      roughness=.82+grain*.12;
      level=lintel?.9:frame?.57:.4+grain*.055;
      if(lintel||frame){r*=.79;g*=.81;b*=.84}
      if(pane){
        const bar=Math.abs(a-.5)<.017||Math.abs(h-.33)<.013;
        const blind=room>.64&&h<.58&&((h*26)%1)<.35;
        const curtain=room<.32&&(a<.24||a>.76);
        level=bar?.43:.035;
        roughness=bar?.51:.065+mid*.072;
        const light=bar?28:curtain?116:blind?90:34+48*(1-h)+mid*13;
        r=light*.82;g=light*1.12;b=light*1.32;
        if(!bar&&emission){
          const on=room>.49||noise(cx+8,cy+1)>.86;
          const tone=noise(cx+127,cy+96);
          const amount=(on?.74+.32*(1-h):.048)*(blind||curtain?.48:1);
          emission.data[j]=(tone>.82?136:255)*amount;
          emission.data[j+1]=(tone>.56?224:176)*amount;
          emission.data[j+2]=(tone>.82?255:tone>.56?193:96)*amount;
        }
      }
    }else if(kind==="pavers"){
      const row=Math.floor(v*12),col=Math.floor(u*6+.5*(row%2));
      const a=(u*6+.5*(row%2))%1,h=(v*12)%1;
      const joint=h<.038||a<.024;
      const tile=joint?63:135+noise(col,row)*32+grain*16+low*14;
      r=tile;g=tile*.97;b=tile*.965;
      level=joint?0:.34+.062*grain;
      roughness=.72+grain*.2;
    }else{
      const dark=(Math.floor(v*8)%2)===0;
      const face=dark?40:223;
      r=face*(.7+.24*u)+grain*19+mid*16;
      g=r*(dark?1.02:.87);b=r*(dark?1.15:.49);
      level=grain*.14+detail*.04;roughness=.78+grain*.13;
    }
    const a=albedo.data,m=rough.data;
    a[j]=r;a[j+1]=g;a[j+2]=b;a[j+3]=255;
    m[j]=patch*255;m[j+1]=roughness*255;m[j+2]=m[j+3]=255;
    height[i]=level;
    if(emission)emission.data[j+3]=255;
  }
  // Wrapped Sobel derivatives keep the texture seamless at tile boundaries.
  for(let y=0,i=0;y<n;y++)for(let x=0;x<n;x++,i++){
    const l=(x+n-1)%n,r=(x+1)%n,up=(y+n-1)%n*n,dn=(y+1)%n*n,m=y*n;
    const h=height;
    const dx=h[up+l]+2*h[m+l]+h[dn+l]-h[up+r]-2*h[m+r]-h[dn+r];
    const dy=h[dn+l]+2*h[dn+x]+h[dn+r]-h[up+l]-2*h[up+x]-h[up+r];
    const inv=127/Math.sqrt(dx*dx+dy*dy+1),j=i*4;
    normal.data[j]=128+dx*inv;normal.data[j+1]=128+dy*inv;
    normal.data[j+2]=128+inv;normal.data[j+3]=255;
  }
  return {map:albedo.finish(),normalMap:normal.finish(),roughnessMap:rough.finish(),emissiveMap:emission?.finish()};
}
export function surface(m:T.MeshStandardMaterial,kind:Kind,quality:Graphics){
  const n=quality==="High"?1024:512;
  const key=kind+n;
  if(m.userData.pbr===key+quality)return;
  if(!cache.has(key))cache.set(key,bake(kind,n));
  const maps=cache.get(key)!;
  m.map=maps.map;
  m.emissiveMap=maps.emissiveMap??null;
  m.roughnessMap=quality==="Potato"?null:maps.roughnessMap;
  m.normalMap=quality==="Potato"?null:maps.normalMap;
  m.normalScale.setScalar(kind==="asphalt"?.32:kind==="facade"?.5:.42);
  m.roughness=quality==="Potato"?.8:1;
  m.flatShading=false;
  m.userData.pbr=key+quality;
  m.needsUpdate=true;
}
export function releaseSurfaces(){
  for(const maps of cache.values())for(const tex of Object.values(maps))tex?.dispose();
  cache.clear();
}
