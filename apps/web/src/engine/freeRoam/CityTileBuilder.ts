import * as T from "three";
import {mergeGeometries} from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {texture,type Graphics} from "../Renderer";
import {RoadLighting} from "../RoadLighting";
import type {MoodState} from "../moodPresets";
import {extent,pointIn,nearest,roadAt,dist,type XY,type CityTile,type Line,type Facade} from "./mapData";

const paint:Record<Facade,number>={glass_tower:0x538fa6,mall_commercial:0xd08b6b,apartment:0xd5b498,heritage:0xa9694e,residential:0xe5cab8};
const colors=[0xefe0c4,0xc5d7cf,0xc0a5be,0xa2bcc6,0xe8c795];
const glowColors=[0xff52a5,0x50e5fe,0xffb344];
const scratch=new T.Color();
function asphalt(){
  const map=texture(512,512,c=>{
    c.fillStyle="#464755";c.fillRect(0,0,512,512);
    for(let i=0;i<21000;i++){
      c.fillStyle=i%2?"#11121d28":"#ccccdb1f";
      c.fillRect((i*7215.3)%512,(i*i*43.6)%512,2.3,1.6);
    }
    for(const x of [0,255]){
      c.fillStyle="#8a8991";c.fillRect(x,0,3,512);
      c.fillStyle="#ada9a0";c.fillRect(x+247,0,6,512);
    }
    c.fillStyle="#f5ece2";c.fillRect(9,0,3,512);c.fillRect(241,0,3,512);
    c.fillRect(63,0,2,200);c.fillRect(190,0,2,200);
    c.fillStyle="#f9b331";c.fillRect(126,0,3,512);
  });
  map.wrapT=T.RepeatWrapping;return map;
}
function windows(light:boolean){
  const map=texture(256,256,c=>{
    c.fillStyle=light?"black":"white";c.fillRect(0,0,256,256);
    for(let y=0;y<8;y++)for(let x=0;x<8;x++){
      const n=(x*23+y*31+x*y*3)%13;
      c.fillStyle=light?(n<8?"#020206":["#fcca79","#a5e3ff","#ffdda2"][n%3]):"#30445a";
      c.fillRect(x*32+6,y*32+8,20,16);
      c.fillStyle=light?"#000000":"#73818e";c.fillRect(x*32+15,y*32+8,1.5,16);
    }
  });
  map.wrapS=map.wrapT=T.RepeatWrapping;return map;
}
// Append indexed quads directly into a single tile buffer so short residential
// ways and the numerous small facades never create separate Three objects.
class Batch{
  pos:number[]=[];uv:number[]=[];rgb:number[]=[];indices:number[]=[];
  vertex(x:number,y:number,z:number,u:number,v:number,color:number){
    this.pos.push(x,y,z);this.uv.push(u,v);
    scratch.setHex(color);this.rgb.push(scratch.r,scratch.g,scratch.b);
  }
  face(){
    const i=this.pos.length/3-4;
    this.indices.push(i,i+1,i+2,i,i+2,i+3);
  }
  polygon(p:Line,y:number,color:number){
    const pts:T.Vector2[]=[],start=this.pos.length/3;
    for(let i=0;i<p.length;i+=2){pts.push(new T.Vector2(p[i],p[i+1]));this.vertex(p[i],y,p[i+1],0,0,color)}
    for(const [a,b,c] of T.ShapeUtils.triangulateShape(pts,[]))this.indices.push(start+c,start+b,start+a);
  }
  geometry(){
    const geo=new T.BufferGeometry();
    geo.setAttribute("position",new T.Float32BufferAttribute(this.pos,3));
    geo.setAttribute("color",new T.Float32BufferAttribute(this.rgb,3));
    geo.setAttribute("uv",new T.Float32BufferAttribute(this.uv,2));
    geo.setIndex(this.indices);
    geo.computeVertexNormals();return geo;
  }
  add(root:T.Group,mat:T.Material){
    if(!this.indices.length)return;
    const mesh=new T.Mesh(this.geometry(),mat);
    mesh.receiveShadow=true;root.add(mesh);
  }
}
type Items=[number,number,number,number,number,number,number,number][];
function instances(root:T.Group,geometry:T.BufferGeometry,material:T.Material,items:Items){
  if(!items.length){geometry.dispose();return}
  const m=new T.InstancedMesh(geometry,material,items.length),o=new T.Object3D();
  items.forEach(([x,y,z,w,h,d,yaw,col],i)=>{
    o.position.set(x,y,z);o.scale.set(w,h,d);o.rotation.y=yaw;o.updateMatrix();
    m.setMatrixAt(i,o.matrix);m.setColorAt(i,scratch.setHex(col));
  });
  root.add(m);
}
function cleanRing(p:Line){
  return p[0]===p.at(-2)&&p[1]===p.at(-1)?p.slice(0,-2):p;
}
export class CityTileBuilder {
  private road=new T.MeshStandardMaterial({map:asphalt(),side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  private lighting=new RoadLighting(this.road,1200);
  private facade=new T.MeshLambertMaterial({map:windows(false),emissive:0xffead1,emissiveMap:windows(true),vertexColors:true,side:T.DoubleSide});
  private flat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  private solid=new T.MeshLambertMaterial();
  private glow=new T.MeshBasicMaterial();
  private water=new T.MeshStandardMaterial({color:0x4289ad,metalness:.3,roughness:.12,side:T.DoubleSide,emissive:0x0c3758});
  private boards=new Set<T.MeshBasicMaterial>();
  constructor(private world:T.Object3D){}
  build(data:CityTile,g:Graphics){
    const root=new T.Group(),road=new Batch(),facades=new Batch(),flat=new Batch(),water=new Batch();
    const boxes:Items=[],lights:Items=[],leaves:Items=[],polygons:Line[]=[];
    const high=g==="High",simple=g==="Potato";
    for(const [i,r] of data.roads.entries()){
      const {p,widthM:w}=r,major=w>=11,h=.02+(w-4.5)*.003;
      let meters=0,nextLamp=12+(i%4)*10;
      for(let j=0;j<p.length;j+=2){
        const k=Math.max(0,j-2),l=Math.min(p.length-2,j+2);
        const x=p[j],z=p[j+1],yaw=Math.atan2(p[l]-p[k],p[k+1]-p[l+1]);
        const nx=Math.cos(yaw),nz=Math.sin(yaw);
        if(j)meters+=Math.hypot(x-p[k],z-p[k+1]);
        for(const s of [-1,1])road.vertex(x+nx*w*s*.5,h,z+nz*w*s*.5,(major?.25:.75)+s*.246,meters/11,0xffffff);
        if(j){
          const a=road.pos.length/3-4;
          road.indices.push(a,a+1,a+2,a+1,a+3,a+2);
        }
        if(!simple&&w>=8&&j){
          while(meters>=nextLamp){
            const off=(i%2?-1:1)*(w/2+.86),t=(meters-nextLamp)/(Math.hypot(x-p[k],z-p[k+1])||1);
            const lx=x+t*(p[k]-x)+nx*off,lz=z+t*(p[k+1]-z)+nz*off;
            boxes.push([lx,3.5,lz,.17,7,.17,0,0x444052]);
            lights.push([lx,7,lz,.61,.36,.61,0,0xffbd5b]);
            nextLamp+=high?38:76;
          }
        }
      }
    }
    for(const [i,b] of data.buildings.entries()){
      let p=cleanRing(b.p);
      const {minX:x,maxX:u,minZ:z,maxZ:v}=extent(p);
      if(simple&&Math.max(u-x,v-z)<28){
        const rect=[x,z,u,z,u,v,x,v];
        if(!data.roads.some(r=>r.p.some((n,j)=>j%2===0&&n>=x-5&&n<=u+5&&r.p[j+1]>=z-5&&r.p[j+1]<=v+5)||nearest(r.p,{x:(x+u)/2,z:(z+v)/2}).distance<Math.hypot(u-x,v-z)*.5+r.widthM/2))p=rect;
      }
      polygons.push(p);
      const h=b.height,color=b.facade==="residential"?colors[i%colors.length]:paint[b.facade];
      const mesh=simple?flat:facades;
      // Extrude each footprint with metre-scaled facade UVs, then share a roof batch.
      for(let j=0,k=p.length-2;j<p.length;k=j,j+=2){
        const width=Math.round(Math.hypot(p[k]-p[j],p[k+1]-p[j+1])/2.5)/8;
        const rows=Math.max(1,Math.round(h/3.2))/8;
        mesh.vertex(p[k],0,p[k+1],0,0,color);mesh.vertex(p[j],0,p[j+1],width,0,color);
        mesh.vertex(p[j],h,p[j+1],width,rows,color);mesh.vertex(p[k],h,p[k+1],0,rows,color);mesh.face();
      }
      flat.polygon(p,h,0x777582);
    }
    for(const p of data.water)water.polygon(p,.01,0xffffff);
    for(const p of data.parks){
      flat.polygon(p,.005,0x407552);
      if(high){
        const b=extent(p);
        for(let j=0;j<24;j++){
          const x=b.minX+((j*.617)%1)*(b.maxX-b.minX),z=b.minZ+((j*.817)%1)*(b.maxZ-b.minZ);
          if(!pointIn(p,x,z)||data.roads.some(r=>nearest(r.p,{x,z}).distance<r.widthM*.5+2))continue;
          boxes.push([x,2,z,.5,4,.5,0,0x534034]);
          leaves.push([x,4.8,z,6,5,6,j,j%5?0x368754:0xf487ab]);
        }
      }
    }
    if(!simple)for(const p of data.metro){
      for(let j=2;j<p.length;j+=2){
        const x=p[j],z=p[j+1],dx=x-p[j-2],dz=z-p[j-1],d=Math.hypot(dx,dz),yaw=Math.atan2(dx,dz);
        boxes.push([x-dx/2,9,z-dz/2,6.45,1.6,d+.35,yaw,0xc2bcb4]);
        lights.push([x-dx/2,9.38,z-dz/2,6.53,.23,d+.35,yaw,z>3800?0xb753ff:0x41e1a4]);
        if(!data.roads.some(r=>nearest(r.p,{x,z}).distance<r.widthM*.5+1))boxes.push([x,4.45,z,1.25,9,1.25,yaw,0xcdc1b7]);
      }
    }

    const signs:(XY&{yaw:number;name:string;color:number})[]=[];
    if(!simple)for(const [i,poi] of data.pois.entries()){
      const r=roadAt(data.roads,poi);
      const a=r?Math.atan2(poi.x-r.x,poi.z-r.z):0;
      const d=r?r.road.widthM/2+2:0;
      const x=r?r.x+Math.sin(a)*d:poi.x,z=r?r.z+Math.cos(a)*d:poi.z;
      const color=glowColors[poi.kind==="pub"?0:poi.kind==="mall"?1:2];
      boxes.push([x,2.45,z,.21,4.9,.21,a,0x433e48]);
      lights.push([x,4.3,z,.52,2.2,.52,a,color]);
      if(!high||signs.length>=8||signs.some(s=>dist(s,{x,z})<28))continue;
      signs.push({x,z,yaw:a+Math.PI,name:poi.name,color});
      for(let n=-5;n<=5;n++)lights.push([x+n*Math.cos(a),4.35+n*n*.036,z-n*Math.sin(a),.22,.24,.22,0,n%2?color:0xffcd53]);
    }
    if(signs.length){
      const atlas=texture(512,1024,c=>{
        signs.forEach(({name,color},i)=>{
          c.fillStyle="#19152e";c.fillRect(0,128*i,512,128);
          c.strokeStyle=c.fillStyle="#"+color.toString(16).padStart(6,"0");
          c.lineWidth=6;c.strokeRect(8,i*128+8,496,112);
          c.textAlign="center";c.font='italic 800 62px Arial, "Noto Sans Kannada", sans-serif';
          c.fillText(name,256,i*128+85,465);
        });
      });
      const planes=signs.map(({x,z,yaw},i)=>{
        const p=new T.PlaneGeometry(7.5,1.85),uv=p.attributes.uv;
        for(let j=0;j<4;j++)uv.setY(j,(7-i+uv.getY(j))/8);
        return p.rotateY(yaw).translate(x,5.88,z);
      });
      const mat=new T.MeshBasicMaterial({map:atlas,side:T.DoubleSide});
      this.boards.add(mat);
      root.add(new T.Mesh(mergeGeometries(planes),mat));
      planes.forEach(p=>p.dispose());
    }
    road.add(root,this.road);flat.add(root,this.flat);water.add(root,this.water);facades.add(root,this.facade);
    instances(root,new T.BoxGeometry(),this.solid,boxes);
    instances(root,new T.BoxGeometry(),this.glow,lights);
    if(leaves.length)instances(root,new T.DodecahedronGeometry(.5),this.solid,leaves);
    this.world.add(root);
    return {root,polygons};
  }
  applyMood(s:MoodState,pos:T.Vector3,yaw:number,beams:number,g:Graphics){
    this.lighting.update(s,pos,yaw,beams,g);
    this.facade.emissiveIntensity=s.glass*1.16;
    this.glow.color.setScalar(.32+s.lamps*2.6);
    for(const m of this.boards)m.color.setScalar(.82+s.neon*.86);
    this.water.emissiveIntensity=.1+s.lamps*.83;
  }
  unload(root:T.Group){
    for(const child of root.children){
      if(!(child instanceof T.Mesh))continue;
      if(child instanceof T.InstancedMesh)child.dispose();
      child.geometry.dispose();
      if(this.boards.delete(child.material)){child.material.map.dispose();child.material.dispose();}
    }
    root.removeFromParent();root.clear();
  }
  dispose(){
    this.facade.map?.dispose();this.facade.emissiveMap?.dispose();this.road.map?.dispose();
    for(const m of [this.road,this.flat,this.water,this.facade,this.solid,this.glow])m.dispose();
  }
}
