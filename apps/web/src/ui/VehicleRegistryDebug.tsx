import { useEffect, useRef, useState } from "react";
import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { clone as skeletonClone } from "three/examples/jsm/utils/SkeletonUtils.js";
import {
  DRIVER_CONFIGS,
  DriverModelRegistry,
  DriverPool,
  VEHICLE_CONFIGS,
  VEHICLE_TYPES,
  VehicleFactory,
  VehicleMaterialPool,
  VehicleModelRegistry,
  type DriverTypeId,
  type VehicleInstance,
  type VehicleTypeId,
} from "../engine/freeRoam/registry";
import { rigHeroWheels } from "../engine/car/HeroCarBuilder";
import { syncVehicleWheels, type Wheels } from "../engine/car/wheelSync";
import {
  splitVehicleWheels,
  wheelSteerLimitForSlot,
} from "../engine/freeRoam/WheelRigSplitter";

type DriverMode = "mixed" | "city_girl" | "city_boy" | "empty";
type LightingMode = "day" | "night";
type CameraPreset =
  | "overview"
  | "front"
  | "side"
  | "two_wheelers"
  | "car_closeup"
  | "bus_closeup"
  | "auto_closeup"
  | "hero_closeup";

type RowItem = {
  type: VehicleTypeId;
  x: number;
  instance: VehicleInstance;
  variantIndex: number;
  colliderHelper: T.Group;
  wheels: Wheels;
};

const ROW_X: Record<VehicleTypeId, number> = {
  scooter: -10.2,
  bike: -7.4,
  auto: -4.2,
  car: -0.4,
  hero_car: 3.6,
  bus: 8.8,
};

const MIXED_DRIVERS: Record<VehicleTypeId, DriverTypeId> = {
  scooter: "city_girl",
  bike: "city_boy",
  auto: "city_boy",
  car: "city_girl",
  hero_car: "city_boy",
  bus: "city_boy",
};

const CAMERA_PRESETS: Record<
  CameraPreset,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  overview: { pos: [-1.5, 6.2, -16.8], target: [-0.2, 1.15, 0] },
  front: { pos: [0.5, 2.5, -11.5], target: [0.5, 1.15, 0] },
  side: { pos: [-18.5, 3.2, -4.0], target: [0, 1.1, 0] },
  two_wheelers: { pos: [-7.2, 2.1, -6.2], target: [-7.2, 0.9, 0] },
  car_closeup: { pos: [1.9, 2.0, -5.2], target: [-0.4, 0.95, 0] },
  bus_closeup: { pos: [12.4, 3.1, -9.2], target: [8.8, 1.65, -2.1] },
  auto_closeup: { pos: [-2.2, 1.75, -4.2], target: [-4.2, 0.95, 0] },
  hero_closeup: { pos: [5.6, 1.85, -4.9], target: [3.6, 0.72, 0] },
};

function buildColliderAndExitHelper(
  inst: VehicleInstance,
  factory: VehicleFactory,
): T.Group {
  const g = new T.Group();
  g.name = `DebugHelper:${inst.type}`;

  const boxGeo = new T.BoxGeometry(
    inst.collider.width,
    inst.collider.height,
    inst.collider.length,
  );
  const edges = new T.EdgesGeometry(boxGeo);
  boxGeo.dispose();
  const wire = new T.LineSegments(
    edges,
    new T.LineBasicMaterial({ color: 0x22d3ee }),
  );
  wire.position.set(...inst.collider.centerOffset);
  g.add(wire);

  // Forward (-Z) indicator arrow at front of vehicle
  const arrow = new T.ArrowHelper(
    new T.Vector3(0, 0, -1),
    new T.Vector3(0, 0.25, -inst.collider.length * 0.5),
    1.1,
    0xf59e0b,
    0.3,
    0.2,
  );
  g.add(arrow);

  // Exit anchor marker in vehicle-local space (matches getExitWorldTransform)
  const exit = factory.getExitWorldTransform(inst);
  const localExit = exit.position.clone().sub(inst.root.position);
  const exitSphere = new T.Mesh(
    new T.SphereGeometry(0.18, 16, 12),
    new T.MeshBasicMaterial({ color: 0x22c55e }),
  );
  exitSphere.position.set(localExit.x, 0.18, localExit.z);
  g.add(exitSphere);

  const exitPole = new T.Mesh(
    new T.CylinderGeometry(0.03, 0.03, 1.65, 8),
    new T.MeshBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0.7 }),
  );
  exitPole.position.set(localExit.x, 0.825, localExit.z);
  g.add(exitPole);

  return g;
}

export default function VehicleRegistryDebug() {
  const mountRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState("Loading 6 vehicles + 2 drivers…");
  const [error, setError] = useState<string | null>(null);
  const [driverMode, setDriverMode] = useState<DriverMode>("mixed");
  const [lighting, setLighting] = useState<LightingMode>("day");
  const [showColliders, setShowColliders] = useState(false);
  const [showStanding, setShowStanding] = useState(false);
  const [spinWheels, setSpinWheels] = useState(false);
  const [colorStep, setColorStep] = useState(0);
  const [summary, setSummary] = useState<
    Array<{
      type: VehicleTypeId;
      variantLabel: string;
      primary: string;
      occupancy: string;
      sizeText: string;
      driveSide: string;
    }>
  >([]);
  const [poolInfo, setPoolInfo] = useState({
    materials: 0,
    activeDrivers: 0,
    pooledDrivers: 0,
    totalCreatedDrivers: 0,
  });

  const apiRef = useRef<{
    applyAllVariants: (step: number) => void;
    applyDriverMode: (mode: DriverMode) => void;
    setCollidersVisible: (v: boolean) => void;
    setStandingVisible: (v: boolean) => void;
    setSpinWheels: (v: boolean) => void;
    setLightingMode: (mode: LightingMode) => void;
    setCameraPreset: (preset: CameraPreset) => void;
  } | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    let rafId = 0;

    const renderer = new T.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new T.Scene();
    scene.background = new T.Color(0xcbd8e6);

    const camera = new T.PerspectiveCamera(
      44,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.1,
      200,
    );
    camera.position.set(...CAMERA_PRESETS.overview.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.target.set(...CAMERA_PRESETS.overview.target);
    controls.update();

    // Ground plane + y = 0 reference grid
    const groundMat = new T.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.9,
      metalness: 0.05,
    });
    const ground = new T.Mesh(new T.PlaneGeometry(80, 60), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = 0;
    ground.receiveShadow = true;
    scene.add(ground);

    const grid = new T.GridHelper(60, 60, 0x38bdf8, 0x475569);
    grid.position.y = 0.002;
    scene.add(grid);

    // Lighting rig (day / night toggleable)
    const hemi = new T.HemisphereLight(0xeef6ff, 0x3b4252, 1.15);
    scene.add(hemi);

    const sun = new T.DirectionalLight(0xfff7ed, 2.2);
    sun.position.set(14, 24, -14);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -22;
    sun.shadow.camera.right = 22;
    sun.shadow.camera.top = 16;
    sun.shadow.camera.bottom = -16;
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 65;
    scene.add(sun);

    const rim = new T.DirectionalLight(0x60a5fa, 0.55);
    rim.position.set(-14, 9, 12);
    scene.add(rim);

    const vehicleRegistry = new VehicleModelRegistry();
    const driverRegistry = new DriverModelRegistry();
    const materialPool = new VehicleMaterialPool();
    const driverPool = new DriverPool(driverRegistry);
    const factory = new VehicleFactory(vehicleRegistry, materialPool, driverPool);

    const rows: RowItem[] = [];
    const standingGroup = new T.Group();
    standingGroup.name = "RawStandingDrivers";
    standingGroup.visible = false;
    scene.add(standingGroup);

    const refreshHud = () => {
      setSummary(
        rows.map((r) => {
          const cfg = VEHICLE_CONFIGS[r.type];
          const v = cfg.variants[r.variantIndex % cfg.variants.length];
          const c = r.instance.collider;
          return {
            type: r.type,
            variantLabel: v.label,
            primary: v.primary,
            occupancy: r.instance.npcDriver
              ? `${r.instance.occupancy}:${r.instance.npcDriver.driverId}`
              : r.instance.occupancy,
            sizeText: `${c.width.toFixed(2)}×${c.height.toFixed(2)}×${c.length.toFixed(2)}m`,
            driveSide: cfg.driverSeat.driveSide,
          };
        }),
      );
      const st = factory.stats();
      setPoolInfo({
        materials: materialPool.size,
        activeDrivers: st.drivers.active,
        pooledDrivers: st.drivers.pooled,
        totalCreatedDrivers: st.drivers.totalCreated,
      });
    };

    const applyAllVariants = (step: number) => {
      for (const r of rows) {
        const variants = VEHICLE_CONFIGS[r.type].variants;
        r.variantIndex = step % variants.length;
        factory.applyVariant(r.instance, variants[r.variantIndex].id);
      }
      refreshHud();
    };

    const applyDriverMode = (mode: DriverMode) => {
      for (const r of rows) {
        if (mode === "empty") {
          factory.unmountDriver(r.instance);
        } else {
          const driverId: DriverTypeId =
            mode === "mixed" ? MIXED_DRIVERS[r.type] : mode;
          factory.mountDriver(r.instance, driverId, { role: "npc" });
        }
      }
      refreshHud();
    };

    const setCollidersVisible = (v: boolean) => {
      for (const r of rows) r.colliderHelper.visible = v;
    };

    const setStandingVisible = (v: boolean) => {
      standingGroup.visible = v;
    };

    let spinActive = false;
    let spinRad = 0;
    const setSpinWheelsMode = (v: boolean) => {
      spinActive = v;
    };

    const setLightingMode = (mode: LightingMode) => {
      if (mode === "night") {
        scene.background = new T.Color(0x0b1220);
        groundMat.color.setHex(0x111827);
        hemi.color.setHex(0x3b82f6);
        hemi.groundColor.setHex(0x0f172a);
        hemi.intensity = 0.65;
        sun.color.setHex(0x93c5fd);
        sun.intensity = 0.55;
        rim.color.setHex(0x38bdf8);
        rim.intensity = 0.95;
        renderer.toneMappingExposure = 1.12;
      } else {
        scene.background = new T.Color(0xcbd8e6);
        groundMat.color.setHex(0x334155);
        hemi.color.setHex(0xeef6ff);
        hemi.groundColor.setHex(0x3b4252);
        hemi.intensity = 1.15;
        sun.color.setHex(0xfff7ed);
        sun.intensity = 2.2;
        rim.color.setHex(0x60a5fa);
        rim.intensity = 0.55;
        renderer.toneMappingExposure = 1.08;
      }
    };

    const setCameraPreset = (preset: CameraPreset) => {
      const p = CAMERA_PRESETS[preset];
      camera.position.set(...p.pos);
      controls.target.set(...p.target);
      controls.update();
    };

    apiRef.current = {
      applyAllVariants,
      applyDriverMode,
      setCollidersVisible,
      setStandingVisible,
      setSpinWheels: setSpinWheelsMode,
      setLightingMode,
      setCameraPreset,
    };

    void (async () => {
      try {
        await Promise.all([
          vehicleRegistry.preloadAll((done, total) => {
            if (!disposed) setStatus(`Loading vehicles ${done}/${total}…`);
          }),
          driverRegistry.preloadAll(),
        ]);
        if (disposed) return;

        materialPool.buildAll(vehicleRegistry);

        for (const type of VEHICLE_TYPES) {
          const defaultVariant = VEHICLE_CONFIGS[type].variants[0].id;
          const inst = factory.createVehicleInstance(type, {
            variantId: defaultVariant,
            withDriver: true,
            driverId: MIXED_DRIVERS[type],
          });
          if (!inst) continue;
          inst.root.position.set(ROW_X[type], 0, 0);
          scene.add(inst.root);

          // Rig wheels so "Spin Wheels" verifies rotation + untinted tires on all 6 vehicles
          const wheels: Wheels = [];
          const tmpl = vehicleRegistry.get(type);
          if (type === "hero_car") {
            const orient = inst.root.getObjectByName("Orient") as T.Group | null;
            if (orient) {
              inst.root.updateMatrixWorld(true);
              rigHeroWheels(orient, inst.root, wheels);
            }
          } else if (tmpl && inst.meshes[0]?.parent) {
            const slotKey = type === "car" ? "suv" : type;
            const mesh = inst.meshes[0];
            const split = splitVehicleWheels(slotKey, mesh.geometry, false);
            mesh.geometry = split.chassisGeo;
            const baseWheelMat =
              tmpl.baseMaterials.primary ??
              new T.MeshStandardMaterial({ color: 0x222222, roughness: 0.85 });
            split.wheels.forEach((part, idx) => {
              const hub = new T.Group();
              hub.name = `DebugWheelHub_${idx}`;
              hub.position.set(...part.center);
              const spin = new T.Group();
              const wMesh = new T.Mesh(part.geometry, baseWheelMat);
              wMesh.castShadow = true;
              wMesh.receiveShadow = true;
              spin.add(wMesh);
              hub.add(spin);
              mesh.parent!.add(hub);
              wheels.push({
                hub,
                spin,
                front: part.front,
                radius: part.radius * tmpl.scaleApplied,
              });
            });
          }

          const helper = buildColliderAndExitHelper(inst, factory);
          helper.position.copy(inst.root.position);
          helper.visible = false;
          scene.add(helper);

          rows.push({
            type,
            x: ROW_X[type],
            instance: inst,
            variantIndex: 0,
            colliderHelper: helper,
            wheels,
          });
        }

        // Build raw standing normalized city_girl (1.65m) and city_boy (1.75m) reference figures
        (["city_girl", "city_boy"] as const).forEach((id, idx) => {
          const tmpl = driverRegistry.get(id);
          if (!tmpl) return;
          const stand = (
            tmpl.hasSkin ? skeletonClone(tmpl.scene) : tmpl.scene.clone(true)
          ) as T.Group;
          stand.scale.setScalar(tmpl.normalizedScale);
          stand.rotation.y = DRIVER_CONFIGS[id].rotationOffsetY;
          stand.updateMatrixWorld(true);
          const box = new T.Box3().setFromObject(stand, true);
          stand.position.set(-12.6 - idx * 1.15, -box.min.y, 0);
          standingGroup.add(stand);
        });

        refreshHud();
        setStatus("Ready — 6 locked vehicles, 28 shared variants, 2 Mixamo drivers");

        Object.assign(window, {
          __vehicleDebug: {
            getState: () => ({
              materialPoolSize: materialPool.size,
              materialBuildCount: materialPool.materialBuildCount,
              stats: factory.stats(),
              vehicles: rows.map((r) => ({
                type: r.type,
                variantId: r.instance.variantId,
                occupancy: r.instance.occupancy,
                driverId: r.instance.npcDriver?.driverId ?? null,
                collider: r.instance.collider,
                exitWorld: factory.getExitWorldTransform(r.instance).position.toArray(),
              })),
            }),
            cycleColors: (step: number) => {
              setColorStep(step);
              applyAllVariants(step);
            },
            setDriverMode: (mode: DriverMode) => {
              setDriverMode(mode);
              applyDriverMode(mode);
            },
            setColliders: (v: boolean) => {
              setShowColliders(v);
              setCollidersVisible(v);
            },
            setStanding: (v: boolean) => {
              setShowStanding(v);
              setStandingVisible(v);
            },
            setSpinWheels: (v: boolean) => {
              setSpinWheels(v);
              setSpinWheelsMode(v);
            },
            setLighting: (m: LightingMode) => {
              setLighting(m);
              setLightingMode(m);
            },
            setPreset: setCameraPreset,
          },
        });
      } catch (e) {
        if (!disposed) {
          setError(e instanceof Error ? e.message : String(e));
        }
      }
    })();

    const onResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / Math.max(1, container.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener("resize", onResize);

    let lastTime = performance.now();
    const loop = () => {
      rafId = requestAnimationFrame(loop);
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastTime) * 0.001);
      lastTime = now;
      if (spinActive) {
        // 10 m/s (~36 km/h) rolling speed in hero-car radians (0.34 m radius)
        spinRad += (10 * dt) / 0.34;
        const steer = Math.sin(now * 0.0016) * 0.32;
        const mockVehicle = {
          steerAngle: steer,
          wheelSpin: spinRad,
          wheelSpinRad: [spinRad, spinRad, spinRad, spinRad] as [
            number,
            number,
            number,
            number,
          ],
          phase: 1,
          bodyPitchRad: 0,
          bodyRollRad: 0,
        };
        for (const r of rows) {
          if (!r.wheels.length) continue;
          syncVehicleWheels(r.wheels, mockVehicle, {
            maxSteerRad: wheelSteerLimitForSlot(r.type === "car" ? "suv" : r.type),
            compensatePitchRoll: false,
          });
        }
      }
      controls.update();
      renderer.render(scene, camera);
    };
    loop();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
      for (const r of rows) factory.releaseVehicleInstance(r.instance);
      driverPool.clearPool();
      materialPool.dispose();
      controls.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  const handleCycleColors = () => {
    const next = colorStep + 1;
    setColorStep(next);
    apiRef.current?.applyAllVariants(next);
  };

  const handleSwapDriver = () => {
    const order: DriverMode[] = ["mixed", "city_girl", "city_boy", "empty"];
    const next = order[(order.indexOf(driverMode) + 1) % order.length];
    setDriverMode(next);
    apiRef.current?.applyDriverMode(next);
  };

  const handleToggleColliders = () => {
    const next = !showColliders;
    setShowColliders(next);
    apiRef.current?.setCollidersVisible(next);
  };

  const handleToggleStanding = () => {
    const next = !showStanding;
    setShowStanding(next);
    apiRef.current?.setStandingVisible(next);
  };

  const handleToggleSpinWheels = () => {
    const next = !spinWheels;
    setSpinWheels(next);
    apiRef.current?.setSpinWheels(next);
  };

  const handleToggleLighting = () => {
    const next: LightingMode = lighting === "day" ? "night" : "day";
    setLighting(next);
    apiRef.current?.setLightingMode(next);
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "#0b1220",
        color: "#f8fafc",
        fontFamily: '"Inter Variable", system-ui, sans-serif',
      }}
    >
      <div ref={mountRef} style={{ position: "absolute", inset: 0 }} />

      {/* Top toolbar */}
      <div
        style={{
          position: "absolute",
          top: 12,
          left: 12,
          right: 12,
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          padding: "10px 14px",
          borderRadius: 12,
          background: "rgba(15, 23, 42, 0.88)",
          border: "1px solid rgba(148, 163, 184, 0.28)",
          backdropFilter: "blur(8px)",
          pointerEvents: "auto",
        }}
      >
        <div>
          <div style={{ fontWeight: 700, fontSize: 14, letterSpacing: "0.02em" }}>
            GRAVELDAY · Locked 6-Vehicle &amp; 2-Driver Registry Showcase
          </div>
          <div style={{ fontSize: 12, color: error ? "#fca5a5" : "#94a3b8", marginTop: 2 }}>
            {error ? `Error: ${error}` : status} · Shared Materials: {poolInfo.materials}/28 ·
            Drivers: {poolInfo.activeDrivers} active / {poolInfo.pooledDrivers} pooled (
            {poolInfo.totalCreatedDrivers} created)
          </div>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          <button type="button" onClick={handleCycleColors} style={btnStyle(true)}>
            Cycle Colors (Step {colorStep + 1})
          </button>
          <button type="button" onClick={handleSwapDriver} style={btnStyle(false)}>
            Driver: {driverMode.toUpperCase()}
          </button>
          <button type="button" onClick={handleToggleColliders} style={btnStyle(showColliders)}>
            {showColliders ? "Hide" : "Show"} Colliders &amp; Exit Anchors
          </button>
          <button type="button" onClick={handleToggleStanding} style={btnStyle(showStanding)}>
            {showStanding ? "Hide" : "Show"} Raw Standing Drivers
          </button>
          <button type="button" onClick={handleToggleSpinWheels} style={btnStyle(spinWheels)}>
            {spinWheels ? "Stop" : "Spin"} Wheels
          </button>
          <button type="button" onClick={handleToggleLighting} style={btnStyle(lighting === "night")}>
            Lighting: {lighting === "day" ? "Day" : "Night"}
          </button>
          <button
            type="button"
            onClick={() => apiRef.current?.setCameraPreset("overview")}
            style={btnStyle(false)}
          >
            Overview
          </button>
          <button
            type="button"
            onClick={() => apiRef.current?.setCameraPreset("front")}
            style={btnStyle(false)}
          >
            Front
          </button>
          <button
            type="button"
            onClick={() => apiRef.current?.setCameraPreset("two_wheelers")}
            style={btnStyle(false)}
          >
            2-Wheelers
          </button>
          <button
            type="button"
            onClick={() => apiRef.current?.setCameraPreset("car_closeup")}
            style={btnStyle(false)}
          >
            Car
          </button>
          <button
            type="button"
            onClick={() => apiRef.current?.setCameraPreset("bus_closeup")}
            style={btnStyle(false)}
          >
            Bus
          </button>
          <button
            type="button"
            onClick={() => apiRef.current?.setCameraPreset("auto_closeup")}
            style={btnStyle(false)}
          >
            Auto
          </button>
        </div>
      </div>

      {/* Bottom per-vehicle readout strip */}
      <div
        style={{
          position: "absolute",
          bottom: 12,
          left: 12,
          right: 12,
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))",
          gap: 8,
          pointerEvents: "none",
        }}
      >
        {summary.map((item) => (
          <div
            key={item.type}
            style={{
              padding: "8px 10px",
              borderRadius: 10,
              background: "rgba(15, 23, 42, 0.86)",
              border: "1px solid rgba(148, 163, 184, 0.24)",
              fontSize: 11,
              lineHeight: 1.35,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700 }}>
              <span
                style={{
                  width: 11,
                  height: 11,
                  borderRadius: 3,
                  background: item.primary,
                  border: "1px solid rgba(255,255,255,0.45)",
                  display: "inline-block",
                }}
              />
              <span>{item.type}</span>
              <span style={{ color: "#94a3b8", fontWeight: 500, marginLeft: "auto" }}>
                {item.driveSide}
              </span>
            </div>
            <div style={{ color: "#e2e8f0", marginTop: 2 }}>{item.variantLabel}</div>
            <div style={{ color: "#94a3b8" }}>
              {item.sizeText} · {item.occupancy}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function btnStyle(active: boolean): React.CSSProperties {
  return {
    padding: "6px 10px",
    borderRadius: 8,
    border: active
      ? "1px solid rgba(56, 189, 248, 0.85)"
      : "1px solid rgba(148, 163, 184, 0.35)",
    background: active ? "rgba(14, 116, 144, 0.55)" : "rgba(30, 41, 59, 0.85)",
    color: "#f8fafc",
    fontSize: 12,
    fontWeight: 600,
    cursor: "pointer",
  };
}
