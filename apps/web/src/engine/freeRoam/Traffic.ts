import { damageMaterial } from "./CrashEffects";
import * as T from "three";
import { angle } from "@gravelday/shared";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { texture, graphicsProfile, type Graphics } from "../Renderer";
import {
  loadTrafficHero,
  parkedHeroModel,
} from "../car/HeroCarBuilder";
import { TrafficDrivers } from "./TrafficDrivers";
import {
  DRIVER_LOD_CONFIG,
  VEHICLE_CONFIGS,
  getVariantSpec,
  vehicleMaterialPool,
  vehicleModelRegistry,
  type VehicleTypeId,
} from "./registry";
import {
  attachSplitWheelMeshes,
  splitVehicleWheels,
} from "./WheelRigSplitter";
import {
  kinds,
  phase,
  TrafficFlow,
  type Kind,
  type Driver,
} from "./TrafficFlow";
import { dist, type XY } from "./mapData";
import type { Streets } from "./Navigation";

export type TrafficGlbSlot =
  | "auto"
  | "bus"
  | "bike"
  | "scooter"
  | "suv"
  | "patrol"
  | "supercar";

export const TRAFFIC_GLB_FILES: Record<
  Exclude<TrafficGlbSlot, "supercar">,
  string
> = {
  auto: "/models/cars/traffic-auto.glb",
  bus: "/models/cars/traffic-bus.glb",
  bike: "/models/cars/ride-bike.glb",
  scooter: "/models/cars/ride-scooter.glb",
  suv: "/models/cars/traffic-suv.glb",
  patrol: "/models/cars/traffic-patrol.glb",
};

export {
  TRAFFIC_VEHICLE_SPECS,
  type BorrowedVehicleSpec,
} from "./FleetDynamics";

export type LoadedTrafficAsset = {
  geometry: T.BufferGeometry;
  material: T.MeshStandardMaterial;
};

const patrolCache = new Map<string, Promise<LoadedTrafficAsset | null>>();
const loadedAssets = new Map<string, LoadedTrafficAsset>();

function slotToRegistryType(slot: TrafficGlbSlot): VehicleTypeId | null {
  if (slot === "suv") return "car";
  if (
    slot === "auto" ||
    slot === "bus" ||
    slot === "bike" ||
    slot === "scooter"
  )
    return slot;
  if (slot === "supercar") return "hero_car";
  return null;
}

function trafficAssetUrl(slot: TrafficGlbSlot) {
  if (slot === "supercar") return "/models/cars/hero-car-mobile.glb";
  return TRAFFIC_GLB_FILES[slot];
}

export function getLoadedTrafficAsset(
  slot: TrafficGlbSlot,
  _emptyRide = false,
): LoadedTrafficAsset | undefined {
  return loadedAssets.get(trafficAssetUrl(slot));
}

export function loadTrafficAsset(
  slot: TrafficGlbSlot,
  _emptyRide = false,
): Promise<LoadedTrafficAsset | null> {
  if (slot === "supercar") return Promise.resolve(null);
  const regType = slotToRegistryType(slot);
  if (regType && regType !== "hero_car") {
    return loadFromRegistry(slot, regType);
  }
  return loadPatrolAsset(trafficAssetUrl(slot));
}

function loadFromRegistry(
  slot: TrafficGlbSlot,
  regType: VehicleTypeId,
): Promise<LoadedTrafficAsset | null> {
  const url = trafficAssetUrl(slot);
  const existing = loadedAssets.get(url);
  if (existing) return Promise.resolve(existing);
  return vehicleModelRegistry
    .load(regType)
    .then((template) => {
      vehicleMaterialPool.refreshForType(regType, template);
      const mesh = template.meshList[0];
      if (!mesh) return null;
      const srcMat = Array.isArray(mesh.material)
        ? mesh.material[0]
        : mesh.material;
      const material = new T.MeshPhysicalMaterial({
        roughness: 0.36,
        metalness: 0.25,
        clearcoat: 0.72,
        clearcoatRoughness: 0.14,
        envMapIntensity: 1.25,
      });
      if (srcMat instanceof T.MeshStandardMaterial) {
        material.roughness = Math.min(0.75, Math.max(0.24, srcMat.roughness));
        material.metalness = Math.min(0.58, Math.max(0.14, srcMat.metalness));
        material.map = srcMat.map;
        material.metalnessMap = srcMat.metalnessMap;
        material.roughnessMap = srcMat.roughnessMap;
      }
      const asset: LoadedTrafficAsset = { geometry: mesh.geometry, material };
      loadedAssets.set(url, asset);
      return asset;
    })
    .catch(() => null);
}

// 7 vivid non-red clearcoat finishes for road/parked Ferrari 458 copies (keeping player's Rosso Corsa iconic!)
export const SUPERCAR_COLORS = [
  0xf2c400, // Giallo Modena Yellow
  0x1a56db, // Cobalt Blue
  0xf2f4f8, // Pearl White
  0x1a1e26, // Obsidian Black
  0xa8b2be, // Grigio Silver
  0xe85a1b, // Sunset Orange
  0x167a4b, // British Emerald
] as const;

// 3 distinct street colors for our consolidated Compact SUV fleet (Original Navy, Warm Bronze, Cool Glacier)
export const SUV_COLORS = [0xffffff, 0xffd6b0, 0xc8e4ff] as const;

// 5 vivid racing colors applied cleanly over the neutral white superbike base
export const BIKE_COLORS = [
  0xffffff, // Pearl Racing White
  0xff3b3b, // Ducati Corsa Red
  0x3288ff, // Yamaha Racing Blue
  0x28d870, // Kawasaki Emerald
  0xffcc28, // Giallo Racing Yellow
] as const;

export function trafficPaintTint(slot: TrafficGlbSlot, paintIndex: number) {
  const idx = Math.abs(paintIndex || 0);
  if (slot === "supercar") {
    return SUPERCAR_COLORS[Math.floor(idx / 4) % SUPERCAR_COLORS.length];
  }
  if (slot === "suv") {
    return SUV_COLORS[idx % SUV_COLORS.length];
  }
  if (slot === "bike") {
    return BIKE_COLORS[Math.floor(idx / 2) % BIKE_COLORS.length];
  }
  return 0xffffff;
}

// Dedicated fallback loader strictly for non-registry patrol GLB
function loadPatrolAsset(url: string): Promise<LoadedTrafficAsset | null> {
  const cached = patrolCache.get(url);
  if (cached) return cached;
  const task = (async () => {
    try {
      const { GLTFLoader } = await import(
        "three/examples/jsm/loaders/GLTFLoader.js"
      );
      const gltf = await new GLTFLoader().loadAsync(url);
      let mesh: T.Mesh | undefined;
      gltf.scene.traverse((o) => {
        if (!mesh && (o as T.Mesh).isMesh) mesh = o as T.Mesh;
      });
      if (!mesh) return null;
      const srcMat = Array.isArray(mesh.material)
        ? mesh.material[0]
        : mesh.material;
      const material = new T.MeshPhysicalMaterial({
        roughness: 0.36,
        metalness: 0.25,
        clearcoat: 0.72,
        clearcoatRoughness: 0.14,
        envMapIntensity: 1.25,
      });
      if (srcMat instanceof T.MeshStandardMaterial) {
        material.roughness = Math.min(0.75, Math.max(0.24, srcMat.roughness));
        material.metalness = Math.min(0.58, Math.max(0.14, srcMat.metalness));
        material.map = srcMat.map;
        material.metalnessMap = srcMat.metalnessMap;
        material.roughnessMap = srcMat.roughnessMap;
      }
      const asset = { geometry: mesh.geometry, material };
      loadedAssets.set(url, asset);
      return asset;
    } catch {
      return null;
    }
  })();
  patrolCache.set(url, task);
  void task.then((asset) => {
    if (!asset) patrolCache.delete(url);
  });
  return task;
}

// Window beltline bands (meters) for single-material enclosed traffic GLBs so Dante & Layla
// remain clearly visible through realistic tinted windows when driving borrowed vehicles.
const WINDOW_BANDS: Partial<Record<TrafficGlbSlot, [number, number]>> = {
  auto: [1.02, 1.58],
  bus: [1.55, 2.66],
  suv: [1.085, 1.59],
  patrol: [1.14, 1.66],
};

function applyTintedGlassWindow(
  mat: T.MeshStandardMaterial,
  slot: TrafficGlbSlot,
  minY: number,
  maxY: number,
) {
  // Front and rear glazing taper towards the roof. Keep the sills,
  // B-pillars and the outermost edge of the frame opaque.
  const [front, rear, topFront, topRear, divider] = {
    bus: [-4.78, 4.78, -4.78, 4.78, 1.5],
    auto: [-1.09, 1.2, -0.88, 1.13, 0],
    suv: [-1.12, 1.74, -0.38, 1.39, 0.41],
    patrol: [-1.16, 1.8, -0.4, 1.46, 0.43],
    supercar: [-1.05, 1.5, -0.2, 0.9, 0.35],
    bike: [0, 0, 0, 0, 0],
    scooter: [0, 0, 0, 0, 0],
  }[slot].map((n) => n.toFixed(3));
  mat.transparent = true;
  mat.depthWrite = true;
  const prev = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => prevKey() + slot + `-glass-${minY}-${maxY}`;
  mat.onBeforeCompile = function (shader, renderer) {
    prev.call(this, shader, renderer);
    shader.vertexShader =
      "varying vec3 gdWindow;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\ngdWindow = position;",
      );
    shader.fragmentShader =
      "varying vec3 gdWindow;\n" +
      shader.fragmentShader.replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float gdWinY=gdWindow.y;
        float t=(gdWinY-${minY.toFixed(3)})/${(maxY - minY).toFixed(3)};
        float z=gdWindow.z;
        bool post=abs(z-${divider})<.035 && abs(gdWindow.x)>.45;
        if(t>0. && t<1. && z>mix(${front},${topFront},t) && z<mix(${rear},${topRear},t) && !post){
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.062,.12,.18),.58);
          diffuseColor.a=.34;
        }`,
      );
  };
  mat.needsUpdate = true;
}

function buildBorrowedVehicleMeshFromAsset(
  slot: Exclude<TrafficGlbSlot, "supercar">,
  asset: LoadedTrafficAsset,
  paintIndex = 0,
  variantId?: string,
): T.Group {
  const group = new T.Group();
  group.name = "BorrowedVehicle-" + slot;
  const regType = slotToRegistryType(slot);
  const band = WINDOW_BANDS[slot];
  let mat: T.Material;
  let sharedPoolMat = false;
  let resolvedVariantId = variantId;

  if (regType && regType !== "hero_car") {
    const variants = VEHICLE_CONFIGS[regType].variants;
    resolvedVariantId =
      variantId && variants.some((v) => v.id === variantId)
        ? variantId
        : variants[Math.abs(paintIndex || 0) % variants.length].id;
    vehicleMaterialPool.buildAll(vehicleModelRegistry);
    const cached = vehicleMaterialPool.get(regType, resolvedVariantId);
    if (cached?.primary) {
      mat = cached.primary;
      sharedPoolMat = true;
    } else {
      const fallback = new T.MeshStandardMaterial({
        color: trafficPaintTint(slot, paintIndex),
        map: asset.material.map,
        metalnessMap: asset.material.metalnessMap,
        roughnessMap: asset.material.roughnessMap,
        roughness: asset.material.roughness,
        metalness: asset.material.metalness,
      });
      if (band) applyTintedGlassWindow(fallback, slot, band[0], band[1]);
      mat = fallback;
    }
  } else {
    const fallback = new T.MeshStandardMaterial({
      color: trafficPaintTint(slot, paintIndex),
      map: asset.material.map,
      metalnessMap: asset.material.metalnessMap,
      roughnessMap: asset.material.roughnessMap,
      roughness: asset.material.roughness,
      metalness: asset.material.metalness,
    });
    if (band) applyTintedGlassWindow(fallback, slot, band[0], band[1]);
    mat = fallback;
  }

  // Split wheels ONCE per vehicle slot (cached, never mutating asset.geometry)
  // and bind unmodified base GLB material `asset.material` to extracted wheels so
  // tires & rims stay 100% untinted with zero GLSL body-paint shader clash.
  const split = splitVehicleWheels(slot, asset.geometry);
  const { chassisMesh, wheels } = attachSplitWheelMeshes(
    group,
    split,
    mat,
    asset.material,
    {
      scale: 1,
      sharedChassisMaterial: sharedPoolMat,
      renderOrder:
        band || (mat instanceof T.MeshPhysicalMaterial && mat.transparent)
          ? 2
          : undefined,
    },
  );
  group.userData.bodyMat = mat;
  group.userData.bodyMesh = chassisMesh;
  group.userData.wheels = wheels;
  group.userData.variantId = resolvedVariantId;
  if(slot==="bike"||slot==="auto"){
    // Small contact hardware absent from the baked street models.
    const bar=new T.InstancedMesh(new T.CylinderGeometry(1,1,1,10),new T.MeshStandardMaterial({color:0x24282d,metalness:.45,roughness:.56}),3);
    const part=new T.Object3D();
    function rail(i:number,y:number,z:number,width:number,r:number){
      part.position.set(0,y,z);part.rotation.z=Math.PI/2;
      part.scale.set(r,width,r);part.updateMatrix();bar.setMatrixAt(i,part.matrix);
    }
    if(slot==="bike"){
      rail(0,.269,-.035,.56,.016);rail(1,.227,.455,.66,.016);
      bar.count=2;
    }else{
      rail(0,.87,-.61,.54,.019);
      part.rotation.z=0;part.position.set(0,.765,-.61);
      part.scale.set(.026,.21,.026);part.updateMatrix();bar.setMatrixAt(1,part.matrix);
      bar.count=2;
    }
    group.add(bar);
  }

  // Working front LED headlights & rear brake lights on every player-driven borrowed vehicle
  const bus = slot === "bus";
  const bike = slot === "bike" || slot === "scooter";
  const auto = slot === "auto";
  const backZ = bus
    ? 4.67
    : bike
      ? 0.94
      : auto
        ? 1.24
        : slot === "patrol"
          ? 2.16
          : 2.1;
  const frontZ = bus ? -4.65 : bike ? -0.83 : auto ? -1.16 : -(backZ - 0.045);
  const headY = bus
    ? 0.72
    : bike
      ? slot === "scooter"
        ? 0.84
        : 0.78
      : auto
        ? 0.72
        : 0.76;
  const brakeY = bus ? 1.08 : bike ? 0.76 : auto ? 0.62 : 0.78;

  const headMat = auto || slot==='bike' ? null : new T.MeshBasicMaterial({
    color: 0xfff5d6,
    toneMapped: false,
  });
  const brakeMat = new T.MeshBasicMaterial({
    color: 0xff261b,
    toneMapped: false,
  });
  const headGroup = new T.Group();
  const brakeGroup = new T.Group();
  if (bike) {
    if(headMat){const h = new T.Mesh(new T.BoxGeometry(0.16, 0.14, 0.05), headMat);
    h.position.set(0, headY, frontZ);
    headGroup.add(h);}
    const b = new T.Mesh(new T.BoxGeometry(0.14, 0.11, 0.05), brakeMat);
    b.position.set(0, brakeY, backZ);
    brakeGroup.add(b);
  } else {
    const hSide = bus ? 0.94 : auto ? 0.42 : 0.66;
    const bSide = bus ? 1.02 : auto ? 0.46 : 0.64;
    for (const s of [-1, 1]) {
      if(headMat){const h = new T.Mesh(
        new T.BoxGeometry(bus ? 0.28 : auto ? 0.16 : 0.3, 0.12, 0.05),
        headMat,
      );
      h.position.set(s * hSide, headY, frontZ);
      headGroup.add(h);}
      const b = new T.Mesh(
        new T.BoxGeometry(bus || auto ? 0.16 : 0.38, 0.13, 0.05),
        brakeMat,
      );
      b.position.set(s * bSide, brakeY, backZ);
      brakeGroup.add(b);
    }
  }
  headGroup.visible = false;
  brakeGroup.visible = false;
  group.add(headGroup, brakeGroup);
  group.userData.headLights = headGroup;
  group.userData.brakeLights = brakeGroup;

  if (slot === "bus") {
    const boardTex = texture(512, 128, (c) => {
      c.fillStyle = "#101912";
      c.fillRect(0, 0, 512, 128);
      c.fillStyle = "#ffc648";
      c.font = "bold 59px Arial";
      c.textAlign = "center";
      c.fillText("BMTC   •   335E", 256, 57, 491);
      c.fillStyle = "#faedaf";
      c.font = "bold 45px Arial";
      c.fillText("ಬೆಂಗಳೂರು   BENGALURU", 256, 111, 482);
    });
    const boardMat = new T.MeshBasicMaterial({
      map: boardTex,
      toneMapped: false,
    });
    for (const s of [-1, 1]) {
      const board = new T.Mesh(new T.PlaneGeometry(2.15, 0.46), boardMat);
      board.position.set(0, 2.74, s * 4.69);
      if (s < 0) board.rotation.y = Math.PI;
      group.add(board);
    }
  } else if (slot === "patrol") {
    const redMat = new T.MeshBasicMaterial({
      color: 0xff2233,
      toneMapped: false,
    });
    const blueMat = new T.MeshBasicMaterial({
      color: 0x2277ff,
      toneMapped: false,
    });
    const leftBar = new T.Mesh(new T.BoxGeometry(0.36, 0.11, 0.16), redMat);
    leftBar.position.set(-0.36, 2.02, 0);
    const rightBar = new T.Mesh(new T.BoxGeometry(0.36, 0.11, 0.16), blueMat);
    rightBar.position.set(0.36, 2.02, 0);
    group.add(leftBar, rightBar);
  }
  return group;
}

export function createBorrowedVehicleMeshSync(
  slot: TrafficGlbSlot,
  paintIndex = 0,
  variantId?: string,
): T.Group | null {
  if (slot === "supercar") return null;
  const asset = getLoadedTrafficAsset(slot);
  if (!asset) return null;
  return buildBorrowedVehicleMeshFromAsset(slot, asset, paintIndex, variantId);
}

export async function createBorrowedVehicleMesh(
  slot: TrafficGlbSlot,
  paintIndex = 0,
  variantId?: string,
): Promise<T.Group | null> {
  if (slot === "supercar") {
    const hex = "#" + trafficPaintTint("supercar", paintIndex).toString(16).padStart(6, "0");
    const built = await parkedHeroModel(hex, false, true);
    if (!built) return null;
    const group = new T.Group();
    group.name = "BorrowedVehicle-supercar";
    group.add(built.group);
    group.userData.releaseHero = built.release;
    group.userData.wheels = built.wheels;
    built.group.traverse((o) => {
      if (!(o instanceof T.Mesh)) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (m instanceof T.MeshPhysicalMaterial && /Body_Color/i.test(m.name)) {
          group.userData.bodyMat = m;
        }
      }
    });
    const headMat = new T.MeshBasicMaterial({ color: 0xfff5d6, toneMapped: false });
    const brakeMat = new T.MeshBasicMaterial({ color: 0xff261b, toneMapped: false });
    const headGroup = new T.Group();
    const brakeGroup = new T.Group();
    for (const s of [-1, 1]) {
      const h = new T.Mesh(new T.BoxGeometry(0.26, 0.1, 0.05), headMat);
      h.position.set(s * 0.65, 0.6, -2.06);
      headGroup.add(h);
      const b = new T.Mesh(new T.BoxGeometry(0.28, 0.12, 0.05), brakeMat);
      b.position.set(s * 0.66, 0.78, 2.09);
      brakeGroup.add(b);
    }
    headGroup.visible = false;
    brakeGroup.visible = false;
    group.add(headGroup, brakeGroup);
    group.userData.headLights = headGroup;
    group.userData.brakeLights = brakeGroup;
    return group;
  }
  const asset = getLoadedTrafficAsset(slot) ?? (await loadTrafficAsset(slot));
  if (!asset) return null;
  return buildBorrowedVehicleMeshFromAsset(slot, asset, paintIndex, variantId);
}

export function selectTrafficGlbSlot(v: Driver): TrafficGlbSlot {
  if (v.role === "patrol") return "patrol";
  if (v.role === "rival") return "supercar";
  if (v.role === "boss" || v.role === "escort" || v.role === "tail")
    return "suv";
  if (v.kind === "bus") return "bus";
  if (v.kind === "auto") return "auto";
  const paintIdx = Math.abs(v.paint || 0);
  if (v.kind === "bike") return paintIdx % 2 === 0 ? "bike" : "scooter";
  // 3 colored SUV variants (0, 1, 2) + 7-color primary supercar copies (3)
  return paintIdx % 4 === 3 ? "supercar" : "suv";
}

export function upcomingTurnSide(v: Driver): -1 | 0 | 1 {
  if (v.parked || !v.path?.length) return 0;
  const next = v.path[Math.min(v.index + 1, v.path.length - 1)];
  if (!next) return 0;
  const distToTurn = next.at - v.at;
  if (distToTurn < -1 || distToTurn > 18) return 0;
  const after = v.path[Math.min(v.index + 2, v.path.length - 1)];
  const targetYaw = after && after !== next ? after.yaw : next.yaw;
  const delta = angle(targetYaw - v.yaw);
  if (Math.abs(delta) < 0.34) return 0;
  return delta > 0 ? 1 : -1;
}

const rubber = 0x17191b,
  glass = 0x294051,
  chrome = 0xb3b9bb,
  white = 0xedeee0,
  blue = 0x1668a3,
  green = 0x17844c,
  gold = 0xf5b526;
const paint = [0xf0ece3, 0x9da9b6, 0x9f2924, 0x226894, 0x464451];
function body(kind: Kind, colour: number, parked = false) {
  const parts: T.BufferGeometry[] = [];
  function part(
    geo: T.BufferGeometry,
    col: number,
    x: number,
    y: number,
    z: number,
  ) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    const n = g.attributes.position.count,
      c = new T.Color(col),
      data = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(data, i * 3);
    g.setAttribute("color", new T.BufferAttribute(data, 3));
    parts.push(g.translate(x, y, z));
  }
  function box(
    col: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    r = 0,
    tilt = 0,
  ) {
    const shape = r
      ? new RoundedBoxGeometry(w, h, d, 1, r)
      : new T.BoxGeometry(w, h, d);
    part(shape.rotateX(tilt), col, x, y, z);
  }
  function round(
    col: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) {
    part(new T.SphereGeometry(1, 9, 6).scale(w, h, d), col, x, y, z);
  }
  function wheel(x: number, z: number, r: number, w: number) {
    for (const [rad, width, col] of [
      [r, w, rubber],
      [r * 0.62, w + 0.014, chrome],
      [r * 0.34, w + 0.022, 0x555863],
    ])
      part(
        new T.CylinderGeometry(rad, rad, width, 12).rotateZ(Math.PI / 2),
        col,
        x,
        r,
        z,
      );
  }
  function human(x: number, y: number, z: number, helmet = false) {
    const skin = 0x995534,
      shirt = helmet ? colour : 0xb9d3df;
    box(shirt, x, y, z, 0.405, 0.52, 0.25, 0.065);
    round(skin, x, y + 0.36, z - 0.025, 0.12, 0.155, 0.13);
    round(
      helmet ? 0x1e2635 : 0x211817,
      x,
      y + 0.438,
      z - 0.015,
      helmet ? 0.158 : 0.13,
      helmet ? 0.156 : 0.09,
      helmet ? 0.17 : 0.135,
    );
    if (helmet) box(glass, x, y + 0.37, z - 0.16, 0.258, 0.08, 0.05, 0.02);
    else
      for (const s of [-1, 1])
        box(0x281915, x + s * 0.046, y + 0.37, z - 0.15, 0.022, 0.017, 0.01);
    for (const s of [-1, 1]) {
      box(
        shirt,
        x + s * 0.214,
        y + 0.035,
        z - 0.085,
        0.098,
        0.22,
        0.195,
        0.03,
        0.45,
      );
      box(skin, x + s * 0.22, y - 0.01, z - 0.26, 0.076, 0.08, 0.23, 0.025);
    }
  }
  if (kind === "bus") {
    // Locally styled two-door, right-hand drive city bus. Open front glazing
    // exposes the driver, controls and handrails without sorting alpha layers.
    for (const s of [-1, 1]) {
      wheel(s * 1.03, -2.93, 0.46, 0.32);
      wheel(s * 1.03, 2.95, 0.46, 0.32);
    }
    box(blue, 0, 0.93, 0, 2.44, 1.08, 9.35, 0.13);
    box(white, 0, 1.57, 0, 2.45, 0.59, 9.32);
    box(0x115384, 0, 1.31, 0, 2.46, 0.11, 9.36);
    box(glass, 0, 2.27, 0.74, 2.38, 1.08, 7.78);
    box(white, 0, 2.94, 0, 2.45, 0.37, 9.38, 0.115);
    box(0xb4c2c9, 0, 3.2, 0.4, 1.7, 0.25, 3.7, 0.08);
    box(0x1c2931, 0, 2.19, -3.17, 2.28, 1.14, 0.09);
    box(rubber, 0, 1.79, -4.36, 2.22, 0.12, 0.55);
    box(rubber, 0.61, 2.08, -3.55, 0.52, 0.73, 0.16, 0.06);
    box(rubber, 0.61, 1.89, -4.22, 0.09, 0.36, 0.09, 0, -0.46);
    human(0.61, 2.07, -3.78);
    box(0x233744, 0, 1.04, -4.684, 1.14, 0.29, 0.032);
    for (let row = 0; row < 3; row++)
      box(chrome, 0, 0.96 + row * 0.08, -4.705, 1.09, 0.019, 0.014);
    box(rubber, 0, 0.53, -4.676, 2.29, 0.135, 0.08);
    box(rubber, 0, 1.85, -4.68, 2.39, 0.07, 0.063);
    box(rubber, 0, 2.31, -4.65, 0.045, 0.94, 0.05);
    for (const side of [-1, 1]) {
      part(
        new T.BoxGeometry(0.87, 0.024, 0.03).rotateZ(0.11),
        rubber,
        side * 0.59,
        1.94,
        -4.7,
      );
      box(gold, side * 1.06, 1.15, -4.685, 0.14, 0.072, 0.04);
      box(gold, side * 1.235, 1.43, 0, 0.018, 0.054, 9.06);
      box(rubber, side * 1.24, 2.48, -4.43, 0.2, 0.04, 0.048);
    }
    part(
      new T.TorusGeometry(0.202, 0.024, 5, 14).rotateX(-0.87),
      rubber,
      0.61,
      2.02,
      -4.16,
    );
    box(gold, -0.45, 2.22, -3.86, 0.035, 1.17, 0.04);
    for (const s of [-1, 1]) {
      for (let n = 0; n < 9; n++)
        box(white, 1.19 * s, 2.27, -4.55 + n * 1.14, 0.075, 1.16, 0.087);
      box(rubber, s * 1.32, 2.32, -4.43, 0.185, 0.42, 0.115, 0.048);
      box(white, s * 0.89, 0.97, -4.682, 0.45, 0.195, 0.055, 0.035);
      box(0xc72a19, s * 1.055, 1.17, 4.67, 0.17, 0.5, 0.04);
      for (let j = 0; j < 8; j++)
        box(0x728e99, s * 1.2, 2.52, -3.38 + j * 1.14, 0.021, 0.025, 1.06);

      box(0xffb426, 0, 0.74, s * 4.69, 0.55, 0.16, 0.026);
    }
    for (const z of [-3.43, 2.08]) {
      box(glass, -1.231, 1.63, z, 0.026, 2.24, 1.03);
      box(rubber, -1.252, 1.63, z, 0.03, 2.25, 0.052);
    }
    for (let j = 0; j < 5; j++)
      box(rubber, 0, 0.94 + j * 0.068, 4.688, 1.56, 0.032, 0.025);
  } else if (kind === "auto") {
    box(green, 0, 0.58, 0, 1.37, 0.59, 2.3, 0.17);
    box(gold, 0, 1.73, 0.08, 1.45, 0.27, 2.29, 0.12);
    box(gold, 0, 1.27, 1.065, 1.39, 0.94, 0.13, 0.05);
    box(glass, 0, 1.39, 1.14, 1.02, 0.36, 0.04);
    box(glass, 0, 1.26, -0.985, 1.23, 0.7, 0.06, 0, 0.26);
    box(rubber, 0, 1, 0.62, 1.27, 0.51, 0.32, 0.09);
    if (!parked) human(0, 1.01, -0.36);
    for (const s of [-1, 1]) {
      wheel(s * 0.62, 0.73, 0.248, 0.186);
      box(gold, s * 0.63, 1.27, -0.98, 0.073, 0.8, 0.08, 0, 0.26);
      box(gold, s * 0.61, 1.27, 0.21, 0.055, 0.84, 0.055);
      box(white, s * 0.44, 0.64, -1.16, 0.18, 0.16, 0.035, 0.02);
      box(0xc93415, s * 0.53, 0.64, 1.16, 0.116, 0.22, 0.041);
    }
    wheel(0, -0.94, 0.26, 0.19);
    box(gold, 0, 0.64, 1.173, 0.42, 0.12, 0.014);
  } else if (kind === "bike") {
    wheel(0, -0.65, 0.292, 0.124);
    wheel(0, 0.65, 0.292, 0.139);
    box(chrome, 0, 0.54, -0.59, 0.1, 0.63, 0.114, 0, 0.21);
    box(rubber, 0, 0.53, 0, 0.35, 0.45, 1.14, 0.088);
    box(colour, 0, 0.75, -0.29, 0.4, 0.29, 0.56, 0.11);
    box(rubber, 0, 0.75, 0.33, 0.39, 0.12, 0.82, 0.05);
    box(white, 0, 0.81, -0.711, 0.212, 0.18, 0.07, 0.03);
    box(0xdb2716, 0, 0.76, 0.817, 0.2, 0.106, 0.05);
    for (const s of [-1, 1]) {
      box(0x212736, s * 0.2, 0.66, 0.08, 0.14, 0.25, 0.47, 0.06);
      box(0x212736, s * 0.2, 0.47, -0.081, 0.13, 0.42, 0.15, 0.046);
      box(chrome, s * 0.26, 0.39, 0.37, 0.077, 0.084, 0.71);
    }
    human(0, 1.108, 0.04, true);
    box(rubber, 0, 1.048, -0.36, 0.697, 0.063, 0.091);
  } else {
    box(colour, 0, 0.662, 0, 1.799, 0.744, 4.09, 0.208);
    box(glass, 0, 1.129, 0.14, 1.59, 0.643, 2.43, 0.25);
    box(colour, 0, 1.428, 0.14, 1.54, 0.135, 1.95, 0.065);
    box(glass, 0, 1.15, -1.091, 1.48, 0.77, 0.09, 0, 0.74);
    box(rubber, 0, 0.477, -2.043, 1.24, 0.194, 0.038);
    for (const s of [-1, 1]) {
      for (const z of [-1.31, 1.325]) wheel(0.791 * s, z, 0.327, 0.245);
      box(colour, 0.793 * s, 1.17, 0.18, 0.049, 0.554, 0.094);
      box(colour, s * 0.91, 1.04, -0.801, 0.21, 0.133, 0.15, 0.04);
      box(white, s * 0.61, 0.754, -2.033, 0.42, 0.14, 0.061, 0.022);
      box(0x99201d, s * 0.633, 0.779, 2.039, 0.43, 0.155, 0.06, 0.027);
      box(white, 0, 0.59, 2.053 * s, 0.491, 0.126, 0.018);
    }
  }
  const model = mergeGeometries(parts);
  parts.forEach((g) => g.dispose());
  return model;
}

const max = 64;
export const mobileLimit = {
  Potato: 6,
  Low: 12,
  Medium: 18,
  High: 22,
  Ultra: 26,
} as const;
export class Traffic {
  readonly flow: TrafficFlow;
  readonly root = new T.Group();
  private models: T.InstancedMesh[] = [];
  private glbModels: Partial<Record<string, T.InstancedMesh>> = {};
  private supercarBatches?: {
    paint: T.InstancedMesh;
    glass: T.InstancedMesh;
    trim: T.InstancedMesh;
  };
  private pending = new Set<string>();
  private retries = new Map<string, number>();
  private drivers: TrafficDrivers;
  private live = true;
  stopLoading() {
    this.live = false;
    this.drivers.dispose();
  }
  private batches: T.InstancedMesh[] = [];
  private bulbs: T.InstancedMesh;
  private poles: T.InstancedMesh;
  private boards: T.InstancedMesh;
  private brake: T.InstancedMesh;
  private shadow: T.InstancedMesh;
  private lean = new T.Matrix4();
  private matrix = new T.Matrix4();
  private colour = new T.Color();
  private acc = 0;
  private lastX = Infinity;
  private lastZ = 0;
  constructor(parent: T.Group, roads: Streets) {
    this.flow = new TrafficFlow(roads);
    this.root.name = "Bengaluru traffic";
    parent.add(this.root);
    this.drivers = new TrafficDrivers(this.root);
    const make = (
      name: string,
      geometry: T.BufferGeometry,
      material: T.Material,
      count = max,
    ) => {
      const m = new T.InstancedMesh(geometry, material, count);
      m.name = name;
      m.count = 0;
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(T.DynamicDrawUsage);
      this.root.add(m);
      this.batches.push(m);
      return m;
    };
    const shell = new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.55,
      metalness: 0.12,
    });
    damageMaterial(shell);
    for (const [i, k] of [
      ...kinds,
      "car" as const,
      "car" as const,
      "auto" as const,
      "car" as const,
      "car" as const,
      "car" as const,
    ].entries()) {
      const geo = body(
        k,
        i === 7
          ? 0x161823
          : i === 8
            ? 0xadbccd
            : i === 9
              ? 0x22212a
              : paint[i % 5],
        i === 6,
      );
      if (i === 9) geo.scale(1.04, 1.26, 1.09);
      geo.setAttribute(
        "gdHit",
        new T.InstancedBufferAttribute(new Float32Array(max * 8), 4).setUsage(
          T.DynamicDrawUsage,
        ),
      );
      this.models.push(make(k, geo, shell, max * 2));
    }
    const display = texture(512, 128, (c) => {
      c.fillStyle = "#101912";
      c.fillRect(0, 0, 512, 128);
      c.fillStyle = "#ffc648";
      c.font = "bold 59px Arial";
      c.textAlign = "center";
      c.fillText("BMTC   •   335E", 256, 57, 491);
      c.fillStyle = "#faedaf";
      c.font = "bold 45px Arial";
      c.fillText("ಬೆಂಗಳೂರು   BENGALURU", 256, 111, 482);
    });
    this.boards = make(
      "BMTC displays",
      new T.PlaneGeometry(2.15, 0.46),
      new T.MeshBasicMaterial({ map: display, toneMapped: false }),
      max * 2,
    );
    const basic = new T.MeshBasicMaterial({ toneMapped: false });
    this.bulbs = make(
      "Signal lenses",
      new T.CylinderGeometry(0.147, 0.147, 0.089, 10).rotateX(Math.PI / 2),
      basic,
      240,
    );
    this.poles = make(
      "Signal posts",
      new T.BoxGeometry(),
      new T.MeshLambertMaterial(),
      160,
    );
    this.brake = make(
      "Brake lamps",
      new T.BoxGeometry(1, 1, 1),
      basic,
      max * 8,
    );
    this.shadow = make(
      "Tyre shadows",
      new T.PlaneGeometry().rotateX(-Math.PI / 2),
      new T.MeshBasicMaterial({
        color: 0x100e17,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      }),
      max * 2,
    );
    this.requestModel = (slot, emptyRide = false) => {
      const key =
        slot === "supercar"
          ? "supercar"
          : emptyRide
            ? "empty-" + slot
            : slot;
      if (
        !this.live ||
        this.pending.size >= 4 ||
        this.pending.has(key) ||
        this.flow.time < (this.retries.get(key) ?? 0)
      )
        return;
      this.pending.add(key);
      if (slot === "supercar") {
        void loadTrafficHero().then((layers) => {
          this.pending.delete(key);
          if (!this.live) return;
          if (!layers) {
            this.retries.set(key, this.flow.time + 20);
            return;
          }
          const wrap = (
            name: string,
            srcGeo: T.BufferGeometry,
            srcMat: T.Material,
          ) => {
            const geo = srcGeo.clone();
            geo.setAttribute(
              "gdHit",
              new T.InstancedBufferAttribute(
                new Float32Array(max * 8),
                4,
              ).setUsage(T.DynamicDrawUsage),
            );
            const mat = srcMat.clone();
            damageMaterial(mat as T.MeshStandardMaterial);
            return make(name, geo, mat, max * 2);
          };
          const paintBatch = wrap(
            "glb-supercar-paint",
            layers.paintGeo,
            layers.paintMat,
          );
          const glassBatch = wrap(
            "glb-supercar-glass",
            layers.glassGeo,
            layers.glassMat,
          );
          glassBatch.renderOrder = 2;
          const trimBatch = wrap(
            "glb-supercar-trim",
            layers.trimGeo,
            layers.trimMat,
          );
          this.supercarBatches = {
            paint: paintBatch,
            glass: glassBatch,
            trim: trimBatch,
          };
        });
        return;
      }
      void loadTrafficAsset(slot, emptyRide).then((asset) => {
        this.pending.delete(key);
        if (!this.live) return;
        if (!asset) {
          this.retries.set(key, this.flow.time + 20);
          return;
        }
        const geo = asset.geometry.clone();
        geo.setAttribute(
          "gdHit",
          new T.InstancedBufferAttribute(new Float32Array(max * 8), 4).setUsage(
            T.DynamicDrawUsage,
          ),
        );
        const mat = asset.material.clone();
        damageMaterial(mat);
        const band = WINDOW_BANDS[slot];
        if (band) applyTintedGlassWindow(mat, slot, band[0], band[1]);
        const mesh = make("glb-" + key, geo, mat, max * 2);
        if (band) mesh.renderOrder = 2;
        this.glbModels[key] = mesh;
      });
    };
  }
  private requestModel: (slot: TrafficGlbSlot, emptyRide?: boolean) => void;
  private push(
    m: T.InstancedMesh,
    x: number,
    y: number,
    z: number,
    yaw: number,
    w = 1,
    h = 1,
    d = 1,
    col?: number,
    roll = 0,
    pitch = 0,
  ) {
    if (m.count >= m.instanceMatrix.count) return;
    const mat = this.matrix.makeRotationY(-yaw),
      e = mat.elements;
    e[0] *= w;
    e[2] *= w;
    e[5] = h;
    e[8] *= d;
    e[10] *= d;
    if (pitch) mat.multiply(this.lean.makeRotationX(pitch));
    if (roll) mat.multiply(this.lean.makeRotationZ(roll));
    mat.setPosition(x, y, z);
    if (col !== undefined) m.setColorAt(m.count, this.colour.setHex(col));
    m.setMatrixAt(m.count++, mat);
  }
  private drawCar(v: Driver, useGlb: boolean, distToPlayer = 0) {
    const { x, z, yaw, kind } = v;
    const glbSlot = selectTrafficGlbSlot(v);
    const lean = (v.motion?.lean ?? 0) + (v.motion?.fall ?? 0);
    const d = v.dent;
    const dentScale =
      kind === "bus"
        ? 2.15
        : kind === "bike"
          ? 0
          : kind === "auto"
            ? 1.27
            : 1.17;
    let usedGlb = false;

    if (useGlb && glbSlot === "supercar") {
      const sc = this.supercarBatches;
      if (sc) {
        usedGlb = true;
        const paintHex = trafficPaintTint("supercar", v.paint);
        for (const [layer, col] of [
          [sc.paint, paintHex],
          [sc.glass, undefined],
          [sc.trim, undefined],
        ] as const) {
          const dents = layer.geometry.getAttribute("gdHit");
          dents.setXYZW(
            layer.count,
            d?.x ?? 0,
            d?.z ?? 0,
            d?.level ?? 0,
            dentScale,
          );
          dents.needsUpdate = true;
          this.push(
            layer,
            x,
            (v.y ?? 0) + 0.03,
            z,
            yaw,
            1,
            1,
            1,
            col,
            lean,
            v.pitch,
          );
        }
      } else {
        this.requestModel("supercar", false);
      }
    }

    if (!usedGlb) {
      const emptyRide =
        glbSlot === "bike" || glbSlot === "scooter";
      const glbKey = emptyRide ? "empty-" + glbSlot : glbSlot;
      const glbMesh =
        useGlb && glbSlot !== "supercar" ? this.glbModels[glbKey] : undefined;
      if (useGlb && glbSlot !== "supercar" && !glbMesh)
        this.requestModel(glbSlot, emptyRide);
      const idx =
        v.role === "patrol"
          ? 0
          : v.role && v.role !== "pace"
            ? v.role === "tail"
              ? 8
              : v.role === "rival"
                ? 7
                : 9
            : v.parked && kind === "auto"
              ? 6
              : kind === "car"
                ? [0, 4, 5][v.paint % 3]
                : kinds.indexOf(kind);
      const targetMesh = glbMesh ?? this.models[idx];
      usedGlb = !!glbMesh;
      const dents = targetMesh.geometry.getAttribute("gdHit");
      dents.setXYZW(
        targetMesh.count,
        d?.x ?? 0,
        d?.z ?? 0,
        d?.level ?? 0,
        dentScale,
      );
      dents.needsUpdate = true;
      const regType: VehicleTypeId | undefined =
        glbSlot === "suv"
          ? "car"
          : glbSlot === "bus" ||
              glbSlot === "auto" ||
              glbSlot === "bike" ||
              glbSlot === "scooter"
            ? glbSlot
            : undefined;
      const regVariant =
        regType && v.variantId
          ? getVariantSpec(regType, v.variantId)
          : undefined;
      const instTint = glbMesh
        ? regVariant &&
          regVariant.textureModeOverride !== "preserve_original" &&
          (glbSlot === "bike" || glbSlot === "scooter" || glbSlot === "suv")
          ? new T.Color(regVariant.primary).getHex()
          : trafficPaintTint(glbSlot, v.paint)
        : undefined;
      this.push(
        targetMesh,
        x,
        (v.y ?? 0) + (glbMesh ? 0.03 : 0.046),
        z,
        yaw,
        1,
        1,
        1,
        instTint,
        lean,
        v.pitch,
      );
    }
    const glbMesh = usedGlb;
    const openVehicle =
      glbSlot === "bike" || glbSlot === "scooter" || glbSlot === "auto";
    const driverCullDist = openVehicle
      ? DRIVER_LOD_CONFIG.openCullMeters
      : DRIVER_LOD_CONFIG.enclosedCullMeters;
    if (
      glbMesh &&
      !v.parked &&
      !v.driverEjected &&
      distToPlayer <= driverCullDist
    ) {
      this.drivers.add(v, glbSlot, lean);
    }
    const bus = kind === "bus",
      bike = kind === "bike",
      auto = kind === "auto";
    const back = bus
      ? 4.67
      : bike
        ? 0.94
        : auto
          ? 1.24
          : glbSlot === "patrol"
            ? 2.16
            : 2.1;
    const front = bus ? 4.65 : bike ? 0.83 : auto ? 1.16 : back - 0.045;
    const sin = Math.sin(yaw),
      cos = Math.cos(yaw);
    const baseY = (v.y ?? 0) + 0.046;
    this.push(
      this.shadow,
      x,
      (v.y ?? 0) + 0.068,
      z,
      yaw,
      bus ? 2.48 : bike ? 0.64 : auto ? 1.34 : 1.85,
      1,
      back * 1.94,
    );
    // Illuminated BMTC Kannada/English route board on bus forehead & rear
    if (bus)
      for (const s of [-1, 1])
        this.push(
          this.boards,
          x - sin * s * 4.69,
          (v.y ?? 0) + (glbMesh ? 2.74 : 2.877),
          z + cos * s * 4.69,
          yaw + (s < 0 ? Math.PI : 0),
        );

    // Moving vehicle headlights (warm LEDs — crisp at dusk/night, subtle daytime DRLs)
    if (!v.parked) {
      const headY =
        baseY +
        (bus
          ? 0.72
          : bike
            ? glbSlot === "scooter"
              ? 0.84
              : 0.78
            : auto
              ? 0.72
              : glbSlot === "supercar"
                ? 0.58
                : 0.76);
      if (bike) {
        this.push(
          this.brake,
          x + sin * front,
          headY,
          z - cos * front,
          yaw,
          0.16,
          0.14,
          0.05,
          0xfff6d8,
        );
      } else {
        const hSide = bus ? 0.94 : auto ? 0.42 : 0.66;
        for (const s of [-1, 1]) {
          this.push(
            this.brake,
            x + sin * front + cos * hSide * s,
            headY,
            z - cos * front + sin * hSide * s,
            yaw,
            bus ? 0.28 : auto ? 0.16 : 0.3,
            0.12,
            0.05,
            0xfff5d4,
          );
        }
      }
    }

    // Bright red brake lights when stopping/slowing
    if (v.brake)
      for (const s of [-1, 1]) {
        const side =
          (bus ? 1.02 : bike ? 0.048 : auto ? 0.46 : 0.64) * s - lean * 0.77;
        this.push(
          this.brake,
          x - sin * back + cos * side,
          baseY + (bus ? 1.08 : auto ? 0.62 : 0.78),
          z + cos * back + sin * side,
          yaw,
          bus || auto || bike ? 0.14 : 0.38,
          0.13,
          0.05,
          0xff2d1e,
        );
      }

    // Blinking amber turn indicators when approaching a junction turn (~2.2 Hz)
    const turnSide = upcomingTurnSide(v);
    if (turnSide && Math.floor(this.flow.time * 4.4) % 2 === 0) {
      const indX = (bus ? 1.12 : bike ? 0.24 : auto ? 0.56 : 0.76) * turnSide;
      const indY = baseY + (bus ? 0.85 : auto ? 0.68 : 0.72);
      for (const zOff of [-back, front]) {
        this.push(
          this.brake,
          x + sin * zOff + cos * indX,
          indY,
          z - cos * zOff + sin * indX,
          yaw,
          0.13,
          0.11,
          0.06,
          0xffa812,
        );
      }
    }

    // Alternating red/blue roof strobe lights on patrol SUVs
    if (v.role === "patrol") {
      const flash = Math.floor(this.flow.time * 9) % 2 === 0;
      for (const s of [-1, 1]) {
        this.push(
          this.brake,
          x + cos * 0.36 * s,
          baseY + 2.02,
          z + sin * 0.36 * s,
          yaw,
          0.34,
          0.11,
          0.16,
          s < 0 === flash ? 0xff2233 : 0x2277ff,
        );
      }
    }
  }
  step(
    p: XY,
    yaw: number,
    dt: number,
    q: Graphics,
    mobile: boolean,
    wet: boolean,
  ) {
    // Keep mission density unchanged. Give lower tiers a smaller free-roam pool.
    const cap = Math.min(
      max,
      graphicsProfile(q, mobile).trafficMax,
      mobile && !this.flow.profile ? mobileLimit[q] : max,
    );
    this.flow.step(p, yaw, dt, cap, wet);
  }
  update(p: XY, dt: number, q: Graphics, mobile: boolean) {
    const low = mobile || q === "Low" || q === "Potato";
    const range = graphicsProfile(q, mobile).trafficRange;
    this.acc += dt;
    const jump = Math.hypot(this.lastX - p.x, this.lastZ - p.z) > 75;
    const tick = 1 / (low ? 30 : q === "Medium" ? 45 : 60);
    if (!jump && this.acc + 1e-6 < tick) return;
    const elapsed = jump
      ? this.acc
      : Math.floor((this.acc + 1e-6) / tick) * tick;
    this.lastX = p.x;
    this.lastZ = p.z;
    this.acc = Math.max(0, this.acc - elapsed);
    for (const m of this.batches) m.count = 0;
    // 2-tier distance LOD: nearby vehicles use real PBR GLBs; distant vehicles use ultra-light proxies
    const lodRange =
      q === "Potato"
        ? 0
        : q === "Low" || mobile
          ? 115
          : q === "Medium"
            ? 175
            : 240;
    if (lodRange > 0) this.drivers.begin();
    for (const v of this.flow.cars) {
      const d = dist(v, p);
      if (d < range) this.drawCar(v, d < lodRange, d);
    }
    for (const v of this.flow.special) {
      const d = dist(v, p);
      if (d < 220)
        this.drawCar(v, lodRange > 0 && d < Math.max(lodRange, 130), d);
    }
    for (const v of this.flow.parked) {
      if (v.stolen) continue;
      const d = dist(v, p);
      if (!v.detach && d < range) this.drawCar(v, d < lodRange, d);
    }
    for (const j of this.flow.lights) {
      if (dist(j, p) > (low ? 117 : 195)) continue;
      for (const arm of j.arms) {
        const { yaw: h, width } = arm;
        const c = Math.cos(h),
          s = Math.sin(h);
        const x = j.x - s * j.radius - c * (width * 0.5 + 0.47),
          z = j.z + c * j.radius - s * (width * 0.5 + 0.47);
        this.push(this.poles, x, 1.86, z, h, 0.122, 3.72, 0.122, 0x4f5759);
        this.push(this.poles, x, 3.99, z, h, 0.505, 1.31, 0.35, 0x171a1a);
        const active = phase(j, h, this.flow.time);
        for (let i = 0; i < 3; i++) {
          const lit = active === ["red", "amber", "green"][i];
          this.push(
            this.bulbs,
            x - s * 0.19,
            4.4 - i * 0.41,
            z + c * 0.19,
            h,
            1,
            1,
            1,
            lit ? [0xff2823, 0xffb112, 0x1cff84][i] : 0x312f31,
          );
        }
      }
    }
    if (lodRange > 0) this.drivers.end();
    for (const m of this.batches) {
      m.visible = m.count > 0;
      if (!m.visible) continue;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }
}
