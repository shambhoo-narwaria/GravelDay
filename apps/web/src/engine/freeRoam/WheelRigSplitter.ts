import * as T from "three";
import type { Wheels } from "../car/wheelSync";

export type SplitWheelPart = {
  geometry: T.BufferGeometry;
  center: [number, number, number];
  radius: number;
  width: number;
  front: boolean;
  extractedTris: number;
  usedFallbackCap: boolean;
};

export type SplitVehicleGeometry = {
  chassisGeo: T.BufferGeometry;
  wheels: SplitWheelPart[];
  tier: "islands" | "hybrid" | "cylindrical";
};

const hubFinish = new T.MeshStandardMaterial({
  vertexColors: true,
  metalness: 0.65,
  roughness: 0.39,
});
export const MIN_EXTRACTED_WHEEL_TRIS = 40;

// The tyre, fork and body are welded on these GLBs. Cutting by radius
// leaves holes as soon as the wheel rotates. Spin a shallow hub instead.
function hub(
  cx: number,
  cy: number,
  cz: number,
  width: number,
  r: number,
): SplitWheelPart {
  const geometry = new T.CylinderGeometry(r, r, width, 24);
  geometry.rotateZ(Math.PI / 2);
  const pos = geometry.getAttribute("position"),
    colors: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const sector = Math.atan2(pos.getY(i), pos.getZ(i));
    const tint = Math.cos(6 * sector) > 0.1 ? 0.32 : 0.08;
    colors.push(tint, tint, tint);
  }
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  return {
    geometry,
    center: [cx, cy, cz],
    radius: cy,
    width,
    front: cz < 0,
    extractedTris: 0,
    usedFallbackCap: true,
  };
}
// Measured in unscaled model space. Axle height gives the rolling radius.
function fusedHubs(slot: string) {
  switch (slot) {
    case "auto":
      return [
        hub(0, 0.24, -1, 0.108, 0.102),
        hub(-0.51, 0.24, 0.864, 0.102, 0.102),
        hub(0.51, 0.24, 0.864, 0.102, 0.102),
      ];
    case "bike":
      return [hub(0, 0.318, 0.7, 0.18, 0.111)];
    case "scooter":
      return [
        hub(0, 0.22, -0.685, 0.094, 0.09),
        hub(0, 0.219, 0.65, 0.104, 0.092),
      ];
    case "bus":
      return [-1, 1].flatMap((side) => [
        hub(side * 1.232, 0.415, -2.46, 0.018, 0.19),
        hub(side * 1.099, 0.415, 2.127, 0.02, 0.19),
      ]);
    default:
      return [];
  }
}

// Steering angle clamps per slot so front tires never clip into frozen forks/wells
export function wheelSteerLimitForSlot(slot: string): number {
  if (slot === "bike" || slot === "scooter") return 0.26; // ~15 deg
  if (slot === "auto") return 0.3; // ~17 deg
  return 0.56; // ~32 deg for 4-wheel cars/buses
}

export function isFourWheelSlot(slot: string): boolean {
  return slot !== "bike" && slot !== "scooter" && slot !== "auto";
}

// Build a brand-new compacted BufferGeometry from a subset of triangle indices
// without EVER mutating the source BufferGeometry in place.
function buildSubGeometry(
  source: T.BufferGeometry,
  triIndices: number[],
  offset?: [number, number, number],
): T.BufferGeometry {
  const posAttr = source.getAttribute("position");
  const normAttr = source.getAttribute("normal");
  const uvAttr = source.getAttribute("uv");
  const colAttr = source.getAttribute("color");
  const srcIndex = source.getIndex();

  const vertRemap = new Map<number, number>();
  const oldVerts: number[] = [];
  const newIndices = new Uint32Array(triIndices.length * 3);

  const getSrcVert = (rawIdx: number) =>
    srcIndex ? srcIndex.getX(rawIdx) : rawIdx;

  let outIdx = 0;
  for (let i = 0; i < triIndices.length; i++) {
    const tri = triIndices[i];
    for (let k = 0; k < 3; k++) {
      const sv = getSrcVert(tri * 3 + k);
      let nv = vertRemap.get(sv);
      if (nv === undefined) {
        nv = oldVerts.length;
        vertRemap.set(sv, nv);
        oldVerts.push(sv);
      }
      newIndices[outIdx++] = nv;
    }
  }

  const count = oldVerts.length;
  const ox = offset ? offset[0] : 0;
  const oy = offset ? offset[1] : 0;
  const oz = offset ? offset[2] : 0;

  const out = new T.BufferGeometry();
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const sv = oldVerts[i];
    pos[i * 3] = posAttr.getX(sv) - ox;
    pos[i * 3 + 1] = posAttr.getY(sv) - oy;
    pos[i * 3 + 2] = posAttr.getZ(sv) - oz;
  }
  out.setAttribute("position", new T.BufferAttribute(pos, 3));

  if (normAttr) {
    const norm = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const sv = oldVerts[i];
      norm[i * 3] = normAttr.getX(sv);
      norm[i * 3 + 1] = normAttr.getY(sv);
      norm[i * 3 + 2] = normAttr.getZ(sv);
    }
    out.setAttribute("normal", new T.BufferAttribute(norm, 3));
  }

  if (uvAttr) {
    const uv = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      const sv = oldVerts[i];
      uv[i * 2] = uvAttr.getX(sv);
      uv[i * 2 + 1] = uvAttr.getY(sv);
    }
    out.setAttribute("uv", new T.BufferAttribute(uv, 2));
  }

  if (colAttr) {
    const itemSize = colAttr.itemSize;
    const col = new Float32Array(count * itemSize);
    for (let i = 0; i < count; i++) {
      const sv = oldVerts[i];
      for (let c = 0; c < itemSize; c++) {
        col[i * itemSize + c] = colAttr.array[sv * itemSize + c];
      }
    }
    out.setAttribute("color", new T.BufferAttribute(col, itemSize));
  }

  out.setIndex(
    count < 65535
      ? new T.BufferAttribute(new Uint16Array(newIndices), 1)
      : new T.BufferAttribute(newIndices, 1),
  );
  if (!normAttr) out.computeVertexNormals();
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

// Detect topologically detached wheel islands (e.g. traffic-suv, traffic-patrol, bike front wheel)
function findDetachedWheelIslands(source: T.BufferGeometry): {
  wheelTris: number[][];
  usedTriFlags: Uint8Array;
} {
  const posAttr = source.getAttribute("position");
  const srcIndex = source.getIndex();
  const vertCount = posAttr.count;
  const triCount = Math.floor((srcIndex ? srcIndex.count : vertCount) / 3);
  const getV = (raw: number) => (srcIndex ? srcIndex.getX(raw) : raw);

  const parent = new Int32Array(vertCount).fill(-1);
  const find = (x: number) => {
    while (parent[x] >= 0) {
      if (parent[parent[x]] >= 0) parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };
  const union = (a: number, b: number) => {
    a = find(a);
    b = find(b);
    if (a !== b) {
      if (parent[a] > parent[b]) {
        const tmp = a;
        a = b;
        b = tmp;
      }
      parent[a] += parent[b];
      parent[b] = a;
    }
  };

  // Weld coincident positions (500x quantization) so seam-split UVs remain one geometric island
  const posMap = new Map<string, number>();
  for (let i = 0; i < vertCount; i++) {
    const key =
      Math.round(posAttr.getX(i) * 500) +
      "," +
      Math.round(posAttr.getY(i) * 500) +
      "," +
      Math.round(posAttr.getZ(i) * 500);
    const prev = posMap.get(key);
    if (prev !== undefined) union(i, prev);
    else posMap.set(key, i);
  }

  for (let t = 0; t < triCount; t++) {
    const a = getV(t * 3);
    const b = getV(t * 3 + 1);
    const c = getV(t * 3 + 2);
    union(a, b);
    union(a, c);
  }

  type CompInfo = {
    tris: number[];
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    minZ: number;
    maxZ: number;
  };
  const comps = new Map<number, CompInfo>();
  for (let t = 0; t < triCount; t++) {
    const a = getV(t * 3);
    const b = getV(t * 3 + 1);
    const c = getV(t * 3 + 2);
    const root = find(a);
    let info = comps.get(root);
    if (!info) {
      info = {
        tris: [],
        minX: Infinity,
        maxX: -Infinity,
        minY: Infinity,
        maxY: -Infinity,
        minZ: Infinity,
        maxZ: -Infinity,
      };
      comps.set(root, info);
    }
    info.tris.push(t);
    for (const vi of [a, b, c]) {
      const x = posAttr.getX(vi);
      const y = posAttr.getY(vi);
      const z = posAttr.getZ(vi);
      if (x < info.minX) info.minX = x;
      if (x > info.maxX) info.maxX = x;
      if (y < info.minY) info.minY = y;
      if (y > info.maxY) info.maxY = y;
      if (z < info.minZ) info.minZ = z;
      if (z > info.maxZ) info.maxZ = z;
    }
  }

  const usedTriFlags = new Uint8Array(triCount);
  const wheelTris: number[][] = [];

  for (const info of comps.values()) {
    const sx = info.maxX - info.minX;
    const sy = info.maxY - info.minY;
    const sz = info.maxZ - info.minZ;
    // Wheel islands touch the ground (minY < 0.09), are nearly circular in Y/Z,
    // narrower along X than diameter, and reasonable tire diameter (0.32m..1.15m).
    const isWheel =
      info.tris.length >= MIN_EXTRACTED_WHEEL_TRIS &&
      info.minY < 0.09 &&
      sy >= 0.32 &&
      sy <= 1.15 &&
      sz >= 0.32 &&
      sz <= 1.15 &&
      Math.abs(sy - sz) < Math.max(sy, sz) * 0.25 &&
      sx < Math.max(sy, sz) * 0.85;
    if (!isWheel) continue;
    wheelTris.push(info.tris);
    for (const t of info.tris) usedTriFlags[t] = 1;
  }

  return { wheelTris, usedTriFlags };
}

function measureTrisBounds(source: T.BufferGeometry, tris: number[]) {
  const posAttr = source.getAttribute("position");
  const srcIndex = source.getIndex();
  const getV = (raw: number) => (srcIndex ? srcIndex.getX(raw) : raw);
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity;
  for (const t of tris) {
    for (let k = 0; k < 3; k++) {
      const vi = getV(t * 3 + k);
      const x = posAttr.getX(vi);
      const y = posAttr.getY(vi);
      const z = posAttr.getZ(vi);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
  }
  const width = maxX - minX;
  const depth = maxZ - minZ;
  // Derive radius from depth * 0.5 and cy = minY + radius so flat-bottomed tires
  // roll concentrically around their true wheel axle without vertical wobble.
  const radius = Math.max(0.12, depth * 0.5);
  const cx = (minX + maxX) * 0.5;
  const cy = minY + radius;
  const cz = (minZ + maxZ) * 0.5;
  return { center: [cx, cy, cz] as [number, number, number], radius, width };
}

const splitCache = new Map<string, SplitVehicleGeometry>();

// Extract spinning wheel sub-geometries ONCE per vehicle slot and cache them.
// NEVER mutates `source` in place so InstancedMesh ambient traffic stays untouched.
export function splitVehicleWheels(
  slotKey: string,
  source: T.BufferGeometry,
  useCache = true,
): SplitVehicleGeometry {
  if (useCache) {
    const cached = splitCache.get(slotKey);
    if (cached) return cached;
  }

  const posAttr = source.getAttribute("position");
  const srcIndex = source.getIndex();
  const triCount = Math.floor((srcIndex ? srcIndex.count : posAttr.count) / 3);
  const caps = fusedHubs(slotKey);
  if (caps.length && slotKey !== "bike") {
    const result: SplitVehicleGeometry = {
      chassisGeo: source.clone(),
      wheels: caps,
      tier: "cylindrical",
    };
    if (useCache) splitCache.set(slotKey, result);
    return result;
  }
  const { wheelTris: islandGroups, usedTriFlags } =
    findDetachedWheelIslands(source);
  const wheels: SplitWheelPart[] = [];

  for (const tris of islandGroups) {
    const m = measureTrisBounds(source, tris);
    wheels.push({
      geometry: buildSubGeometry(source, tris, m.center),
      center: m.center,
      radius: m.radius,
      width: m.width,
      front: m.center[2] < 0,
      extractedTris: tris.length,
      usedFallbackCap: false,
    });
  }

  wheels.push(...caps);
  const chassisTris: number[] = [];
  for (let t = 0; t < triCount; t++) {
    if (!usedTriFlags[t]) chassisTris.push(t);
  }
  const chassisGeo = buildSubGeometry(source, chassisTris);

  const tier: SplitVehicleGeometry["tier"] =
    islandGroups.length > 0 && caps.length
      ? "hybrid"
      : islandGroups.length > 0
        ? "islands"
        : "cylindrical";

  const result: SplitVehicleGeometry = { chassisGeo, wheels, tier };
  if (useCache) splitCache.set(slotKey, result);
  return result;
}

// Mount cached chassis + spinning/steering wheel sub-meshes onto a parent Group.
// CRITICAL: `wheelMaterial` MUST be the unmodified original base GLB material
// (never a recolored onBeforeCompile body-paint shader whose Y-masks break when spinning).
export function attachSplitWheelMeshes(
  parent: T.Group,
  split: SplitVehicleGeometry,
  chassisMaterial: T.Material,
  wheelMaterial: T.Material,
  opts: {
    scale?: number;
    sharedChassisMaterial?: boolean;
    renderOrder?: number;
  } = {},
): { chassisMesh: T.Mesh; wheels: Wheels } {
  const scale = opts.scale ?? 1;

  const chassisMesh = new T.Mesh(split.chassisGeo, chassisMaterial);
  chassisMesh.name = "ChassisMesh";
  chassisMesh.userData.sharedFleetGeometry = true;
  if (opts.sharedChassisMaterial) {
    chassisMesh.userData.sharedPoolMaterial = true;
  }
  chassisMesh.castShadow = true;
  chassisMesh.receiveShadow = true;
  if (opts.renderOrder !== undefined)
    chassisMesh.renderOrder = opts.renderOrder;
  parent.add(chassisMesh);

  const wheels: Wheels = [];
  split.wheels.forEach((part, idx) => {
    const hub = new T.Group();
    hub.name = `WheelHub_${part.front ? "F" : "R"}_${idx}`;
    hub.position.set(part.center[0], part.center[1], part.center[2]);

    const spin = new T.Group();
    spin.name = `WheelSpin_${idx}`;

    const cap = part.usedFallbackCap && !!part.geometry.getAttribute("color");
    const wheelMesh = new T.Mesh(
      part.geometry,
      cap ? hubFinish : wheelMaterial,
    );
    wheelMesh.name = `WheelMesh_${idx}`;
    wheelMesh.userData.sharedFleetGeometry = true;
    wheelMesh.userData.sharedPoolMaterial = true;
    wheelMesh.castShadow = true;
    wheelMesh.receiveShadow = true;

    spin.add(wheelMesh);
    hub.add(spin);
    parent.add(hub);

    wheels.push({
      hub,
      spin,
      front: part.front,
      // World-space wheel radius accounting for any parent normalization scale
      radius: part.radius * scale,
    });
  });

  return { chassisMesh, wheels };
}

export function clearWheelSplitCache() {
  for (const entry of splitCache.values()) {
    entry.chassisGeo.dispose();
    for (const w of entry.wheels) w.geometry.dispose();
  }
  splitCache.clear();
}
