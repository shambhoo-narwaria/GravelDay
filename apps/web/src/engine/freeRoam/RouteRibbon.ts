import * as T from "three";
import type { Route } from "./Navigation";

// A single road decal. Distance along the polyline drives the chevrons and
// fade so the car never sees a second part of a long loop through a junction.
export class RouteRibbon extends T.Mesh<T.BufferGeometry, T.ShaderMaterial> {
  constructor() {
    super(
      new T.BufferGeometry(),
      new T.ShaderMaterial({
        uniforms: { progress: { value: 0 }, phase: { value: 0 } },
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        forceSinglePass: true,
        vertexShader: `
        varying vec2 road;
        void main(){
          road=uv;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
        fragmentShader: `
        varying vec2 road;
        uniform float progress;
        uniform float phase;
        void main(){
          float d=road.y-progress;
          if(d < -2. || d > 155.)discard;
          float x=abs(road.x);
          float pulse=mod(road.y+x*.95-phase,8.);
          float arrow=(1.-smoothstep(.46,.54,abs(pulse-1.)))*(1.-smoothstep(.82,.95,x));
          float stripe=1.-smoothstep(.12,.22,x);
          float fade=smoothstep(-2.,3.,d)*(1.-smoothstep(75.,155.,d));
          vec3 color=mix(vec3(.01,.78,.92),vec3(.65,1.,.96),arrow);
          gl_FragColor=vec4(color,fade*(1.-smoothstep(.87,1.,x))*max(.19+stripe*.65,arrow));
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
    if (!route) return;
    const pos: number[] = [],
      uv: number[] = [],
      index: number[] = [];
    route.points.forEach((p, i, path) => {
      const before = i ? path[i - 1].yaw : p.yaw,
        after = i === path.length - 1 ? before : p.yaw;
      const x = Math.cos(before) + Math.cos(after),
        z = Math.sin(before) + Math.sin(after);
      const scale = 1.06 / Math.max(0.7, Math.hypot(x, z));
      for (const side of [-1, 1]) {
        pos.push(p.x + side * x * scale, 0.087, p.z + side * z * scale);
        uv.push(side, p.meters);
      }
      const j = i * 2;
      if (i) index.push(j - 2, j - 1, j, j, j - 1, j + 1);
    });
    this.geometry.setAttribute(
      "position",
      new T.Float32BufferAttribute(pos, 3),
    );
    this.geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    this.geometry.setIndex(index);
  }
  update(at: number, phase: number) {
    this.material.uniforms.progress.value = at;
    this.material.uniforms.phase.value = phase;
  }
}
