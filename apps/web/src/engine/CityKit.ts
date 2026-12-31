import { Facade } from "./Facade";
import { crownGeometry, crownMaterial } from "./Foliage";
import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { random } from "@gravelday/shared";
import { texture, type Graphics } from "./Renderer";
import { nightlife, type districts } from "./nightlifeCatalog";
import type { Pose } from "./roadside";
import type { MoodState } from "./moodPresets";

export const gold = 0xffb23e,
  ivory = 0xfff1d1,
  steel = 0x33374b,
  stone = 0xceae88,
  dark = 0x191932;
const micro = [
  "LIVE MUSIC",
  "ROOFTOP",
  "OPEN LATE",
  "CAFE",
  "FRIDAY NIGHT",
  "ZERO TRAFFIC",
  "FILTER KAAPI",
  "DARSHINI",
  "NAMMA METRO",
  "BUS STOP",
  "WELCOME",
  "BENGALURU",
];
type DistrictLabel = (typeof districts)[number];
function signAtlas(district?: DistrictLabel) {
  const draw = (c: CanvasRenderingContext2D) => {
    c.fillStyle = "#122a35";
    c.fillRect(0, 0, 2048, 1536);
    const labels = [
      ...nightlife,
      [
        district?.[0].toUpperCase() ?? "BENGALURU",
        "Karnataka",
        district?.[1] ?? "ಬೆಂಗಳೂರು",
        gold,
      ] as const,
    ];
    labels.forEach(([name, subtitle, kn, accent], i) => {
      c.save();
      c.translate((i % 4) * 512, Math.floor(i / 4) * 192);
      const color = "#" + accent.toString(16).padStart(6, "0");
      c.fillStyle = "#00504c";
      c.fillRect(5, 5, 502, 182);
      c.strokeStyle = "#fffeed";
      c.lineWidth = 4;
      c.strokeRect(10, 10, 492, 172);
      c.fillStyle = "#0c1a2a";
      c.fillRect(12, 131, 488, 49);
      c.fillStyle = color;
      c.fillRect(12, 131, 12, 49);
      c.fillStyle = "#ffcf43";
      c.fillRect(23, 22, 68, 43);
      c.font = "900 33px Arial";
      c.textAlign = "center";
      c.fillStyle = "#161422";
      c.fillText(i === 16 ? "KA" : String(i + 1).padStart(2, "0"), 57, 55);
      c.fillStyle = "#fffde8";
      c.font = '600 32px "Noto Sans Kannada", sans-serif';
      c.fillText(kn, 277, 56, 342);
      c.font = "900 50px Arial";
      c.fillText(name, 256, 116, 461);
      c.font = "bold 33px Arial";
      c.fillText(subtitle, 248, 167, 380);
      c.font = "bold 45px Arial";
      c.fillText(i % 2 === 0 ? "↖" : "↗", 462, 168);
      c.restore();
    });
    micro.forEach((text, i) => {
      const n = i + 17;
      c.save();
      c.translate((n % 4) * 512, Math.floor(n / 4) * 192);
      c.fillStyle = "#140f2e";
      c.fillRect(0, 0, 512, 192);
      c.strokeStyle = c.fillStyle = ["#ff68a8", "#ffca47", "#7bfff0"][i % 3];
      c.lineWidth = 9;
      c.strokeRect(14, 15, 484, 162);
      c.font = "italic 900 89px Arial";
      c.shadowBlur = 16;
      c.shadowColor = c.fillStyle;
      c.textAlign = "center";
      c.fillText(text, 256, 129, 436);
      c.restore();
    });
  };
  const atlas = texture(2048, 1536, draw);
  let live = true;
  atlas.addEventListener("dispose", () => {
    live = false;
  });
  // Redraw the atlas once if the bundled Kannada subset is still loading.
  if (
    document.fonts &&
    !document.fonts.check('600 32px "Noto Sans Kannada"', "ಕನ್ನಡ")
  )
    void document.fonts
      .load('600 32px "Noto Sans Kannada"', "ಕನ್ನಡ")
      .then(() => {
        if (!live) return;
        draw(atlas.image.getContext("2d")!);
        atlas.needsUpdate = true;
      })
      .catch(() => {});
  return atlas;
}

function windows() {
  const r = random(571);
  return texture(256, 256, (c) => {
    c.fillStyle = "#090f24";
    c.fillRect(0, 0, 256, 256);
    const colors = ["#ffc26b", "#82cdff", "#ffe1a6", "#d9fcff"];
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 8; x++) {
        c.fillStyle = r() < 0.54 ? colors[Math.floor(r() * 4)] : "#18243f";
        c.fillRect(x * 32 + 3, y * 32 + 4, 26, 23);
        c.fillStyle = "#090b2744";
        c.fillRect(x * 32 + 16, y * 32 + 4, 2, 23);
      }
  });
}
type Shape =
  | "block"
  | "round"
  | "dome"
  | "leaf"
  | "glass"
  | "neon"
  | "lamp"
  | "aura"
  | "skyline"
  | "water";
type Tier = "signs" | "street" | "detail";
type Instance = { matrix: T.Matrix4; color: number };
const cube = () => new T.BoxGeometry();
const geometry: Record<Shape, () => T.BufferGeometry> = {
  block: cube,
  glass: cube,
  neon: cube,
  lamp: cube,
  skyline: cube,
  water: cube,
  round: () => new T.CylinderGeometry(0.5, 0.5, 1, 12),
  dome: () => new T.SphereGeometry(0.5, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2),
  leaf: () => crownGeometry(),
  aura: () => new T.PlaneGeometry(),
};

export class CityKit {
  readonly root = new T.Group();
  readonly tiers = {
    signs: new T.Group(),
    street: new T.Group(),
    detail: new T.Group(),
  };
  tier: Tier = "street";
  private groups = new Map<Tier, Map<Shape, Instance[]>>();
  private boards = new Map<Tier, T.BufferGeometry[]>();
  private local = new T.Matrix4();
  private obj = new T.Object3D();
  private paint = new T.MeshLambertMaterial({ flatShading: true });
  private walls = new Facade();
  private glass = this.walls.material;
  private neon = new T.MeshBasicMaterial();
  private lamp = new T.MeshBasicMaterial();
  private skyline = new T.MeshBasicMaterial({
    fog: false,
    map: windows(),
  });
  private skylineLights = { value: 0 };
  private ads = 0;
  private water = new T.MeshStandardMaterial({
    color: 0x287984,
    roughness: 0.14,
    metalness: 0.38,
    emissive: 0x103f56,
  });
  private signs?: T.MeshBasicMaterial;
  private aura = new T.MeshBasicMaterial({
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    map: texture(64, 64, (c) => {
      const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, "#fff");
      g.addColorStop(0.17, "#ffffff75");
      g.addColorStop(0.48, "#ffffff22");
      g.addColorStop(1, "#ffffff00");
      c.fillStyle = g;
      c.fillRect(0, 0, 64, 64);
    }),
  });
  constructor(
    world: T.Object3D,
    district?: DistrictLabel,
    private hero = false,
  ) {
    this.root.name = "Bengaluru";
    this.skyline.onBeforeCompile = (shader) => {
      shader.uniforms.cityGlow = this.skylineLights;
      shader.fragmentShader =
        "uniform float cityGlow;\n" +
        shader.fragmentShader.replace(
          "#include <map_fragment>",
          "vec3 windows=texture2D(map,fract(vMapUv*vec2(2.,5.))).rgb;\n" +
            "diffuseColor.rgb+=cityGlow*windows*windows*0.15;",
        );
    };
    if (!hero)
      this.signs = new T.MeshBasicMaterial({ map: signAtlas(district) });
    world.add(this.root);
    for (const [name, group] of Object.entries(this.tiers)) {
      group.name = name;
      this.root.add(group);
    }
  }
  at(p: Pose, tier: Tier = "street") {
    this.tier = tier;
    this.local
      .makeRotationY(p.yaw)
      .scale(this.obj.scale.setScalar(p.scale))
      .setPosition(p.x, p.y, p.z);
  }
  private transform(
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    roll: number,
    yaw: number,
  ) {
    this.obj.position.set(x, y, z);
    this.obj.scale.set(w, h, d);
    this.obj.rotation.set(0, yaw, roll, "YXZ");
    this.obj.updateMatrix();
    return new T.Matrix4().multiplyMatrices(this.local, this.obj.matrix);
  }
  part(
    shape: Shape,
    color: number,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    roll = 0,
    yaw = 0,
  ) {
    // Thin facade trim, reflected streaks, curb tiles and halos drop out on Low.
    const trim =
      shape === "aura" ||
      (shape === "neon" && h < 0.2) ||
      (shape === "block" && d < 0.1);
    const tier = this.tier === "street" && trim ? "detail" : this.tier;
    if (!this.groups.has(tier)) this.groups.set(tier, new Map());
    const groups = this.groups.get(tier)!;
    if (!groups.has(shape)) groups.set(shape, []);
    groups
      .get(shape)!
      .push({ color, matrix: this.transform(w, h, d, x, y, z, roll, yaw) });
  }
  box(
    color: number,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    roll = 0,
    yaw = 0,
  ) {
    this.part("block", color, w, h, d, x, y, z, roll, yaw);
  }
  strip(
    color: number,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    roll = 0,
    yaw = 0,
  ) {
    this.part("neon", color, w, h, d, x, y, z, roll, yaw);
  }
  light(color: number, x: number, y: number, z: number, size = 0.32) {
    this.part("lamp", color, size, size, size, x, y, z);
    this.part("aura", color, size * 8, size * 8, 1, x, y, z + size * 0.52);
  }
  board(i: number, w: number, h: number, x: number, y: number, z: number) {
    const g = new T.PlaneGeometry();
    const uv = g.attributes.uv;
    for (let j = 0; j < uv.count; j++)
      uv.setXY(
        j,
        ((i % 4) + 0.005 + uv.getX(j) * 0.99) / 4,
        1 - (Math.floor(i / 4) + 0.01 + (1 - uv.getY(j)) * 0.98) / 8,
      );
    g.applyMatrix4(this.transform(w, h, 1, x, y, z, 0, 0));
    if (!this.boards.has(this.tier)) this.boards.set(this.tier, []);
    this.boards.get(this.tier)!.push(g);
  }
  ad(text: string, w: number, x: number, y: number, z: number) {
    if (this.hero) return;
    const prev = this.tier;
    if (prev === "street" && this.ads++ % 2) this.tier = "detail";
    this.board(17 + micro.indexOf(text), w, w * 0.33, x, y, z);
    this.tier = prev;
  }
  finish() {
    const materials = {
      block: this.paint,
      dome: this.paint,
      round: this.paint,
      leaf: crownMaterial(),
      glass: this.glass,
      neon: this.neon,
      lamp: this.lamp,
      aura: this.aura,
      skyline: this.skyline,
      water: this.water,
    };
    const geo = new Map<Shape, T.BufferGeometry>();
    for (const [tier, groups] of this.groups)
      for (const [shape, items] of groups) {
        if (!geo.has(shape)) geo.set(shape, geometry[shape]());
        const m = new T.InstancedMesh(
          geo.get(shape)!,
          materials[shape],
          items.length,
        );
        m.name = shape;
        const color = new T.Color();
        items.forEach((item, i) => {
          m.setMatrixAt(i, item.matrix);
          m.setColorAt(i, color.set(item.color));
        });
        m.computeBoundingSphere();
        this.tiers[tier].add(m);
      }
    for (const [tier, planes] of this.boards) {
      const m = new T.Mesh(mergeGeometries(planes), this.signs);
      m.name = "signboards";
      this.tiers[tier].add(m);
      planes.forEach((g) => g.dispose());
    }
    this.groups.clear();
    this.boards.clear();
  }
  quality(graphics: Graphics) {
    this.walls.quality(graphics);
    this.tiers.street.visible = graphics !== "Potato";
    this.tiers.detail.visible = graphics === "High" || graphics === "Ultra";
  }
  applyMood(s: MoodState) {
    this.walls.apply(s);
    this.neon.color.setScalar(0.56 + s.neon * 1.2);
    this.lamp.color.setScalar(0.36 + s.lamps * 2.6);
    this.aura.opacity = s.lamps * 0.69;
    this.signs?.color.setScalar(1 + s.neon * 0.52);
    this.skyline.color.copy(s.skyline);
    this.skylineLights.value = s.glass;
    this.water.emissiveIntensity = 0.24 + s.lamps * 0.8;
  }
}
