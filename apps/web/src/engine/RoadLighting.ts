import { sceneTime } from "./SceneTime";
import * as T from "three";
import type { MoodState } from "./moodPresets";
import type { Graphics } from "./Renderer";

import { surface } from "./textures/pbrTextures";
// Project both beams directly onto the curved, banked road. No floating plane,
// additional shadow maps or shader variants when a lamp switches on.
export class RoadLighting {
  private uniforms = {
    wetMirror: { value: null as T.Texture | null },
    mirrorOn: { value: 0 },
    phase: { value: 0 },
    mirrorView: { value: new T.Matrix4() },
    carPose: { value: new T.Vector4() },
    headlights: { value: 0 },
    wetRoad: { value: 0 },
    coverage: { value: 0 },
    amber: { value: 0 },
    lapCycles: { value: 0 },
  };
  constructor(
    private road: T.MeshStandardMaterial,
    length: number,
  ) {
    this.road.userData.asphalt = true;
    this.uniforms.lapCycles.value = (12 * 32) / length;
    road.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader =
        "varying vec2 roadPosition; varying vec2 paintUV; varying vec4 mirrorCoord; uniform mat4 mirrorView;\n" +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\npaintUV=uv; roadPosition=position.xz;mirrorCoord=mirrorView*vec4(position,1.);",
        );
      shader.fragmentShader =
        `varying vec2 roadPosition; varying vec2 paintUV;
        varying vec4 mirrorCoord;
        uniform float mirrorOn,phase;
        uniform sampler2D wetMirror;
        uniform vec4 carPose;
        uniform float headlights,wetRoad,amber,lapCycles,coverage;
      ` +
        shader.fragmentShader
          .replace(
            "#include <roughnessmap_fragment>",
            `
          float roughnessFactor=roughness;
          float film=0.;
          #ifdef USE_ROUGHNESSMAP
            vec2 uvA=roadPosition*.048;
            vec2 uvB=mat2(.61,.79,-.79,.61)*roadPosition*.015+vec2(.25,.17);
            vec2 rg=texture2D(roughnessMap,vRoughnessMapUv).rg;
            float mask=texture2D(roughnessMap,uvA).r*.71+texture2D(roughnessMap,uvB).r*.29;
            float kerb=abs(fract(vMapUv.x*2.)-.5);
            film=smoothstep(1.-coverage-.061,1.-coverage+.061,mask+smoothstep(.4,.49,kerb)*.044);
            roughnessFactor=mix(clamp(rg.g,.78,.92),.055+.10*rg.g,film);
            float tarSample=texture2D(map,uvB).r;
            diffuseColor.rgb*=clamp(.77+tarSample*1.22,.76,1.08)*(1.-film*.28);
          #endif
        `,
          )
          .replace(
            "#include <opaque_fragment>",
            `
        #ifdef USE_ROUGHNESSMAP
        if(mirrorOn>.5 && film>.01 && mirrorCoord.w>0.){
          vec2 p=roadPosition*1.3;
          vec2 cell=floor(p);
          float seed=fract(sin(dot(cell,vec2(127.1,311.7)))*43758.5453);
          vec2 offset=fract(p)-.5;
          float t=fract(phase*1.58+seed);
          float radius=length(offset);
          float wave=sin((radius-.43*t)*95.)*exp(-abs(radius-.43*t)*38.)*(1.-t)*wetRoad;
          vec2 coord=.5+.5*mirrorCoord.xy/mirrorCoord.w;
          coord+=(texture2D(normalMap,vNormalMapUv).xy-.5)*.038+offset*wave*.035;
          vec2 border=smoothstep(vec2(0.),vec2(.065),coord)*smoothstep(vec2(0.),vec2(.065),1.-coord);
          vec3 mirrored=texture2D(wetMirror,coord).rgb;
          vec2 blur=vec2(.0025,.004)*(1.-.8*wetRoad);
          mirrored=mirrored*.58+.21*(texture2D(wetMirror,coord+blur).rgb+texture2D(wetMirror,coord-blur).rgb);
          float grazing=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),5.);
          outgoingLight=mix(outgoingLight,mirrored*(.57+.34*wetRoad),film*border.x*border.y*(.46+.49*grazing));
        }
        #endif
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
        // Raw ribbon coordinates stay continuous around banked curves and
        // are independent of the repeat scale of the asphalt textures.
        float u=fract(paintUV.x*2.);
        float edgeDist=min(u,1.-u);
        float aa=max(.001,fwidth(u)*.68);
        float edgePaint=1.-smoothstep(.004,.009+aa,abs(edgeDist-.044));
        float dash=1.-smoothstep(.004,.008+aa,abs(u-.5));
        float pulse=abs(fract(paintUV.y*1.5)-.5);
        float pattern=1.-smoothstep(.176,.195+fwidth(paintUV.y),pulse);
        float wear=.62+.33*smoothstep(.12,.68,fleck);
        float viewFade=1.-smoothstep(.012,.065,aa);
        float wheelPath=abs(abs(u-.5)-.24);
        outgoingLight*=1.-.095*(1.-smoothstep(.016,.091,wheelPath))*viewFade;
        vec3 stripe=mix(vec3(.78,.68,.44),vec3(.87,.89,.84),dash);
        float paint=max(edgePaint,dash*pattern)*viewFade*wear;
        outgoingLight=mix(outgoingLight,stripe*(.26+.45*headlights*cone)+outgoingLight*.52,paint);
        #include <opaque_fragment>
      `,
          );
    };
  }
  reflect(map: T.Texture | null, matrix?: T.Matrix4) {
    this.uniforms.wetMirror.value = map;
    this.uniforms.mirrorOn.value = map ? 1 : 0;
    if (matrix) this.uniforms.mirrorView.value.copy(matrix);
  }
  update(
    s: MoodState,
    pos: T.Vector3,
    yaw: number,
    beams: number,
    g: Graphics,
  ) {
    const high = g === "High" || g === "Ultra";
    this.uniforms.phase.value = sceneTime.seconds;
    surface(this.road, "asphalt", g);
    this.road.color.copy(s.road).multiplyScalar(0.59);
    this.uniforms.coverage.value =
      0.375 * s.stars + 0.514 * s.wet + 0.21 * s.dawn;
    this.uniforms.carPose.value.set(pos.x, pos.z, Math.sin(yaw), Math.cos(yaw));
    this.uniforms.headlights.value =
      g === "Potato" ? beams * 0.8 : high ? beams * 0.25 : beams * 0.18;
    this.uniforms.wetRoad.value = g === "Potato" ? 0 : s.wet;
    this.uniforms.amber.value = s.lamps;
  }
}
