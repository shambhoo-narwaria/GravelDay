import * as T from "three";
import type { Hub } from "./heroLandmarks";
import { dist, type XY } from "./mapData";
import { CityKit, steel, gold, ivory } from "../CityKit";
import { districtScene, landmark } from "../BengaluruBuildings";
import { dispose, texture, type Graphics } from "../Renderer";
import type { MoodState } from "../moodPresets";
import { readableOnBothSides } from "./CityTileBuilder";
import { Blocks } from "./FreeRoamPhysics";

declare const __BENGALURU_MODELS__: string[];
const towers = ["ub-city", "orion-mall-wtc", "manyata-tech-park"];
function fallback(k: CityKit, h: Hub, g: Graphics) {
  const base = { x: 0, y: 0, z: 0, yaw: 0, scale: 1 };
  k.at(base);
  const glass = (x: number, z: number, w: number, height: number) => {
    k.part("glass", 0xffffff, w, height, 5, x, height * 0.5, z);
    k.strip(0x72dafe, w + 0.13, 0.32, 5.1, x, height, z);
  };
  const skyline = Math.max(22, (128 * 13) / h.model.size);
  if (g === "Potato") {
    k.box(steel, 19, 8, 10, 0, 4, 0);
    k.strip(gold, 19, 0.49, 10.2, 0, 7.9, 0);
    if (towers.includes(h.id)) glass(0, 0, 9, skyline);
  } else
    switch (h.id) {
      case "church-street":
        landmark(k, 0);
        for (let i = -8; i <= 8; i++) {
          k.light(i % 3 ? gold : 0xff4b93, i, 7.1 + i * i * 0.011, 5.64, 0.26);
          k.light(
            i % 2 ? 0xfd77ab : ivory,
            i,
            5.65 + i * i * 0.019,
            5.32,
            0.19,
          );
        }
        break;
      case "mg-road-metro":
        districtScene(k, "metro");
        k.strip(0xc870ff, 21, 0.51, 5.31, 0, 5.96, 0);
        break;
      case "ub-city":
        landmark(k, 3);
        for (const s of [-1, 1]) glass(s * 7.7, -2, 4, 19);
        k.root.scale.y = skyline / 44.5;
        break;
      case "cunningham-road":
        landmark(k, 9);
        break;
      case "palace-grounds":
        districtScene(k, "fort");
        for (const x of [-7.5, 7.5]) {
          k.part("round", 0xb67143, 5, 5, 5, x, 10.1, 0);
          k.part("dome", 0x95533e, 5.32, 6, 5.32, x, 12.6, 0);
          k.strip(gold, 5.3, 0.3, 0.6, x, 12, 2.2);
          k.part("leaf", 0x159763, 4.2, 5, 3.7, x, 3, 4);
          k.light(gold, x, 4.66, 5.72, 0.5);
        }
        break;
      case "orion-mall-wtc":
        landmark(k, 12);
        glass(4.5, -2.7, 8, skyline);
        break;
      case "sankey-mehkri":
        districtScene(k, "promenade");
        for (let i = -8; i <= 8; i++)
          k.box(ivory, 1.18, 0.45, 1, i, 4, 1 - 3 * (i / 8) ** 2, 0, i * 0.08);
        break;
      case "new-bel-road":
        landmark(k, 1);
        break;
      case "hebbal-flyover":
        districtScene(k, "overpass");
        break;
      case "rmz-azure":
        districtScene(k, "tech");
        k.strip(gold, 11, 0.3, 8.2, -4, 21.64, 0);
        break;
      case "manyata-tech-park":
        for (let j = -1; j <= 1; j++)
          glass(j * 7, -2.9, 6.46, [21, 32, 25][j + 1]);
        for (const s of [-1, 1]) k.box(ivory, 1.1, 5, 1.1, 6 * s, 2.5, 4);
        k.strip(gold, 15, 1, 2, 0, 5, 4);
        break;
      case "kalyan-nagar":
        landmark(k, 8);
        break;
      case "sahakarnagar-60ft":
        landmark(k, 4);
        break;
      case "phoenix-mall-of-asia":
        landmark(k, 13);
        break;
      case "lt-raintree-boulevard":
        landmark(k, 9);
        for (let j = -1; j <= 1; j++) glass(j * 7, -3, 5.9, j ? 22 : 29);
        break;
      case "bhartiya-city":
        landmark(k, 14);
        glass(-4, -3, 6, 28);
        glass(4, -3, 7, 23);
        break;
      case "yelahanka-new-town":
        districtScene(k, "shops");
        break;
    }
  k.finish();
}
function board(h: Hub) {
  const map = texture(768, 144, (c) => {
    c.fillStyle = "#003d39";
    c.fillRect(0, 0, 768, 144);
    c.strokeStyle = "#ffefc6";
    c.lineWidth = 6;
    c.strokeRect(6, 6, 756, 132);
    c.fillStyle = "#ffc543";
    c.font = "bold 29px Arial";
    c.textAlign = "center";
    c.fillText("BENGALURU     /     ಬೆಂಗಳೂರು", 384, 47, 690);
    c.fillStyle = "#fffef4";
    c.font = "900 61px Arial";
    c.fillText(h.name.toUpperCase(), 384, 114, 698);
  });
  const obj = new T.Mesh(
    new T.PlaneGeometry(8.5, 1.6),
    new T.MeshBasicMaterial({ map, side: T.DoubleSide }),
  );
  readableOnBothSides(obj.material);
  obj.position.set(h.sign.x, 3.76, h.sign.z);
  obj.rotation.y = h.sign.yaw;
  obj.add(
    new T.Mesh(
      new T.BoxGeometry(0.17, 2.98, 0.16),
      new T.MeshLambertMaterial({ color: steel }),
    ),
  );
  obj.children[0].position.set(0, -2.28, -0.12);
  return obj;
}
class Landmark {
  root = new T.Group();
  kit: CityKit;
  label: ReturnType<typeof board>;
  glowing = new Map<T.MeshStandardMaterial, number>();
  live = true;
  constructor(
    parent: T.Object3D,
    public h: Hub,
    g: Graphics,
  ) {
    const { x, z, yaw, size } = h.model;
    this.root.position.set(x, 0, z);
    this.root.rotation.y = yaw;
    this.label = board(h);
    parent.add(this.root, this.label);
    this.kit = new CityKit(this.root, undefined, true);
    fallback(this.kit, h, g);
    this.kit.quality(g);
    this.kit.root.scale.multiplyScalar(size / 13);
    if (g !== "Potato" && __BENGALURU_MODELS__.includes(h.id + ".glb"))
      void this.upgrade().catch(() => {});
  }
  private async upgrade() {
    const [{ GLTFLoader }, { DRACOLoader }] = await Promise.all([
      import("three/examples/jsm/loaders/GLTFLoader.js"),
      import("three/examples/jsm/loaders/DRACOLoader.js"),
    ]);
    if (!this.live) return;
    const draco = new DRACOLoader().setDecoderPath("/draco/");
    try {
      const gltf = await new GLTFLoader()
        .setDRACOLoader(draco)
        .loadAsync("/models/bengaluru/" + this.h.id + ".glb");
      const model = gltf.scene;
      if (!this.live) {
        dispose(model);
        return;
      }
      model.rotation.y += T.MathUtils.degToRad(this.h.rotationDeg ?? 0);
      model.scale.multiplyScalar(this.h.scale ?? 1);
      const box = new T.Box3().setFromObject(model);
      if (box.isEmpty()) {
        dispose(model);
        return;
      }
      const span = box.getSize(new T.Vector3());
      model.scale.multiplyScalar(
        Math.min(1, (2 * this.h.model.size) / Math.hypot(span.x, span.z)),
      );
      box.setFromObject(model);
      const center = box.getCenter(new T.Vector3());
      model.position.sub(
        new T.Vector3(center.x, box.min.y - (this.h.yOffset ?? 0), center.z),
      );
      model.traverse((o) => {
        if (!(o instanceof T.Mesh)) return;
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
          if (
            !(m instanceof T.MeshStandardMaterial) ||
            !/window|glass|neon|glow|emissive|sign|light/i.test(m.name)
          )
            continue;
          if (!m.emissive.getHex()) m.emissive.copy(m.color);
          this.glowing.set(m, m.emissiveIntensity || 1);
        }
      });
      dispose(this.kit.root);
      this.root.add(model);
    } finally {
      draco.dispose();
    }
  }
  applyMood(s: MoodState) {
    if (this.kit.root.parent) this.kit.applyMood(s);
    for (const [m, v] of this.glowing) m.emissiveIntensity = v * s.neon;
    this.label.material.color.setScalar(1 + s.neon * 0.56);
  }
  dispose() {
    this.live = false;
    dispose(this.root);
    dispose(this.label);
  }
}
export class HeroLandmarkManager {
  active = new Map<string, Landmark>();
  blocks: Blocks;
  private quality?: Graphics;
  constructor(
    private root: T.Object3D,
    private heroes: Hub[],
  ) {
    this.blocks = new Blocks(
      heroes.map(({ model: m }) => {
        const p: number[] = [];
        for (const [u, v] of [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ]) {
          const x = u * m.size * 0.84,
            z = v * m.size * 0.44;
          p.push(
            m.x + x * Math.cos(m.yaw) + z * Math.sin(m.yaw),
            m.z - x * Math.sin(m.yaw) + z * Math.cos(m.yaw),
          );
        }
        return p;
      }),
    );
  }
  update(pos: XY, s: MoodState, g: Graphics) {
    if (this.quality !== g) {
      this.dispose();
      this.quality = g;
    }
    for (const h of this.heroes) {
      const model = this.active.get(h.id),
        range = towers.includes(h.id) ? 2200 : 900;
      const d = dist(pos, h);
      if (d > range + 80 && model) {
        model.dispose();
        this.active.delete(h.id);
      }
      if (d <= range && !model)
        this.active.set(h.id, new Landmark(this.root, h, g));
      this.active.get(h.id)?.applyMood(s);
    }
  }
  dispose() {
    for (const model of this.active.values()) model.dispose();
    this.active.clear();
  }
}
