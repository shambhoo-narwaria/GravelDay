import { describe, expect, it, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import * as T from "three";
import {
  HERO_WHEEL_RADIUS,
  syncVehicleWheels,
  type Wheels,
} from "../src/engine/car/wheelSync";
import {
  MIN_EXTRACTED_WHEEL_TRIS,
  attachSplitWheelMeshes,
  clearWheelSplitCache,
  isFourWheelSlot,
  splitVehicleWheels,
  wheelSteerLimitForSlot,
} from "../src/engine/freeRoam/WheelRigSplitter";

const CARS_DIR = path.resolve(__dirname, "../public/models/cars");

function loadRawGlbGeometry(filename: string): T.BufferGeometry {
  const buf = fs.readFileSync(path.join(CARS_DIR, filename));
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));
  const binOff = 20 + jsonLen + 8;
  const prim = gltf.meshes[0].primitives[0];

  const readAttr = (accIdx: number, itemSize: number) => {
    const acc = gltf.accessors[accIdx];
    const bv = gltf.bufferViews[acc.bufferView];
    const off = binOff + (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
    const stride = bv.byteStride ?? itemSize * 4;
    const out = new Float32Array(acc.count * itemSize);
    for (let i = 0; i < acc.count; i++) {
      for (let k = 0; k < itemSize; k++) {
        out[i * itemSize + k] = buf.readFloatLE(off + i * stride + k * 4);
      }
    }
    return new T.BufferAttribute(out, itemSize);
  };

  const geo = new T.BufferGeometry();
  geo.setAttribute("position", readAttr(prim.attributes.POSITION, 3));
  if (prim.attributes.NORMAL !== undefined) {
    geo.setAttribute("normal", readAttr(prim.attributes.NORMAL, 3));
  }
  if (prim.attributes.TEXCOORD_0 !== undefined) {
    geo.setAttribute("uv", readAttr(prim.attributes.TEXCOORD_0, 2));
  }

  const idxAcc = gltf.accessors[prim.indices];
  const idxBv = gltf.bufferViews[idxAcc.bufferView];
  const iOff = binOff + (idxBv.byteOffset ?? 0) + (idxAcc.byteOffset ?? 0);
  const is16 = idxAcc.componentType === 5123;
  const idxArr = is16
    ? new Uint16Array(idxAcc.count)
    : new Uint32Array(idxAcc.count);
  for (let i = 0; i < idxAcc.count; i++) {
    idxArr[i] = is16
      ? buf.readUInt16LE(iOff + i * 2)
      : buf.readUInt32LE(iOff + i * 4);
  }
  geo.setIndex(new T.BufferAttribute(idxArr, 1));
  return geo;
}

function triCount(geo: T.BufferGeometry): number {
  const idx = geo.getIndex();
  return Math.floor((idx ? idx.count : geo.getAttribute("position").count) / 3);
}

describe("3-Tier Wheel Rigging & Sync", () => {
  afterEach(() => {
    clearWheelSplitCache();
  });

  it("extracts exact detached wheel islands from traffic-suv.glb and traffic-patrol.glb without mutating source", () => {
    for (const [slot, file] of [
      ["suv", "traffic-suv.glb"],
      ["patrol", "traffic-patrol.glb"],
    ] as const) {
      const src = loadRawGlbGeometry(file);
      const srcTris = triCount(src);
      const srcPosSnap = Float32Array.from(
        src.getAttribute("position").array as Float32Array,
      );

      const split = splitVehicleWheels(slot, src);
      expect(split.tier).toBe("islands");
      expect(split.wheels).toHaveLength(4);
      expect(split.wheels.filter((w) => w.front)).toHaveLength(2);
      expect(split.wheels.filter((w) => !w.front)).toHaveLength(2);

      // 100% triangle conservation & zero fallback caps
      const extractedTotal =
        triCount(split.chassisGeo) +
        split.wheels.reduce((s, w) => s + triCount(w.geometry), 0);
      expect(extractedTotal).toBe(srcTris);
      for (const w of split.wheels) {
        expect(w.usedFallbackCap).toBe(false);
        expect(w.extractedTris).toBeGreaterThanOrEqual(
          MIN_EXTRACTED_WHEEL_TRIS,
        );
        expect(w.radius).toBeGreaterThan(0.3);
        expect(w.radius).toBeLessThan(0.45);
      }

      // Source geometry must remain 100% unmodified for InstancedMesh ambient traffic
      expect(src.getAttribute("position").array).toEqual(srcPosSnap);
    }
  });

  it("keeps welded tyre shells intact on bus, auto, scooter, and hybrid bike GLBs", () => {
    const cases = [
      {
        slot: "bus",
        file: "traffic-bus.glb",
        expected: 4,
        front: 2,
        tier: "cylindrical",
      },
      {
        slot: "auto",
        file: "traffic-auto.glb",
        expected: 3,
        front: 1,
        tier: "cylindrical",
      },
      {
        slot: "scooter",
        file: "ride-scooter.glb",
        expected: 2,
        front: 1,
        tier: "cylindrical",
      },
      {
        slot: "bike",
        file: "ride-bike.glb",
        expected: 2,
        front: 1,
        tier: "hybrid",
      },
    ] as const;

    for (const c of cases) {
      const src = loadRawGlbGeometry(c.file);
      const srcTris = triCount(src);
      const split = splitVehicleWheels(c.slot, src);
      expect(split.tier).toBe(c.tier);
      expect(split.wheels).toHaveLength(c.expected);
      expect(split.wheels.filter((w) => w.front)).toHaveLength(c.front);
      expect(splitVehicleWheels(c.slot, src)).toBe(split);
      if (c.slot !== "bike")
        expect(split.chassisGeo.getAttribute("position").array).toEqual(
          src.getAttribute("position").array,
        );
      let total = triCount(split.chassisGeo);
      for (const part of split.wheels) {
        if (c.slot === "bike" && part.front) {
          expect(part.usedFallbackCap).toBe(false);
          expect(part.extractedTris).toBeGreaterThanOrEqual(
            MIN_EXTRACTED_WHEEL_TRIS,
          );
          total += triCount(part.geometry);
          continue;
        }
        expect(part.extractedTris).toBe(0);
        expect(part.usedFallbackCap).toBe(true);
        const pos = part.geometry.getAttribute("position");
        for (let j = 0; j < pos.count; j++)
          expect(Math.hypot(pos.getY(j), pos.getZ(j))).toBeLessThan(
            part.radius * 0.55,
          );
      }
      expect(total).toBe(srcTris);
    }
  });

  it("handles non-indexed geometries and caches splits across repeated steals without disposal crashes", () => {
    const src = loadRawGlbGeometry("traffic-suv.glb").toNonIndexed();
    const first = splitVehicleWheels("suv", src);
    const second = splitVehicleWheels("suv", src);
    expect(second).toBe(first);

    // Attach to a borrowed shell, release it like FreeRoam.releaseShell(), then steal AGAIN
    const chassisMat = new T.MeshPhysicalMaterial({ color: 0xb91c1c });
    const baseWheelMat = new T.MeshStandardMaterial({ color: 0xffffff });
    const stealAndRelease = () => {
      const group = new T.Group();
      const { chassisMesh, wheels } = attachSplitWheelMeshes(
        group,
        splitVehicleWheels("suv", src),
        chassisMat,
        baseWheelMat,
        { scale: 1, sharedChassisMaterial: true },
      );
      expect(chassisMesh.material).toBe(chassisMat);
      expect(chassisMesh.userData.sharedFleetGeometry).toBe(true);
      for (const w of wheels) {
        const wm = w.spin!.children[0] as T.Mesh;
        // Wheels MUST receive the unmodified base material, never the recolored shader mat
        expect(wm.material).toBe(baseWheelMat);
        expect(wm.userData.sharedFleetGeometry).toBe(true);
        expect(wm.userData.sharedPoolMaterial).toBe(true);
      }
      // Simulate FreeRoam.releaseShell() safe disposal guard
      group.traverse((o) => {
        if (!(o instanceof T.Mesh)) return;
        if (!o.userData.sharedFleetGeometry) o.geometry.dispose();
        if (o.userData.sharedPoolMaterial) return;
      });
      return wheels;
    };

    const w1 = stealAndRelease();
    const w2 = stealAndRelease();
    expect(w1).toHaveLength(4);
    expect(w2).toHaveLength(4);
    // Cached geometry attributes are still intact after two steal/release cycles
    expect(first.chassisGeo.getAttribute("position").count).toBeGreaterThan(
      100,
    );
    expect(
      first.wheels[0].geometry.getAttribute("position").count,
    ).toBeGreaterThan(50);
  });

  it("syncVehicleWheels uses hero-radian scaling (0.34 / worldRadius), exact signs, and tight 2/3-wheeler steer clamps", () => {
    const mkWheel = (x: number, front: boolean, radius: number) => {
      const hub = new T.Group();
      hub.position.set(x, radius, front ? -1.2 : 1.2);
      const spin = new T.Group();
      hub.add(spin);
      return { hub, spin, front, radius };
    };

    const busWheels: Wheels = [
      mkWheel(-1.0, true, 0.46),
      mkWheel(1.0, false, 0.46),
    ];
    const scooterWheels: Wheels = [
      mkWheel(0, true, 0.24),
      mkWheel(0, false, 0.24),
    ];

    const state = {
      steerAngle: 0.5,
      wheelSpin: 10,
      wheelSpinRad: [10, 10, 10, 10] as [number, number, number, number],
      phase: 1,
      bodyPitchRad: 0.05,
      bodyRollRad: 0.04,
    };

    syncVehicleWheels(busWheels, state, {
      maxSteerRad: wheelSteerLimitForSlot("bus"),
      compensatePitchRoll: isFourWheelSlot("bus"),
    });
    syncVehicleWheels(scooterWheels, state, {
      maxSteerRad: wheelSteerLimitForSlot("scooter"),
      compensatePitchRoll: isFourWheelSlot("scooter"),
    });

    // Front wheels steer negative around Y for -Z forward; rear stays 0
    expect(busWheels[0].hub.rotation.y).toBeCloseTo(-0.5, 5);
    expect(busWheels[1].hub.rotation.y).toBe(0);
    // Scooter front steering is clamped to +-0.26 rad (~15 deg) and skips pitch/roll heave
    expect(scooterWheels[0].hub.rotation.y).toBeCloseTo(-0.26, 5);
    expect(scooterWheels[0].hub.position.y).toBeCloseTo(0.24, 5);

    // Smaller scooter wheel spins proportionally faster than larger bus wheel at same speed
    const busSpin = busWheels[0].spin!.rotation.x;
    const scooterSpin = scooterWheels[0].spin!.rotation.x;
    expect(busSpin).toBeCloseTo((-10 * HERO_WHEEL_RADIUS) / 0.46, 5);
    expect(scooterSpin).toBeCloseTo((-10 * HERO_WHEEL_RADIUS) / 0.24, 5);
    expect(Math.abs(scooterSpin)).toBeGreaterThan(Math.abs(busSpin));
  });
});
