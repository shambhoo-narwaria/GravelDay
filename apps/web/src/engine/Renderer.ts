import * as T from "three";
import type { MoodState } from "./moodPresets";
import {Cinema,Rain,Reflections} from "./Atmosphere";
import {LampPool} from "./StreetLighting";
import {releaseSurfaces,setTextureLimit} from "./textures/pbrTextures";
export const palettes = [
  [
    "#63558b",
    "#ffce86",
    "#ae462c",
    "#b75438",
    "#a2422b",
    "#aa493a",
    "#817345",
    "#e49148",
  ],
  [
    "#6988b8",
    "#ffe8c5",
    "#b9a390",
    "#8d9959",
    "#636174",
    "#556890",
    "#1e5047",
    "#55895b",
  ],
  [
    "#5e8aaa",
    "#ffd193",
    "#b77d60",
    "#79984a",
    "#78554b",
    "#8d5f6a",
    "#2c6641",
    "#fa96b5",
  ],
  [
    "#524691",
    "#ffb692",
    "#b49a9a",
    "#756681",
    "#57547d",
    "#665693",
    "#25294e",
    "#b76674",
  ],
  [
    "#12a7cd",
    "#ffedbc",
    "#c57854",
    "#75a851",
    "#5c6476",
    "#42808a",
    "#145447",
    "#69aa4b",
  ],
  [
    "#503e66",
    "#ff9463",
    "#746369",
    "#554855",
    "#312838",
    "#513648",
    "#702f35",
    "#df5624",
  ],
];
export type Graphics = "Potato" | "Low" | "High";
export class Renderer {
  gl: T.WebGLRenderer;
  camera = new T.PerspectiveCamera(56, 1, 0.045, 1800);
  world = new T.Scene();
  sun = new T.DirectionalLight(0xffd6ad, 2.35);
  sky: T.Mesh<T.SphereGeometry, T.ShaderMaterial>;
  private hemisphere = new T.HemisphereLight();
  private fog = new T.FogExp2(0x513362);
  detail = 1;
  private graphics:Graphics="Potato";
  private reflections?:Reflections;
  private cinema?:Cinema;
  private rain=new Rain();
  private pool=new LampPool(this.world);
  private lampPower=0;
  private lightDirection=new T.Vector3();
  private shadowRight=new T.Vector3();
  private shadowUp=new T.Vector3();
  constructor(
    canvas: HTMLCanvasElement,
    public biome: number,
    private mobile: boolean,
  ) {
    const gl = (this.gl = new T.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    }));
    gl.outputColorSpace=T.SRGBColorSpace;
    gl.toneMapping=T.ACESFilmicToneMapping;
    setTextureLimit(gl);
    gl.shadowMap.type = T.PCFSoftShadowMap;
    this.world.fog = this.fog;
    this.world.add(this.hemisphere, this.sun, this.sun.target);
    this.sun.castShadow = true;
    Object.assign(this.sun.shadow.camera,{left:-28,right:28,top:28,bottom:-28,near:1,far:155});
    this.sun.shadow.camera.updateProjectionMatrix();
    this.sun.shadow.normalBias=.03;
    this.sun.shadow.bias=-.0005;
    this.sky = new T.Mesh(
      new T.SphereGeometry(1350, 40, 24),
      new T.ShaderMaterial({
        side: T.BackSide,
        depthWrite: false,
        uniforms: {
          topColor: { value: new T.Color() },
          lowColor: { value: new T.Color() },
          stars: { value: 0 },
          dawn: { value: 0 },
          sunDir: { value: new T.Vector3(0.48, 0.23, -1).normalize() },
        },
        vertexShader:
          "varying vec3 v; void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
        fragmentShader: `varying vec3 v;
 uniform vec3 topColor,lowColor,sunDir;
 uniform float stars,dawn;
 float hash21(vec2 p){
   vec3 p3=fract(vec3(p.xyx)*.1031);
   p3+=dot(p3,p3.yzx+33.33);
   return fract((p3.x+p3.y)*p3.z);
 }
 void main(){
   vec3 d=normalize(v);
   float t=smoothstep(-.045,.36-.115*stars,d.y);
   vec3 col=mix(lowColor,topColor,t);
   float a=distance(d,sunDir);
   col+=dawn*vec3(1.,.52,.15)*(.52*exp(-a*5.)+1.-smoothstep(.066,.069,a));
   vec2 sky=vec2(atan(d.x,d.z),asin(clamp(d.y,-1.,1.)))*116.;
   float noise=hash21(floor(sky));
   float spark=1.-smoothstep(.025,.17,length(fract(sky)-.5));
   col+=stars*vec3(1.,.91,.95)*spark*step(.968,noise)*smoothstep(.12,.32,d.y);
   col+=stars*vec3(.32,.079,.012)*exp(-abs(d.y-.045)*19.)*(.78+.22*sin(13.*d.x));
   gl_FragColor=vec4(min(col,vec3(.98)),1.);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
 }`,
      }),
    );
    this.sky.add(this.rain);
    this.world.add(this.sky);
  }
  applyMood(s: MoodState,reduced=false) {
    this.gl.toneMappingExposure=1+.05*s.stars-.05*s.dawn;
    this.world.environmentIntensity=.85*s.stars+.95*s.wet+1.1*s.dawn;
    this.world.environment=this.graphics==="Potato"?null:this.reflections?.apply(s)??null;
    this.lampPower=s.lamps;
    this.lightDirection.set(32,52-22*s.dawn,-24).normalize();
    if(this.cinema)this.cinema.bloom.strength=.40*s.stars+.37*s.wet+.30*s.dawn;
    this.rain.change(s,this.graphics==="High",reduced);
    this.rain.visible=this.graphics!=="Potato"&&s.wet>.002;
    const u = this.sky.material.uniforms;
    u.topColor.value.copy(s.zenith);
    u.lowColor.value.copy(s.horizon);
    u.dawn.value = s.dawn;
    u.stars.value = s.stars;
    this.fog.color.copy(s.haze);
    this.fog.density = s.density;
    this.sun.color.copy(s.sun);
    this.sun.intensity = s.direct;
    this.hemisphere.color.copy(s.sky);
    this.hemisphere.groundColor.copy(s.bounce);
    this.hemisphere.intensity = s.ambient;
  }
  resize(graphics: Graphics) {
    const el = this.gl.domElement,
      w = el.clientWidth,
      h = el.clientHeight;
    this.gl.setPixelRatio(
      graphics === "Potato"
        ? 0.7
        : Math.min(
            devicePixelRatio,
            graphics === "Low" ? 1 : this.mobile ? 1.5 : 1.65,
          ),
    );
    this.gl.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.detail = graphics === "High" ? 1 : graphics === "Low" ? 0.8 : 0.52;
    this.graphics=graphics;
    this.gl.shadowMap.enabled=graphics!=="Potato";
    const size=graphics==="High"?2048:1024;
    if(this.sun.shadow.mapSize.x!==size||graphics==="Potato"){
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map=null;
      this.sun.shadow.mapSize.set(size,size);
    }
    const hdr=this.gl.extensions.has("EXT_color_buffer_float")||this.gl.extensions.has("EXT_color_buffer_half_float");
    if(graphics!=="Potato"&&hdr)this.reflections??=new Reflections(this.gl);
    if(graphics==="High"&&hdr){
      this.cinema??=new Cinema(this.gl,this.world,this.camera);
      this.cinema.resize(this.gl);
    }else if(this.cinema){this.cinema.dispose();this.cinema=undefined;}
    this.pool.quality(graphics);
    this.world.traverse((o) => {
      if (o.name === "ink") o.visible = graphics !== "Potato";
    });
  }
  draw(center: T.Vector3) {
    // Snap in light space so movement along either shadow axis is a full texel.
    const right=this.shadowRight.crossVectors(this.sun.up,this.lightDirection).normalize();
    const up=this.shadowUp.crossVectors(this.lightDirection,right);
    const step=56/this.sun.shadow.mapSize.x;
    const target=this.sun.target.position.copy(center);
    for(const axis of [right,up]){
      const value=center.dot(axis);
      target.addScaledVector(axis,Math.round(value/step)*step-value);
    }
    this.sun.position.copy(target).addScaledVector(this.lightDirection,72);
    this.pool.update(center,this.camera,this.lampPower);
    for (const m of this.world.children) {
      if (
        m instanceof T.InstancedMesh &&
        m.userData.range &&
        m.boundingSphere
      ) {
        const range = m.boundingSphere.radius + m.userData.range * this.detail;
        m.visible =
          m.boundingSphere.center.distanceToSquared(this.camera.position) <
          range * range;
      }
    }
    this.sky.position.copy(this.camera.position);
    if(this.cinema)this.cinema.draw();else this.gl.render(this.world, this.camera);
  }
  dispose() {
    this.cinema?.dispose();
    this.reflections?.dispose();
    this.rain.geometry.dispose();this.rain.material.dispose();
    dispose(this.world);
    releaseSurfaces();
    this.world.clear();
    this.sun.shadow.dispose();
    this.gl.dispose();
  }
}
export function dispose(group: T.Object3D) {
  const geometries = new Set<T.BufferGeometry>(),
    materials = new Set<T.Material>(),
    maps = new Set<T.Texture>();
  group.traverse((o) => {
    o.userData.releaseModel?.();
    if (!(o instanceof T.Mesh)) return;
    if (o instanceof T.InstancedMesh) o.dispose();
    geometries.add(o.geometry);
    for (const material of Array.isArray(o.material)
      ? o.material
      : [o.material]) {
      if (materials.has(material)) continue;
      materials.add(material);
      for (const map of Object.values(material))
        if (map instanceof T.Texture&&!map.userData.sharedPBR) maps.add(map);
    }
  });
  geometries.forEach((g) => g.dispose());
  materials.forEach((m) => m.dispose());
  maps.forEach((t) => t.dispose());
  group.removeFromParent();
}
export function texture(
  w: number,
  h: number,
  draw: (c: CanvasRenderingContext2D) => void,
) {
  const el = document.createElement("canvas");
  el.width = w;
  el.height = h;
  draw(el.getContext("2d")!);
  const tex = new T.CanvasTexture(el);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
export function sign(text: string, bg = "#181720", fg = "white") {
  return new T.MeshBasicMaterial({
    map: texture(1024, 160, (c) => {
      c.fillStyle = bg;
      c.fillRect(0, 0, 1024, 160);
      c.fillStyle = fg;
      c.textAlign = "center";
      c.font = "italic 1000 122px Arial";
      c.fillText(text, 512, 123, 940);
    }),
    side: T.DoubleSide,
  });
}
