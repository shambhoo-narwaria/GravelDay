import { portrait } from "./Portrait";
import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Vehicle } from "@gravelday/shared";
import { texture } from "../Renderer";
import {
  cloneCharacterScene,
  findMixamoBone,
  solveTwoBoneArmIK,
} from "../freeRoam/CharacterActor";
import { collectMixamoBones, type FullMixamoBones } from "./mixamoIK";
import { CouplePoseSystem,type CoupleMotionInput } from "./CouplePoseSystem";
import { AUTO_COUPLE_CONFIG, BIKE_COUPLE_CONFIG } from "./couplePoseConfig";

export type CabinLayout = {
  seatX: number;
  seatY: number;
  seatZ: number;
  wheelY: number;
  wheelZ: number;
  scale: number;
  driverX?: number;
  passengerX?: number;
  passengerY?: number;
  passengerZ?: number;
  straddle?: boolean;
  handleWidth?: number;
};

// Matched to Berlinetta driver eye (-0.346, 1.022, 0.064) and steering wheel (-0.346, 0.799, -0.346)
export const HERO_CABIN: CabinLayout = {
  seatX: 0.346,
  seatY: 0.43,
  seatZ: 0.055,
  wheelY: 0.799,
  wheelZ: -0.346,
  scale: 0.94,
};

// Matched to CarBuilder seats (±0.39, z=0.36) and steering wheel (-0.37, 1.039, -0.52)
export const STOCK_CABIN: CabinLayout = {
  seatX: 0.38,
  seatY: 0.62,
  seatZ: 0.18,
  wheelY: 1.03,
  wheelZ: -0.5,
  scale: 1,
};

// Exact 3D-measured seat & rider layouts for every hijackable Bengaluru GLB vehicle
export const BORROWED_CABINS: Record<string, CabinLayout> = {
  bike: {
    seatX: 0,
    driverX: 0,
    seatY: BIKE_COUPLE_CONFIG.driverSaddle[1],
    seatZ: BIKE_COUPLE_CONFIG.driverSaddle[2],
    passengerX: 0,
    passengerY: BIKE_COUPLE_CONFIG.passengerPillion[1],
    passengerZ: BIKE_COUPLE_CONFIG.passengerPillion[2],
    wheelY: BIKE_COUPLE_CONFIG.handlebarCenter[1],
    wheelZ: BIKE_COUPLE_CONFIG.handlebarCenter[2],
    scale: BIKE_COUPLE_CONFIG.driverScale,
    straddle: true,
    handleWidth: 0.324,
  },
  scooter: {
    seatX: 0,
    driverX: 0,
    seatY: 0.86,
    seatZ: 0.18,
    passengerX: 0,
    passengerY: 0.89,
    passengerZ: 0.58,
    wheelY: 1.06,
    wheelZ: -0.38,
    scale: 0.94,
    straddle: true,
    handleWidth: 0.28,
  },
  auto: {
    seatX: 0,
    driverX: 0,
    seatY: AUTO_COUPLE_CONFIG.driverSaddle[1],
    seatZ: AUTO_COUPLE_CONFIG.driverSaddle[2],
    passengerX: AUTO_COUPLE_CONFIG.passengerBenchFast[0],
    passengerY: AUTO_COUPLE_CONFIG.passengerBenchFast[1],
    passengerZ: AUTO_COUPLE_CONFIG.passengerBenchFast[2],
    wheelY: AUTO_COUPLE_CONFIG.leftWristTarget[1],
    wheelZ: AUTO_COUPLE_CONFIG.leftWristTarget[2] - 0.06,
    scale: AUTO_COUPLE_CONFIG.driverScale,
    handleWidth: 0.21,
  },
  bus: {
    seatX: 0.68,
    driverX: 0.68,
    seatY: 1.68,
    seatZ: -3.82,
    passengerX: -0.64,
    passengerY: 1.68,
    passengerZ: -3.45,
    wheelY: 2.04,
    wheelZ: -4.34,
    scale: 0.96,
    handleWidth: 0.22,
  },
  suv: {
    seatX: 0.38,
    seatY: 0.84,
    seatZ: 0.22,
    wheelY: 1.18,
    wheelZ: -0.3,
    scale: 0.94,
  },
  patrol: {
    seatX: 0.39,
    seatY: 0.9,
    seatZ: 0.22,
    wheelY: 1.24,
    wheelZ: -0.3,
    scale: 0.95,
  },
  supercar: { ...HERO_CABIN },
};

function fabricTexture(base: string, stripe: string, grain = 18) {
  const tex = texture(128, 128, (c) => {
    c.fillStyle = base;
    c.fillRect(0, 0, 128, 128);
    c.fillStyle = stripe;
    for (let y = 0; y < 128; y += 4) {
      c.globalAlpha = 0.09;
      c.fillRect(0, y, 128, 1);
    }
    for (let x = 0; x < 128; x += 4) {
      c.globalAlpha = 0.07;
      c.fillRect(x, 0, 1, 128);
    }
    for (let i = 0; i < 650; i++) {
      const px = (i * 53) % 128;
      const py = (i * 97) % 128;
      c.globalAlpha = ((i % 5) / 5) * (grain / 255);
      c.fillStyle = i % 2 ? "#ffffff" : "#000000";
      c.fillRect(px, py, 2, 1);
    }
  });
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

function hairTexture(base: string, highlight: string) {
  const tex = texture(128, 128, (c) => {
    c.fillStyle = base;
    c.fillRect(0, 0, 128, 128);
    for (let x = 0; x < 128; x += 2) {
      c.strokeStyle = x % 6 === 0 ? highlight : base;
      c.globalAlpha = x % 6 === 0 ? 0.24 : 0.14;
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(x, 0);
      c.bezierCurveTo(x + 2, 42, x - 2, 86, x, 128);
      c.stroke();
    }
  });
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

function addMesh(
  parent: T.Object3D,
  geo: T.BufferGeometry,
  mat: T.Material,
  x = 0,
  y = 0,
  z = 0,
) {
  const m = new T.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = false;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function strand(
  parent: T.Object3D,
  mat: T.Material,
  radius: number,
  points: [number, number, number][],
) {
  const curve = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)));
  return addMesh(
    parent,
    new T.TubeGeometry(curve, Math.max(8, points.length * 4), radius, 7, false),
    mat,
  );
}

// Sculpted torso using LatheGeometry (hips -> waist -> ribcage -> chest -> shoulders)
function torsoGeometry(feminine: boolean) {
  const pts: [number, number][] = feminine
    ? [
        [0.0, 0.0],
        [0.108, 0.01],
        [0.112, 0.06],
        [0.094, 0.13],
        [0.114, 0.22],
        [0.122, 0.29],
        [0.112, 0.34],
        [0.052, 0.365],
        [0.0, 0.37],
      ]
    : [
        [0.0, 0.0],
        [0.122, 0.01],
        [0.126, 0.07],
        [0.128, 0.16],
        [0.146, 0.27],
        [0.156, 0.34],
        [0.132, 0.385],
        [0.062, 0.4],
        [0.0, 0.405],
      ];
  const geo = new T.LatheGeometry(
    pts.map(([r, y]) => new T.Vector2(r, y)),
    22,
  );
  geo.scale(1.23, 1, 0.77);
  geo.computeVertexNormals();
  return geo;
}

// Tapered locks follow a centreline with a flattened cross section.
function lock(
  parent: T.Group,
  mat: T.Material,
  w: number,
  depth: number,
  points: [number, number, number][],
) {
  const path = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)));
  const g = new T.TubeGeometry(path, 14, 1, 9, false),
    p = g.attributes.position;
  for (let i = 0; i <= 14; i++) {
    const t = i / 14,
      center = path.getPointAt(t),
      radius = Math.max(0.002, Math.sin(Math.PI * (0.09 + 0.91 * t)) ** 0.58);
    for (let j = 0; j <= 9; j++) {
      const k = i * 10 + j;
      g.attributes.uv.setXY(k, j / 9, t);
      p.setXYZ(
        k,
        center.x + (p.getX(k) - center.x) * radius * w,
        center.y + (p.getY(k) - center.y) * radius * w,
        center.z + (p.getZ(k) - center.z) * radius * depth,
      );
    }
  }
  g.computeVertexNormals();
  addMesh(parent, g, mat);
}

function buildHand(mat: T.Material, side: -1 | 1, grip = true) {
  const hand = new T.Group();
  const palm = addMesh(
    hand,
    new T.SphereGeometry(1, 12, 9),
    mat,
    side * 0.009,
    0,
    0.016,
  );
  palm.scale.set(0.026, 0.043, 0.043);
  for (let i = 0; i < 4; i++) {
    const y = 0.026 - i * 0.017,
      reach = 0.049 - Math.abs(i - 1) * 0.005;
    const finger = addMesh(
      hand,
      new T.CapsuleGeometry(0.009, grip ? 0.023 : reach, 3, 7),
      mat,
      side * (grip ? 0.002 : 0.01),
      y,
      grip ? -0.019 : -0.035,
    );
    finger.rotation.y = grip ? side * 1.18 : 0;
    finger.rotation.x = Math.PI / 2;
  }
  addMesh(
    hand,
    new T.CapsuleGeometry(0.012, 0.033, 3, 8),
    mat,
    -side * 0.019,
    0.019,
    0.018,
  ).rotation.set(0.98, 0, side * 0.45);
  batchParts(hand);
  return hand;
}

function buildBoyDriver(mats: {
  skin: T.Material;
  hair: T.Material;

  jacket: T.Material;
  shirt: T.Material;
  jeans: T.Material;
  metal: T.Material;
}) {
  const root = new T.Group();
  root.name = "Boyfriend";

  // Seated pelvis & realistic tapered thighs
  addMesh(
    root,
    new T.CapsuleGeometry(0.115, 0.14, 6, 14),
    mats.jeans,
    0,
    0.08,
    0.03,
  ).rotation.z = Math.PI / 2;
  for (const s of [-1, 1]) {
    const thigh = addMesh(
      root,
      new T.CapsuleGeometry(0.068, 0.27, 6, 12),
      mats.jeans,
      s * 0.092,
      0.075,
      -0.145,
    );
    thigh.rotation.x = Math.PI / 2 - 0.1;
  }

  // Reclined torso
  const torso = new T.Group();
  torso.position.set(0, 0.11, 0.045);
  torso.rotation.x = 0.14;
  root.add(torso);

  const chest = addMesh(torso, torsoGeometry(false), mats.jacket, 0, 0, 0);
  // Pullover hood, folded around the shoulders, with cotton drawstrings.
  const hood = addMesh(
    torso,
    new T.TorusGeometry(0.103, 0.029, 8, 28),
    mats.jacket,
    0,
    0.376,
    -0.01,
  );
  hood.rotation.x = Math.PI / 2 - 0.26;
  hood.scale.x = 1.22;
  for (const s of [-1, 1]) {
    strand(torso, mats.shirt, 0.004, [
      [s * 0.046, 0.35, -0.135],
      [s * 0.046, 0.32, -0.14],
      [s * 0.037, 0.24 + s * 0.016, -0.132],
    ]);
    addMesh(
      torso,
      new T.CylinderGeometry(0.005, 0.005, 0.021, 7),
      mats.metal,
      s * 0.037,
      0.231 + s * 0.016,
      -0.132,
    );
    // Shoulder cap for natural silhouette
    const cap = addMesh(
      torso,
      new T.SphereGeometry(0.074, 12, 10),
      mats.jacket,
      s * 0.165,
      0.34,
      -0.005,
    );
    cap.scale.set(1.05, 0.92, 0.96);
  }

  // Sculpted neck
  const neck = addMesh(
    torso,
    new T.CylinderGeometry(0.044, 0.054, 0.1, 14),
    mats.skin,
    0,
    0.425,
    -0.01,
  );
  neck.position.z = -0.044;
  neck.rotation.x = -0.46;

  // Head
  const head = new T.Group();
  head.position.set(0, 0.504, -0.074);
  torso.add(head);

  portrait(head, false, mats.hair, mats.skin);
  // Uneven fringe over the forehead.
  for (let i = 0; i < 5; i++) {
    const x = (i - 2) * 0.026;
    lock(head, mats.hair, 0.017, 0.017, [
      [x * 0.6, 0.121, -0.028],
      [x - 0.016, 0.11, -0.074],
      [x, 0.081, -0.097 + Math.abs(x) * 0.31],
      [x + 0.023, 0.047 + 0.015 * Math.sin(i * 2), -0.103 + Math.abs(x) * 0.33],
    ]);
  }
  for (let i = 0; i < 5; i++) {
    const z = i * 0.021;
    lock(head, mats.hair, 0.024, 0.026, [
      [0.068, 0.057, -0.058 + z],
      [0.042, 0.106, -0.083 + z],
      [-0.021, 0.127, -0.068 + z],
      [-0.073, 0.084, -0.026 + z * 0.55],
      [-0.082, 0.04, -0.01 + z * 0.42],
    ]);
  }
  for (const s of [-1, 1])
    lock(head, mats.hair, 0.012, 0.027, [
      [s * 0.063, 0.082, -0.047],
      [s * 0.079, 0.042, -0.035],
      [s * 0.078, -0.013, -0.023],
    ]);

  // Arms & hands rigged to pivot around the steering wheel center
  const wheelRig = new T.Group();
  wheelRig.position.set(0, 0.25, -0.44);
  root.add(wheelRig);

  const armJoints: {
    side: -1 | 1;
    upper: T.Mesh;
    fore: T.Mesh;
    hand: T.Group;
  }[] = [];
  for (const s of [-1, 1] as const) {
    const hand = buildHand(mats.skin, s, true);
    hand.position.set(s * 0.165, 0.017, 0.012);
    wheelRig.add(hand);

    if (s === -1) {
      // Subtle steel wristwatch on driver's left wrist
      const watch = addMesh(
        hand,
        new T.TorusGeometry(0.028, 0.007, 6, 14),
        mats.metal,
        0.005,
        -0.002,
        0.048,
      );
      watch.rotation.x = Math.PI / 2;
    }

    const upper = addMesh(
      torso,
      new T.CapsuleGeometry(0.056, 0.22, 6, 12),
      mats.jacket,
    );
    const fore = addMesh(
      torso,
      new T.CapsuleGeometry(0.042, 0.22, 6, 12),
      mats.jacket,
    );
    armJoints.push({ side: s, upper, fore, hand });
  }

  return { root, torso, chest, head, wheelRig, armJoints };
}

function buildGirlfriendPassenger(mats: {
  skin: T.Material;
  hair: T.Material;

  petals: T.Material;
  top: T.Material;
  jeans: T.Material;
  gold: T.Material;
}) {
  const root = new T.Group();
  root.name = "Girlfriend passenger";

  // Seated pelvis & thighs
  addMesh(
    root,
    new T.CapsuleGeometry(0.105, 0.12, 6, 14),
    mats.jeans,
    0,
    0.075,
    0.03,
  ).rotation.z = Math.PI / 2;
  for (const s of [-1, 1]) {
    const thigh = addMesh(
      root,
      new T.CapsuleGeometry(0.058, 0.25, 6, 12),
      mats.jeans,
      s * 0.076,
      0.07,
      -0.135,
    );
    thigh.rotation.x = Math.PI / 2 - 0.08;
  }

  // Relaxed torso slightly angled toward the driver
  const torso = new T.Group();
  torso.position.set(0, 0.105, 0.045);
  torso.rotation.set(0.15, 0.09, 0);
  root.add(torso);

  const chest = addMesh(torso, torsoGeometry(true), mats.top, 0, 0, 0);
  // Subtle exposed collarbone / scoop neckline
  const neckline = addMesh(
    torso,
    new T.SphereGeometry(0.068, 14, 10),
    mats.skin,
    0,
    0.345,
    -0.025,
  );
  neckline.scale.set(1.12, 0.56, 0.85);
  // Gold chain follows the neckline.
  strand(torso, mats.gold, 0.0022, [
    [-0.065, 0.361, -0.047],
    [0, 0.292, -0.105],
    [0.065, 0.361, -0.047],
  ]);
  // Delicate gold chain & pendant
  const chain = addMesh(
    torso,
    new T.TorusGeometry(0.052, 0.0028, 6, 20),
    mats.gold,
    0,
    0.342,
    -0.02,
  );
  chain.rotation.x = Math.PI / 2 + 0.32;
  addMesh(
    torso,
    new T.OctahedronGeometry(0.0085, 0),
    mats.gold,
    0,
    0.29,
    -0.106,
  );

  for (const s of [-1, 1]) {
    const cap = addMesh(
      torso,
      new T.SphereGeometry(0.061, 12, 10),
      mats.top,
      s * 0.136,
      0.305,
      -0.005,
    );
    cap.scale.set(1.04, 0.9, 0.95);
  }

  // Slender neck
  const neck = addMesh(
    torso,
    new T.CylinderGeometry(0.036, 0.044, 0.095, 14),
    mats.skin,
    0,
    0.395,
    -0.01,
  );
  neck.position.z = -0.046;
  neck.rotation.x = -0.46;

  // Head
  const head = new T.Group();
  head.position.set(0, 0.484, -0.064);
  torso.add(head);

  portrait(head, true, mats.hair, mats.skin);
  // Daisy clip nestled in the side part.
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const petal = addMesh(
      head,
      new T.SphereGeometry(0.006, 8, 6),
      mats.petals,
      0.072 + Math.cos(a) * 0.011,
      0.066 + Math.sin(a) * 0.011,
      -0.082 + Math.cos(a) * 0.005,
    );
    petal.scale.x = 1.6;
    petal.rotation.z = a;
  }
  addMesh(
    head,
    new T.SphereGeometry(0.0075, 10, 7),
    mats.gold,
    0.072,
    0.066,
    -0.088,
  );
  const hairFlow = new T.Group();
  head.add(hairFlow);
  for (const s of [-1, 1]) {
    const hoop = addMesh(
      head,
      new T.TorusGeometry(0.013, 0.0026, 6, 16),
      mats.gold,
      s * 0.081,
      -0.036,
      -0.013,
    );
    hoop.rotation.y = s * 0.58;
    lock(head, mats.hair, 0.019, 0.026, [
      [-0.016, 0.105, -0.063],
      [s * 0.054, 0.088, -0.074],
      [s * 0.078, 0.049, -0.054],
      [s * 0.081, -0.023, -0.034],
      [s * 0.071, -0.077, -0.04],
    ]);
    for (let i = 0; i < 4; i++) {
      const x = 0.022 + i * 0.022,
        z = 0.095 - i * i * 0.007;
      lock(hairFlow, mats.hair, 0.033, 0.033, [
        [s * x * 0.56, 0.1, z * 0.58],
        [s * x, 0.016, z],
        [s * (x + 0.012), -0.088, z + 0.01],
        [s * (x + 0.012), -0.17, z - 0.013],
        [s * (x + 0.032), -0.27 + i * 0.012, z + 0.018],
      ]);
    }
    lock(hairFlow, mats.hair, 0.023, 0.026, [
      [s * 0.062, 0.074, 0.026],
      [s * 0.086, -0.028, 0.014],
      [s * 0.103, -0.11, -0.03],
      [s * 0.087, -0.19, -0.097],
      [s * 0.107, -0.245, -0.116],
      [s * 0.083, -0.282, -0.127],
    ]);
  }
  for (let i = 0; i < 3; i++)
    addMesh(
      head,
      new T.SphereGeometry(0.005, 8, 6),
      mats.gold,
      0.078,
      0.043 + i * 0.007,
      -0.054 + i * 0.004,
    );
  // Rest both forearms on the lap. Use the same endpoints for sleeves and wrists.
  for (const side of [-1, 1] as const) {
    const elbow = new T.Vector3(side * 0.166, 0.084, -0.055),
      wrist = new T.Vector3(side * 0.047, 0.064, -0.236);
    const sleeve = addMesh(
      torso,
      new T.CapsuleGeometry(0.047, 0.18, 5, 12),
      mats.top,
    );
    linkLimb(sleeve, new T.Vector3(side * 0.139, 0.309, 0), elbow);
    const fore = addMesh(
      torso,
      new T.CapsuleGeometry(0.034, 0.16, 4, 10),
      mats.skin,
    );
    linkLimb(fore, elbow, wrist);
    const hand = buildHand(mats.skin, side, false);
    hand.position.copy(wrist);
    hand.rotation.set(0, side * 0.44, side * 1.37);
    hand.scale.setScalar(0.88);
    torso.add(hand);
  }

  return { root, torso, chest, head, hairFlow };
}

const upVec = new T.Vector3(0, 1, 0);
const tmpA = new T.Vector3();
const tmpB = new T.Vector3();
const tmpElbow = new T.Vector3();
const tmpMid = new T.Vector3();
const tmpDir = new T.Vector3();

function linkLimb(mesh: T.Mesh, from: T.Vector3, to: T.Vector3) {
  tmpDir.subVectors(to, from);
  const len = tmpDir.length();
  mesh.scale.y =
    len / ((mesh.geometry as T.CapsuleGeometry).parameters.height + 0.012);
  tmpMid.addVectors(from, to).multiplyScalar(0.5);
  mesh.position.copy(tmpMid);
  if (len > 1e-4) {
    tmpDir.divideScalar(len);
    mesh.quaternion.setFromUnitVectors(upVec, tmpDir);
  }
}

// Collapse rigid parts by material in their parent's local space. Preserve
// arm, head and hair joints so gestures do not require rebuilding geometry.
function batchParts(parent: T.Object3D, moving: T.Object3D[] = []) {
  const grouped = new Map<T.Material, T.Mesh[]>();
  for (const m of parent.children) {
    if (!(m instanceof T.Mesh) || m.children.length || moving.includes(m))
      continue;
    const group = grouped.get(m.material) ?? [];
    group.push(m);
    grouped.set(m.material, group);
  }
  for (const [mat, parts] of grouped) {
    if (parts.length < 2) continue;
    const list = parts.map((o) => {
      o.updateMatrix();
      const g = o.geometry.index
        ? o.geometry.toNonIndexed()
        : o.geometry.clone();
      return g.applyMatrix4(o.matrix);
    });
    const geo = mergeGeometries(list);
    list.forEach((g) => g.dispose());
    if (!geo) continue;
    for (const m of parts) {
      parent.remove(m);
      m.geometry.dispose();
    }
    addMesh(parent, geo, mat);
  }
}
const _axisX = new T.Vector3(1, 0, 0);
const _axisY = new T.Vector3(0, 1, 0);
const _axisZ = new T.Vector3(0, 0, 1);
const _qParent = new T.Quaternion();
const _qWorld = new T.Quaternion();
const _qDelta = new T.Quaternion();
const _vBone = new T.Vector3();
const _vChild = new T.Vector3();
const _vCur = new T.Vector3();
const _vDst = new T.Vector3();
const _vTarget = new T.Vector3();
const _vElbow = new T.Vector3();

const _qRef = new T.Quaternion();
const _vAxis = new T.Vector3();
const _vPole = new T.Vector3();
const _vLeftTarget = new T.Vector3();
const _vRightTarget = new T.Vector3();
const _vLeftPole = new T.Vector3();
const _vRightPole = new T.Vector3();

function rotBoneWorld(
  bone: T.Object3D | undefined,
  axis: T.Vector3,
  rad: number,
  refSpace?: T.Object3D,
) {
  if (!bone?.parent || Math.abs(rad) < 1e-6) return;
  bone.updateWorldMatrix(true, false);
  _vAxis.copy(axis);
  if (refSpace) {
    refSpace.updateWorldMatrix(true, false);
    refSpace.getWorldQuaternion(_qRef);
    _vAxis.applyQuaternion(_qRef);
  }
  _vAxis.normalize();
  bone.parent.getWorldQuaternion(_qParent);
  bone.getWorldQuaternion(_qWorld);
  _qDelta.setFromAxisAngle(_vAxis, rad);
  _qWorld.premultiply(_qDelta);
  bone.quaternion.copy(_qParent.invert().multiply(_qWorld));
  bone.updateMatrixWorld(true);
}

function holderDirToWorld(holder: T.Object3D, x: number, y: number, z: number, out: T.Vector3) {
  holder.getWorldQuaternion(_qRef);
  return out.set(x, y, z).applyQuaternion(_qRef).normalize();
}

export type SeatedGlbRig = {
  holder: T.Group;
  scene: T.Group;
  bones: FullMixamoBones;
  isDriver: boolean;
  restPose: Map<T.Object3D, T.Quaternion>;
  straddleApplied: boolean;
  spine?: T.Object3D;
  head?: T.Object3D;
  leftArm?: T.Object3D;
  leftFore?: T.Object3D;
  leftHand?: T.Object3D;
  rightArm?: T.Object3D;
  rightFore?: T.Object3D;
  rightHand?: T.Object3D;
  baseSpineQ?: T.Quaternion;
  baseHeadQ?: T.Quaternion;
  baseLeftArmQ?: T.Quaternion;
  baseLeftForeQ?: T.Quaternion;
  baseRightArmQ?: T.Quaternion;
  baseRightForeQ?: T.Quaternion;
};

function applySeatedPosture(rig: SeatedGlbRig, layout: CabinLayout) {
  const { holder, scene, isDriver } = rig;
  for (const [bone, q] of rig.restPose) bone.quaternion.copy(q);
  scene.position.set(0, 0, 0);
  scene.rotation.set(0, Math.PI, 0);
  scene.scale.setScalar(isDriver ? 0.88 : 0.85);
  // Always update parent chain too so world matrices reflect current car transform
  holder.updateWorldMatrix(true, true);

  const byName = (name: string) => findMixamoBone(scene, name);
  const leftUpLeg = byName("LeftUpLeg");
  const rightUpLeg = byName("RightUpLeg");
  const leftLeg = byName("LeftLeg");
  const rightLeg = byName("RightLeg");
  const spine = rig.spine;
  const spine1 = byName("Spine1");
  const neck = byName("Neck");
  const hips = byName("Hips");
  const straddle = !!layout.straddle;
  rig.straddleApplied = straddle;

  if (straddle) {
    // Motorcycle / scooter straddle: pitch thighs forward then yaw knees OUTWARD around tank/seat
    const deck = isDriver && layout === BORROWED_CABINS.scooter;
    const spread = deck ? 0.09 : isDriver ? 0.32 : 0.38;
    const thighPitch = deck ? 1.52 : isDriver ? 1.02 : 1.1;
    rotBoneWorld(leftUpLeg, _axisX, thighPitch, holder);
    rotBoneWorld(rightUpLeg, _axisX, thighPitch, holder);
    rotBoneWorld(leftUpLeg, _axisY, spread, holder);
    rotBoneWorld(rightUpLeg, _axisY, -spread, holder);
    rotBoneWorld(leftLeg, _axisX, deck ? -1.23 : -1.18, holder);
    rotBoneWorld(rightLeg, _axisX, deck ? -1.23 : -1.18, holder);
    rotBoneWorld(spine, _axisX, isDriver ? -0.18 : -0.22, holder);
    rotBoneWorld(spine1, _axisX, -0.06, holder);
    rotBoneWorld(neck, _axisX, 0.22, holder);
  } else {
    // Car / auto / bus seated posture: thighs forward, knees bent naturally into footwell
    const thighPitch = 1.66;
    const kneeSpread = isDriver ? 0.04 : -0.03;
    rotBoneWorld(leftUpLeg, _axisX, thighPitch, holder);
    rotBoneWorld(rightUpLeg, _axisX, thighPitch, holder);
    rotBoneWorld(leftUpLeg, _axisY, kneeSpread, holder);
    rotBoneWorld(rightUpLeg, _axisY, -kneeSpread, holder);
    rotBoneWorld(leftLeg, _axisX, isDriver ? -0.88 : -0.84, holder);
    rotBoneWorld(rightLeg, _axisX, isDriver ? -0.88 : -0.84, holder);
    rotBoneWorld(spine, _axisX, isDriver ? 0.08 : 0.1, holder);
    rotBoneWorld(spine1, _axisX, isDriver ? 0.04 : 0.05, holder);
    rotBoneWorld(neck, _axisX, -0.11, holder);
    if (!isDriver && layout.passengerX === undefined) {
      rotBoneWorld(spine, _axisY, 0.1, holder);
    }
  }

  // Anchor hips cleanly onto the seat cushion in holder-local space (aligned for both seats)
  if (hips) {
    holder.updateWorldMatrix(true, true);
    const hpWorld = new T.Vector3().setFromMatrixPosition(hips.matrixWorld);
    const hpLocal = holder.worldToLocal(hpWorld);
    scene.position.set(
      -hpLocal.x,
      (straddle ? 0.01 : 0.04) - hpLocal.y,
      (straddle ? 0 : -0.01) - hpLocal.z,
    );
    holder.updateWorldMatrix(true, true);
  }

  rig.baseSpineQ = spine?.quaternion.clone();
  rig.baseHeadQ = rig.head?.quaternion.clone();
  rig.baseLeftArmQ = rig.leftArm?.quaternion.clone();
  rig.baseLeftForeQ = rig.leftFore?.quaternion.clone();
  rig.baseRightArmQ = rig.rightArm?.quaternion.clone();
  rig.baseRightForeQ = rig.rightFore?.quaternion.clone();

  if (isDriver) {
    aimDriverHands(rig, layout, 0);
  } else {
    aimPassengerHands(rig, layout);
  }
}

function aimPassengerHands(rig: SeatedGlbRig, layout: CabinLayout) {
  if (
    !rig.leftArm ||
    !rig.leftFore ||
    !rig.leftHand ||
    !rig.rightArm ||
    !rig.rightFore ||
    !rig.rightHand
  ) {
    return;
  }
  if (rig.baseLeftArmQ) rig.leftArm.quaternion.copy(rig.baseLeftArmQ);
  if (rig.baseLeftForeQ) rig.leftFore.quaternion.copy(rig.baseLeftForeQ);
  if (rig.baseRightArmQ) rig.rightArm.quaternion.copy(rig.baseRightArmQ);
  if (rig.baseRightForeQ) rig.rightFore.quaternion.copy(rig.baseRightForeQ);
  rig.holder.updateWorldMatrix(true, true);

  const straddle = !!layout.straddle;
  if (straddle) {
    // Pillion girlfriend wraps both arms gently forward around boyfriend's waist
    _vLeftTarget.set(-0.15, 0.22, -0.34).applyMatrix4(rig.holder.matrixWorld);
    _vRightTarget.set(0.15, 0.22, -0.34).applyMatrix4(rig.holder.matrixWorld);
    holderDirToWorld(rig.holder, -0.8, -0.35, 0.5, _vLeftPole);
    holderDirToWorld(rig.holder, 0.8, -0.35, 0.5, _vRightPole);
  } else {
    // Relaxed seated pose: both hands resting softly on her lap/thighs inside the seat
    _vLeftTarget.set(-0.085, 0.105, -0.22).applyMatrix4(rig.holder.matrixWorld);
    _vRightTarget.set(0.095, 0.105, -0.20).applyMatrix4(rig.holder.matrixWorld);
    holderDirToWorld(rig.holder, -0.6, -0.75, 0.45, _vLeftPole);
    holderDirToWorld(rig.holder, 0.6, -0.75, 0.45, _vRightPole);
  }
  solveTwoBoneArmIK(
    rig.leftArm,
    rig.leftFore,
    rig.leftHand,
    "left",
    _vLeftTarget,
    _vLeftPole,
    1,
    1.85,
  );
  solveTwoBoneArmIK(
    rig.rightArm,
    rig.rightFore,
    rig.rightHand,
    "right",
    _vRightTarget,
    _vRightPole,
    1,
    1.85,
  );
}

export function poseSeatedGlb(
  scene: T.Group,
  isDriver: boolean,
  layout: CabinLayout,
): SeatedGlbRig {
  const holder = new T.Group();
  holder.name = isDriver ? "SeatedGLB-Boy" : "SeatedGLB-Girl";
  holder.add(scene);

  const byName = (name: string) => findMixamoBone(scene, name);
  const restPose = new Map<T.Object3D, T.Quaternion>();
  for (const name of [
    "LeftUpLeg",
    "RightUpLeg",
    "LeftLeg",
    "RightLeg",
    "Spine",
    "Spine1",
    "Neck",
    "Head",
    "LeftArm",
    "LeftForeArm",
    "RightArm",
    "RightForeArm",
  ]) {
    const b = byName(name);
    if (b) restPose.set(b, b.quaternion.clone());
  }

  const rig: SeatedGlbRig = {
    holder,
    scene,
    bones: collectMixamoBones(scene, isDriver ? 0.115 : 0.1),
    isDriver,
    restPose,
    straddleApplied: false,
    spine: byName("Spine"),
    head: byName("Head"),
    leftArm: byName("LeftArm"),
    leftFore: byName("LeftForeArm"),
    leftHand: byName("LeftHand"),
    rightArm: byName("RightArm"),
    rightFore: byName("RightForeArm"),
    rightHand: byName("RightHand"),
  };

  applySeatedPosture(rig, layout);

  scene.traverse((o) => {
    if ((o as T.Mesh).isMesh) {
      const m = o as T.Mesh;
      m.castShadow = false;
      m.receiveShadow = true;
      m.frustumCulled = false;
    }
  });
  return rig;
}

function aimDriverHands(
  rig: SeatedGlbRig,
  layout: CabinLayout,
  steerAngle: number,
) {
  if (
    !rig.leftArm ||
    !rig.leftFore ||
    !rig.leftHand ||
    !rig.rightArm ||
    !rig.rightFore ||
    !rig.rightHand
  ) {
    return;
  }
  // Reset arms to clean rest pose before re-aiming so twist never accumulates over time
  if (rig.baseLeftArmQ) rig.leftArm.quaternion.copy(rig.baseLeftArmQ);
  if (rig.baseLeftForeQ) rig.leftFore.quaternion.copy(rig.baseLeftForeQ);
  if (rig.baseRightArmQ) rig.rightArm.quaternion.copy(rig.baseRightArmQ);
  if (rig.baseRightForeQ) rig.rightFore.quaternion.copy(rig.baseRightForeQ);
  // CRITICAL: update parent chain (car.root -> body -> group -> holder) BEFORE reading
  // holder.matrixWorld so targets are always in the CURRENT frame's car space (zero lag/drift!).
  rig.holder.updateWorldMatrix(true, true);

  const wheelY = (layout.wheelY - layout.seatY) / layout.scale;
  // Offset wrist slightly back (~7cm) from rim center so palms/fingers wrap right onto the rim
  const wheelZ = Math.max(
    -0.5,
    (layout.wheelZ - layout.seatZ) / layout.scale + 0.07,
  );
  const rimR = layout.handleWidth ?? 0.165;
  const isBar = (layout.handleWidth ?? 0) > 0.22;
  const wheelSpin = T.MathUtils.clamp(
    -steerAngle * (isBar ? 0.65 : 1.45),
    -0.62,
    0.62,
  );
  const cos = Math.cos(wheelSpin);
  const sin = Math.sin(wheelSpin);
  const tilt = layout === HERO_CABIN ? -0.349 : 0;
  const cosT = Math.cos(tilt);
  const sinT = Math.sin(tilt);

  // Place left & right wrists on 9-o'clock and 3-o'clock steering rim (or handlebar grips)
  if (isBar) {
    _vLeftTarget.set(-rimR * cos, wheelY, wheelZ + rimR * sin * 0.45);
    _vRightTarget.set(rimR * cos, wheelY, wheelZ - rimR * sin * 0.45);
  } else {
    const ly = -rimR * sin;
    const ry = rimR * sin;
    _vLeftTarget.set(
      -rimR * cos,
      wheelY + ly * cosT,
      wheelZ + ly * sinT,
    );
    _vRightTarget.set(
      rimR * cos,
      wheelY + ry * cosT,
      wheelZ + ry * sinT,
    );
  }
  _vLeftTarget.applyMatrix4(rig.holder.matrixWorld);
  _vRightTarget.applyMatrix4(rig.holder.matrixWorld);

  // Natural downward + slightly outward driving elbow pole in car-local space
  holderDirToWorld(rig.holder, -0.55, -0.82, 0.25, _vLeftPole);
  holderDirToWorld(rig.holder, 0.55, -0.82, 0.25, _vRightPole);

  solveTwoBoneArmIK(
    rig.leftArm,
    rig.leftFore,
    rig.leftHand,
    "left",
    _vLeftTarget,
    _vLeftPole,
    1,
    1.8,
  );
  solveTwoBoneArmIK(
    rig.rightArm,
    rig.rightFore,
    rig.rightHand,
    "right",
    _vRightTarget,
    _vRightPole,
    1,
    1.8,
  );
}

export class CabinOccupants {
  readonly group = new T.Group();
  private boy: ReturnType<typeof buildBoyDriver>;
  private girl: ReturnType<typeof buildGirlfriendPassenger>;
  private boyGlb?: SeatedGlbRig;
  private girlGlb?: SeatedGlbRig;
  private glbRequested = false;
  private readonly couplePose = new CouplePoseSystem();
  private readonly rideMotion:CoupleMotionInput={vehicleKind:"bike",speedMs:0,steerAngle:0,accelMs2:0,bodyRollRad:0,bodyPitchRad:0,dt:0};
  private lastSpeedMs = 0;
  private lastUpdateNow = 0;
  private readonly toTorso = new T.Matrix4();
  private layout: CabinLayout;

  constructor(layout: CabinLayout = STOCK_CABIN) {
    this.layout = layout;
    this.group.name = "Free roam occupants";
    this.group.visible = false;

    const boySkin = new T.MeshPhysicalMaterial({
      color: 0xc88a60,
      roughness: 0.56,
      sheen: 0.25,
      sheenRoughness: 0.7,
      sheenColor: new T.Color(0xf2bda0),
    });
    const girlSkin = new T.MeshPhysicalMaterial({
      color: 0xdca07b,
      roughness: 0.52,
      sheen: 0.28,
      sheenRoughness: 0.65,
      sheenColor: new T.Color(0xf7c8ae),
    });
    const boyHair = new T.MeshStandardMaterial({
      map: hairTexture("#201714", "#664c3e"),
      roughness: 0.62,
      metalness: 0.05,
    });
    const girlHair = new T.MeshStandardMaterial({
      map: hairTexture("#2a1916", "#6f4b3c"),
      roughness: 0.48,
      metalness: 0.08,
    });
    const jacket = new T.MeshPhysicalMaterial({
      map: fabricTexture("#5c3b28", "#78513a", 16),
      roughness: 0.58,
      sheen: 0.25,
      sheenRoughness: 0.8,
      sheenColor: new T.Color(0x7c543c),
    });
    const shirt = new T.MeshStandardMaterial({
      map: fabricTexture("#b8b3aa", "#9e9990", 12),
      roughness: 0.82,
    });
    const top = new T.MeshPhysicalMaterial({
      map: fabricTexture("#2d3036", "#424750", 18),
      roughness: 0.72,
      sheen: 0.25,
      sheenRoughness: 0.78,
      sheenColor: new T.Color(0x4b515c),
    });
    const jeans = new T.MeshStandardMaterial({
      map: fabricTexture("#222b3d", "#33415c", 22),
      roughness: 0.86,
    });
    const metal = new T.MeshStandardMaterial({
      color: 0xd9dee6,
      roughness: 0.22,
      metalness: 0.9,
    });
    const gold = new T.MeshStandardMaterial({
      color: 0xe6be68,
      roughness: 0.24,
      metalness: 0.88,
    });
    this.boy = buildBoyDriver({
      skin: boySkin,
      hair: boyHair,

      jacket,
      shirt,
      jeans,
      metal,
    });
    this.girl = buildGirlfriendPassenger({
      skin: girlSkin,
      hair: girlHair,

      petals: shirt,
      top,
      jeans,
      gold,
    });

    const strap = new T.MeshStandardMaterial({
      color: 0x272932,
      roughness: 0.8,
    });
    for (const [i, person] of [this.boy, this.girl].entries()) {
      const side = i ? 1 : -1;
      strand(person.torso, strap, 0.014, [
        [side * 0.185, 0.365, 0.073],
        [side * 0.13, 0.352, i ? -0.076 : -0.111],
        [0, 0.217, -0.143],
        [-side * 0.153, 0.018, -0.112],
      ]);
      addMesh(
        person.torso,
        new T.BoxGeometry(0.049, 0.068, 0.029),
        metal,
        -side * 0.153,
        0.018,
        -0.122,
      );
      batchParts(person.head);
      batchParts(person.root);
    }
    batchParts(this.girl.hairFlow);
    batchParts(this.girl.torso, [this.girl.chest]);
    batchParts(this.boy.torso, [
      this.boy.chest,
      ...this.boy.armJoints.flatMap((a) => [a.upper, a.fore]),
    ]);
    this.group.add(this.boy.root, this.girl.root);
    this.applyLayout(layout);
  }

  private loadGlbOccupants() {
    if (this.glbRequested || typeof window === "undefined") return;
    this.glbRequested = true;
    void Promise.all([
      cloneCharacterScene("boy").catch(() => null),
      cloneCharacterScene("girl").catch(() => null),
    ]).then(([boyRes, girlRes]) => {
      if (boyRes) {
        this.boyGlb = poseSeatedGlb(boyRes.scene, true, this.layout);
        this.group.add(this.boyGlb.holder);
        this.boy.root.visible = false;
      }
      if (girlRes) {
        this.girlGlb = poseSeatedGlb(girlRes.scene, false, this.layout);
        this.group.add(this.girlGlb.holder);
        this.girl.root.visible = false;
      }
      this.applyLayout(this.layout);
    });
  }

  applyLayout(layout: CabinLayout) {
    this.layout = layout;
    const dx = layout.driverX ?? -layout.seatX;
    const px = layout.passengerX ?? layout.seatX;
    const py = layout.passengerY ?? layout.seatY;
    const pz = layout.passengerZ ?? layout.seatZ + 0.01;

    this.boy.root.position.set(dx, layout.seatY, layout.seatZ);
    this.boy.root.scale.setScalar(layout.scale);
    // Independent of torso roll and pitch, in seat-local coordinates.
    this.boy.wheelRig.position.set(
      0,
      (layout.wheelY - layout.seatY) / layout.scale,
      (layout.wheelZ - layout.seatZ) / layout.scale,
    );
    this.boy.wheelRig.scale.setScalar(1 / layout.scale);
    this.girl.root.position.set(px, py, pz);
    this.girl.root.scale.setScalar(layout.scale * 0.95);
    this.poseDriverArms(0);

    if (this.boyGlb) {
      this.boyGlb.holder.position.set(dx, layout.seatY, layout.seatZ);
      this.boyGlb.holder.scale.setScalar(layout.scale);
      applySeatedPosture(this.boyGlb, layout);
    }
    if (this.girlGlb) {
      this.girlGlb.holder.position.set(px, py, pz);
      this.girlGlb.holder.scale.setScalar(layout.scale);
      applySeatedPosture(this.girlGlb, layout);
    }
    this.couplePose.reset();
    if (
      (layout === BORROWED_CABINS.bike || layout === BORROWED_CABINS.auto) &&
      (this.boyGlb || this.girlGlb)
    ) {
      this.couplePose.update(this.group, this.boyGlb, this.girlGlb, {
        vehicleKind: layout === BORROWED_CABINS.bike ? "bike" : "auto",
        speedMs: 0,
        steerAngle: 0,
        accelMs2: 0,
        bodyRollRad: 0,
        bodyPitchRad: 0,
        dt: 1 / 60,
        reducedMotion: false,
      });
    }
  }

  private poseDriverArms(steerAngle: number) {
    const hero = this.layout === HERO_CABIN;
    const { wheelRig, torso } = this.boy;
    wheelRig.rotation.set(hero ? -0.349 : 0, 0, steerAngle * (hero ? 3.3 : -2));
    wheelRig.updateMatrix();
    torso.updateMatrix();
    this.toTorso.copy(torso.matrix).invert().multiply(wheelRig.matrix);
    for (const arm of this.boy.armJoints) {
      const shoulder = tmpA.set(arm.side * 0.165, 0.335, -0.01);
      const hand = tmpB.copy(arm.hand.position).applyMatrix4(this.toTorso);
      // Natural elbow bend positioned outward and slightly below the shoulder-hand line
      tmpElbow.set(
        arm.side * 0.215,
        (shoulder.y + hand.y) * 0.5 - 0.09,
        (shoulder.z + hand.z) * 0.5 + 0.03,
      );
      linkLimb(arm.upper, shoulder, tmpElbow);
      // Leave the palm and watch exposed beyond the jacket cuff.
      hand.lerp(
        tmpElbow,
        Math.min(0.45, 0.065 / Math.max(0.001, hand.distanceTo(tmpElbow))),
      );
      linkLimb(arm.fore, tmpElbow, hand);
    }
  }

  seats(driver:boolean,passenger:boolean){
    (this.boyGlb?.holder??this.boy.root).visible=driver;
    (this.girlGlb?.holder??this.girl.root).visible=passenger;
  }
  update(v: Vehicle, cam: number, visible: boolean, reduced = false) {
    this.group.visible = visible;
    if (!visible) return;
    this.loadGlbOccupants();

    const steer = v.steerAngle;
    const roll = reduced
      ? 0
      : T.MathUtils.clamp(v.bodyRollRad * 1.45, -0.14, 0.14);
    const pitch = reduced
      ? 0
      : T.MathUtils.clamp(v.bodyPitchRad * 1.25, -0.1, 0.1);
    const speed = Math.abs(v.speedMs);
    const idle = reduced ? 0 : 1 - T.MathUtils.smoothstep(speed, 0.04, 0.45);
    const look = (delay: number) =>
      idle * Math.max(0, Math.sin((v.phase - delay) * 0.76)) ** 4;
    const reply = look(0.25);

    const isCoupleRide =
      this.layout === BORROWED_CABINS.bike ||
      this.layout === BORROWED_CABINS.auto;
    if (isCoupleRide && (this.boyGlb || this.girlGlb)) {
      const now = performance.now();
      const dt =
        this.lastUpdateNow > 0
          ? T.MathUtils.clamp((now - this.lastUpdateNow) * 0.001, 0.004, 0.05)
          : 1 / 60;
      this.lastUpdateNow = now;
      const accelMs2 = (speed - this.lastSpeedMs) / dt;
      this.lastSpeedMs = speed;
      if (this.boyGlb) {
        this.boy.root.visible = false;
        this.boyGlb.holder.visible = cam !== 3;
      }
      if (this.girlGlb) {
        this.girl.root.visible = false;
        this.girlGlb.holder.visible = true;
      }
      const motion=this.rideMotion;
      motion.vehicleKind=this.layout===BORROWED_CABINS.bike?"bike":"auto";
      motion.speedMs=speed;
      motion.steerAngle=steer;
      motion.accelMs2=accelMs2;
      motion.bodyRollRad=motion.vehicleKind==="bike"?-v.suspensionRoll:v.bodyRollRad;
      motion.bodyPitchRad=v.bodyPitchRad;
      motion.dt=dt;
      motion.reducedMotion=reduced;
      this.couplePose.update(this.group,this.boyGlb,this.girlGlb,motion);
      return;
    }

    // Photoreal GLB couple seated inside the car (matches On-Foot Mode characters 1:1)
    if (this.boyGlb) {
      this.boy.root.visible = false;
      this.boyGlb.holder.visible = cam !== 3;
      if (this.boyGlb.holder.visible) {
        this.boyGlb.holder.updateWorldMatrix(true, true);
        if (this.boyGlb.spine && this.boyGlb.baseSpineQ) {
          this.boyGlb.spine.quaternion.copy(this.boyGlb.baseSpineQ);
          rotBoneWorld(this.boyGlb.spine, _axisX, pitch * 0.75, this.boyGlb.holder);
          rotBoneWorld(this.boyGlb.spine, _axisZ, -roll * 0.65, this.boyGlb.holder);
        }
        if (this.boyGlb.head && this.boyGlb.baseHeadQ) {
          this.boyGlb.head.quaternion.copy(this.boyGlb.baseHeadQ);
          rotBoneWorld(
            this.boyGlb.head,
            _axisY,
            -steer * 0.38 - 0.36 * reply,
            this.boyGlb.holder,
          );
          rotBoneWorld(this.boyGlb.head, _axisX, -pitch * 0.35, this.boyGlb.holder);
        }
        aimDriverHands(this.boyGlb, this.layout, steer);
      }
    } else {
      // Hide the driver in cockpit view so his head never blocks the eye camera
      this.boy.root.visible = cam !== 3;
      const breath = reduced ? 0 : Math.sin(v.phase * 2.1) * 0.012;
      this.boy.torso.rotation.set(0.065 + pitch, 0, -roll * 0.7);
      this.boy.chest.scale.set(1 + breath, 1, 1 + breath * 1.4);
      this.boy.head.rotation.set(
        -pitch * 0.45 - 0.035 * reply,
        -steer * 0.58 - 0.58 * reply,
        -roll * 0.42 - 0.08 * reply,
      );
      this.poseDriverArms(steer);
    }

    if (this.girlGlb) {
      this.girl.root.visible = false;
      this.girlGlb.holder.visible = true;
      this.girlGlb.holder.updateWorldMatrix(true, true);
      if (this.girlGlb.spine && this.girlGlb.baseSpineQ) {
        this.girlGlb.spine.quaternion.copy(this.girlGlb.baseSpineQ);
        rotBoneWorld(this.girlGlb.spine, _axisX, pitch * 0.9, this.girlGlb.holder);
        rotBoneWorld(this.girlGlb.spine, _axisZ, -roll * 0.8, this.girlGlb.holder);
      }
      if (this.girlGlb.head && this.girlGlb.baseHeadQ) {
        this.girlGlb.head.quaternion.copy(this.girlGlb.baseHeadQ);
        rotBoneWorld(
          this.girlGlb.head,
          _axisY,
          0.08 + 0.45 * look(0) - steer * 0.18,
          this.girlGlb.holder,
        );
        rotBoneWorld(this.girlGlb.head, _axisX, -pitch * 0.3, this.girlGlb.holder);
      }
      aimPassengerHands(this.girlGlb, this.layout);
    } else {
      this.girl.root.visible = true;
      const breath = reduced ? 0 : Math.sin(v.phase * 2.1) * 0.012;
      const wind = reduced ? 0 : Math.min(1, speed / 21);
      const glance = 0.06 + 0.67 * look(0);
      this.girl.torso.rotation.set(0.075 + pitch * 1.15, 0.09, -roll * 0.95);
      this.girl.chest.scale.set(1 + breath * 0.9, 1, 1 + breath * 1.3);
      this.girl.head.rotation.set(
        -pitch * 0.35,
        glance - steer * 0.2,
        -roll * 0.52 + 0.11 * look(0),
      );
      this.girl.hairFlow.rotation.set(
        Math.max(0, pitch * 0.8) - wind * (0.22 + 0.044 * Math.sin(v.phase * 11)),
        wind * 0.045 * Math.sin(v.phase * 6),
        -roll * 0.85,
      );
    }
  }
}
