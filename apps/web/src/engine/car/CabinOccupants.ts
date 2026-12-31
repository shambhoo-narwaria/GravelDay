import { portrait } from "./Portrait";
import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Vehicle } from "@gravelday/shared";
import { texture } from "../Renderer";

export type CabinLayout = {
  seatX: number;
  seatY: number;
  seatZ: number;
  wheelY: number;
  wheelZ: number;
  scale: number;
};

// Matched to Berlinetta driver eye (-0.346, 1.022, 0.064) and steering wheel (-0.346, 0.799, -0.346)
export const HERO_CABIN: CabinLayout = {
  seatX: 0.346,
  seatY: 0.44,
  seatZ: 0.145,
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
export class CabinOccupants {
  readonly group = new T.Group();
  private boy: ReturnType<typeof buildBoyDriver>;
  private girl: ReturnType<typeof buildGirlfriendPassenger>;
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
      color: 0xe5a47d,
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
      map: hairTexture("#30191d", "#995947"),
      roughness: 0.48,
      metalness: 0.08,
    });
    const jacket = new T.MeshPhysicalMaterial({
      map: fabricTexture("#187e87", "#78c7bb", 16),
      roughness: 0.62,
      sheen: 0.3,
      sheenRoughness: 0.8,
      sheenColor: new T.Color(0x428b96),
    });
    const shirt = new T.MeshStandardMaterial({
      map: fabricTexture("#ebe6de", "#d4cec4", 12),
      roughness: 0.82,
    });
    const top = new T.MeshPhysicalMaterial({
      map: fabricTexture("#eb587d", "#ffaab0", 18),
      roughness: 0.68,
      sheen: 0.35,
      sheenRoughness: 0.78,
      sheenColor: new T.Color(0xe0768b),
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

  applyLayout(layout: CabinLayout) {
    this.layout = layout;
    this.boy.root.position.set(-layout.seatX, layout.seatY, layout.seatZ);
    this.boy.root.scale.setScalar(layout.scale);
    // Independent of torso roll and pitch, in seat-local coordinates.
    this.boy.wheelRig.position.set(
      0,
      (layout.wheelY - layout.seatY) / layout.scale,
      (layout.wheelZ - layout.seatZ) / layout.scale,
    );
    this.boy.wheelRig.scale.setScalar(1 / layout.scale);
    this.girl.root.position.set(
      layout.seatX,
      layout.seatY + 0.012,
      layout.seatZ + 0.015,
    );
    this.girl.root.scale.setScalar(layout.scale * 0.95);
    this.poseDriverArms(0);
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

  update(v: Vehicle, cam: number, visible: boolean, reduced = false) {
    this.group.visible = visible;
    if (!visible) return;
    // Hide the driver in cockpit view so his head never blocks the eye camera,
    // while keeping his girlfriend clearly visible in the passenger seat beside you.
    this.boy.root.visible = cam !== 3;
    this.girl.root.visible = true;

    const steer = v.steerAngle;
    const roll = reduced
      ? 0
      : T.MathUtils.clamp(v.bodyRollRad * 1.45, -0.14, 0.14);
    const pitch = reduced
      ? 0
      : T.MathUtils.clamp(v.bodyPitchRad * 1.25, -0.1, 0.1);
    const breath = reduced ? 0 : Math.sin(v.phase * 2.1) * 0.012;

    this.boy.torso.rotation.set(0.065 + pitch, 0, -roll * 0.7);
    this.boy.chest.scale.set(1 + breath, 1, 1 + breath * 1.4);
    // Brief shared look while parked. Fade immediately as the car pulls away.
    const speed = Math.abs(v.speedMs);
    const idle = reduced ? 0 : 1 - T.MathUtils.smoothstep(speed, 0.04, 0.45);
    const look = (delay: number) =>
      idle * Math.max(0, Math.sin((v.phase - delay) * 0.76)) ** 4;
    const reply = look(0.25);
    this.boy.head.rotation.set(
      -pitch * 0.45 - 0.035 * reply,
      -steer * 0.58 - 0.58 * reply,
      -roll * 0.42 - 0.08 * reply,
    );
    this.poseDriverArms(steer);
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
