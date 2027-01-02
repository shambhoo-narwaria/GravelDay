import { useEffect, useRef, useState } from "react";
import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { createBorrowedVehicleMesh } from "../engine/freeRoam/Traffic";
import { cloneCharacterScene } from "../engine/freeRoam/CharacterActor";
import { collectMixamoBones } from "../engine/car/mixamoIK";
import {
  CouplePoseSystem,
  type CoupleCharacterRig,
} from "../engine/car/CouplePoseSystem";
import {
  AUTO_COUPLE_CONFIG,
  type CoupleVehicleKind,
} from "../engine/car/couplePoseConfig";

type PoseStateMode = "idle" | "slow" | "fast" | "accel" | "brake";
type SteerMode = "left" | "center" | "right";
type CamPreset =
  | "side"
  | "front34"
  | "rear34"
  | "grips"
  | "footwell"
  | "waist_divider";

const STATE_INPUTS: Record<
  PoseStateMode,
  { speedMs: number; accelMs2: number; pitch: number; forceIdle?: number }
> = {
  idle: { speedMs: 0, accelMs2: 0, pitch: 0, forceIdle: 3.5 },
  slow: { speedMs: 2.8, accelMs2: 0, pitch: 0 },
  fast: { speedMs: 13.5, accelMs2: 0, pitch: 0 },
  accel: { speedMs: 9.0, accelMs2: 6.5, pitch: -0.05 },
  brake: { speedMs: 6.0, accelMs2: -6.5, pitch: 0.06 },
};

const STEER_VALUES: Record<SteerMode, { steer: number; roll: number }> = {
  left: { steer: -0.35, roll: -0.18 },
  center: { steer: 0, roll: 0 },
  right: { steer: 0.35, roll: 0.18 },
};

function getPresetCamera(
  kind: CoupleVehicleKind,
  preset: CamPreset,
): { pos: [number, number, number]; target: [number, number, number] } {
  if (kind === "bike") {
    switch (preset) {
      case "side":
        return { pos: [2.85, 1.15, 0.15], target: [0, 0.92, 0.12] };
      case "front34":
        return { pos: [2.15, 1.38, -2.1], target: [0, 0.98, 0.05] };
      case "rear34":
        return { pos: [2.1, 1.42, 2.25], target: [0, 0.98, 0.15] };
      case "grips":
        return { pos: [1.05, 1.42, -0.82], target: [0, 1.15, -0.22] };
      case "footwell":
        return { pos: [-1.45, 0.55, -0.1], target: [-0.2, 0.25, 0.1] };
      case "waist_divider":
        return { pos: [1.18, 1.18, 0.45], target: [0, 0.98, 0.18] };
    }
  }
  switch (preset) {
    case "side":
      return { pos: [3.4, 1.28, 0.15], target: [0, 0.98, 0.1] };
    case "front34":
      return { pos: [2.35, 1.35, -2.35], target: [0, 0.95, -0.15] };
    case "rear34":
      return { pos: [2.45, 1.38, 2.1], target: [0, 1.0, 0.35] };
    case "grips":
      return { pos: [1.35, 1.15, -0.95], target: [0, 0.88, -0.5] };
    case "footwell":
      return { pos: [1.75, 0.58, -0.45], target: [0, 0.42, -0.35] };
    case "waist_divider":
      return { pos: [1.45, 1.35, 0.45], target: [0, 1.08, 0.22] };
  }
}

export default function CouplePoseDebug() {
  const mountRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState("Loading bike, auto, boy & girl GLBs…");
  const [error, setError] = useState<string | null>(null);
  const [vehicleKind, setVehicleKind] = useState<CoupleVehicleKind>("bike");
  const [poseState, setPoseState] = useState<PoseStateMode>("idle");
  const [steerMode, setSteerMode] = useState<SteerMode>("center");
  const [swapped, setSwapped] = useState(false);
  const [showGizmos, setShowGizmos] = useState(false);

  const ctrlRef = useRef<{
    setVehicle: (k: CoupleVehicleKind) => void;
    setState: (s: PoseStateMode) => void;
    setSteer: (m: SteerMode) => void;
    setSwapped: (v: boolean) => void;
    setGizmos: (v: boolean) => void;
    setPreset: (p: CamPreset) => void;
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
      42,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.08,
      100,
    );
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;

    const ground = new T.Mesh(
      new T.PlaneGeometry(36, 36),
      new T.MeshStandardMaterial({ color: 0x334155, roughness: 0.9 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const grid = new T.GridHelper(30, 30, 0x38bdf8, 0x475569);
    grid.position.y = 0.002;
    scene.add(grid);

    scene.add(new T.HemisphereLight(0xf1f5f9, 0x334155, 1.25));
    const sun = new T.DirectionalLight(0xfff7ed, 2.1);
    sun.position.set(8, 14, -9);
    sun.castShadow = true;
    scene.add(sun);
    const fill = new T.DirectionalLight(0x93c5fd, 0.75);
    fill.position.set(-8, 6, 8);
    scene.add(fill);

    const vehicleHost = new T.Group();
    scene.add(vehicleHost);

    // Gizmos group: 8 colored target spheres + translucent auto safety planes
    const gizmoGroup = new T.Group();
    gizmoGroup.visible = false;
    scene.add(gizmoGroup);

    const mkDot = (hex: number) => {
      const m = new T.Mesh(
        new T.SphereGeometry(0.036, 12, 10),
        new T.MeshBasicMaterial({ color: hex }),
      );
      gizmoGroup.add(m);
      return m;
    };
    const dots = {
      dlh: mkDot(0x22c55e),
      drh: mkDot(0x22c55e),
      dlf: mkDot(0x38bdf8),
      drf: mkDot(0x38bdf8),
      plh: mkDot(0xf43f5e),
      prh: mkDot(0xf43f5e),
      plf: mkDot(0xf59e0b),
      prf: mkDot(0xf59e0b),
    };

    const autoPlanes = new T.Group();
    const planeMat = new T.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.25,
      side: T.DoubleSide,
      depthWrite: false,
    });
    const bulkheadPlane = new T.Mesh(new T.PlaneGeometry(1.1, 0.9), planeMat);
    bulkheadPlane.position.set(0, 0.65, AUTO_COUPLE_CONFIG.frontBulkheadMinZ);
    const partPlane = new T.Mesh(new T.PlaneGeometry(1.1, 0.9), planeMat);
    partPlane.position.set(0, 0.65, AUTO_COUPLE_CONFIG.rearPartitionMinZ);
    const ceilPlane = new T.Mesh(new T.PlaneGeometry(1.1, 2.0), planeMat);
    ceilPlane.rotation.x = Math.PI / 2;
    ceilPlane.position.set(0, AUTO_COUPLE_CONFIG.canopyCeilingMaxY, 0.15);
    autoPlanes.add(bulkheadPlane, partPlane, ceilPlane);
    gizmoGroup.add(autoPlanes);

    let bikeMesh: T.Group | null = null;
    let autoMesh: T.Group | null = null;
    let boyRig: CoupleCharacterRig | null = null;
    let girlRig: CoupleCharacterRig | null = null;
    const poseSys = new CouplePoseSystem();

    let curKind: CoupleVehicleKind = "bike";
    let curState: PoseStateMode = "idle";
    let curSteer: SteerMode = "center";
    let curSwapped = false;

    const applyPreset = (p: CamPreset) => {
      const c = getPresetCamera(curKind, p);
      camera.position.set(...c.pos);
      controls.target.set(...c.target);
      controls.update();
    };
    applyPreset("side");

    const syncVisibility = () => {
      if (bikeMesh) bikeMesh.visible = curKind === "bike";
      if (autoMesh) autoMesh.visible = curKind === "auto";
      autoPlanes.visible = curKind === "auto";
    };

    ctrlRef.current = {
      setVehicle: (k) => {
        curKind = k;
        poseSys.reset();
        syncVisibility();
        applyPreset("side");
      },
      setState: (s) => {
        curState = s;
      },
      setSteer: (m) => {
        curSteer = m;
      },
      setSwapped: (v) => {
        curSwapped = v;
      },
      setGizmos: (v) => {
        gizmoGroup.visible = v;
      },
      setPreset: applyPreset,
    };

    void (async () => {
      try {
        const [bikeGlb, autoGlb, boyRes, girlRes] = await Promise.all([
          createBorrowedVehicleMesh("bike"),
          createBorrowedVehicleMesh("auto"),
          cloneCharacterScene("boy"),
          cloneCharacterScene("girl"),
        ]);
        if (disposed) return;

        if (!bikeGlb || !autoGlb) throw Error("Missing ride geometry");
        bikeMesh = bikeGlb;
        autoMesh = autoGlb;
        autoMesh.visible = false;
        vehicleHost.add(bikeMesh, autoMesh);

        const mkRig = (
          res: { scene: T.Group },
          name: string,
          ankle: number,
        ): CoupleCharacterRig => {
          const holder = new T.Group();
          holder.name = name;
          holder.add(res.scene);
          res.scene.traverse((o) => {
            if (o instanceof T.Mesh) {
              o.castShadow = true;
              o.receiveShadow = true;
              o.frustumCulled = false;
            }
          });
          vehicleHost.add(holder);
          return {
            holder,
            scene: res.scene,
            bones: collectMixamoBones(res.scene, ankle),
          };
        };

        boyRig = mkRig(boyRes, "DebugBoy", 0.115);
        girlRig = mkRig(girlRes, "DebugGirl", 0.1);
        syncVisibility();
        setStatus("Ready — Live Analytical Arm/Leg IK & Couple Chemistry");

        Object.assign(window, {
          __coupleDebug: {
            setVehicle: (k: CoupleVehicleKind) => {
              setVehicleKind(k);
              ctrlRef.current?.setVehicle(k);
            },
            setState: (s: PoseStateMode) => {
              setPoseState(s);
              ctrlRef.current?.setState(s);
            },
            setSteer: (m: SteerMode) => {
              setSteerMode(m);
              ctrlRef.current?.setSteer(m);
            },
            setSwapped: (v: boolean) => {
              setSwapped(v);
              ctrlRef.current?.setSwapped(v);
            },
            setGizmos: (v: boolean) => {
              setShowGizmos(v);
              ctrlRef.current?.setGizmos(v);
            },
            setPreset: applyPreset,
            // Sample skinned shoe vertices only on explicit test requests.
            soleErrors: () => {
              const errors: number[] = [];
              for (const rig of [boyRig, girlRig]) {
                if (!rig) continue;
                const point = new T.Vector3(),
                  feet = [rig.bones.leftFoot!, rig.bones.rightFoot!];
                const low = [Infinity, Infinity];
                rig.holder.updateWorldMatrix(true, true);
                rig.scene.traverse((obj) => {
                  if (!(obj instanceof T.SkinnedMesh)) return;
                  const indices = obj.geometry.getAttribute("skinIndex"),
                    weights = obj.geometry.getAttribute("skinWeight");
                  const ids = feet.map((f) =>
                    obj.skeleton.bones.indexOf(f as T.Bone),
                  );
                  for (let i = 0; i < indices.count; i++)
                    for (let j = 0; j < 4; j++) {
                      const side = ids.indexOf(indices.getComponent(i, j));
                      if (side < 0 || weights.getComponent(i, j) < 0.35)
                        continue;
                      obj
                        .getVertexPosition(i, point)
                        .applyMatrix4(obj.matrixWorld);
                      low[side] = Math.min(low[side], point.y);
                    }
                });
                for (let i = 0; i < 2; i++)
                  errors.push(
                    low[i] -
                      feet[i].getWorldPosition(point).y +
                      rig.bones.rawAnkleHeight * rig.scene.scale.y,
                  );
              }
              return errors;
            },
            getMetrics: () => {
              const drv = curSwapped ? girlRig : boyRig;
              const pax = curSwapped ? boyRig : girlRig;
              const posOf = (b?: T.Object3D) =>
                b
                  ? new T.Vector3()
                      .setFromMatrixPosition(b.matrixWorld)
                      .toArray()
                      .map((n) => +n.toFixed(3))
                  : null;
              return {
                vehicle: curKind,
                state: curState,
                poseSys: poseSys.state,
                driverLeftToe: posOf(drv?.bones.leftToe),
                driverRightToe: posOf(drv?.bones.rightToe),
                driverLeftHand: posOf(drv?.bones.leftHand),
                driverHead: posOf(drv?.bones.head),
                passengerLeftToe: posOf(pax?.bones.leftToe),
                passengerRightToe: posOf(pax?.bones.rightToe),
                passengerLeftHand: posOf(pax?.bones.leftHand),
                passengerHead: posOf(pax?.bones.head),
              };
            },
          },
        });
      } catch (e) {
        if (!disposed) setError(e instanceof Error ? e.message : String(e));
      }
    })();

    let last = performance.now();
    const loop = () => {
      rafId = requestAnimationFrame(loop);
      const now = performance.now();
      const dt = Math.min(0.05, (now - last) * 0.001);
      last = now;

      if (boyRig && girlRig) {
        const st = STATE_INPUTS[curState];
        const sv = STEER_VALUES[curSteer];
        const drv = curSwapped ? girlRig : boyRig;
        const pax = curSwapped ? boyRig : girlRig;
        vehicleHost.rotation.z = curKind === "bike" ? -sv.roll * 0.65 : 0;
        poseSys.update(vehicleHost, drv, pax, {
          vehicleKind: curKind,
          speedMs: st.speedMs,
          steerAngle: sv.steer,
          accelMs2: st.accelMs2,
          bodyRollRad: sv.roll,
          bodyPitchRad: st.pitch,
          dt,
          forceIdleSeconds: st.forceIdle,
        });
        if (gizmoGroup.visible) {
          dots.dlh.position.copy(poseSys.gizmos.driverLeftHand);
          dots.drh.position.copy(poseSys.gizmos.driverRightHand);
          dots.dlf.position.copy(poseSys.gizmos.driverLeftFoot);
          dots.drf.position.copy(poseSys.gizmos.driverRightFoot);
          dots.plh.position.copy(poseSys.gizmos.passengerLeftHand);
          dots.prh.position.copy(poseSys.gizmos.passengerRightHand);
          dots.plf.position.copy(poseSys.gizmos.passengerLeftFoot);
          dots.prf.position.copy(poseSys.gizmos.passengerRightFoot);
        }
      }

      controls.update();
      const ride = curKind === "bike" ? bikeMesh : autoMesh;
      if (ride)
        for (const w of ride.userData.wheels)
          w.spin.rotation.x -= (STATE_INPUTS[curState].speedMs * dt) / w.radius;
      renderer.render(scene, camera);
    };
    loop();

    const onResize = () => {
      if (!container) return;
      camera.aspect =
        container.clientWidth / Math.max(1, container.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener("resize", onResize);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
      controls.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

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
      <div
        ref={mountRef}
        style={{ position: "absolute", inset: "min(22vh, 162px) 0 0" }}
      />
      <div
        style={{
          position: "absolute",
          top: 12,
          left: 12,
          right: 12,
          display: "flex",
          flexWrap: "wrap",
          gap: 10,
          alignItems: "center",
          justifyContent: "space-between",
          padding: "10px 14px",
          borderRadius: 12,
          background: "rgba(15, 23, 42, 0.88)",
          border: "1px solid rgba(148, 163, 184, 0.28)",
          backdropFilter: "blur(8px)",
        }}
      >
        <div>
          <div style={{ fontWeight: 700, fontSize: 14 }}>
            GRAVELDAY · Couple Seating, Arm/Leg IK &amp; Chemistry Debug
          </div>
          <div style={{ fontSize: 12, color: error ? "#fca5a5" : "#94a3b8" }}>
            {error ? `Error: ${error}` : status}
          </div>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {(["bike", "auto"] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => {
                setVehicleKind(k);
                ctrlRef.current?.setVehicle(k);
              }}
              style={btn(vehicleKind === k)}
            >
              {k.toUpperCase()}
            </button>
          ))}
          {(["idle", "slow", "fast", "accel", "brake"] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                setPoseState(s);
                ctrlRef.current?.setState(s);
              }}
              style={btn(poseState === s)}
            >
              {s}
            </button>
          ))}
          {(["left", "center", "right"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setSteerMode(m);
                ctrlRef.current?.setSteer(m);
              }}
              style={btn(steerMode === m)}
            >
              Steer:{m}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              const next = !swapped;
              setSwapped(next);
              ctrlRef.current?.setSwapped(next);
            }}
            style={btn(swapped)}
          >
            Swap Seats
          </button>
          <button
            type="button"
            onClick={() => {
              const next = !showGizmos;
              setShowGizmos(next);
              ctrlRef.current?.setGizmos(next);
            }}
            style={btn(showGizmos)}
          >
            {showGizmos ? "Hide" : "Show"} IK Gizmos
          </button>
          {(
            [
              ["side", "Side"],
              ["front34", "Front-3/4"],
              ["rear34", "Rear-3/4"],
              ["grips", "Grips"],
              ["footwell", "Footwell"],
              ["waist_divider", "Hug/Divider"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => ctrlRef.current?.setPreset(id)}
              style={btn(false)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function btn(active: boolean): React.CSSProperties {
  return {
    padding: "5px 9px",
    borderRadius: 7,
    border: active
      ? "1px solid rgba(56, 189, 248, 0.9)"
      : "1px solid rgba(148, 163, 184, 0.35)",
    background: active ? "rgba(14, 116, 144, 0.58)" : "rgba(30, 41, 59, 0.85)",
    color: "#f8fafc",
    fontSize: 11,
    fontWeight: 600,
    cursor: "pointer",
  };
}
