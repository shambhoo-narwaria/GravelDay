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

type AxleCylinderSpec = {
  cx: number;
  cy: number;
  cz: number;
  radius: number;
  halfWidth: number;
  front: boolean;
  maxY?: number;
};

export const MIN_EXTRACTED_WHEEL_TRIS = 40;

// Measured directly from raw single-mesh GLB vertex buffers (unscaled local space).
const WATERTIGHT_AXLE_SPECS: Partial<Record<string, readonly AxleCylinderSpec[]>> = {
  bus: [
    { cx: -1.04, cy: 0.415, cz: -2.51, radius: 0.46, halfWidth: 0.22, front: true, maxY: 0.84 },
    { cx: 1.04, cy: 0.415, cz: -2.51, radius: 0.46, halfWidth: 0.22, front: true, maxY: 0.84 },
    { cx: -0.88, cy: 0.415, cz: 2.13, radius: 0.46, halfWidth: 0.36, front: false, maxY: 0.82 },
    { cx: 0.88, cy: 0.415, cz: 2.13, radius: 0.46, halfWidth: 0.36, front: false, maxY: 0.82 },
  ],
  auto: [
    { cx: 0.0, cy: 0.24, cz: -0.95, radius: 0.255, halfWidth: 0.12, front: true, maxY: 0.51 },
    { cx: -0.51, cy: 0.24, cz: 0.83, radius: 0.255, halfWidth: 0.12, front: false, maxY: 0.49 },
    { cx: 0.51, cy: 0.24, cz: 0.83, radius: 0.255, halfWidth: 0.12, front: false, maxY: 0.49 },
  ],
  scooter: [
    { cx: 0.0, cy: 0.23, cz: -0.71, radius: 0.255, halfWidth: 0.11, front: true, maxY: 0.47 },
    { cx: 0.0, cy: 0.22, cz: 0.63, radius: 0.255, halfWidth: 0.11, front: false, maxY: 0.42 },
  ],
  // Rear wheel spec for ride-bike.glb (front wheel is already a clean detached island!)
  bike_rear: [
    { cx: 0.0, cy: 0.34, cz: 0.69, radius: 0.355, halfWidth: 0.14, front: false, maxY: 0.71 },
  ],
};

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

// Fallback clean spinning tire + recessed hubcap cylinder if a watertight wheel yields < 40 tris
function buildFallbackWheelGeometry(radius: number, width: number): T.BufferGeometry {
  const geo = new T.CylinderGeometry(radius * 0.96, radius * 0.96, width * 0.92, 16);
  geo.rotateZ(Math.PI / 2);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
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
  const getV = (raw: number) => (srcIndex ? srcIndex.getX(raw) : raw);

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

  // For watertight single-shell vehicles (bus, auto, scooter) or bike rear wheel,
  // extract triangles strictly inside each measured axle cylinder.
  const cylSpecs =
    slotKey === "bike"
      ? WATERTIGHT_AXLE_SPECS.bike_rear
      : islandGroups.length === 0
        ? WATERTIGHT_AXLE_SPECS[slotKey]
        : undefined;

  if (cylSpecs) {
    for (const spec of cylSpecs) {
      const tris: number[] = [];
      const maxR = spec.radius * 1.04;
      const maxY = spec.maxY ?? spec.cy + spec.radius * 1.06;
      const inCyl = (vi: number) => {
        const x = posAttr.getX(vi);
        const y = posAttr.getY(vi);
        const z = posAttr.getZ(vi);
        return (
          y <= maxY &&
          Math.abs(x - spec.cx) <= spec.halfWidth &&
          Math.hypot(y - spec.cy, z - spec.cz) <= maxR
        );
      };
      for (let t = 0; t < triCount; t++) {
        if (usedTriFlags[t]) continue;
        const a = getV(t * 3);
        const b = getV(t * 3 + 1);
        const c = getV(t * 3 + 2);
        // Require ALL 3 vertices strictly inside the wheel cylinder so bridge
        // triangles attached to wheel arches/forks stay safely on the chassis.
        if (inCyl(a) && inCyl(b) && inCyl(c)) {
          tris.push(t);
          usedTriFlags[t] = 1;
        }
      }

      if (tris.length >= MIN_EXTRACTED_WHEEL_TRIS) {
        const m = measureTrisBounds(source, tris);
        wheels.push({
          geometry: buildSubGeometry(source, tris, m.center),
          center: m.center,
          radius: m.radius,
          width: m.width,
          front: spec.front,
          extractedTris: tris.length,
          usedFallbackCap: false,
        });
      } else {
        // Fallback clean spinning tire cap slightly recessed inside well to avoid Z-fighting
        const insetX = spec.cx === 0 ? 0 : Math.sign(spec.cx) * -0.015;
        wheels.push({
          geometry: buildFallbackWheelGeometry(spec.radius, spec.halfWidth * 1.6),
          center: [spec.cx + insetX, spec.cy, spec.cz],
          radius: spec.radius,
          width: spec.halfWidth * 1.6,
          front: spec.front,
          extractedTris: tris.length,
          usedFallbackCap: true,
        });
      }
    }
  }

  const chassisTris: number[] = [];
  for (let t = 0; t < triCount; t++) {
    if (!usedTriFlags[t]) chassisTris.push(t);
  }
  const chassisGeo = buildSubGeometry(source, chassisTris);

  const tier: SplitVehicleGeometry["tier"] =
    islandGroups.length > 0 && cylSpecs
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
  if (opts.renderOrder !== undefined) chassisMesh.renderOrder = opts.renderOrder;
  parent.add(chassisMesh);

  const wheels: Wheels = [];
  split.wheels.forEach((part, idx) => {
    const hub = new T.Group();
    hub.name = `WheelHub_${part.front ? "F" : "R"}_${idx}`;
    hub.position.set(part.center[0], part.center[1], part.center[2]);

    const spin = new T.Group();
    spin.name = `WheelSpin_${idx}`;

    const wheelMesh = new T.Mesh(part.geometry, wheelMaterial);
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
