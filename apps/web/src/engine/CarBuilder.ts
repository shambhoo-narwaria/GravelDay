import * as T from "three";
import {RoundedBoxGeometry} from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import {mergeGeometries} from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { paints,type Vehicle } from "@gravelday/shared";
import {mesh} from "./geometry";
import {texture} from "./Renderer";
import {playerSlot,type Wheels} from "./PlayerModel";

export type ModelFactory=(id:number,paint:number,ghost?:boolean,player?:boolean)=>ReturnType<typeof buildCar>;
type V=[number,number,number];
function rounded(p:T.Object3D,m:T.Material,w:number,h:number,d:number,x:number,y:number,z:number,r=.02){
  return mesh(p,new RoundedBoxGeometry(w,h,d,2,Math.min(r,w*.48,h*.48,d*.48)),m,x,y,z);
}
function line(p:T.Object3D,m:T.Material,r:number,...points:V[]){
  const curve=new T.CatmullRomCurve3(points.map(v=>new T.Vector3(...v)));
  return mesh(p,new T.TubeGeometry(curve,Math.max(3,points.length*3),r,7,false),m,0,0,0);
}
// Smooth cross-sections. Each section is ordered from the bottom left
// around the shoulder crease and the crown of the hood to the opposite sill.
function loft(parent:T.Group,mat:T.Material,sections:V[][]){
  const positions:number[]=[],indices:number[]=[],width=sections[0].length;
  sections.forEach((ring,j)=>{
    for(let k=0;k<width;k++){
      positions.push(...ring[k]);
      if(j){
        const a=j*width+k,b=j*width+(k+1)%width;
        indices.push(a-width,b-width,b,a-width,b,a);
      }
    }
  });
  const end=width*(sections.length-1);
  for(let k=2;k<width;k++)indices.push(0,k,k-1,end,end+k-1,end+k);
  const geo=new T.BufferGeometry();
  geo.setAttribute("position",new T.Float32BufferAttribute(positions,3));
  geo.setIndex(indices);geo.computeVertexNormals();
  return mesh(parent,geo,mat,0,0,0);
}
function combine(parent:T.Group){
  const groups=new Map<T.Material,T.Mesh[]>();
  for(const obj of parent.children)if(obj instanceof T.Mesh){
    const list=groups.get(obj.material)??[];
    list.push(obj);groups.set(obj.material,list);
  }
  for(const [material,items] of groups){
    if(items.length<2)continue;
    const parts=items.map(item=>{
      item.updateMatrix();
      const src=item.geometry as T.BufferGeometry;
      const g=src.index?src.toNonIndexed():src.clone();
      if(!g.hasAttribute("uv"))g.setAttribute("uv",new T.BufferAttribute(new Float32Array(g.attributes.position.count*2),2));
      g.applyMatrix4(item.matrix);src.dispose();item.removeFromParent();
      return g;
    });
    mesh(parent,mergeGeometries(parts),material,0,0,0);
    for(const g of parts)g.dispose();
  }
}
function plate(){
  return texture(768,168,c=>{
    c.fillStyle="#f5f4ea";c.fillRect(0,0,768,168);
    c.strokeStyle="#22252a";c.lineWidth=8;c.strokeRect(5,5,758,158);
    c.fillStyle="#174ca0";c.fillRect(9,9,78,150);
    c.fillStyle="white";c.font="bold 33px Arial";c.fillText("IND",17,140);
    c.beginPath();c.arc(47,53,19,0,Math.PI*2);c.lineWidth=3;c.strokeStyle="#fff";c.stroke();
    for(let i=0;i<12;i++){c.beginPath();c.moveTo(47,53);c.lineTo(47+19*Math.sin(i*Math.PI/6),53+19*Math.cos(i*Math.PI/6));c.stroke()}
    c.fillStyle="#14171b";c.font="900 112px Arial";c.fillText("KA 01 NR 2026",107,124,636);
  });
}
function cone(){
  return new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,
    uniforms:{power:{value:0}},
    vertexShader:`varying vec3 viewDir,n;varying float t;
    void main(){vec4 p=modelViewMatrix*vec4(position,1.);viewDir=-p.xyz;n=normalMatrix*normal;
    t=uv.y;gl_Position=projectionMatrix*p;}`,
    fragmentShader:`varying vec3 viewDir,n;varying float t;uniform float power;
    void main(){float alpha=abs(dot(normalize(n),normalize(viewDir)));
    gl_FragColor=vec4(.96,.96,1.,.11*power*t*t*smoothstep(.0,.34,alpha));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }`
  });
}
export function buildCar(id=0,paint=1,ghost=false,player=false){
  const root=new T.Group(),body=new T.Group(),stock=new T.Group(),shell=new T.Group(),cabin=new T.Group();
  root.name=player?"Player":"Competitor";root.add(body);body.add(stock);stock.add(shell,cabin);
  const [,base,accent]=paints[paint];
  const coat=new T.MeshPhysicalMaterial({color:base,metalness:.54,roughness:.25,clearcoat:1,clearcoatRoughness:.08,envMapIntensity:1.4});
  const stripe=coat.clone();stripe.color.set(accent);
  const glass=new T.MeshPhysicalMaterial({color:0x0b1118,metalness:.1,roughness:.04,clearcoat:1,clearcoatRoughness:.08,transparent:true,opacity:.78,envMapIntensity:1.8,depthWrite:false});
  const ink=new T.MeshStandardMaterial({color:0x161a24,roughness:.65,metalness:.1});
  const detail=new T.MeshStandardMaterial({color:0x07090e,roughness:.38,metalness:.26});
  const chrome=new T.MeshStandardMaterial({color:0xe6ebf3,metalness:.92,roughness:.15,envMapIntensity:1.8});
  const rubber=new T.MeshStandardMaterial({color:0x232529,roughness:.85,metalness:0});
  const tread=texture(256,128,c=>{
    c.fillStyle="#dadada";c.fillRect(0,0,256,128);
    c.strokeStyle="#373737";c.lineWidth=5;
    for(let i=-2;i<24;i++){
      c.beginPath();c.moveTo(i*16,0);c.lineTo(i*16+24,64);c.lineTo(i*16,128);c.stroke();
    }
    for(const y of [24,53,75,104])c.fillRect(0,y,256,3);
  });
  tread.wrapS=T.RepeatWrapping;tread.repeat.x=5;rubber.map=tread;
  const grille=ink.clone();
  grille.map=texture(256,128,c=>{
    c.fillStyle="#1b1b20";c.fillRect(0,0,256,128);
    c.fillStyle="#d3d8dc";
    for(let y=0;y<128;y+=8)for(let x=0;x<256;x+=8)c.fillRect(x+y%16/2,y,5,2);
  });
  const lens=new T.MeshStandardMaterial({color:0xc7d5d9,emissive:0xe5f3ff,toneMapped:false,roughness:.08});
  const brake=new T.MeshStandardMaterial({color:0x850511,emissive:0xff0712,toneMapped:false,roughness:.12});
  const reverse=new T.MeshStandardMaterial({color:0x8f929a,emissive:0xfff8e8,toneMapped:false,roughness:.09});
  const length=[2.12,2.06,2.21,1.97,1.79,2.25][id],ax=length*.627;
  const roof=[1.372,1.272,1.456,1.518,1.61,1.44][id];
  const back=[.59,.53,.78,.97,.88,.74][id],front=id===4?-.57:-.37;
  const nose=[.65,.56,.74,.77,.81,.66][id],belt=id===1?.84:.91,tail=belt+.06;
  const stations=new Set([-length,-length+.055,-length+.16,-length+.34,-1.05,-.72,-.28,.45,.88,length-.37,length-.14,length-.046,length]);
  for(const axle of [-ax,ax]) for(let i=-12;i<=12;i++)stations.add(axle+.427*Math.sin(i*Math.PI/24));
  const sections=[...stations].sort((a,b)=>a-b).map(z=>{
    const end=Math.max(0,(Math.abs(z)-length+.34)/.34);
    const arch=Math.abs(Math.abs(z)-ax),bulge=Math.exp(-arch*arch*3.8);
    const w=.942+.073*bulge-.142*end*end;
    const top=belt+.033*bulge+(z<-.85?(nose-belt)*Math.pow((-z-.85)/(length-.85),1.4):z>0?(tail-belt)*z/length:0);
    const opening=arch<.4269?.367+Math.sqrt(.427*.427-arch*arch):.227+.044*end;
    const h=Math.max(top,opening+.074);
    const side=(s:number):V[]=>[
      [s*(w-.05),opening,z],[s*(w-.018),opening+.015,z],[s*w,opening+(h-opening)*.55,z],
      [s*(w+.008),h-.073,z],[s*(w-.023),h-.025,z],[s*(w-.077),h,z],[s*(w*.63),h+.033,z],
    ];
    return [...side(-1).reverse(),...side(1)] as V[];
  });
  // Reorder the lower edge first, then run back along the upper shoulder.
  const hull=loft(shell,coat,sections);
  if(paint===11){
    const geo=hull.geometry,positions=geo.attributes.position,colors=[];
    for(let i=0;i<positions.count;i++)colors.push(...new T.Color(base).lerp(new T.Color(accent),(positions.getZ(i)+length)/(2*length)).toArray());
    geo.setAttribute("color",new T.Float32BufferAttribute(colors,3));
    const fade=coat.clone();fade.color.set(0xffffff);fade.vertexColors=true;hull.material=fade;
  }
  // Wraparound canopy, painted roof, structural pillars and interior.
  const glassBase=belt+.01,frontEdge=-Math.min(1.14,ax*.89),rearEdge=Math.min(length-.20,back+.92);
  loft(cabin,glass,[
    [frontEdge,.79,glassBase+.045],[front-.1,.713,roof-.048],[front,.69,roof],
    [back,.69,roof],[back+.12,.73,roof-.044],[rearEdge,.813,glassBase+.083]
  ].map(([z,w,h])=>[[-.835,glassBase,z],[.835,glassBase,z],[w,h,z],[0,h+.022,z],[-w,h,z]] as V[]));
  rounded(cabin,coat,1.466,.086,back-front+.137,0,roof+.011,(front+back)*.5,.043);
  rounded(cabin,stripe,.183,.009,back-front+.068,.31,roof+.058,(front+back)*.5);
  for(const s of [-1,1]){
    line(cabin,coat,.049,[s*.818,glassBase+.019,frontEdge],[s*.722,roof-.051,front-.09],[s*.68,roof+.016,front+.08]);
    line(cabin,coat,.067,[s*.659,roof+.012,back-.04],[s*.73,roof-.053,back+.14],[s*.794,glassBase+.073,rearEdge]);
    line(cabin,detail,.04,[s*.834,glassBase,.13],[s*.7,roof,.17]);
    line(cabin,ink,.025,[s*.819,glassBase+.024,frontEdge],[s*.842,glassBase+.028,0],[s*.83,glassBase+.04,rearEdge]);
    rounded(shell,detail,.5,.59,.17,s*.39,.95,.36,.078).rotation.x=.14;
    rounded(shell,ink,.31,.22,.16,s*.39,1.21,.41,.068);
    rounded(shell,ink,.19,.055,.09,s*.878,glassBase+.097,-.73);
    rounded(shell,coat,.227,.123,.167,s*1.013,glassBase+.14,-.704,.061);
    rounded(shell,chrome,.18,.082,.018,s*1.02,glassBase+.14,-.617);
    rounded(shell,ink,.081,.119,2*ax-.7,s*.954,.25,0,.03);
    rounded(shell,stripe,.026,.036,2*ax-.74,s*.996,.292,0);
    rounded(shell,chrome,.031,.029,.171,s*.964,belt-.108,.278);
    line(shell,detail,.006,[s*.954,belt-.034,.44],[s*.971,.7,.47],[s*.951,.308,.43]);
    for(const z of [-ax,ax]){
      const pts:V[]=[];
      for(let k=0;k<=18;k++)pts.push([s*(.987+.048*Math.sin(k*Math.PI/18)),.362+.43*Math.sin(k*Math.PI/18),z+.432*Math.cos(k*Math.PI/18)]);
      line(shell,ink,.024,...pts);
    }
  }
  const steer=mesh(stock,new T.TorusGeometry(.169,.017,8,32),ink,-.37,1.039,-.52);
  rounded(shell,ink,1.58,.143,.29,0,glassBase+.048,-.823);
  rounded(shell,detail,1.68,.23,.22,0,nose-.225,-length+.03,.088);
  rounded(shell,grille,1.02,.218,.048,0,nose-.208,-length-.084,.024);
  rounded(shell,ink,1.84,.073,.31,0,.224,-length+.01,.03);
  rounded(shell,chrome,.134,.055,.02,0,nose-.064,-length-.083);
  // Recessed smoked tail panel, double LED signatures and a finned diffuser.
  rounded(shell,ink,1.738,.205,.144,0,tail-.153,length-.014,.07);
  rounded(shell,brake,1.386,.026,.027,0,tail-.118,length+.061);
  rounded(shell,ink,1.792,.188,.243,0,.304,length-.032,.072);
  for(let n=-3;n<=3;n++)rounded(shell,detail,.035,.106,.231,n*.148,.208,length-.021);
  const reg=plate();
  const regMat=new T.MeshStandardMaterial({map:reg,emissiveMap:reg,emissive:0xffe4bb,roughness:.34});
  rounded(shell,ink,.77,.209,.074,0,.552,length+.022,.035);
  mesh(shell,new T.PlaneGeometry(.709,.158),regMat,0,.552,length+.063);
  const emblem=new T.MeshBasicMaterial({map:texture(512,96,c=>{
    c.fillStyle="#10111a";c.fillRect(0,0,512,96);c.fillStyle="#e9e2d8";c.font="bold italic 66px Arial";c.fillText("GRAVELDAY",36,73,440);
  })});
  mesh(shell,new T.PlaneGeometry(.416,.076),emblem,0,tail-.172,length+.065);
  for(const s of [-1,1]){
    rounded(shell,detail,.448,.122,.181,s*.59,nose-.019,-length+.03,.046);
    rounded(shell,lens,.427,.031,.049,s*.602,nose+.017,-length-.058,.013);
    for(const j of [0,1])mesh(shell,new T.CylinderGeometry(.046,.054,.075,20),lens,s*(.542+j*.136),nose-.038,-length-.047).rotation.x=1.57;
    line(shell,brake,.027,[s*.394,tail-.114,length+.07],[s*.752,tail-.103,length+.053],[s*.872,tail-.101,length-.033],[s*.927,tail-.082,length-.225]);
    rounded(shell,brake,.31,.022,.032,s*.607,tail-.177,length+.063);
    rounded(shell,reverse,.105,.023,.032,s*.327,tail-.182,length+.061);
    rounded(shell,brake,.19,.023,.021,s*.699,.414,length+.021);
    rounded(shell,ink,.11,.10,.36,s*.68,tail+.044,length-.19,.045);
    mesh(shell,new T.CylinderGeometry(.093,.078,.255,24,1,true),chrome,s*.645,.277,length+.03).rotation.x=1.57;
    mesh(shell,new T.CylinderGeometry(.081,.081,.063,24),detail,s*.645,.277,length+.108).rotation.x=1.57;
    mesh(shell,new T.TorusGeometry(.085,.011,8,32),chrome,s*.645,.277,length+.159);
  }
  rounded(shell,coat,1.825,.059,.219,0,tail+(id===5?.238:.102),length-.094,.029).rotation.x=-.1;
  if(id===5)for(const s of [-1,1])rounded(shell,ink,.075,.247,.122,s*.64,tail+.1,length-.154);
  if(id===2||id===4)for(const s of [-1,1])rounded(cabin,ink,.05,.053,back-front,s*.592,roof+.086,(front+back)/2);
  combine(cabin);combine(shell);

  const wheels:Wheels=[];
  const caliper=new T.MeshStandardMaterial({color:0xc91613,roughness:.32,metalness:.6});
  for(const s of [-1,1])for(const a of [-1,1]){
    const hub=new T.Group();
    stock.add(hub);wheels.push({hub,front:a===-1});
    hub.position.set(s*.916,.37,a*ax);
    const tyre=new T.LatheGeometry([[.25,-.134],[.313,-.135],[.354,-.113],[.368,-.075],[.368,.075],[.354,.113],[.313,.135],[.25,.134],[.25,-.134]].map(([x,y])=>new T.Vector2(x,y)),44);
    mesh(hub,tyre,rubber,0,0,0).rotation.z=1.57;
    mesh(hub,new T.TorusGeometry(.252,.019,8,48),chrome,s*.137,0,0).rotation.y=1.57;
    mesh(hub,new T.CylinderGeometry(.237,.237,.048,36),ink,s*.082,0,0).rotation.z=1.57;
    mesh(hub,new T.CylinderGeometry(.061,.061,.039,24),chrome,s*.155,0,0).rotation.z=1.57;
    for(let j=0;j<6;j++){
      const angle=j*Math.PI/3;
      rounded(hub,chrome,.041,.215,.034,s*.142,Math.cos(angle)*.145,Math.sin(angle)*.145,.012).rotation.x=angle+.15;
      mesh(hub,new T.CylinderGeometry(.012,.012,.025,8),detail,s*.176,.037*Math.cos(angle),.037*Math.sin(angle)).rotation.z=1.57;
    }
    rounded(stock,caliper,.057,.183,.068,s*1.032,.387,a*ax+.166,.025);
    combine(hub);
  }
  const shadow=mesh(root,new T.PlaneGeometry(3.13,length*2.63),new T.MeshBasicMaterial({
    color:0x080710,transparent:true,opacity:.89,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2,
    map:texture(256,512,c=>{
      function oval(x:number,y:number,rx:number,ry:number){
        c.save();c.translate(x,y);c.scale(rx,ry);
        const fade=c.createRadialGradient(0,0,.05,0,0,1);
        fade.addColorStop(0,"#fff");fade.addColorStop(.54,"#ffffffbc");fade.addColorStop(1,"#ffffff00");
        c.fillStyle=fade;c.fillRect(-1,-1,2,2);c.restore();
      }
      oval(128,256,126,254);
      for(const x of [53,203])for(const y of [135,377])oval(x,y,33,53);
    })}),0,.02,0);
  shadow.rotation.x=-Math.PI/2;shadow.castShadow=false;shadow.renderOrder=-1;
  const halos=new T.MeshBasicMaterial({color:0xff0f0e,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    map:texture(64,64,c=>{
      const ramp=c.createRadialGradient(32,32,0,32,32,32);
      ramp.addColorStop(0,"#ffffff");ramp.addColorStop(.36,"#ffffff66");ramp.addColorStop(1,"#ffffff00");
      c.fillStyle=ramp;c.fillRect(0,0,64,64);
    })
  });
  const beam=cone(),spots:T.SpotLight[]=[];
  const bounce=new T.PointLight(0xff0711,0,4,1.6);
  for(const s of [-1,1]){
    const shine=mesh(stock,new T.PlaneGeometry(1.35,.64),halos,s*.58,tail-.132,length+.102);
    shine.castShadow=false;
    if(player&&!ghost){
      const spot=new T.SpotLight(0xfff0d8,0,55,.55,.75,1.6);
      spot.position.set(s*.61,nose,-length-.12);spot.target.position.set(s*1.64,-.5,-20);
      root.add(spot,spot.target);spots.push(spot);
      const fog=mesh(root,new T.CylinderGeometry(.14,2.9,13,32,1,true),beam,.66*s,nose-.16,-length-6.56);
      fog.rotation.x=-Math.PI/2+.026;fog.castShadow=false;
    }
  }
  if(player&&!ghost){
    bounce.position.set(0,.55,length+.57);root.add(bounce);
    void playerSlot(root,body,stock,length,{paint:coat,glass,lens,brake,reverse},wheels);
  }
  if(ghost)root.traverse(o=>{
    if(!(o instanceof T.Mesh))return;
    o.castShadow=false;o.material.transparent=true;o.material.opacity=.25;o.material.depthWrite=false;
  });
  let braking=false,reversing=false,roll=0,pitch=0;
  function applyLights(headlights:number,night:number,graphics:string){
    lens.emissiveIntensity=.06+headlights*3;
    brake.emissiveIntensity=braking?4.5:.12+night*1.48;
    reverse.emissiveIntensity=reversing?2.9:0;
    regMat.emissiveIntensity=.12+.58*night;
    halos.opacity=(ghost?.15:1)*(braking?.72:.27*night);
    const high=graphics==="High",low=graphics==="Low";
    spots.forEach((spot,i)=>{
      spot.visible=high||low&&i===0;
      spot.position.x=low?0:(i?1:-1)*.61;
      spot.target.position.x=low?0:(i?1:-1)*1.64;
      spot.angle=low?.64:.55;
      spot.intensity=headlights*(low?104:68);
    });
    beam.uniforms.power.value=high?headlights:0;
    beam.visible=high&&headlights>.01;
    bounce.visible=high;bounce.intensity=braking?4.8:night*.31;
  }
  function sync(c:Vehicle,cam=0,reduced=false){
    root.position.set(c.x,c.y+.022,c.z);
    root.rotation.set(c.suspensionPitch,-c.yaw,c.suspensionRoll,"YXZ");
    braking=c.braking;reversing=c.gear===0;
    const speed=Math.min(1,Math.abs(c.forwardSpeedKmh)/95);
    roll=T.MathUtils.lerp(roll,T.MathUtils.clamp(c.yawRate*speed*.035,-.048,.048),.19);
    pitch=T.MathUtils.lerp(pitch,braking?-.036*speed:.014*c.gas,.16);
    body.rotation.set(reduced?0:pitch,0,reduced?0:roll);
    body.position.y=reduced?0:Math.sin(c.wheelSpin*1.8)*speed*.008;
    for(const {hub,front} of wheels)hub.rotation.set(-c.wheelSpin,front?-c.steerAngle:0,0,"YXZ");
    steer.rotation.z=-c.steerAngle*2;
    cabin.visible=cam!==3;
    const imported=body.getObjectByName("Imported car");
    if(imported)imported.visible=cam!==3;
  }
  applyLights(0,1,"Low");
  return {root,sync,applyLights};
}
