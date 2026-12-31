import * as T from "three";
import { dispose } from "../Renderer";
declare const __CAR_FILES__: string[];
const assets = typeof __CAR_FILES__ === "undefined" ? [] : __CAR_FILES__;
export const heroFile =
  assets.find((n) => n === "hero-car.glb") ??
  assets.find((n) => n === "player-car.glb");
export type Wheels = {
  hub: T.Group;
  spin?: T.Group;
  front: boolean;
  radius?: number;
}[];
type V = [number, number, number];
type Corner = "fl" | "fr" | "rl" | "rr";
type Config = {
  scale?: number;
  rotation?: V;
  wheelRadius?: number;
  wheelOffsets?: Partial<Record<Corner, V>>;
  headlights?: V[];
  taillights?: V[];
  exhausts?: V[];
  paintMaterial?: string;
};
type Kit = {
  paint: T.MeshPhysicalMaterial;
  glass: T.MeshPhysicalMaterial;
  lens: T.MeshStandardMaterial;
  brake: T.MeshStandardMaterial;
  reverse: T.MeshStandardMaterial;
  spots: T.SpotLight[];
  bounce: T.PointLight;
  reflect: Set<T.MeshStandardMaterial>;
};
export const originalPaint = () =>
  localStorage.getItem("gd.originalPaint") === "true";
async function readModel(name: string) {
  const [{ GLTFLoader }, { DRACOLoader }, { MeshoptDecoder }] =
    await Promise.all([
      import("three/examples/jsm/loaders/GLTFLoader.js"),
      import("three/examples/jsm/loaders/DRACOLoader.js"),
      import("three/examples/jsm/libs/meshopt_decoder.module.js"),
    ]);
  const manager = new T.LoadingManager();
  manager.setURLModifier((url) => {
    if (
      !url.startsWith("blob:") &&
      !url.startsWith("data:") &&
      new URL(url, location.href).origin !== location.origin
    )
      throw Error("Embed car textures");
    return url;
  });
  const draco = new DRACOLoader(manager).setDecoderPath("/draco/");
  try {
    const gltf = await new GLTFLoader(manager)
      .setDRACOLoader(draco)
      .setMeshoptDecoder(MeshoptDecoder)
      .loadAsync("/models/cars/" + name);
    return gltf.scene;
  } finally {
    draco.dispose();
  }
}
export function ambientModel(kind: "auto" | "sedan") {
  const file = "ambient-" + kind + ".glb";
  return assets.includes(file)
    ? readModel(file).catch(() => undefined)
    : undefined;
}
function corner(o: T.Object3D) {
  const name = o.name.toLowerCase().replace(/[ .-]/g, "_");
  const part = "(?:wheel|tire|tyre|rim|disc|rotor|caliper)";
  const m = name.match(
    new RegExp(part + "_?(fl|fr|rl|rr)|(fl|fr|rl|rr)_?" + part),
  );
  return m ? ((m[1] ?? m[2]) as Corner) : undefined;
}
function rig(scene: T.Group, anchor: T.Group, wheels: Wheels, config: Config) {
  const groups = new Map<Corner, T.Object3D[]>();
  scene.traverse((o) => {
    const k = corner(o);
    if (!k) return;
    const list = groups.get(k) ?? [];
    if (!list.some((g) => g.getObjectById(o.id)) || /caliper/i.test(o.name))
      list.push(o);
    groups.set(k, list);
  });
  const inverse = anchor.matrixWorld.clone().invert();
  for (const [k, nodes] of groups) {
    const box = new T.Box3();
    for (const node of nodes)
      if (!/caliper/i.test(node.name)) box.expandByObject(node, true);
    if (box.isEmpty()) continue;
    const hub = new T.Group(),
      spin = new T.Group();
    hub.name = k + " steering";
    spin.name = k + " spin";
    hub.position.copy(box.getCenter(new T.Vector3()).applyMatrix4(inverse));
    anchor.add(hub);
    hub.add(spin);
    hub.updateMatrixWorld(true);
    for (const node of nodes)
      (/caliper/i.test(node.name) ? hub : spin).attach(node);
    if (config.wheelOffsets?.[k])
      hub.position.add(new T.Vector3(...config.wheelOffsets[k]!));
    wheels.push({
      hub,
      spin,
      front: k.startsWith("f"),
      radius: config.wheelRadius ?? box.getSize(new T.Vector3()).y * 0.5,
    });
  }
}

export async function playerSlot(
  root: T.Group,
  body: T.Group,
  stock: T.Group,
  length: number,
  kit: Kit,
  wheels: Wheels,
) {
  if (!heroFile || !navigator.onLine) return;
  let live = true;
  root.userData.releaseModel = () => {
    live = false;
  };
  try {
    const config: Config = assets.includes("hero-car.json")
      ? await fetch("/models/cars/hero-car.json")
          .then((r) => r.json())
          .catch(() => ({}))
      : {};
    const scene = await readModel(heroFile);
    if (!live) {
      dispose(scene);
      return;
    }
    const anchor = new T.Group(),
      orient = new T.Group();
    anchor.name = "Imported car";
    orient.add(scene);
    anchor.add(orient);
    if (config.rotation) orient.rotation.set(...config.rotation);
    const box = new T.Box3().setFromObject(orient, true),
      size = box.getSize(new T.Vector3());
    if (
      !Number.isFinite(size.length()) ||
      Math.min(size.x, size.y, size.z) < 0.01
    ) {
      dispose(scene);
      return;
    }
    const center = box.getCenter(new T.Vector3());
    orient.position.set(-center.x, -box.min.y, -center.z);
    // A single scale keeps tyre circles round. Reposition wheel pivots before
    // parenting to the moving player to avoid accumulating world transforms.
    anchor.scale.setScalar(
      config.scale ?? Math.min(2.1 / size.x, (2 * length) / size.z),
    );
    anchor.updateMatrixWorld(true);
    const imported: Wheels = [];
    rig(scene, anchor, imported, config);
    const changed = new Map<T.Material, T.Material>();
    const emitters: {
      source: T.MeshStandardMaterial;
      material: T.MeshStandardMaterial;
    }[] = [];
    const paints: { original: T.Color; material: T.MeshPhysicalMaterial }[] =
      [];
    scene.name = "hero body";
    anchor.traverse((o) => {
      if (!(o instanceof T.Mesh)) return;
      o.castShadow = o.receiveShadow = true;
      const upgrade = (src: T.Material) => {
        if (changed.has(src)) return changed.get(src)!;
        if (!(src instanceof T.MeshStandardMaterial)) return src;
        const m = new T.MeshPhysicalMaterial();
        // Copy the complete standard layer, including authored texture slots.
        T.MeshStandardMaterial.prototype.copy.call(m, src);
        if (src instanceof T.MeshPhysicalMaterial) m.copy(src);
        const name = src.name + " " + o.name;
        const light = /headlight|headlamp/i.test(name)
          ? kit.lens
          : /brake.*light|tail.*light/i.test(name)
            ? kit.brake
            : /reverse/i.test(name)
              ? kit.reverse
              : null;
        if (light) {
          m.toneMapped = false;
          emitters.push({ source: light, material: m });
        } else if (/glass|window|windscreen|windshield/i.test(name)) {
          m.color.setHex(0x080d12);
          m.clearcoat = 1;
          m.metalness = 0.1;
          m.roughness = 0.03;
          m.transparent = true;
          m.opacity = 0.72;
          m.depthWrite = false;
          m.envMapIntensity = 2;
          kit.reflect.add(m);
        } else if (/tyre|tire|rubber/i.test(name)) {
          m.metalness = 0;
          m.roughness = 0.86;
          m.envMapIntensity = 0.4;
        } else if (/chrome|alloy|rim|exhaust|metal|disc|rotor/i.test(name)) {
          m.metalness = 0.94;
          m.roughness = 0.17;
          m.envMapIntensity = 1.6;
          kit.reflect.add(m);
        } else if (
          config.paintMaterial
            ? src.name === config.paintMaterial
            : /paint|body|chassis|exterior/i.test(name)
        ) {
          paints.push({ original: src.color.clone(), material: m });
          m.metalness = 0.62;
          m.roughness = 0.22;
          m.clearcoat = 1;
          m.clearcoatRoughness = 0.064;
          m.envMapIntensity = 1.5;
          if (!m.clearcoatNormalMap && o.geometry.hasAttribute("uv")) {
            m.clearcoatNormalMap = kit.paint.clearcoatNormalMap;
            m.clearcoatNormalScale.setScalar(0.075);
          }
          kit.reflect.add(m);
        }
        changed.set(src, m);
        return m;
      };
      o.material = Array.isArray(o.material)
        ? o.material.map(upgrade)
        : upgrade(o.material);
    });
    changed.forEach((_, m) => m.dispose());
    if (config.headlights)
      config.headlights.forEach((p, i) => {
        if (kit.spots[i]) {
          kit.spots[i].position.set(...p);
          kit.spots[i].userData.fixed = true;
        }
      });
    if (config.taillights?.length) {
      kit.bounce.position.set(0, 0, 0);
      for (const p of config.taillights)
        kit.bounce.position.add(new T.Vector3(...p));
      kit.bounce.position.multiplyScalar(1 / config.taillights.length);
      kit.bounce.position.z += 0.43;
    }
    for (const p of config.exhausts ?? []) {
      const tip = new T.Mesh(
        new T.TorusGeometry(0.073, 0.008, 8, 28),
        new T.MeshStandardMaterial({
          color: 0xadadad,
          roughness: 0.18,
          metalness: 0.96,
        }),
      );
      tip.position.set(...p);
      body.add(tip);
    }
    const apply = () => {
      for (const { material, source } of emitters) {
        material.emissive.copy(source.emissive);
        material.emissiveIntensity = source.emissiveIntensity;
      }
      const original = originalPaint();
      for (const x of paints)
        x.material.color.copy(original ? x.original : kit.paint.color);
    };
    root.userData.driveModel = apply;
    apply();
    stock.visible = false;
    wheels.splice(0, wheels.length, ...imported);
    body.add(anchor);
  } catch {
    // Malformed optional assets leave the procedural car available.
  }
}
