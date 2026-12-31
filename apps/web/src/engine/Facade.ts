import { sceneTime } from "./SceneTime";
import * as T from "three";
import { texture, type Graphics } from "./Renderer";
import { surface } from "./textures/pbrTextures";
import type { MoodState } from "./moodPresets";

let rooms: T.Texture | undefined;
function roomSheet() {
  return (rooms ??= texture(1024, 512, (c) => {
    for (let i = 0; i < 8; i++) {
      c.save();
      c.translate(256 * (i % 4), 256 * Math.floor(i / 4));
      const shade = c.createLinearGradient(0, 0, 0, 256);
      shade.addColorStop(0, "#fff6d8");
      shade.addColorStop(0.62, i % 2 ? "#b5b3b4" : "#c8b7a8");
      shade.addColorStop(1, "#605c61");
      c.fillStyle = shade;
      c.fillRect(0, 0, 256, 256);
      c.fillStyle = "#fffef1";
      c.fillRect(81, 13, 96, 13);
      c.fillStyle = "#777071";
      c.fillRect(0, 210, 256, 46);
      c.fillStyle = "#574d49";
      c.fillRect(103, 67, 71, 54);
      c.fillRect(28, 167, 184, 13);
      c.fillRect(37, 178, 10, 41);
      c.fillRect(189, 178, 10, 41);
      c.fillStyle = i % 3 ? "#bc9e89" : "#b4cddd";
      c.fillRect(109, 72, 59, 42);
      c.fillStyle = "#353239";
      if (i % 2) {
        c.fillRect(52, 131, 57, 31);
        c.fillRect(76, 161, 8, 11);
      } else {
        c.fillRect(120, 154, 94, 54);
        c.fillRect(143, 133, 74, 44);
      }
      c.fillRect(13, 153, 28, 42);
      for (let j = 0; j < 6; j++) {
        c.beginPath();
        c.ellipse(
          29 + j * 2,
          135 + j * 3,
          7,
          31,
          (j - 3) * 0.5,
          0,
          Math.PI * 2,
        );
        c.fill();
      }
      if (i >= 4) {
        c.fillStyle = "#79737f66";
        for (let k = 0; k < 10; k++) c.fillRect(0, k * 9, 256, 4);
      }
      c.restore();
    }
  }));
}

export class Facade {
  readonly material = new T.MeshStandardMaterial({
    emissive: 0xfff2de,
    side: T.DoubleSide,
    roughness: 0.94,
    envMapIntensity: 0.64,
  });
  private uniforms = {
    roomAtlas: { value: roomSheet() },
    intensity: { value: 0.55 },
    roomTime: { value: 0 },
  };
  constructor(vertexColors = false) {
    const m = this.material;
    m.vertexColors = vertexColors;
    m.customProgramCacheKey = () => (m.userData.interior ? "rooms" : "windows");
    m.onBeforeCompile = (shader) => {
      if (!m.userData.interior) return;
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader =
        "varying vec3 wall;\n" +
        shader.vertexShader.replace(
          "#include <project_vertex>",
          `
        #include <project_vertex>
        vec4 localWall=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          localWall=instanceMatrix*localWall;
        #endif
        wall=(modelMatrix*localWall).xyz;
      `,
        );
      shader.fragmentShader =
        "varying vec3 wall;uniform sampler2D roomAtlas; uniform float intensity,roomTime;\n" +
        shader.fragmentShader.replace(
          "#include <emissivemap_fragment>",
          `
        // Derive the tangent basis directly from the world-space facade.
        vec3 face=normalize(inverseTransformDirection(nonPerturbedNormal,viewMatrix));
        vec3 tangent=normalize(cross(vec3(.0001,1.,0.),face));
        vec3 bitangent=normalize(cross(face,tangent));
        vec3 viewRay=normalize(wall-cameraPosition);
        vec2 grid=vMapUv*8.;
        vec2 cell=fract(grid);
        vec2 pane=vec2((cell.x-.126)/.748,(cell.y-.156)/.684);
        float roomSeed=fract(sin(dot(floor(grid),vec2(12.756,25.114))+floor(dot(wall,face)*.62))*4375.89);
        float mask=1.-smoothstep(.28,.59,texture2D(roughnessMap,vRoughnessMapUv).g);
        vec3 ray=vec3(dot(viewRay,tangent),dot(viewRay,bitangent),-max(.01,abs(dot(viewRay,face))));
        ray.z*=1.24+roomSeed;
        vec3 orig=vec3(pane,0.);
        vec3 hit=(step(vec3(0.),ray)-vec3(0.,0.,1.)-orig)/(ray+vec3(.00001));
        float distanceIn=max(0.,min(hit.x,min(hit.y,hit.z)));
        vec3 point=orig+distanceIn*ray;
        vec2 insideUV=clamp(point.xy,.01,.99);
        if(hit.x==distanceIn)insideUV.x=.5+(.5+point.z)*sign(ray.x);
        if(hit.y==distanceIn)insideUV.y=.5+(.5+point.z)*sign(ray.y);
        float index=floor(fract(roomSeed*17.73)*8.);
        vec2 tile=vec2(mod(index,4.),floor(index/4.));
        vec3 room=texture2D(roomAtlas,(tile+clamp(insideUV,.015,.985))/vec2(4.,2.)).rgb;
        vec3 temp=mix(vec3(1.,.46,.18),vec3(1.,.82,.59),fract(roomSeed*31.));
        if(index==2.)temp=vec3(.53,.74,1.)*(.95+.05*sin(roomTime*2.+roomSeed*13.));
        float occupied=1.-smoothstep(intensity-.022,intensity+.022,roomSeed);
        float fresnel=pow(max(0.,1.-abs(dot(viewRay,face))),5.);
        totalEmissiveRadiance*=mask*room*temp*(.024+occupied*1.43)*(1.-.87*fresnel);
      `,
        );
    };
  }
  quality(g: Graphics) {
    const high = g === "Ultra" || g === "High";
    this.material.userData.interior = high;
    surface(this.material, "facade", g);
  }
  apply(s: MoodState, time = sceneTime.seconds) {
    this.material.emissiveIntensity = 0.085 + 0.85 * s.glass;
    this.uniforms.intensity.value =
      0.55 * s.stars + 0.45 * s.wet + 0.05 * s.dawn;
    this.uniforms.roomTime.value = time;
  }
}
