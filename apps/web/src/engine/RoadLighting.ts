import * as T from "three";
import type { MoodState } from "./moodPresets";
import type { Graphics } from "./Renderer";

import {surface} from "./textures/pbrTextures";
// Project both beams directly onto the curved, banked road. No floating plane,
// additional shadow maps or shader variants when a lamp switches on.
export class RoadLighting {
  private uniforms = {
    carPose: { value: new T.Vector4() },
    headlights: { value: 0 },
    wetRoad: { value: 0 },
    coverage:{value:0},
    amber: { value: 0 },
    lapCycles: { value: 0 },
  };
  constructor(
    private road: T.MeshStandardMaterial,
    length: number,
  ) {
    this.uniforms.lapCycles.value = (12 * 32) / length;
    road.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader =
        "varying vec2 roadPosition;\n" +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nroadPosition=position.xz;",
        );
      shader.fragmentShader =
        `varying vec2 roadPosition;
        uniform vec4 carPose;
        uniform float headlights,wetRoad,amber,lapCycles,coverage;
      ` +
        shader.fragmentShader.replace("#include <roughnessmap_fragment>",`
          float roughnessFactor=roughness;
          float film=0.;
          #ifdef USE_ROUGHNESSMAP
            vec2 roadRG=texture2D(roughnessMap,vRoughnessMapUv).rg;
            film=smoothstep(1.-coverage-.04,1.-coverage+.04,roadRG.r);
            roughnessFactor=mix(roadRG.g*(1.-.22*wetRoad),.08+.10*roadRG.g,film);
            diffuseColor.rgb*=1.-.22*film;
          #endif
        `).replace(
          "#include <opaque_fragment>",
          `
        vec2 rel=roadPosition-carPose.xy;
        float forwardDist=dot(rel,vec2(carPose.z,-carPose.w));
        float lateral=dot(rel,carPose.wz);
        float width=1.1+.24*max(0.,forwardDist);
        float cone=1.-smoothstep(.1,1.,abs(abs(lateral)-.72)/width);
        cone*=smoothstep(1.8,4.,forwardDist)*(1.-smoothstep(8.,28.,forwardDist));
        float cycles=vMapUv.y*lapCycles;
        float crossRoad=mix(vMapUv.x,1.-vMapUv.x,mod(floor(cycles),2.));
        float pool=max(0.,1.-length(vec2(crossRoad*1.32,(fract(cycles)-.5)*3.1)));
        float fleck=texture2D(map,vMapUv*vec2(.95,3.2)).r;
        float reflection=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);
        outgoingLight+=vec3(.18,.23,.35)*wetRoad*reflection*(.12+.47*fleck)*film;
        outgoingLight+=vec3(.93,.41,.12)*amber*(.08*pool+wetRoad*.26*pool*fleck);
        outgoingLight+=vec3(.32,.285,.205)*headlights*cone*(.45+fleck);
        #include <opaque_fragment>
      `,
        );
    };
  }
  update(
    s: MoodState,
    pos: T.Vector3,
    yaw: number,
    beams: number,
    g: Graphics,
  ) {
    const high = g === "High";
    surface(this.road,"asphalt",g);
    this.road.color.copy(s.road).lerp(new T.Color(0xffffff),.62);
    this.uniforms.coverage.value=.34*s.stars+.51*s.wet;
    this.uniforms.carPose.value.set(pos.x, pos.z, Math.sin(yaw), Math.cos(yaw));
    this.uniforms.headlights.value = g==="Potato"?beams*.8:high?beams*.25:beams*.18;
    this.uniforms.wetRoad.value = g === "Potato" ? 0 : s.wet;
    this.uniforms.amber.value = s.lamps;
  }
}
