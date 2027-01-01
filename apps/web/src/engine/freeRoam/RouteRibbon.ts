import * as T from "three";
import { segmentAt, type Route } from "./Navigation";

// Use metres from the original route for progress, even where a rounded
// corner takes a shorter path. Turn prompts and arrival use those same metres.
export function guidePoints({ points }: Route) {
  const smooth: { y?: number; x: number; z: number; meters: number }[] = [];
  for (const [i, p] of points.entries()) {
    const a = points[i - 1],
      b = points[i + 1];
    if (!a || !b) {
      smooth.push(p);
      continue;
    }
    const before = p.meters - a.meters,
      after = b.meters - p.meters;
    const bend = Math.cos(p.yaw - a.yaw);
    const trim = Math.min(
      bend < -0.45 ? 1.45 : 3.6,
      before * 0.35,
      after * 0.35,
    );
    if (trim < 0.3 || bend > 0.97) {
      smooth.push(p);
      continue;
    }
    for (let j = 0; j <= 6; j++) {
      const t = j / 6,
        u = ((1 - t) ** 2 * trim) / before,
        v = (t * t * trim) / after;
      smooth.push({
        y: (p.y ?? 0) * (1 - u - v) + (a.y ?? 0) * u + (b.y ?? 0) * v,
        x: p.x + u * (a.x - p.x) + v * (b.x - p.x),
        z: p.z + u * (a.z - p.z) + v * (b.z - p.z),
        meters: p.meters + trim * (2 * t - 1),
      });
    }
  }
  return smooth;
}

export class RouteRibbon extends T.Mesh<T.BufferGeometry, T.ShaderMaterial> {
  private path: ReturnType<typeof guidePoints> = [];
  constructor() {
    super(
      new T.BufferGeometry(),
      new T.ShaderMaterial({
        uniforms: {
          progress: { value: 0 },
          phase: { value: 0 },
          ahead: { value: 360 },
          end: { value: 0 },
        },
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        forceSinglePass: true,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
        vertexShader: `
 varying vec2 road;
 void main(){
 road=uv;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
 }`,
        fragmentShader: `
 varying vec2 road;
 uniform float progress,phase,ahead,end;
 void main(){
 float d=road.y-progress;
 float x=abs(road.x);
 float aa=clamp(fwidth(x),.012,.25);
 float footprint=fwidth(road.y);
 if(d < -3. || d > ahead)discard;
 float fade=smoothstep(-3.,2.,d)*(1.-smoothstep(.68*ahead,ahead,d));
 // Fade repeated detail before it aliases. The centre line stays readable at distance.
 float cycle=abs(mod(road.y + x*1.07-phase+6.,12.)-6.);
 float arrows=(1.-smoothstep(.32,.47+min(footprint,.8),cycle))*
 (1.-smoothstep(.69,.79,x))*(1.-smoothstep(.55,3.5,footprint));
 float rail=1.-smoothstep(.045,.058+aa,abs(x-.81));
 float core=1.-smoothstep(.085,.13+aa,x);
 float finish=(1.-smoothstep(.1,.25,abs(mod(end-road.y,.95)-.475)))*(1.-smoothstep(2.2,3.,end-road.y));
 vec3 tint=mix(vec3(.004,.275,.73),vec3(.0,.81,.64),smoothstep(0.,.85,x));
 tint=mix(tint,vec3(.12,1.,.88),max(rail,core*.78));
 tint=mix(tint,vec3(.80,1.,.98),arrows);
 tint=mix(tint,vec3(1.,.63,.08),finish);
 float opacity=max(max(.34+.5*rail,.81*core),max(arrows,finish));
 gl_FragColor=vec4(tint,fade*opacity*(1.-smoothstep(.92-aa,1.,x)));
 #include <colorspace_fragment>
 }`,
      }),
    );
    this.visible = false;
    this.renderOrder = 1;
  }
  setRoute(route?: Route) {
    this.visible = !!route;
    this.geometry.dispose();
    this.geometry = new T.BufferGeometry();
    this.path = route ? guidePoints(route) : [];
    if (!route) return;
    this.material.uniforms.end.value = route.length;
    const pos: number[] = [],
      uv: number[] = [],
      index: number[] = [];
    const path = this.path;
    for (const [i, p] of path.entries()) {
      const a = path[i - 1] ?? p,
        b = path[i + 1] ?? p;
      const yaw = Math.atan2(b.x - a.x, a.z - b.z);
      const x = Math.cos(yaw) * 1.03,
        z = Math.sin(yaw) * 1.03;
      for (const side of [-1, 1]) {
        pos.push(p.x + side * x, (p.y ?? 0) + 0.1, p.z + side * z);
        uv.push(side, p.meters);
      }
      const j = i * 2;
      if (i) index.push(j - 2, j - 1, j, j, j - 1, j + 1);
    }
    this.geometry.setAttribute(
      "position",
      new T.Float32BufferAttribute(pos, 3),
    );
    this.geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    this.geometry.setIndex(index);
  }
  update(at: number, phase: number, speed = 0) {
    this.material.uniforms.progress.value = at;
    this.material.uniforms.phase.value = phase % 12;
    this.material.uniforms.ahead.value =
      360 + Math.min(120, Math.abs(speed) * 3);
    // Keep both boundary triangles for the shader's exact per-pixel fade.
    const first = segmentAt(this.path, at - 3) - 1;
    const last = Math.min(
      this.path.length - 1,
      segmentAt(this.path, at + this.material.uniforms.ahead.value),
    );
    this.geometry.setDrawRange(first * 6, Math.max(0, last - first) * 6);
  }
}
