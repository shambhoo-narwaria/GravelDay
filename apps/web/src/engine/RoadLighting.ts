import * as T from "three";
import type {MoodState} from "./moodPresets";
import type {Graphics} from "./Renderer";

// Project both beams directly onto the curved, banked road. No floating plane,
// additional shadow maps or shader variants when a lamp switches on.
export class RoadLighting {
  private uniforms={
    carPose:{value:new T.Vector4()},
    headlights:{value:0},
    wetRoad:{value:0},
    amber:{value:0},
    lapCycles:{value:0},
  };
  constructor(private road:T.MeshStandardMaterial,length:number) {
    this.uniforms.lapCycles.value=12*32/length;
    road.onBeforeCompile=(shader)=>{
      Object.assign(shader.uniforms,this.uniforms);
      shader.vertexShader="varying vec2 roadPosition;\n"+shader.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\nroadPosition=position.xz;");
      shader.fragmentShader=`varying vec2 roadPosition;
        uniform vec4 carPose;
        uniform float headlights,wetRoad,amber,lapCycles;
      `+shader.fragmentShader.replace("#include <opaque_fragment>",`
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
        outgoingLight+=vec3(.28,.34,.46)*wetRoad*reflection*(.36+.8*fleck);
        outgoingLight+=vec3(.93,.41,.12)*amber*(.08*pool+wetRoad*.26*pool*fleck);
        outgoingLight+=vec3(.32,.285,.205)*headlights*cone*(.45+fleck);
        #include <opaque_fragment>
      `);
    };
  }
  update(s:MoodState,pos:T.Vector3,yaw:number,beams:number,g:Graphics){
    const high=g==="High";
    this.road.color.copy(s.road);
    this.road.roughness=.88-s.wet*.61;
    this.uniforms.carPose.value.set(pos.x,pos.z,Math.sin(yaw),Math.cos(yaw));
    this.uniforms.headlights.value=high?beams:0;
    this.uniforms.wetRoad.value=g==="Potato"?0:s.wet;
    this.uniforms.amber.value=high?s.lamps:0;
  }
}
