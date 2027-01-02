import { describe, expect, it, beforeEach } from "vitest";
import * as T from "three";
import { TrafficFlow, type Driver } from "../src/engine/freeRoam/TrafficFlow";
import type { Streets } from "../src/engine/freeRoam/Navigation";
import {
  AMBIENT_VEHICLE_TYPES,
  DRIVER_CONFIGS,
  DRIVER_LOD_CONFIG,
  DRIVER_TYPES,
  DriverModelRegistry,
  DriverPool,
  VEHICLE_CONFIGS,
  VEHICLE_TYPES,
  VehicleFactory,
  VehicleMaterialPool,
  VehicleModelRegistry,
  buyHeroPaint,
  classifyMaterialSlot,
  equipHeroPaint,
  getEquippedHeroPaint,
  getHeroPaints,
  normalizeVehicleScene,
  pickTrafficVariant,
  resetHeroPaintStore,
  validateRegistryConfig,
  type DriverTypeId,
  type VehicleTypeId,
} from "../src/engine/freeRoam/registry";

function seededRng(seed = 123456789) {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeSyntheticVehicleScene(type: VehicleTypeId): T.Group {
  const cfg = VEHICLE_CONFIGS[type];
  const g = new T.Group();
  const primaryMatName = cfg.materialSlots.primary[0] ?? "body";
  const body = new T.Mesh(
    new T.BoxGeometry(cfg.approxWidth, cfg.approxHeight, cfg.targetLength),
    new T.MeshStandardMaterial({ name: primaryMatName, color: 0xffffff }),
  );
  body.name = `${type}_body`;
  body.position.y = cfg.approxHeight * 0.5;
  g.add(body);

  if (type === "hero_car") {
    const tire = new T.Mesh(
      new T.CylinderGeometry(0.32, 0.32, 0.25, 8),
      new T.MeshStandardMaterial({ name: "Tires", color: 0x111111 }),
    );
    tire.name = "Wheel_FL";
    tire.position.set(-0.8, 0.32, -1.3);
    g.add(tire);

    const glass = new T.Mesh(
      new T.BoxGeometry(1.2, 0.4, 0.8),
      new T.MeshStandardMaterial({ name: "Glass_Gray", color: 0x111111 }),
    );
    glass.name = "Windshield";
    glass.position.set(0, 0.9, -0.3);
    g.add(glass);

    const accent = new T.Mesh(
      new T.BoxGeometry(0.2, 0.2, 0.2),
      new T.MeshStandardMaterial({ name: "Ferrari_Yellow", color: 0xffd700 }),
    );
    accent.name = "Caliper_Accent";
    accent.position.set(0, 0.5, 0);
    g.add(accent);
  }

  return g;
}

function makeSyntheticDriverTemplate(id: DriverTypeId) {
  const cfg = DRIVER_CONFIGS[id];
  const scene = new T.Group();
  const hips = new T.Bone();
  hips.name = "mixamorig:Hips";
  hips.position.set(0, 0.95, 0);
  const spine = new T.Bone();
  spine.name = "mixamorig:Spine";
  spine.position.set(0, 0.2, 0);
  hips.add(spine);
  scene.add(hips);

  const mesh = new T.Mesh(
    new T.BoxGeometry(0.45, cfg.targetHeight, 0.28),
    new T.MeshStandardMaterial({ color: 0xd9b391 }),
  );
  mesh.position.y = cfg.targetHeight * 0.5;
  scene.add(mesh);

  return {
    id,
    config: cfg,
    scene,
    hasSkin: false,
    boneCount: 2,
    embeddedClips: [],
    normalizedScale: 1,
    sharedMaterial: mesh.material as T.Material,
  };
}

function buildTestHarness() {
  const vehicleRegistry = new VehicleModelRegistry();
  for (const type of VEHICLE_TYPES) {
    vehicleRegistry.registerTemplate(
      normalizeVehicleScene(type, makeSyntheticVehicleScene(type)),
    );
  }

  const driverRegistry = new DriverModelRegistry();
  for (const id of DRIVER_TYPES) {
    driverRegistry.registerTemplate(makeSyntheticDriverTemplate(id));
  }

  const materialPool = new VehicleMaterialPool();
  materialPool.buildAll(vehicleRegistry);

  const driverPool = new DriverPool(driverRegistry);
  const factory = new VehicleFactory(vehicleRegistry, materialPool, driverPool);

  return { vehicleRegistry, driverRegistry, materialPool, driverPool, factory };
}

describe("Locked 6-Vehicle & 2-Driver Registry", () => {
  beforeEach(() => {
    resetHeroPaintStore();
  });

  it("locks strictly 6 vehicle types, 2 driver types, and 28 valid variants", () => {
    expect(VEHICLE_TYPES).toEqual([
      "hero_car",
      "car",
      "bus",
      "auto",
      "bike",
      "scooter",
    ]);
    expect(AMBIENT_VEHICLE_TYPES).toEqual([
      "car",
      "bus",
      "auto",
      "bike",
      "scooter",
    ]);
    expect(DRIVER_TYPES).toEqual(["city_girl", "city_boy"]);
    expect(validateRegistryConfig()).toEqual([]);

    const totalVariants = VEHICLE_TYPES.reduce(
      (sum, t) => sum + VEHICLE_CONFIGS[t].variants.length,
      0,
    );
    expect(totalVariants).toBe(28);
    expect(VEHICLE_CONFIGS.hero_car.allowInAmbientTraffic).toBe(false);
  });

  it("never leaks hero_car into ambient traffic and honors airport_corridor override & anti-repeat", () => {
    expect(() => pickTrafficVariant("hero_car")).toThrow();

    // Monte Carlo check for airport_corridor bus cyan override (45% vs default 25%)
    const rngDefault = seededRng(42);
    const rngAirport = seededRng(42);
    let defaultCyan = 0;
    let airportCyan = 0;
    const N = 4000;
    for (let i = 0; i < N; i++) {
      if (pickTrafficVariant("bus", { rng: rngDefault }).id === "airport_ac_cyan")
        defaultCyan++;
      if (
        pickTrafficVariant("bus", {
          zoneId: "airport_corridor",
          rng: rngAirport,
        }).id === "airport_ac_cyan"
      )
        airportCyan++;
    }
    expect(defaultCyan / N).toBeGreaterThan(0.21);
    expect(defaultCyan / N).toBeLessThan(0.29);
    expect(airportCyan / N).toBeGreaterThan(0.41);
    expect(airportCyan / N).toBeLessThan(0.49);

    // Anti-repeat reduces consecutive duplicates on `car` (>= 4 variants)
    const rngNoAnti = seededRng(99);
    const rngAnti = seededRng(99);
    let dupNoAnti = 0;
    let dupAnti = 0;
    let prev1 = "";
    const recent: string[] = [];
    for (let i = 0; i < 3000; i++) {
      const a = pickTrafficVariant("car", { rng: rngNoAnti }).id;
      if (a === prev1) dupNoAnti++;
      prev1 = a;

      const b = pickTrafficVariant("car", {
        recentVariantIds: recent,
        rng: rngAnti,
      }).id;
      if (b === recent[recent.length - 1]) dupAnti++;
      recent.push(b);
      if (recent.length > 2) recent.shift();
    }
    expect(dupAnti).toBeLessThan(dupNoAnti);

    // Auto skips aggressive anti-repeat so classic_blr_green stays authentic at ~75%
    const rngAuto = seededRng(777);
    let classicCount = 0;
    const autoRecent: string[] = [];
    for (let i = 0; i < 4000; i++) {
      const v = pickTrafficVariant("auto", {
        recentVariantIds: autoRecent,
        rng: rngAuto,
      }).id;
      if (v === "classic_blr_green") classicCount++;
      autoRecent.push(v);
      if (autoRecent.length > 2) autoRecent.shift();
    }
    expect(classicCount / 4000).toBeGreaterThan(0.71);
    expect(classicCount / 4000).toBeLessThan(0.79);
  });

  it("classifies body-only slots and excludes tires, glass, lights, and interior", () => {
    const heroCfg = VEHICLE_CONFIGS.hero_car;
    expect(classifyMaterialSlot("Body_Color", "Body", heroCfg)).toBe("primary");
    expect(classifyMaterialSlot("Ferrari_Yellow", "Caliper", heroCfg)).toBe(
      "accent",
    );
    for (const ignored of [
      "Tires",
      "Glass_Gray",
      "Taillight_Glass",
      "Projector_Glass",
      "Turn_Signal_LED",
      "metal_chrome",
      "Leather",
      "Interior_dark",
    ]) {
      expect(classifyMaterialSlot(ignored, ignored, heroCfg)).toBe("ignored");
    }
  });

  it("builds 28 shared variant materials once, shares <=3 atlas shader programs, and allocates ZERO materials across 100 swaps", () => {
    const { materialPool, factory } = buildTestHarness();
    expect(materialPool.size).toBe(28);
    expect(materialPool.materialBuildCount).toBe(28);
    // Strictly 1 shared shader program per mask mode (preserve / recolor / neutral), never 20+
    const shaderKeys = materialPool.getUniqueShaderProgramKeys();
    expect(shaderKeys.length).toBeLessThanOrEqual(3);
    expect(new Set(shaderKeys)).toEqual(
      new Set([
        "gd-reg-atlas-preserve",
        "gd-reg-atlas-recolor",
        "gd-reg-atlas-neutral",
      ]),
    );

    const car = factory.createVehicleInstance("car", {
      variantId: "pearl_white",
      withDriver: false,
    })!;
    const hero = factory.createVehicleInstance("hero_car", {
      variantId: "stealth_matte_black",
      withDriver: false,
    })!;

    // Verify excluded hero_car meshes (Tires & Glass_Gray) never change material
    const tireMesh = hero.meshes.find((m) => m.name === "Wheel_FL")!;
    const glassMesh = hero.meshes.find((m) => m.name === "Windshield")!;
    const origTireMat = tireMesh.material;
    const origGlassMat = glassMesh.material;

    const carVariants = VEHICLE_CONFIGS.car.variants;
    const heroVariants = VEHICLE_CONFIGS.hero_car.variants;
    const beforeBuilds = materialPool.materialBuildCount;

    for (let i = 0; i < 100; i++) {
      const cv = carVariants[i % carVariants.length];
      expect(factory.applyVariant(car, cv.id)).toBe(true);
      expect(car.meshes[0].material).toBe(materialPool.get("car", cv.id)!.primary);

      const hv = heroVariants[i % heroVariants.length];
      expect(factory.applyVariant(hero, hv.id)).toBe(true);
    }

    expect(materialPool.materialBuildCount).toBe(beforeBuilds);
    expect(tireMesh.material).toBe(origTireMat);
    expect(glassMesh.material).toBe(origGlassMat);
  });

  it("caps normalized bus width <= 2.55m, places bus seat behind windshield, and enforces hero exit clearance", () => {
    // Use exact raw dimensions of traffic-bus.glb (2.505 x 3.101 x 9.329)
    const rawBus = new T.Group();
    const busMesh = new T.Mesh(
      new T.BoxGeometry(2.505, 3.101, 9.329),
      new T.MeshStandardMaterial({ name: "traffic-bus_mat" }),
    );
    busMesh.position.y = 3.101 * 0.5;
    rawBus.add(busMesh);
    const busTemplate = normalizeVehicleScene("bus", rawBus);
    expect(busTemplate.collider.width).toBeLessThanOrEqual(2.55 + 1e-4);
    expect(busTemplate.collider.length).toBeGreaterThanOrEqual(9.3);
    expect(busTemplate.collider.length).toBeLessThanOrEqual(9.6);
    // Bus driver seat must sit safely behind front windshield (not inside it)
    const halfBusLen = busTemplate.collider.length * 0.5;
    expect(Math.abs(VEHICLE_CONFIGS.bus.driverSeat.position[2])).toBeLessThan(
      halfBusLen - 0.5,
    );

    // Hero car exit clearance must be at least halfWidth + 0.65m
    const { factory } = buildTestHarness();
    const hero = factory.createVehicleInstance("hero_car", {
      withDriver: false,
    })!;
    const exit = factory.getExitWorldTransform(hero);
    expect(Math.abs(exit.position.x)).toBeGreaterThanOrEqual(
      hero.collider.width * 0.5 + 0.65,
    );
  });

  it("recycles DriverPool instances with zero leaks across 50 spawn/despawn cycles", () => {
    const { driverPool, factory } = buildTestHarness();
    const rng = seededRng(2027);

    for (let cycle = 0; cycle < 50; cycle++) {
      const batch = AMBIENT_VEHICLE_TYPES.map((type) =>
        factory.createVehicleInstance(type, { withDriver: true, rng })!,
      );
      expect(driverPool.stats().active).toBe(AMBIENT_VEHICLE_TYPES.length);
      for (const inst of batch) {
        expect(inst.occupancy).toBe("npc");
        factory.releaseVehicleInstance(inst);
        expect(inst.occupancy).toBe("empty");
      }
      expect(driverPool.stats().active).toBe(0);
    }

    const st = driverPool.stats();
    expect(st.active).toBe(0);
    expect(st.pooled).toBe(st.totalCreated);
    expect(st.totalCreated).toBeLessThanOrEqual(AMBIENT_VEHICLE_TYPES.length * 2);
  });

  it("handles occupancy transitions, player swap without destroying player mesh, LOD, and safe exit bounds", () => {
    const { driverPool, factory } = buildTestHarness();
    const playerMesh = new T.Group();
    playerMesh.name = "PlayerCharacter";

    for (const type of VEHICLE_TYPES) {
      const inst = factory.createVehicleInstance(type, {
        withDriver: true,
        driverId: "city_girl",
      })!;
      inst.root.position.set(10, 0, -25);
      inst.root.rotation.y = 0.35;

      expect(inst.occupancy).toBe("npc");
      expect(inst.npcDriver?.driverId).toBe("city_girl");

      // Swap NPC -> player cleanly returns NPC to pool and attaches player mesh
      const prev = factory.swapDriverToPlayer(inst, playerMesh);
      expect(prev.previousRole).toBe("npc");
      expect(prev.previousDriverId).toBe("city_girl");
      expect(inst.occupancy).toBe("player");
      expect(driverPool.stats().active).toBe(0);
      expect(playerMesh.parent).toBe(inst.driverSeatAnchor);

      // Unmount detaches player mesh without destroying it
      factory.unmountDriver(inst);
      expect(inst.occupancy).toBe("empty");
      expect(playerMesh.parent).toBeNull();

      // Exit transform must sit on y = vehicle.y strictly outside the vehicle collider
      const exit = factory.getExitWorldTransform(inst);
      expect(exit.position.y).toBeCloseTo(inst.root.position.y, 4);
      const localExit = inst.root.worldToLocal(exit.position.clone());
      const halfW = inst.collider.width * 0.5;
      const halfL = inst.collider.length * 0.5;
      const outsideXZ =
        Math.abs(localExit.x) > halfW + 0.05 ||
        Math.abs(localExit.z) > halfL + 0.05;
      expect(outsideXZ).toBe(true);

      factory.releaseVehicleInstance(inst);
    }

    // Verify Driver Distance LOD: enclosed <= 60m, open <= 120m, player never culled
    const encCar = factory.createVehicleInstance("car", {
      withDriver: true,
      driverId: "city_boy",
    })!;
    const openBike = factory.createVehicleInstance("bike", {
      withDriver: true,
      driverId: "city_girl",
    })!;
    const playerCar = factory.createVehicleInstance("hero_car", {
      withDriver: false,
    })!;
    factory.mountDriver(playerCar, "city_boy", { role: "player" });

    encCar.root.position.set(0, 0, -(DRIVER_LOD_CONFIG.enclosedCullMeters + 15));
    openBike.root.position.set(0, 0, -(DRIVER_LOD_CONFIG.enclosedCullMeters + 15));
    playerCar.root.position.set(0, 0, -200);

    factory.updateDriverLOD(new T.Vector3(0, 0, 0));
    expect(encCar.npcDriver!.holder.visible).toBe(false);
    expect(openBike.npcDriver!.holder.visible).toBe(true);
    expect(playerCar.npcDriver!.holder.visible).toBe(true);

    openBike.root.position.set(0, 0, -(DRIVER_LOD_CONFIG.openCullMeters + 15));
    factory.updateDriverLOD(new T.Vector3(0, 0, 0));
    expect(openBike.npcDriver!.holder.visible).toBe(false);
  });

  it("supports HeroPaintStore default, purchase, and equip flows", () => {
    expect(getEquippedHeroPaint().id).toBe("stealth_matte_black");
    expect(getHeroPaints()).toHaveLength(5);
    expect(equipHeroPaint("apex_crimson")).toBe(false);

    const failBuy = buyHeroPaint("apex_crimson", 500);
    expect(failBuy.ok).toBe(false);
    expect(failBuy.cost).toBe(2000);

    const okBuy = buyHeroPaint("apex_crimson", 2500);
    expect(okBuy.ok).toBe(true);
    expect(okBuy.remaining).toBe(500);
    expect(getEquippedHeroPaint().id).toBe("apex_crimson");
    expect(equipHeroPaint("stealth_matte_black")).toBe(true);
    expect(getEquippedHeroPaint().id).toBe("stealth_matte_black");
  });

  it("keeps parked/exited player cars solid so traffic behind brakes and never passes through", () => {
    const emptyStreets = {
      data: { ways: [] },
      near: () => [],
      exits: () => [],
      x: () => 0,
      z: () => 0,
    } as unknown as Streets;

    const flow = new TrafficFlow(emptyStreets);
    const onFootPlayer = { x: 6, y: 0, z: 0 };
    // Prime local centre once so initial moved > 125 reset doesn't clear our test car
    flow.step(onFootPlayer, 0, 1 / 60, 10, false);

    // Straight north-bound road path along -Z from z=40 to z=-80
    const path = [
      { id: 1, x: 0, y: 0, z: 40, yaw: 0, at: 0 },
      { id: 2, x: 0, y: 0, z: -80, yaw: 0, at: 120 },
    ];
    const follower: Driver = {
      x: 0,
      y: 0,
      z: 20,
      yaw: 0,
      kind: "car",
      paint: 0,
      variantId: "deep_red",
      at: 20,
      index: 0,
      speed: 12,
      cruise: 12,
      brake: false,
      path,
    };
    flow.cars.push(follower);

    // Player exited car at (0, 0, 0) and walked away to (6, 0, 0) on the sidewalk
    flow.parkedPlayerCar = {
      x: 0,
      y: 0,
      z: 0,
      yaw: 0,
      kind: "car",
      paint: 0,
      at: 0,
      index: 0,
      speed: 0,
      cruise: 0,
      brake: false,
      path: [],
      parked: true,
      length: 4.45,
      radius: 0.96,
    };

    for (let i = 0; i < 180; i++) {
      flow.step(onFootPlayer, 0, 1 / 60, 10, false);
    }

    // Traffic behind must have braked to a stop BEHIND z=0 (z > +4.5m), never ghosting through z < 0
    expect(follower.speed).toBeLessThan(0.5);
    expect(follower.brake).toBe(true);
    expect(follower.z).toBeGreaterThan(4.2);
  });

  it("preserves exact bike variant material across NPC, player swap, and re-entry", () => {
    const { materialPool, factory } = buildTestHarness();
    const bike = factory.createVehicleInstance("bike", {
      variantId: "street_orange",
      withDriver: true,
      driverId: "city_boy",
    })!;
    const npcMat = bike.meshes[0].material;
    expect(bike.variantId).toBe("street_orange");
    expect(npcMat).toBe(materialPool.get("bike", "street_orange")!.primary);

    // Swap from city_boy -> player (BF/GF) -> empty (parked) -> city_girl: color never changes
    const playerMesh = new T.Group();
    factory.swapDriverToPlayer(bike, playerMesh);
    expect(bike.variantId).toBe("street_orange");
    expect(bike.meshes[0].material).toBe(npcMat);

    factory.unmountDriver(bike);
    expect(bike.variantId).toBe("street_orange");
    expect(bike.meshes[0].material).toBe(npcMat);

    factory.mountDriver(bike, "city_girl", { role: "npc" });
    expect(bike.variantId).toBe("street_orange");
    expect(bike.meshes[0].material).toBe(npcMat);
  });
});
