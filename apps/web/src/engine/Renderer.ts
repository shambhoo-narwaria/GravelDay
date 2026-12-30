import * as T from "three";
export const palettes = [
  [
    "#63558b",
    "#ffce86",
    "#cb6b3e",
    "#ce7646",
    "#a2422b",
    "#aa493a",
    "#817345",
    "#e49148",
  ],
  [
    "#347fd1",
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
    "#915b47",
    "#cb8942",
    "#78554b",
    "#8d5f6a",
    "#c6461c",
    "#ffac27",
  ],
  [
    "#524691",
    "#ffb692",
    "#b49a9a",
    "#a6a7cf",
    "#57547d",
    "#665693",
    "#25294e",
    "#c0c9f4",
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
  sky: T.Mesh;
  detail = 1;
  constructor(
    canvas: HTMLCanvasElement,
    public biome: number,
  ) {
    const gl = (this.gl = new T.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    }));
    gl.shadowMap.type = T.PCFSoftShadowMap;
    const [top, low] = palettes[biome];
    this.world.fog = new T.FogExp2(low, 0.003);
    this.world.add(
      new T.HemisphereLight(0xfff8ff, 0xb3a0c4, 1.8),
      this.sun,
      this.sun.target,
    );
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    Object.assign(this.sun.shadow.camera, {
      left: -23,
      right: 23,
      top: 23,
      bottom: -23,
      near: 1,
      far: 130,
    });
    this.sun.shadow.normalBias = 0.035;
    this.sun.shadow.bias = -0.0003;
    this.sky = new T.Mesh(
      new T.SphereGeometry(1350, 40, 24),
      new T.ShaderMaterial({
        side: T.BackSide,
        depthWrite: false,
        uniforms: {
          topColor: { value: new T.Color(top) },
          lowColor: { value: new T.Color(low) },
          sunDir: { value: new T.Vector3(0.48, 0.23, -1).normalize() },
        },
        vertexShader:
          "varying vec3 v; void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
        fragmentShader: `varying vec3 v;uniform vec3 topColor,lowColor,sunDir;
 void main(){vec3 d=normalize(v);float t=smoothstep(.04,.67,d.y);
 vec3 col=mix(lowColor,topColor,t);
 float a=distance(d,sunDir);col+=vec3(1.,.5,.15)*(.29*exp(-a*6.)+1.-smoothstep(.084,.087,a));
 gl_FragColor=vec4(col,1.);
 #include <colorspace_fragment>
 }`,
      }),
    );
    this.world.add(this.sky);
  }
  resize(graphics: Graphics) {
    const el = this.gl.domElement,
      w = el.clientWidth,
      h = el.clientHeight;
    this.gl.setPixelRatio(
      graphics === "Potato"
        ? 0.7
        : Math.min(devicePixelRatio, graphics === "Low" ? 1 : 1.65),
    );
    this.gl.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.detail = graphics === "High" ? 1 : graphics === "Low" ? 0.8 : 0.52;
    this.gl.shadowMap.enabled = graphics === "High";
    this.world.traverse((o) => {
      if (o.name === "ink") o.visible = graphics !== "Potato";
    });
  }
  draw(center: T.Vector3) {
    this.sun.position.copy(center).add(new T.Vector3(32, 52, -24));
    this.sun.target.position.copy(center);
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
    this.gl.render(this.world, this.camera);
  }
  dispose() {
    dispose(this.world);
    this.sun.shadow.dispose();
    this.gl.dispose();
  }
}
export function dispose(group: T.Object3D) {
  group.traverse((o) => {
    if (o instanceof T.Mesh) {
      if (o instanceof T.InstancedMesh) o.dispose();
      o.geometry.dispose();
      for (const m of (Array.isArray(o.material)
        ? o.material
        : [o.material]) as T.MeshBasicMaterial[]) {
        m.map?.dispose();
        m.dispose();
      }
    }
  });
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
