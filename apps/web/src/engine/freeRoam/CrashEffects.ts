import * as T from "three";
import { feel, type Strike } from "./TrafficDynamics";
import { graphicsProfile, type Graphics } from "../Renderer";

// The same shader runs on individual hero materials and batched traffic.
// Local panel deformation leaves shared geometry and collision bounds intact.
export function damageMaterial(
  mat: T.Material,
  hero?: { hit: T.Vector4; inverse: T.Matrix4 },
) {
  const previous = mat.onBeforeCompile;
  const cache = mat.customProgramCacheKey;
  const key = mat.customProgramCacheKey();
  mat.customProgramCacheKey = () =>
    key + (hero ? "-hero-crush" : "-fleet-crush");
  mat.onBeforeCompile = function (shader, renderer) {
    previous.call(this, shader, renderer);
    if (hero) {
      shader.uniforms.gdHit = { value: hero.hit };
      shader.uniforms.gdInv = { value: hero.inverse };
    }
    const vars = "varying vec3 gdPanel; varying vec4 gdImpact;\n";
    shader.vertexShader =
      vars +
      (hero
        ? "uniform mat4 gdInv; uniform vec4 gdHit;\n"
        : "attribute vec4 gdHit;\n") +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
      #include <begin_vertex>
      gdImpact=gdHit;
      ${hero ? "mat4 gdLocal=gdInv*modelMatrix; gdPanel=(gdLocal*vec4(position,1.)).xyz;" : "gdPanel=position;"}
      if(gdHit.z>0.){
        vec3 delta=gdPanel-vec3(gdHit.x,0.63,gdHit.y);
        float dent=1.-smoothstep(.15,1.18,length(delta));
        vec3 push=vec3(-gdHit.x,0.,-gdHit.y)/max(.3,length(gdHit.xy));
        push.y=.18*sin(delta.x*12.+delta.z*8.);
        push*=dent*gdHit.z*.36*smoothstep(.14,.38,gdPanel.y);
        ${hero ? "mat3 space=mat3(gdLocal); transformed+=vec3(dot(space[0],push),dot(space[1],push),dot(space[2],push))/max(vec3(.00000001),vec3(dot(space[0],space[0]),dot(space[1],space[1]),dot(space[2],space[2])));" : "transformed+=push;"}
      }`,
      );
    const glass = hero
      ? (mat as T.MeshStandardMaterial).transparent
        ? "true"
        : "false"
      : "(gdImpact.w>0. && gdPanel.y>gdImpact.w-.34 && gdPanel.y<gdImpact.w+.34 && diffuseColor.b>diffuseColor.r*1.25)";
    shader.fragmentShader =
      vars +
      shader.fragmentShader.replace(
        "#include <color_fragment>",
        `
      #include <color_fragment>
      if(gdImpact.z>.01){
        vec2 d=gdPanel.xz-gdImpact.xy;
        float f=length(vec3(d,gdPanel.y-.64));
        float scar=(1.-smoothstep(.08,.85,f))*gdImpact.z;
        float gouge=sin(gdPanel.y*161.+d.x*17.+d.y*21.);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.04)+vec3(.29)*smoothstep(.81,1.,gouge),scar);
        if(${glass} && gdImpact.z>${feel.glass}){
          vec2 p=vec2(abs(gdImpact.y)>abs(gdImpact.x)?d.x:d.y,gdPanel.y-gdImpact.w);
          p.x+=clamp(gdImpact.y,-1.,1.)*.17;
          float r=length(p);
          float ang=atan(p.y,p.x+.0001);
          float ray=abs(sin(ang*6.+.23*sin(32.*r)+sin(3.*ang)));
          float ring=abs(sin(32.*r+sin(5.*ang)+.27*sin(12.*ang)));
          float cracks=(1.-smoothstep(.02,.13,min(ray,ring+.055)))*(1.-smoothstep(.08,.56,r));
          cracks*=1.-smoothstep(1.15,2.5,length(d));
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.8,.92,1.),cracks);
          diffuseColor.a=max(diffuseColor.a,cracks);
        }
      }`,
      );
  };
  mat.needsUpdate = true;
  return () => {
    mat.onBeforeCompile = previous;
    mat.customProgramCacheKey = cache;
    mat.needsUpdate = true;
  };
}

export class CrashEffects {
  private hero = { hit: new T.Vector4(), inverse: new T.Matrix4() };
  private hooks = new Map<T.Material, () => void>();
  private mesh: T.InstancedMesh;
  private obj = new T.Object3D();
  private color = new T.Color();
  private cursor = 0;
  private hasAlive = false;
  private parts;
  constructor(
    root: T.Group,
    private mobile: boolean,
  ) {
    const n = mobile ? feel.sparksMobile : feel.sparksDesktop;
    this.parts = Array.from({ length: n }, () => ({
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      floor: 0,
      vy: 0,
      vz: 0,
      life: 0,
      glass: false,
    }));
    this.mesh = new T.InstancedMesh(
      new T.BoxGeometry(),
      new T.MeshBasicMaterial({ toneMapped: false }),
      n,
    );
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    root.add(this.mesh);
  }
  reset() {
    this.hero.hit.setScalar(0);
    this.mesh.count = 0;
    this.mesh.visible = false;
    this.hasAlive = false;
    for (const p of this.parts) p.life = 0;
  }
  dispose() {
    for (const restore of this.hooks.values()) restore();
    this.hooks.clear();
  }
  strike(
    s: Strike,
    car: { x: number; z: number; y?: number; yaw: number },
    reduced: boolean,
    graphics: Graphics = this.mobile ? "Low" : "High",
  ) {
    const sin = Math.sin(car.yaw),
      cos = Math.cos(car.yaw),
      dx = s.x - car.x,
      dz = s.z - car.z;
    const hit = this.hero.hit;
    if (s.power > 0.045 && s.power >= hit.z * 0.8)
      hit.set(
        dx * cos + dz * sin,
        dz * cos - dx * sin,
        Math.min(1, s.power + hit.z * 0.23),
        1.04,
      );
    if (reduced) return;
    const budget = Math.min(
      this.parts.length,
      graphicsProfile(graphics, this.mobile).sparkMax,
    );
    if (budget <= 0) return;
    const count = Math.min(
      budget,
      Math.round(4 + s.power * 32 + s.slide * 0.34),
    );
    for (let j = 0; j < count; j++) {
      const p = this.parts[this.cursor++ % budget];
      p.glass = s.power > feel.glass && j % 3 === 0;
      p.x = s.x;
      p.z = s.z;
      p.floor = (car.y ?? 0) + 0.04;
      p.y = p.floor + (p.glass ? 1.08 : 0.38);
      const v = 2 + (j % 6) * (1 + s.power);
      p.vx = s.nx * 2 + Math.sin(j * 2.4) * v;
      p.vz = s.nz * 2 + Math.cos(j * 2.4) * v;
      p.vy = 1 + (j % 7) * 0.73;
      p.life = 0.21 + (j % 9) * 0.038;
    }
    this.hasAlive = true;
    this.mesh.visible = true;
  }
  draw(root: T.Group, dt: number) {
    const reflect = root.userData.reflect as Set<T.Material> | undefined;
    if (reflect)
      for (const material of reflect)
        if (!this.hooks.has(material))
          this.hooks.set(material, damageMaterial(material, this.hero));
    if (this.hero.hit.z > 0.001) {
      root.updateWorldMatrix(true, false);
      this.hero.inverse.copy(root.matrixWorld).invert();
    }
    if (!this.hasAlive) return;
    const mesh = this.mesh,
      o = this.obj;
    mesh.count = 0;
    for (const p of this.parts) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vy -= 18 * dt;
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.y += p.vy * dt;
      if (p.y < p.floor) {
        p.y = p.floor;
        p.vy = Math.abs(p.vy) * 0.28;
      }
      o.position.set(p.x, p.y, p.z);
      o.rotation.set(
        p.glass ? p.life * 24 : -Math.atan2(p.vy, Math.hypot(p.vx, p.vz)),
        Math.atan2(p.vx, p.vz),
        p.life * 19,
        "YXZ",
      );
      const size = Math.min(1, Math.max(0, p.life * 8));
      o.scale
        .set(p.glass ? 0.073 : 0.022, 0.016, p.glass ? 0.09 : 0.19)
        .multiplyScalar(size);
      o.updateMatrix();
      mesh.setColorAt(
        mesh.count,
        this.color.setHex(
          p.glass ? 0xb5edff : p.life > 0.24 ? 0xfff6b4 : 0xff8a22,
        ),
      );
      mesh.setMatrixAt(mesh.count++, o.matrix);
    }
    if (mesh.count) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
    } else {
      this.hasAlive = false;
      mesh.visible = false;
    }
  }
}
