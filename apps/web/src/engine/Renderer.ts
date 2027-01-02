import * as T from "three";
import { MobileBudget } from "./MobileBudget";
import type { MoodState } from "./moodPresets";
import { sceneTime } from "./SceneTime";
import { grow } from "./Foliage";
import { Cinema, Rain, Reflections } from "./RealismPipeline";
import { WetMirror } from "./WetMirror";
import type { RoadLighting } from "./RoadLighting";
import { BodyProbe } from "./car/BodyProbe";
import { LampPool } from "./StreetLighting";
import { releaseSurfaces, setTextureLimit } from "./textures/pbrTextures";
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
export type Graphics = "Potato" | "Low" | "Medium" | "High" | "Ultra";

export function graphicsProfile(g: Graphics, mobile: boolean) {
  switch (g) {
    case "Potato":
      return {
        dpr: 1,
        detail: 0.52,
        shadowSize: 0,
        trafficMax: 10,
        trafficRange: 175,
        sparkMax: 0,
        adaptive: true,
        defaultFps: 30,
      };
    case "Low":
      return {
        dpr: 1,
        detail: 0.8,
        shadowSize: 1024,
        trafficMax: 19,
        trafficRange: 175,
        sparkMax: 18,
        adaptive: true,
        defaultFps: 30,
      };
    case "Medium":
      return {
        dpr: mobile ? 1.15 : 1.25,
        detail: 0.9,
        shadowSize: 1024,
        trafficMax: mobile ? 22 : 34,
        trafficRange: 225,
        sparkMax: 36,
        adaptive: true,
        defaultFps: 60,
      };
    case "High":
      return {
        dpr: 1.5,
        detail: 1,
        shadowSize: 2048,
        trafficMax: mobile ? 26 : 50,
        trafficRange: mobile ? 225 : 309,
        sparkMax: mobile ? 42 : 94,
        adaptive: false,
        defaultFps: 60,
      };
    case "Ultra":
      return {
        dpr: 2,
        detail: 1,
        shadowSize: 2048,
        trafficMax: mobile ? 30 : 58,
        trafficRange: mobile ? 250 : 309,
        sparkMax: mobile ? 42 : 94,
        adaptive: false,
        defaultFps: 60,
      };
  }
}
export class Renderer {
  gl: T.WebGLRenderer;
  camera = new T.PerspectiveCamera(56, 1, 0.045, 1800);
  world = new T.Scene();
  sun = new T.DirectionalLight(0xffd6ad, 2.35);
  sky: T.Mesh<T.SphereGeometry, T.ShaderMaterial>;
  private hemisphere = new T.HemisphereLight();
  private fog = new T.FogExp2(0x513362);
  detail = 1;
  private graphics: Graphics = "Potato";
  private budget = new MobileBudget();
  get budgetScale() {
    return this.budget.scale;
  }
  private shadowAt = new T.Vector3(Infinity, 0, 0);
  private shadowWhen = -Infinity;
  private shadowAim = new T.Vector3();
  adapt(now: number, fps: number, active: boolean) {
    const profile = graphicsProfile(this.graphics, this.mobile);
    if (!profile.adaptive) return;
    const before = this.budget.scale,
      after = this.budget.sample(now, fps, active);
    if (before === after) return;
    const el = this.gl.domElement;
    this.gl.setDrawingBufferSize(
      el.clientWidth,
      el.clientHeight,
      Math.min(devicePixelRatio, profile.dpr) * after,
    );
  }
  private reflections?: Reflections;
  private cinema?: Cinema;
  private rain = new Rain();
  private mirror?: WetMirror;
  private probe?: BodyProbe;
  private pool = new LampPool(this.world);
  private lampPower = 0;
  private lightDirection = new T.Vector3();
  private shadowRight = new T.Vector3();
  private shadowUp = new T.Vector3();
  constructor(
    canvas: HTMLCanvasElement,
    public biome: number,
    private mobile: boolean,
  ) {
    const gl = (this.gl = new T.WebGLRenderer({
      canvas,
      antialias: !mobile,
      alpha: false,
      powerPreference: "high-performance",
    }));
    gl.outputColorSpace = T.SRGBColorSpace;
    gl.toneMapping = T.AgXToneMapping;
    setTextureLimit(gl);
    gl.shadowMap.type = T.PCFSoftShadowMap;
    // The scene always stays at the origin. Rebuilding its local matrix
    // forces Three to multiply every descendant matrix, even static tiles.
    this.world.matrixAutoUpdate = false;
    this.world.fog = this.fog;
    this.world.add(this.hemisphere, this.sun, this.sun.target);
    this.sun.castShadow = true;
    Object.assign(this.sun.shadow.camera, {
      left: -26,
      right: 26,
      top: 26,
      bottom: -26,
      near: 1,
      far: 155,
    });
    this.sun.shadow.camera.updateProjectionMatrix();
    this.sun.shadow.normalBias = 0.025;
    this.sun.shadow.bias = -0.0004;
    this.sky = new T.Mesh(
      new T.SphereGeometry(1350, 40, 24),
      new T.ShaderMaterial({
        side: T.BackSide,
        depthWrite: false,
        uniforms: {
          topColor: { value: new T.Color() },
          lowColor: { value: new T.Color() },
          stars: { value: 0 },
          clock: { value: 0 },
          dawn: { value: 0 },
          sunDir: { value: new T.Vector3(0.48, 0.23, -1).normalize() },
        },
        vertexShader:
          "varying vec3 v; void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
        fragmentShader: `varying vec3 v;
 uniform vec3 topColor,lowColor,sunDir;
 uniform float stars,dawn,clock;
 float hash21(vec2 p){
   vec3 p3=fract(vec3(p.xyx)*.1031);
   p3+=dot(p3,p3.yzx+33.33);
   return fract((p3.x+p3.y)*p3.z);
 }
 float vapor(vec2 uv){
   vec2 f=fract(uv),i=floor(uv);
   f=f*f*(3.-2.*f);
   return mix(mix(hash21(i),hash21(i+vec2(1.,0.)),f.x),
      mix(hash21(i+vec2(0.,1.)),hash21(i+1.),f.x),f.y);
 }
 float fbm(vec2 uv){
   float value=0.,amp=.53;
   for(int i=0;i<5;i++){
     value+=amp*vapor(uv);
     uv=mat2(1.74,1.16,-1.16,1.74)*uv+vec2(11.,29.);
     amp*=.49;
   }
   return value;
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
   col+=stars*vec3(1.,.91,.95)*spark*step(.975,noise)*(.89+.11*sin(clock*1.3+noise*784.))*smoothstep(.12,.32,d.y);
   col+=stars*vec3(.32,.079,.012)*exp(-abs(d.y-.045)*19.)*(.78+.22*sin(13.*d.x));
   if(d.y>0.){
      float storm=max(0.,1.-stars-dawn);
      vec2 uv=d.xz/(.105+d.y)+vec2(clock*.006,clock*.002);
      float clouds=fbm(uv*1.69);
      float veil=fbm(uv*.82+clouds*.6-vec2(clock*.002,0.));
      float shape=smoothstep(.39-.17*storm,.78-.13*storm,clouds*.66+.34*veil);
      vec3 tint=stars*mix(vec3(.25,.107,.062),vec3(.037,.044,.077),smoothstep(0.,.64,d.y));
      tint+=storm*mix(vec3(.42,.44,.6),vec3(.036,.054,.084),smoothstep(.32,.76,veil));
      tint+=dawn*mix(vec3(1.4,.83,.53),vec3(.93,1.04,1.17),smoothstep(.0,.4,d.y));
      col=mix(col,tint,shape*(.76-.35*dawn+.23*storm)*smoothstep(0.,.12,d.y));
   }
   gl_FragColor=vec4(col,1.);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
 }`,
      }),
    );
    this.sky.add(this.rain);
    this.world.add(this.sky);
  }
  applyMood(
    s: MoodState,
    reduced = false,
    speed = 0,
    time = performance.now() * 0.001,
  ) {
    sceneTime.seconds = time;
    grow(this.graphics, time, s.lamps);
    this.gl.toneMappingExposure = 1.05 * s.stars + 0.98 * s.wet + 0.92 * s.dawn;
    this.world.environmentIntensity =
      0.24 * s.stars + 0.57 * s.wet + 0.74 * s.dawn;
    this.world.environment =
      this.graphics === "Potato" ? null : (this.reflections?.apply(s) ?? null);
    this.lampPower = s.lamps;
    this.lightDirection.set(32, 52 - 22 * s.dawn, -24).normalize();
    this.cinema?.update(s, speed, time);
    this.rain.change(
      s,
      this.graphics === "High" || this.graphics === "Ultra",
      reduced,
      time,
    );
    this.rain.visible = this.graphics !== "Potato" && s.wet > 0.002;
    const u = this.sky.material.uniforms;
    u.topColor.value.copy(s.zenith);
    u.lowColor.value.copy(s.horizon);
    u.dawn.value = s.dawn;
    u.stars.value = s.stars;
    u.clock.value = reduced ? 0 : time;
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
    const high = graphics === "Ultra" || graphics === "High";
    const profile = graphicsProfile(graphics, this.mobile);
    this.budget.reset();
    this.shadowWhen = -Infinity;
    this.gl.setPixelRatio(Math.min(devicePixelRatio, profile.dpr));
    this.gl.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.detail = profile.detail;
    this.graphics = graphics;
    this.gl.shadowMap.enabled = profile.shadowSize > 0;
    const size = profile.shadowSize || 1024;
    if (this.sun.shadow.mapSize.x !== size || graphics === "Potato") {
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
      this.sun.shadow.mapSize.set(size, size);
    }
    const hdr =
      this.gl.extensions.has("EXT_color_buffer_float") ||
      this.gl.extensions.has("EXT_color_buffer_half_float");
    if (graphics !== "Potato" && hdr)
      this.reflections ??= new Reflections(this.gl);
    if (graphics !== "Potato") this.reflections?.photos(high);
    if (high && hdr) {
      if (this.cinema && this.cinema.ultra !== (graphics === "Ultra")) {
        this.cinema.dispose();
        this.cinema = undefined;
      }
      this.cinema ??= new Cinema(
        this.gl,
        this.world,
        this.camera,
        graphics === "Ultra",
      );
      this.cinema.resize(this.gl);
    } else if (this.cinema) {
      this.cinema.dispose();
      this.cinema = undefined;
    }
    if (this.probe && (!high || this.probe.ultra !== (graphics === "Ultra"))) {
      this.probe.dispose();
      this.probe = undefined;
    }
    if (high && hdr)
      this.probe ??= new BodyProbe(this.gl, graphics === "Ultra");
    if (high && hdr) {
      this.mirror ??= new WetMirror();
      this.mirror.resize(this.gl, graphics === "Ultra");
    } else if (this.mirror) {
      this.mirror.dispose();
      this.mirror = undefined;
    }
    this.pool.quality(graphics);
    this.world.traverse((o) => {
      if (o.name === "ink") o.visible = graphics !== "Potato";
    });
  }
  draw(center: T.Vector3, road?: RoadLighting, flat = false) {
    // Snap in light space so movement along either shadow axis is a full texel.
    const right = this.shadowRight
      .crossVectors(this.sun.up, this.lightDirection)
      .normalize();
    const up = this.shadowUp.crossVectors(this.lightDirection, right);
    const step = 52 / this.sun.shadow.mapSize.x;
    const target = this.sun.target.position.copy(center);
    for (const axis of [right, up]) {
      const value = center.dot(axis);
      target.addScaledVector(axis, Math.round(value / step) * step - value);
    }
    this.sun.position.copy(target).addScaledVector(this.lightDirection, 72);
    this.pool.update(center, this.camera, this.lampPower);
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
    const car = this.world.children.find((o) => o.name === "Player");
    if (car && this.probe)
      this.probe.capture(
        this.world,
        this.sky,
        car,
        this.lampPower + (this.world.environment?.id ?? 0),
      );
    car?.userData.rearView?.(this.probe?.rear);
    if (this.mirror && car && road) {
      if (this.lampPower > 0.015)
        this.mirror.draw(
          this.gl,
          this.world,
          this.camera,
          this.sky,
          road,
          center,
          car.quaternion,
          flat,
        );
      else road.reflect(null);
    }
    const sunShadow = this.gl.shadowMap;
    const reuse =
      this.mobile && (this.graphics === "Low" || this.graphics === "Medium");
    sunShadow.autoUpdate = !reuse;
    if (reuse) {
      // Reuse the depth map when the car is stationary, and cap updates
      // while driving. The periodic refresh also catches streamed trees.
      const time = performance.now(),
        elapsed = time - this.shadowWhen;
      if (
        elapsed >= 450 ||
        this.shadowAt.distanceToSquared(center) > 2.25 ||
        this.shadowAim.distanceToSquared(this.lightDirection) > 0.001 ||
        (elapsed >= 62 && this.shadowAt.distanceToSquared(center) > 0.01)
      ) {
        this.shadowAt.copy(center);
        this.shadowWhen = time;
        this.shadowAim.copy(this.lightDirection);
        sunShadow.needsUpdate = true;
      }
    }
    if (this.cinema) this.cinema.draw();
    else this.gl.render(this.world, this.camera);
  }
  dispose() {
    this.mirror?.dispose();
    this.probe?.dispose();
    this.cinema?.dispose();
    this.reflections?.dispose();
    this.rain.geometry.dispose();
    this.rain.material.dispose();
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
    o.userData.releaseLights?.();
    if (!(o instanceof T.Mesh)) return;
    if (o instanceof T.InstancedMesh) o.dispose();
    geometries.add(o.geometry);
    for (const material of Array.isArray(o.material)
      ? o.material
      : [o.material]) {
      if (materials.has(material)) continue;
      materials.add(material);
      for (const map of Object.values(material))
        if (map instanceof T.Texture && !map.userData.sharedPBR) maps.add(map);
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
