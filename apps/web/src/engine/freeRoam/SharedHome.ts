import { furnish } from "./Safehouse";
import * as T from "three";
import type { Line, XY } from "./mapData";

// Fictional shared home on a residential footprint just south of ISRO Road.
// The map pin stays on the approach road, outside the walkable courtyard.
export const HOME = { name: "Our Home · New BEL Road", x: -3490, z: 656.3 };
export const PORCH = { x: -3489.6, z: 681.8 };
export const FRONT_DOOR_OUTSIDE = { x: PORCH.x, z: PORCH.z + 0.45 };
export const FRONT_DOOR_INSIDE = { x: PORCH.x, z: PORCH.z + 3.7 };
export const COMPOUND_GATE = { x: PORCH.x, z: PORCH.z - 6.0 };

// Private home compound exclusion zone so street NPC pedestrians stay outside
// the front hedges, driveway, compound walls, courtyard, and house footprint.
export function isInsideHomeCompound(p: XY, pad = 0.55): boolean {
  const lx = p.x - PORCH.x;
  const lz = p.z - PORCH.z;
  // Walled compound + duplex villa + interior footprint
  if (lz >= -6.2 - pad && lz <= 12.4 + pad && Math.abs(lx) <= 5.85 + pad) {
    return true;
  }
  // Front landscaped driveway & hedge approach strip leading to the gate
  if (lz >= -23.2 - pad && lz < -6.2 && Math.abs(lx) <= 4.75 + pad) {
    return true;
  }
  return false;
}

const PLAYER_HOUSE_GLB = "/models/buildings/player-house.glb";

// Cached single-load promise for the CC0 Modern Duplex House GLB (19.5k tris, 1.8 MB).
// Shared geometry/textures are NEVER disposed when tiles stream out.
let houseTemplateTask: Promise<T.Group | null> | undefined;

function loadPlayerHouseGlb(): Promise<T.Group | null> {
  if (houseTemplateTask) return houseTemplateTask;
  if (typeof window === "undefined") return Promise.resolve(null);
  houseTemplateTask = (async () => {
    try {
      const { GLTFLoader } = await import(
        "three/examples/jsm/loaders/GLTFLoader.js"
      );
      const gltf = await new GLTFLoader().loadAsync(PLAYER_HOUSE_GLB);
      const scene = gltf.scene;
      scene.updateMatrixWorld(true);
      const box = new T.Box3().setFromObject(scene, true);
      const size = box.getSize(new T.Vector3());
      const center = box.getCenter(new T.Vector3());
      // Scale uniformly to fit our 11.0 m wide x 13.1 m deep ISRO Road residential lot
      const targetWidth = 11.0;
      const scale = size.x > 0.01 ? targetWidth / size.x : 6.85;

      const normalized = new T.Group();
      normalized.name = "PlayerHouseDuplexTemplate";
      // Front carport pillars, glass entrance, and wood-slat facade face +Z in raw GLB;
      // rotate 180 deg around Y so the front facade faces -Z toward ISRO Road & Driveway!
      scene.rotation.y = Math.PI;
      scene.scale.setScalar(scale);
      scene.position.set(
        center.x * scale,
        -box.min.y * scale,
        center.z * scale,
      );
      scene.traverse((o) => {
        if (!(o instanceof T.Mesh)) return;
        o.castShadow = true;
        o.receiveShadow = true;
        o.userData.sharedHouseAsset = true;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (m instanceof T.MeshStandardMaterial) {
            m.roughness = Math.min(0.85, Math.max(0.28, m.roughness));
            m.envMapIntensity = 1.15;
          }
        }
      });
      normalized.add(scene);
      normalized.updateMatrixWorld(true);
      return normalized;
    } catch {
      houseTemplateTask = undefined;
      return null;
    }
  })();
  return houseTemplateTask;
}

type HomeVisualHandle = {
  exterior: T.Group;
  interior: T.Group;
  leftGatePivot: T.Group;
  rightGatePivot: T.Group;
  frontDoorPivot: T.Group;
  gateOpen: number;
  doorOpen: number;
};

let activeHome: HomeVisualHandle | null = null;
let interiorMode = false;

export function isHomeInteriorVisible(): boolean {
  return interiorMode;
}

export function getHomeDoorStates() {
  return {
    gateOpen: activeHome?.gateOpen ?? 0,
    doorOpen: activeHome?.doorOpen ?? 0,
  };
}

// GTA V Safehouse toggle: switch cleanly between the photoreal Modern Duplex GLB exterior
// and the enclosed walkable 3-room Safehouse interior (Lounge, Kitchen, Bedroom).
export function setHomeInteriorVisible(inside: boolean) {
  const wasInside = interiorMode;
  interiorMode = inside;
  if (!activeHome) return;
  activeHome.exterior.visible = !inside;
  activeHome.interior.visible = inside;
  // When stepping back outside from inside the house, start the exterior front door
  // open so it visibly swings closed behind the couple as they walk away.
  if (wasInside && !inside) {
    activeHome.doorOpen = 1;
    activeHome.frontDoorPivot.rotation.y = 1.32;
    activeHome.frontDoorPivot.updateMatrixWorld(true);
  }
}

// Smoothly animate the motorized compound driveway gate (opens when car or BF/GF
// approach within ~10.5 m) and the hinged teak front entry door (swings open when
// BF/GF walk up to the porch within ~3.4 m).
export function updateHomeDoors(playerPos: XY, carPos: XY, dt: number) {
  if (!activeHome || interiorMode) return;
  const clampDt = Math.min(0.05, Math.max(0.001, dt));

  const gateDistPlayer = Math.hypot(
    playerPos.x - COMPOUND_GATE.x,
    playerPos.z - COMPOUND_GATE.z,
  );
  const gateDistCar = Math.hypot(
    carPos.x - COMPOUND_GATE.x,
    carPos.z - COMPOUND_GATE.z,
  );
  const minGateDist = Math.min(gateDistPlayer, gateDistCar);
  // Hysteresis prevents jitter at the threshold: open < 10.5 m, close > 12.5 m
  const wantGate =
    minGateDist < 10.5
      ? 1
      : minGateDist > 12.5
        ? 0
        : activeHome.gateOpen > 0.5
          ? 1
          : 0;
  activeHome.gateOpen +=
    (wantGate - activeHome.gateOpen) * (1 - Math.exp(-clampDt * 4.2));
  if (Math.abs(activeHome.gateOpen - wantGate) < 0.002) {
    activeHome.gateOpen = wantGate;
  }

  // Left leaf swings inward (+Z, positive Y angle); right leaf swings inward (negative Y angle)
  const gateAngle = activeHome.gateOpen * 1.46; // ~84 deg wide open
  activeHome.leftGatePivot.rotation.y = -gateAngle;
  activeHome.rightGatePivot.rotation.y = gateAngle;
  activeHome.leftGatePivot.updateMatrixWorld(true);
  activeHome.rightGatePivot.updateMatrixWorld(true);

  const doorDist = Math.hypot(
    playerPos.x - FRONT_DOOR_OUTSIDE.x,
    playerPos.z - (PORCH.z + 1.5),
  );
  const wantDoor = doorDist < 3.4 ? 1 : 0;
  activeHome.doorOpen +=
    (wantDoor - activeHome.doorOpen) * (1 - Math.exp(-clampDt * 5.5));
  if (Math.abs(activeHome.doorOpen - wantDoor) < 0.002) {
    activeHome.doorOpen = wantDoor;
  }
  // Hinged on left jamb, swings smoothly outward toward the porch (~76 deg)
  activeHome.frontDoorPivot.rotation.y = activeHome.doorOpen * 1.32;
  activeHome.frontDoorPivot.updateMatrixWorld(true);
}

export function collectHomeMaterials(
  root: T.Group,
  target: Set<T.MeshStandardMaterial | T.MeshBasicMaterial>,
) {
  root.traverse((o) => {
    if (
      o instanceof T.InstancedMesh &&
      o.userData.home &&
      (o.material instanceof T.MeshStandardMaterial ||
        o.material instanceof T.MeshBasicMaterial)
    ) {
      target.add(o.material);
    }
  });
}

export function disposeHomeFromTile(
  root: T.Group,
  homeMaterials: Set<T.MeshStandardMaterial | T.MeshBasicMaterial>,
) {
  const host = root.getObjectByName("SharedHomeHost");
  if (!host) return;
  if (
    activeHome &&
    (activeHome.exterior.parent === host || activeHome.interior.parent === host)
  ) {
    activeHome = null;
  }
  const disposedMats = new Set<T.Material>();
  host.traverse((child) => {
    if (!(child instanceof T.Mesh)) return;
    if (child.userData.sharedHouseAsset) return;
    if (child instanceof T.InstancedMesh) child.dispose();
    child.geometry.dispose();
    const mats = Array.isArray(child.material)
      ? child.material
      : [child.material];
    for (const m of mats) {
      if (disposedMats.has(m)) continue;
      disposedMats.add(m);
      if (
        m instanceof T.MeshStandardMaterial ||
        m instanceof T.MeshBasicMaterial
      ) {
        homeMaterials.delete(m);
        m.map?.dispose();
        m.dispose();
      }
    }
  });
}

function buildGateLeaf(
  side: -1 | 1,
  steelMat: T.Material,
  woodMat: T.Material,
  brassMat: T.Material,
): T.Group {
  // Pivot sits at hinge post (x = 0); leaf extends inward along -side * X by 3.28 m
  const pivot = new T.Group();
  pivot.name = side < 0 ? "HomeGateLeafLeft" : "HomeGateLeafRight";
  pivot.userData.dynamicHomePart = true;

  const dir = -side; // left (-1) extends +X; right (+1) extends -X
  const leafW = 3.28;
  const addBar = (
    w: number,
    h: number,
    d: number,
    lx: number,
    ly: number,
    lz: number,
    mat: T.Material,
  ) => {
    const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat);
    m.position.set(dir * lx, ly, lz);
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData.dynamicHomePart = true;
    pivot.add(m);
  };

  // Outer matte-black architectural steel frame
  addBar(leafW, 0.09, 0.09, leafW * 0.5, 1.92, 0, steelMat); // top rail
  addBar(leafW, 0.08, 0.09, leafW * 0.5, 1.02, 0, steelMat); // mid rail
  addBar(leafW, 0.09, 0.09, leafW * 0.5, 0.12, 0, steelMat); // bottom rail
  addBar(0.09, 1.88, 0.09, 0.045, 1.02, 0, steelMat); // hinge stile
  addBar(0.09, 1.88, 0.09, leafW - 0.045, 1.02, 0, steelMat); // center latch stile

  // Upper open wrought-iron vertical security bars (see-through to villa & Ferrari)
  const bars = 11;
  for (let i = 1; i < bars; i++) {
    const px = (leafW * i) / bars;
    addBar(0.032, 0.86, 0.032, px, 1.47, 0, steelMat);
  }

  // Lower horizontal warm teak wood privacy slats (proud of the inner rail so crisp & visible!)
  for (let s = 0; s < 4; s++) {
    addBar(leafW - 0.18, 0.16, 0.055, leafW * 0.5, 0.28 + s * 0.2, 0, woodMat);
  }

  // Brushed-brass vertical handle near the center meeting stile
  addBar(0.045, 0.36, 0.14, leafW - 0.22, 1.18, 0, brassMat);

  return pivot;
}

function buildFrontEntryDoor(
  woodMat: T.Material,
  steelMat: T.Material,
  glassMat: T.Material,
  brassMat: T.Material,
): T.Group {
  // Pivot on left jamb; door leaf extends +X by 1.46 m
  const pivot = new T.Group();
  pivot.name = "HomeFrontDoorLeaf";
  pivot.userData.dynamicHomePart = true;

  const addPart = (
    w: number,
    h: number,
    d: number,
    lx: number,
    ly: number,
    lz: number,
    mat: T.Material,
  ) => {
    const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat);
    m.position.set(lx, ly, lz);
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData.dynamicHomePart = true;
    pivot.add(m);
  };

  // Solid warm teak door slab with charcoal surround trim
  addPart(1.46, 2.38, 0.08, 0.73, 1.24, 0, woodMat);
  // Frosted warm glass vertical vision panel embedded near latch side
  addPart(0.24, 1.82, 0.095, 1.04, 1.28, 0, glassMat);
  // 3 sleek brushed-brass architectural inlay bars on left half
  for (let i = 0; i < 3; i++) {
    addPart(0.68, 0.028, 0.095, 0.44, 0.8 + i * 0.46, 0, brassMat);
  }
  // Long modern vertical brushed-brass pull bar on exterior (-Z) & interior (+Z) faces
  addPart(0.04, 0.68, 0.04, 1.28, 1.18, -0.075, brassMat);
  addPart(0.04, 0.68, 0.04, 1.28, 1.18, 0.075, brassMat);
  // Dark steel kickplate at base
  addPart(1.46, 0.14, 0.088, 0.73, 0.12, 0, steelMat);

  return pivot;
}

export function buildHome(root: T.Group, polygons: Line[]) {
  const x = PORCH.x,
    z = PORCH.z;

  const host = new T.Group();
  host.name = "SharedHomeHost";
  host.userData.home = true;
  root.add(host);

  const exterior = new T.Group();
  exterior.name = "SharedHomeExterior";
  exterior.userData.home = true;
  host.add(exterior);

  const interior = new T.Group();
  interior.name = "SharedHomeInterior";
  interior.userData.home = true;
  interior.visible = interiorMode;
  host.add(interior);
  exterior.visible = !interiorMode;

  // === 1. INTERIOR (Walkable 3-room furnished Safehouse + enclosed front entrance wall) ===
  furnish(interior, polygons, x, z);

  const doorWall = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshStandardMaterial({ roughness: 0.78 }),
    16,
  );
  doorWall.name = "Shared home · interior entry wall";
  doorWall.userData.home = true;
  const io = new T.Object3D(),
    ic = new T.Color();
  let iCount = 0;
  const addInt = (
    a: number,
    y: number,
    b: number,
    w: number,
    h: number,
    d: number,
    hex: number,
    solid = false,
  ) => {
    io.position.set(x + a, y, z + b);
    io.scale.set(w, h, d);
    io.updateMatrix();
    doorWall.setMatrixAt(iCount, io.matrix);
    doorWall.setColorAt(iCount++, ic.setHex(hex));
    if (solid) {
      const l = x + a - w / 2,
        r = l + w,
        t = z + b - d / 2,
        u = t + d;
      polygons.push([l, t, r, t, r, u, l, u, l, t]);
    }
  };
  // Solid front boundary wall keeps street pedestrians/cars outside the exterior GLB
  // while keeping BF & GF cleanly enclosed inside the apartment when entered.
  addInt(0, 1.62, 2.54, 10.5, 3.24, 0.24, 0xf2e4cc, true);
  // Warm teak interior exit door + brass frame & handle facing into the living room
  addInt(0, 1.24, 2.68, 1.48, 2.48, 0.08, 0x5c3420);
  addInt(0.52, 1.12, 2.75, 0.14, 0.05, 0.08, 0xffc86b);
  // Soft glowing indoor welcome mat indicating Press E · Exit Home
  addInt(0, 0.025, 3.12, 1.42, 0.02, 0.72, 0xd8a85c);
  doorWall.count = iCount;
  interior.add(doorWall);

  // === 2. EXTERIOR (Real Modern Duplex House GLB + Compound Walls, Animated Gate & Front Door) ===
  const yard = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshStandardMaterial({ roughness: 0.82 }),
    192,
  );
  yard.name = "Shared home · driveway and compound";
  yard.userData.home = true;
  const o = new T.Object3D(),
    tone = new T.Color();
  let count = 0;
  const box = (
    a: number,
    y: number,
    b: number,
    w: number,
    h: number,
    d: number,
    c: number,
    solid = false,
  ) => {
    o.position.set(x + a, y, z + b);
    o.scale.set(w, h, d);
    o.updateMatrix();
    yard.setMatrixAt(count, o.matrix);
    yard.setColorAt(count++, tone.setHex(c));
    if (solid) {
      const l = x + a - w / 2,
        r = l + w,
        t = z + b - d / 2,
        u = t + d;
      polygons.push([l, t, r, t, r, u, l, u, l, t]);
    }
  };

  // Front stone stepping path, manicured lawn/driveway strips, hedges, and compound walls
  for (let i = 0; i < 9; i++)
    box(0, 0.052, -7 - i * 2, 2.45, 0.06, 1.76, 0xc7af93);
  for (const side of [-1, 1]) {
    box(
      side * 2.93,
      0.042,
      -14.6,
      3.18,
      0.08,
      16.4,
      side > 0 ? 0x4a6c40 : 0x948e82,
    );
    box(side * 1.32, 0.12, -14.6, 0.13, 0.14, 16.42, 0xbaa783);
    box(side * 4.47, 0.28, -14.6, 0.26, 0.49, 16.4, 0x385e33);
    for (let i = 0; i < 8; i++)
      box(
        side * 4.44,
        0.56,
        -7.1 - i * 2,
        0.31,
        0.18,
        0.28,
        i % 2 ? 0xfa9579 : 0xf3cc65,
      );

    // Front compound gate walls + charcoal top coping cap + pillar lamps
    box(side * 4.65, 1.0, -6.0, 2.1, 2.0, 0.26, 0xebe6dd, true);
    box(side * 4.65, 2.04, -6.0, 2.16, 0.09, 0.34, 0x2c323a);
    box(side * 3.54, 1.12, -6.0, 0.4, 2.24, 0.46, 0x4a3528, true);
    box(side * 3.54, 2.28, -6.0, 0.46, 0.08, 0.52, 0x2c323a);
    box(side * 3.54, 2.44, -6.0, 0.26, 0.26, 0.26, 0xffcf82);

    // Continuous side compound perimeter walls closing the left & right gaps cleanly
    box(side * 5.65, 1.0, 2.8, 0.26, 2.0, 17.8, 0xebe6dd, true);
    box(side * 5.65, 2.04, 2.8, 0.34, 0.09, 17.86, 0x2c323a);
  }

  // Visible architectural front door frame & glowing foyer backing cleanly IN FRONT of the
  // GLB's z = 1.82 facade wall so the real hinged front door is 100% visible!
  box(0, 1.28, 1.79, 1.56, 2.46, 0.05, 0xffd38a); // warm lit interior foyer glow behind door
  for (const side of [-1, 1]) {
    box(side * 0.8, 1.28, 1.73, 0.1, 2.52, 0.16, 0x22272f); // dark aluminum door jambs
    box(side * 1.02, 1.65, 1.72, 0.12, 0.28, 0.1, 0xffd894); // warm architectural wall sconces
  }
  box(0, 2.56, 1.73, 1.7, 0.1, 0.18, 0x22272f); // top lintel
  // Raised granite front entry step & welcome mat right in front of the door
  box(0, 0.04, 1.12, 2.25, 0.08, 1.32, 0xcac3b8);
  box(0, 0.09, 1.28, 1.32, 0.025, 0.65, 0x8f5d38);
  yard.count = count;
  exterior.add(yard);

  // Shared materials for the live animated compound gate & front entrance door
  const steelMat = new T.MeshStandardMaterial({
    color: 0x1e242c,
    roughness: 0.42,
    metalness: 0.72,
  });
  const woodMat = new T.MeshStandardMaterial({
    color: 0x8a5230,
    roughness: 0.56,
    metalness: 0.08,
  });
  const brassMat = new T.MeshStandardMaterial({
    color: 0xe6b863,
    roughness: 0.24,
    metalness: 0.88,
  });
  const doorGlassMat = new T.MeshStandardMaterial({
    color: 0xffe4b3,
    emissive: 0xffb85c,
    emissiveIntensity: 0.35,
    roughness: 0.18,
    metalness: 0.1,
  });

  // Live motorized double-leaf compound driveway gate pivoted at the two entrance pillars
  const leftGatePivot = buildGateLeaf(-1, steelMat, woodMat, brassMat);
  leftGatePivot.position.set(x - 3.34, 0, z - 6.0);
  const rightGatePivot = buildGateLeaf(1, steelMat, woodMat, brassMat);
  rightGatePivot.position.set(x + 3.34, 0, z - 6.0);
  exterior.add(leftGatePivot, rightGatePivot);

  // Live hinged teak & frosted-glass front entry door seated at z = +1.71 (in front of z=1.82 wall)
  const frontDoorPivot = buildFrontEntryDoor(
    woodMat,
    steelMat,
    doorGlassMat,
    brassMat,
  );
  frontDoorPivot.position.set(x - 0.73, 0.04, z + 1.71);
  exterior.add(frontDoorPivot);

  // Iconic "OUR HOME · 12 / NEW BEL ROAD" gate nameplate
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#18342e";
  ctx.fillRect(0, 0, 512, 128);
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffdaa0";
  ctx.font = "bold 56px sans-serif";
  ctx.fillText("OUR HOME", 256, 67);
  ctx.font = "24px sans-serif";
  ctx.fillText("12   /   NEW BEL ROAD", 256, 105);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const plate = new T.Mesh(
    new T.PlaneGeometry(1.92, 0.48),
    new T.MeshBasicMaterial({ map }),
  );
  plate.rotation.y = Math.PI;
  plate.position.set(x + 4.65, 1.34, z - 6.15);
  plate.userData.home = true;
  exterior.add(plate);

  // Async mount of real CC0 Modern Duplex House GLB centered over the lot footprint
  // (rotated 180 deg so carport pillars, tall glass windows, and wood slats face -Z toward ISRO Road).
  const glbAnchor = new T.Group();
  glbAnchor.name = "PlayerHouseDuplexMount";
  glbAnchor.position.set(x, 0, z + 4.85);
  exterior.add(glbAnchor);

  void loadPlayerHouseGlb().then((tmpl) => {
    if (!tmpl || !glbAnchor.parent) return;
    const clone = tmpl.clone(true);
    glbAnchor.add(clone);
    glbAnchor.updateMatrix();
    clone.updateMatrixWorld(true);
  });

  activeHome = {
    exterior,
    interior,
    leftGatePivot,
    rightGatePivot,
    frontDoorPivot,
    gateOpen: 0,
    doorOpen: 0,
  };
}
