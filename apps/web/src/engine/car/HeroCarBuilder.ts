import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { berlinettaDoors } from "./Doors";
import { fitBerlinetta, tuneBerlinetta } from "./Berlinetta";
import { dispose } from "../Renderer";
import { vehicleMaterialPool } from "../freeRoam/registry/VehicleMaterialPool";
import { getVariantSpec } from "../freeRoam/registry/vehicleRegistryConfig";
import type { Wheels } from "./wheelSync";
export type { Wheels } from "./wheelSync";
declare const __CAR_FILES__: string[];
const assets = typeof __CAR_FILES__ === "undefined" ? [] : __CAR_FILES__;
export const heroFile =
  assets.find((n) => n === "hero-car.glb") ??
  assets.find((n) => n === "player-car.glb");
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
export type Kit = {
  plate: T.MeshStandardMaterial;
  paint: T.MeshPhysicalMaterial;
  glass: T.MeshPhysicalMaterial;
  lens: T.MeshStandardMaterial;
  brake: T.MeshStandardMaterial;
  reverse: T.MeshStandardMaterial;
  spots: T.SpotLight[];
  bounce: T.PointLight;
  reflect: Set<T.MeshStandardMaterial>;
};
let preservePaint =
  typeof localStorage !== "undefined" &&
  localStorage.getItem("gd.originalPaint") === "true";
export const originalPaint = () => preservePaint;
export function keepOriginal(value: boolean) {
  preservePaint = value;
  if (typeof localStorage !== "undefined") {
    localStorage.setItem("gd.originalPaint", String(value));
  }
}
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
// Deduplicated per-file GLB cache shared across Garage previews, parked hero clones,
// traffic hero layers, and VehicleModelRegistry (preserves mobile vs desktop file choice
// without ever double-fetching or re-decoding the same GLB).
const sharedCarGlbCache = new Map<string, Promise<T.Group>>();

export function loadSharedCarGlb(file: string): Promise<T.Group> {
  const existing = sharedCarGlbCache.get(file);
  if (existing) return existing;
  const task = readModel(file).catch((e) => {
    sharedCarGlbCache.delete(file);
    throw e;
  });
  sharedCarGlbCache.set(file, task);
  return task;
}

async function playerModel(file: string) {
  const scene = await loadSharedCarGlb(file);
  if (scene.userData.profile === "gd458") return scene.clone(true);
  return scene.clone(true);
}
export function ambientModel(kind: "auto" | "sedan") {
  const file = "ambient-" + kind + ".glb";
  return assets.includes(file)
    ? readModel(file).catch(() => undefined)
    : undefined;
}

// Build a lightweight parked (or drivable with rigged wheels) visual clone of the
// hero coupe so parked personal cars persist and stolen supercars have full rotating
// and steering wheels without re-decoding the cached GLB template.
export async function parkedHeroModel(
  paintHex: string,
  matte = false,
  drivable = false,
): Promise<{ group: T.Group; wheels: Wheels; release: () => void } | null> {
  if (!heroFile) return null;
  const compact =
    heroFile === "hero-car.glb" &&
    assets.includes("hero-car-mobile.glb") &&
    (!navigator.onLine ||
      navigator.maxTouchPoints > 0 ||
      matchMedia("(any-pointer: coarse)").matches);
  const file = compact ? "hero-car-mobile.glb" : heroFile;
  try {
    if (
      !navigator.onLine &&
      !(await globalThis.caches?.match("/models/cars/" + file))
    )
      return null;
    const config: Config = assets.includes("hero-car.json")
      ? await fetch("/models/cars/hero-car.json")
          .then((r) => r.json())
          .catch(() => ({}))
      : {};
    const scene = await playerModel(file);
    const detailed = scene.userData.profile === "gd458";
    const anchor = new T.Group(),
      orient = new T.Group();
    anchor.name = "ParkedPersonalHero";
    orient.add(scene);
    anchor.add(orient);
    if (config.rotation) orient.rotation.set(...config.rotation);
    const box = new T.Box3().setFromObject(orient, true),
      size = box.getSize(new T.Vector3());
    if (
      !Number.isFinite(size.length()) ||
      Math.min(size.x, size.y, size.z) < 0.01
    ) {
      if (!detailed) dispose(scene);
      return null;
    }
    const center = box.getCenter(new T.Vector3());
    orient.position.set(-center.x, -box.min.y, -center.z);
    anchor.scale.setScalar(
      config.scale ?? Math.min(2.1 / size.x, (2 * 2.12) / size.z),
    );
    anchor.updateMatrixWorld(true);
    const wheels: Wheels = [];
    if (drivable) rig(scene, anchor, wheels, config);

    const createdMaterials = new Set<T.Material>();
    const changed = new Map<T.Material, T.Material>();
    const targetColor = new T.Color(paintHex);
    const keepOrig = originalPaint();

    anchor.traverse((o) => {
      if (!(o instanceof T.Mesh)) return;
      o.userData.sharedHeroGeometry = detailed;
      o.castShadow = !compact || /^(body|tire)/.test(o.name);
      o.receiveShadow = !compact || o.name === "body";
      const upgrade = (src: T.Material) => {
        if (changed.has(src)) return changed.get(src)!;
        if (!(src instanceof T.MeshStandardMaterial)) return src;
        const m =
          detailed && !/Body_Color|Glass_Gray/.test(src.name)
            ? new T.MeshStandardMaterial()
            : new T.MeshPhysicalMaterial();
        T.MeshStandardMaterial.prototype.copy.call(m, src);
        if (
          src instanceof T.MeshPhysicalMaterial &&
          m instanceof T.MeshPhysicalMaterial
        )
          m.copy(src);
        const name = src.name + " " + o.name;
        if (
          m instanceof T.MeshPhysicalMaterial &&
          /glass|window|windscreen|windshield/i.test(name)
        ) {
          m.color.setHex(0x080d12);
          m.clearcoat = 1;
          m.metalness = 0.1;
          m.roughness = 0.03;
          m.transparent = true;
          m.opacity = detailed ? 0.36 : 0.72;
          m.depthWrite = false;
          m.envMapIntensity = detailed ? 0.84 : 1.6;
          m.forceSinglePass = true;
        } else if (/tyre|tire|rubber/i.test(name)) {
          m.metalness = 0;
          m.roughness = 0.86;
          m.envMapIntensity = 0.4;
        } else if (/chrome|alloy|rim|exhaust|metal|disc|rotor/i.test(name)) {
          m.metalness = 0.94;
          m.roughness = 0.17;
          m.envMapIntensity = 1.4;
        } else if (
          config.paintMaterial
            ? src.name === config.paintMaterial
            : /paint|body|chassis|exterior/i.test(name)
        ) {
          if (m instanceof T.MeshPhysicalMaterial) {
            m.color.copy(
              matte ? new T.Color(0x292a30) : keepOrig ? src.color : targetColor,
            );
            m.metalness = 0.62;
            m.roughness = matte ? 0.65 : 0.22;
            m.clearcoat = matte ? 0.14 : 1;
            m.clearcoatRoughness = 0.064;
            m.envMapIntensity = 1.4;
          }
        }
        if (detailed) tuneBerlinetta(m);
        changed.set(src, m);
        createdMaterials.add(m);
        return m;
      };
      o.material = Array.isArray(o.material)
        ? o.material.map(upgrade)
        : upgrade(o.material);
    });

    const release = () => {
      anchor.removeFromParent();
      if (!detailed) {
        dispose(anchor);
        return;
      }
      // Shared gd458 clone: dispose only our newly created materials, never shared geometries/textures.
      for (const m of createdMaterials) m.dispose();
      createdMaterials.clear();
    };
    return { group: anchor, wheels, release };
  } catch {
    return null;
  }
}

export type TrafficHeroLayers = {
  paintGeo: T.BufferGeometry;
  glassGeo: T.BufferGeometry;
  trimGeo: T.BufferGeometry;
  paintMat: T.MeshPhysicalMaterial;
  glassMat: T.MeshPhysicalMaterial;
  trimMat: T.MeshStandardMaterial;
};

let trafficHeroTask: Promise<TrafficHeroLayers | null> | undefined;
let trafficHeroLoaded: TrafficHeroLayers | undefined;

export function getLoadedTrafficHero(): TrafficHeroLayers | undefined {
  return trafficHeroLoaded;
}

// Apply any of the 5 locked hero_car finishes directly from the shared VehicleMaterialPool
// (primary body + accent trim) without allocating new materials or touching tires, glass,
// lights, or interior.
export function applyHeroVariantFromPool(
  root: T.Object3D,
  variantId: string,
): boolean {
  vehicleMaterialPool.buildAll();
  const cached = vehicleMaterialPool.get("hero_car", variantId);
  const spec = getVariantSpec("hero_car", variantId);
  if (!cached || !spec) return false;
  const srcPrimary = cached.primary as T.MeshPhysicalMaterial;
  const srcAccent = cached.accent as T.MeshPhysicalMaterial | undefined;
  root.userData.activeHeroVariantId = variantId;
  root.traverse((o) => {
    if (!(o instanceof T.Mesh)) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!(m instanceof T.MeshStandardMaterial)) continue;
      if (m.userData.bodyPaint || m.name === "Body_Color") {
        m.color.copy(srcPrimary.color);
        m.metalness = srcPrimary.metalness;
        m.roughness = srcPrimary.roughness;
        if (m instanceof T.MeshPhysicalMaterial) {
          m.clearcoat = srcPrimary.clearcoat;
          m.clearcoatRoughness = srcPrimary.clearcoatRoughness;
          m.envMapIntensity = srcPrimary.envMapIntensity;
        }
      } else if (srcAccent && m.name === "Ferrari_Yellow") {
        m.color.copy(srcAccent.color);
        m.metalness = srcAccent.metalness;
        m.roughness = srcAccent.roughness;
      }
    }
  });
  return true;
}

export function applyHeroFinish(
  root: T.Object3D,
  finish: {
    id?: string;
    primary: string;
    accent?: string;
    metalness: number;
    roughness: number;
  },
) {
  if (finish.id && applyHeroVariantFromPool(root, finish.id)) return;
  const primaryCol = new T.Color(finish.primary);
  const accentCol = finish.accent ? new T.Color(finish.accent) : null;
  root.traverse((o) => {
    if (!(o instanceof T.Mesh)) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!(m instanceof T.MeshStandardMaterial)) continue;
      if (m.userData.bodyPaint || m.name === "Body_Color") {
        m.color.copy(primaryCol);
        m.metalness = finish.metalness;
        m.roughness = finish.roughness;
        if (m instanceof T.MeshPhysicalMaterial) {
          m.clearcoat = finish.roughness > 0.5 ? 0.15 : 1;
          m.clearcoatRoughness = Math.max(0.05, finish.roughness * 0.35);
        }
      } else if (accentCol && m.name === "Ferrari_Yellow") {
        m.color.copy(accentCol);
      }
    }
  });
}

// Build 3 ultra-light merged instancing layers (clearcoat paint, transparent glass,
// vertex-colored wheels/interior/trim) from hero-car-mobile.glb so dozens of multi-color
// Ferrari 458s cruise Bengaluru roads in only 3 GPU draw calls total.
export function loadTrafficHero(): Promise<TrafficHeroLayers | null> {
  if (trafficHeroTask) return trafficHeroTask;
  const file = assets.includes("hero-car-mobile.glb")
    ? "hero-car-mobile.glb"
    : heroFile;
  if (!file) return Promise.resolve(null);
  trafficHeroTask = (async () => {
    try {
      if (
        !navigator.onLine &&
        !(await globalThis.caches?.match("/models/cars/" + file))
      )
        return null;
      const scene = (await loadSharedCarGlb(file)).clone(true);
      const anchor = new T.Group(),
        orient = new T.Group();
      orient.add(scene);
      anchor.add(orient);
      const box = new T.Box3().setFromObject(orient, true);
      const size = box.getSize(new T.Vector3());
      if (
        !Number.isFinite(size.length()) ||
        Math.min(size.x, size.y, size.z) < 0.01
      ) {
        dispose(scene);
        return null;
      }
      const center = box.getCenter(new T.Vector3());
      orient.position.set(-center.x, -box.min.y, -center.z);
      anchor.scale.setScalar(Math.min(2.1 / size.x, (2 * 2.12) / size.z));
      anchor.updateMatrixWorld(true);

      const paintParts: T.BufferGeometry[] = [];
      const glassParts: T.BufferGeometry[] = [];
      const trimParts: T.BufferGeometry[] = [];
      const color = new T.Color();

      const extract = (
        srcGeo: T.BufferGeometry,
        worldMat: T.Matrix4,
        vertexCol?: T.Color,
      ) => {
        const g = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
        const pos = g.getAttribute("position");
        if (!pos) {
          g.dispose();
          return null;
        }
        if (!g.getAttribute("normal")) g.computeVertexNormals();
        const out = new T.BufferGeometry();
        out.setAttribute("position", pos.clone());
        out.setAttribute("normal", g.getAttribute("normal").clone());
        out.applyMatrix4(worldMat);
        if (vertexCol) {
          const data = new Float32Array(pos.count * 3);
          for (let i = 0; i < pos.count; i++) vertexCol.toArray(data, i * 3);
          out.setAttribute("color", new T.BufferAttribute(data, 3));
        }
        g.dispose();
        return out;
      };

      anchor.traverse((o) => {
        if (!(o instanceof T.Mesh)) return;
        const srcMat = Array.isArray(o.material) ? o.material[0] : o.material;
        const mName = (srcMat?.name ?? "") + " " + o.name;
        if (/Body_Color|paint|body|chassis|exterior/i.test(mName) && !/interior|glass|tire|tyre|wheel|caliper|brake|tail|headlight/i.test(mName)) {
          const part = extract(o.geometry, o.matrixWorld);
          if (part) paintParts.push(part);
        } else if (/Glass_Gray|glass|window|windscreen|windshield/i.test(mName) && !/Projector_Glass/i.test(mName)) {
          const part = extract(o.geometry, o.matrixWorld);
          if (part) glassParts.push(part);
        } else {
          if (srcMat instanceof T.MeshStandardMaterial) {
            color.copy(srcMat.color);
            if (/Leather_red/.test(srcMat.name)) color.setHex(0x7c2219);
            else if (/Tires|rubber/i.test(mName)) color.setHex(0x1b1c1f);
            else if (/brake.*light|tail.*light/i.test(mName)) color.setHex(0x9a1014);
            else if (/headlight|Projector_Glass/i.test(mName)) color.setHex(0xd6dce2);
            else if (/metal_gray|chrome|alloy|rim/i.test(mName)) color.setHex(0xc8cdd4);
            else if (/Interior|Carpet|plastic|Carbon/i.test(mName)) color.setHex(0x28292e);
          } else {
            color.setHex(0x28292e);
          }
          const part = extract(o.geometry, o.matrixWorld, color);
          if (part) trimParts.push(part);
        }
      });

      dispose(scene);
      if (!paintParts.length || !trimParts.length) {
        for (const p of [...paintParts, ...glassParts, ...trimParts]) p.dispose();
        return null;
      }

      const paintGeo = mergeGeometries(paintParts);
      const glassGeo = glassParts.length
        ? mergeGeometries(glassParts)
        : new T.BufferGeometry();
      const trimGeo = mergeGeometries(trimParts);
      for (const p of [...paintParts, ...glassParts, ...trimParts]) p.dispose();

      const paintMat = new T.MeshPhysicalMaterial({
        color: 0xffffff,
        metalness: 0.62,
        roughness: 0.22,
        clearcoat: 1,
        clearcoatRoughness: 0.065,
        envMapIntensity: 1.4,
      });
      const glassMat = new T.MeshPhysicalMaterial({
        color: 0x091017,
        metalness: 0.1,
        roughness: 0.04,
        clearcoat: 1,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
        envMapIntensity: 1.1,
      });
      const trimMat = new T.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.44,
        metalness: 0.32,
      });
      const layers: TrafficHeroLayers = {
        paintGeo,
        glassGeo,
        trimGeo,
        paintMat,
        glassMat,
        trimMat,
      };
      trafficHeroLoaded = layers;
      return layers;
    } catch {
      trafficHeroTask = undefined;
      return null;
    }
  })();
  return trafficHeroTask;
}
function corner(o: T.Object3D) {
  const name = o.name.toLowerCase().replace(/[ .-]/g, "_");
  const part = "(?:wheel|tire|tyre|rim|disc|rotor|caliper)";
  const m = name.match(
    new RegExp(part + "_?(fl|fr|rl|rr)|(fl|fr|rl|rr)_?" + part),
  );
  return m ? ((m[1] ?? m[2]) as Corner) : undefined;
}
export function rigHeroWheels(
  scene: T.Group,
  anchor: T.Group,
  wheels: Wheels,
  config: Config = {},
) {
  rig(scene, anchor, wheels, config);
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
  if (!heroFile) return;
  const compact =
    heroFile === "hero-car.glb" &&
    assets.includes("hero-car-mobile.glb") &&
    (!navigator.onLine ||
      navigator.maxTouchPoints > 0 ||
      matchMedia("(any-pointer: coarse)").matches);
  const file = compact ? "hero-car-mobile.glb" : heroFile;
  let live = true;
  root.userData.releaseModel = () => {
    live = false;
  };
  try {
    if (
      !navigator.onLine &&
      (!(await globalThis.caches?.match("/models/cars/" + file)) || !live)
    )
      return;
    const config: Config = assets.includes("hero-car.json")
      ? await fetch("/models/cars/hero-car.json")
          .then((r) => r.json())
          .catch(() => ({}))
      : {};
    const scene = await playerModel(file);
    const detailed = scene.userData.profile === "gd458";
    if (!live) {
      if (!detailed) dispose(scene);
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
    // Only the visible finish needs a dynamic environment. The standby
    // body otherwise keeps an obsolete probe bound after a garage change.
    kit.reflect.clear();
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
      o.castShadow = !compact || /^(body|tire)/.test(o.name);
      o.receiveShadow = !compact || o.name === "body";
      const upgrade = (src: T.Material) => {
        if (changed.has(src)) return changed.get(src)!;
        if (!(src instanceof T.MeshStandardMaterial)) return src;
        const m =
          detailed && !/Body_Color|Glass_Gray/.test(src.name)
            ? new T.MeshStandardMaterial()
            : new T.MeshPhysicalMaterial();
        // Copy the complete standard layer, including authored texture slots.
        T.MeshStandardMaterial.prototype.copy.call(m, src);
        if (
          src instanceof T.MeshPhysicalMaterial &&
          m instanceof T.MeshPhysicalMaterial
        )
          m.copy(src);
        const name = src.name + " " + o.name;
        const light =
          /headlight|headlamp|Projector_Glass|Turn_Signal_LED/i.test(name)
            ? kit.lens
            : /brake.*light|tail.*light/i.test(name)
              ? kit.brake
              : /reverse/i.test(name)
                ? kit.reverse
                : null;
        if (light) {
          m.toneMapped = false;
          emitters.push({ source: light, material: m });
        } else if (
          m instanceof T.MeshPhysicalMaterial &&
          /glass|window|windscreen|windshield/i.test(name)
        ) {
          m.color.setHex(0x080d12);
          m.clearcoat = 1;
          m.metalness = 0.1;
          m.roughness = 0.03;
          m.transparent = true;
          m.opacity = detailed ? 0.32 : 0.72;
          m.depthWrite = false;
          m.envMapIntensity = detailed ? 0.84 : 2;
          m.forceSinglePass = true;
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
          if (!(m instanceof T.MeshPhysicalMaterial)) return m;
          m.userData.bodyPaint = true;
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
        if (detailed) {
          tuneBerlinetta(m);
          if (light) {
            m.opacity = 1;
            m.transparent = false;
            m.depthWrite = true;
            m.roughness = 0.27;
            m.color.setHex(light === kit.lens ? 0xcfcfcf : 0x8a0202);
          }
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
    if (detailed) fitBerlinetta(scene, root, imported, kit, compact);
    let lastPaint: boolean | undefined;
    const apply = () => {
      for (const { material, source } of emitters) {
        material.emissive.copy(source.emissive);
        material.emissiveIntensity = source.emissiveIntensity;
      }
      const original = originalPaint();
      if (root.userData.activeHeroVariantId && !original) return;
      if (original === lastPaint) return;
      lastPaint = original;
      for (const x of paints)
        x.material.color.copy(original ? x.original : kit.paint.color);
    };
    root.userData.driveModel = apply;
    apply();
    root.userData.modelName = file;
    stock.visible = false;
    wheels.splice(0, wheels.length, ...imported);
    body.add(anchor);
    if (detailed)
      void berlinettaDoors(scene, compact, () => live)
        .then((doors) => {
          if (doors && live) root.userData.doors = doors;
        })
        .catch((e) => {
          if (import.meta.env.DEV) console.warn("Door rig unavailable", e);
        });
  } catch (err) {
    if (import.meta.env.DEV) console.info("Using built-in car geometry", err);
  }
}
