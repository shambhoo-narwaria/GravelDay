import * as T from "three";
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

// Matched to Berlinetta driver eye (-0.346, 1.022, 0.064) and steering wheel (-0.346, 0.84, -0.34)
export const HERO_CABIN: CabinLayout = {
  seatX: 0.346,
  seatY: 0.44,
  seatZ: 0.145,
  wheelY: 0.84,
  wheelZ: -0.33,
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

// Sculpted anatomical head using LatheGeometry (chin -> jaw -> cheeks -> brow -> crown)
function headGeometry(feminine: boolean) {
  const w = feminine ? 0.92 : 1.0;
  const jaw = feminine ? 0.62 : 0.74;
  const profile: [number, number][] = [
    [0.0, -0.108],
    [0.028 * w, -0.105],
    [0.056 * jaw, -0.088],
    [0.079 * jaw, -0.056],
    [0.094 * w, -0.015],
    [0.098 * w, 0.028],
    [0.094 * w, 0.068],
    [0.076 * w, 0.098],
    [0.044 * w, 0.114],
    [0.0, 0.118],
  ];
  const geo = new T.LatheGeometry(
    profile.map(([r, y]) => new T.Vector2(r, y)),
    24,
  );
  // Subtle front-to-back oval proportion
  geo.scale(0.95, 1, 1.06);
  geo.computeVertexNormals();
  return geo;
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
  geo.scale(1.12, 1, 0.72);
  geo.computeVertexNormals();
  return geo;
}

function buildFaceDetails(
  head: T.Group,
  mats: {
    skin: T.Material;
    brow: T.Material;
    sclera: T.Material;
    iris: T.Material;
    lip: T.Material;
  },
  feminine: boolean,
) {
  const zFace = feminine ? -0.094 : -0.098;
  // Ears
  for (const s of [-1, 1]) {
    const ear = addMesh(
      head,
      new T.SphereGeometry(feminine ? 0.021 : 0.024, 10, 8),
      mats.skin,
      s * (feminine ? 0.088 : 0.094),
      0.0,
      0.006,
    );
    ear.scale.set(0.42, 1.18, 0.72);
  }

  // Sculpted nose bridge + tip
  const bridge = addMesh(
    head,
    new T.CapsuleGeometry(0.009, 0.024, 4, 8),
    mats.skin,
    0,
    -0.003,
    zFace - 0.007,
  );
  bridge.rotation.x = -0.26;
  const tip = addMesh(
    head,
    new T.SphereGeometry(feminine ? 0.011 : 0.013, 10, 8),
    mats.skin,
    0,
    -0.017,
    zFace - 0.014,
  );
  tip.scale.set(1.12, 0.85, 0.9);

  // Eyes (sclera + dark iris + subtle brow arch)
  const eyeX = feminine ? 0.031 : 0.033;
  const eyeY = 0.016;
  for (const s of [-1, 1]) {
    const sclera = addMesh(
      head,
      new T.SphereGeometry(0.0125, 10, 8),
      mats.sclera,
      s * eyeX,
      eyeY,
      zFace + 0.003,
    );
    sclera.scale.set(1.15, 0.72, 0.55);
    const iris = addMesh(
      head,
      new T.SphereGeometry(0.0072, 10, 8),
      mats.iris,
      s * eyeX,
      eyeY,
      zFace - 0.003,
    );
    iris.scale.set(1, 1, 0.55);

    const brow = addMesh(
      head,
      new T.CapsuleGeometry(feminine ? 0.0034 : 0.0052, 0.024, 4, 8),
      mats.brow,
      s * eyeX,
      eyeY + (feminine ? 0.018 : 0.017),
      zFace - 0.003,
    );
    brow.rotation.z = Math.PI / 2 + s * (feminine ? -0.14 : -0.06);
  }

  // Contoured lips
  const upperLip = addMesh(
    head,
    new T.CapsuleGeometry(feminine ? 0.0052 : 0.0046, feminine ? 0.022 : 0.025, 4, 8),
    mats.lip,
    0,
    -0.044,
    zFace - 0.002,
  );
  upperLip.rotation.z = Math.PI / 2;
  upperLip.scale.set(1, 1, 0.65);

  const lowerLip = addMesh(
    head,
    new T.CapsuleGeometry(feminine ? 0.0056 : 0.0048, feminine ? 0.018 : 0.021, 4, 8),
    mats.lip,
    0,
    -0.051,
    zFace - 0.001,
  );
  lowerLip.rotation.z = Math.PI / 2;
  lowerLip.scale.set(1, 1, 0.7);
}

function buildHand(mat: T.Material, side: -1 | 1, grip = true) {
  const hand = new T.Group();
  const palm = addMesh(hand, new T.BoxGeometry(0.036, 0.058, 0.072), mat, 0, 0, 0);
  palm.scale.set(0.9, 0.9, 1);
  // Curled fingers
  const fingers = addMesh(
    hand,
    new T.CapsuleGeometry(0.018, 0.036, 4, 8),
    mat,
    side * -0.012,
    grip ? -0.01 : -0.004,
    -0.034,
  );
  fingers.rotation.x = grip ? 0.55 : 1.35;
  // Thumb
  const thumb = addMesh(
    hand,
    new T.CapsuleGeometry(0.011, 0.028, 4, 8),
    mat,
    side * -0.02,
    0.018,
    -0.012,
  );
  thumb.rotation.set(0.4, side * 0.4, side * 0.5);
  return hand;
}

function buildBoyDriver(mats: {
  skin: T.Material;
  hair: T.Material;
  brow: T.Material;
  sclera: T.Material;
  iris: T.Material;
  lip: T.Material;
  jacket: T.Material;
  shirt: T.Material;
  jeans: T.Material;
  metal: T.Material;
}) {
  const root = new T.Group();
  root.name = "Boy driver";

  // Seated pelvis & realistic tapered thighs
  addMesh(root, new T.CapsuleGeometry(0.115, 0.14, 6, 14), mats.jeans, 0, 0.08, 0.03).rotation.z =
    Math.PI / 2;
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
  // Crew-neck tee visible inside open jacket front
  const tee = addMesh(
    torso,
    new T.CylinderGeometry(0.064, 0.076, 0.26, 14),
    mats.shirt,
    0,
    0.25,
    -0.056,
  );
  tee.scale.set(1.08, 1, 0.72);
  // Jacket collar & lapels
  const collar = addMesh(
    torso,
    new T.TorusGeometry(0.076, 0.02, 8, 20, Math.PI * 1.45),
    mats.jacket,
    0,
    0.38,
    0.005,
  );
  collar.rotation.set(Math.PI / 2 + 0.18, 0, -Math.PI * 0.225);
  for (const s of [-1, 1]) {
    const lapel = addMesh(
      torso,
      new T.BoxGeometry(0.026, 0.25, 0.022),
      mats.jacket,
      s * 0.056,
      0.23,
      -0.096,
    );
    lapel.rotation.z = s * -0.14;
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
  neck.rotation.x = -0.08;

  // Head
  const head = new T.Group();
  head.position.set(0, 0.535, -0.018);
  torso.add(head);

  addMesh(head, headGeometry(false), mats.skin);
  buildFaceDetails(head, mats, false);

  // Sculpted layered short-medium hair (contoured cap + natural swept top strands + sideburns)
  const cap = addMesh(head, new T.SphereGeometry(0.106, 18, 14), mats.hair, 0, 0.026, 0.018);
  cap.scale.set(0.95, 0.96, 1.08);
  const backHair = addMesh(head, new T.CapsuleGeometry(0.076, 0.055, 6, 12), mats.hair, 0, -0.02, 0.042);
  backHair.scale.set(1.05, 1, 0.85);
  // Layered swept forehead & crown hair locks
  const locks: [number, number, number][][] = [
    [[-0.068, 0.062, -0.056], [-0.02, 0.112, -0.074], [0.042, 0.118, -0.058], [0.078, 0.074, -0.012]],
    [[-0.055, 0.082, -0.036], [0.0, 0.128, -0.045], [0.055, 0.12, -0.02], [0.082, 0.068, 0.02]],
    [[-0.072, 0.072, 0.008], [-0.015, 0.128, 0.006], [0.048, 0.116, 0.024], [0.078, 0.056, 0.058]],
    [[-0.058, 0.062, -0.066], [-0.015, 0.095, -0.082], [0.035, 0.098, -0.072]],
  ];
  for (const pts of locks) strand(head, mats.hair, 0.021, pts);
  for (const s of [-1, 1]) {
    strand(head, mats.hair, 0.014, [
      [s * 0.088, 0.052, -0.015],
      [s * 0.091, 0.02, -0.01],
      [s * 0.085, -0.018, -0.004],
    ]);
  }

  // Arms & hands rigged to pivot around the steering wheel center
  const wheelRig = new T.Group();
  wheelRig.position.set(0, 0.25, -0.44);
  torso.add(wheelRig);

  const armJoints: { side: -1 | 1; upper: T.Mesh; fore: T.Mesh; hand: T.Group }[] = [];
  for (const s of [-1, 1] as const) {
    const hand = buildHand(mats.skin, s, true);
    hand.position.set(s * 0.155, 0.01, 0.0);
    wheelRig.add(hand);

    if (s === -1) {
      // Subtle steel wristwatch on driver's left wrist
      const watch = addMesh(hand, new T.TorusGeometry(0.028, 0.007, 6, 14), mats.metal, 0.005, -0.002, 0.048);
      watch.rotation.y = Math.PI / 2;
    }

    const upper = addMesh(torso, new T.CapsuleGeometry(0.048, 0.22, 6, 12), mats.jacket);
    const fore = addMesh(torso, new T.CapsuleGeometry(0.037, 0.22, 6, 12), mats.jacket);
    armJoints.push({ side: s, upper, fore, hand });
  }

  return { root, torso, chest, head, wheelRig, armJoints };
}

function buildGirlfriendPassenger(mats: {
  skin: T.Material;
  hair: T.Material;
  hairAccent: T.Material;
  brow: T.Material;
  sclera: T.Material;
  iris: T.Material;
  lip: T.Material;
  top: T.Material;
  jeans: T.Material;
  gold: T.Material;
}) {
  const root = new T.Group();
  root.name = "Girlfriend passenger";

  // Seated pelvis & thighs
  addMesh(root, new T.CapsuleGeometry(0.105, 0.12, 6, 14), mats.jeans, 0, 0.075, 0.03).rotation.z =
    Math.PI / 2;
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
  addMesh(torso, new T.OctahedronGeometry(0.0085, 0), mats.gold, 0, 0.312, -0.072);

  for (const s of [-1, 1]) {
    const cap = addMesh(
      torso,
      new T.SphereGeometry(0.058, 12, 10),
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
  neck.rotation.x = -0.06;

  // Head
  const head = new T.Group();
  head.position.set(0, 0.495, -0.015);
  torso.add(head);

  addMesh(head, headGeometry(true), mats.skin);
  buildFaceDetails(head, mats, true);

  // Small gold earrings
  for (const s of [-1, 1]) {
    addMesh(head, new T.TorusGeometry(0.011, 0.0022, 6, 12), mats.gold, s * 0.091, -0.02, 0.004).rotation.y =
      Math.PI / 2;
  }

  // Layered flowing long dark hair: contoured scalp + face-framing wisps + swaying back/shoulder locks
  const scalp = addMesh(head, new T.SphereGeometry(0.102, 18, 14), mats.hair, 0, 0.024, 0.016);
  scalp.scale.set(0.96, 0.96, 1.08);
  // Soft side-parted bangs across forehead
  strand(head, mats.hair, 0.019, [
    [-0.03, 0.106, -0.048],
    [0.028, 0.096, -0.072],
    [0.076, 0.056, -0.058],
    [0.092, -0.015, -0.032],
  ]);
  strand(head, mats.hair, 0.017, [
    [-0.032, 0.102, -0.048],
    [-0.074, 0.068, -0.054],
    [-0.092, -0.01, -0.03],
  ]);

  const hairFlow = new T.Group();
  head.add(hairFlow);

  // Cascading locks down the back & over the shoulders
  const backLocks: [number, number, number][][] = [
    [[-0.065, 0.06, 0.055], [-0.088, -0.05, 0.068], [-0.096, -0.18, 0.045], [-0.105, -0.27, -0.02]],
    [[0.065, 0.06, 0.055], [0.088, -0.05, 0.068], [0.096, -0.18, 0.045], [0.105, -0.27, -0.02]],
    [[-0.036, 0.068, 0.072], [-0.048, -0.06, 0.095], [-0.052, -0.21, 0.082]],
    [[0.036, 0.068, 0.072], [0.048, -0.06, 0.095], [0.052, -0.21, 0.082]],
    [[0, 0.072, 0.078], [0, -0.07, 0.102], [0, -0.23, 0.092]],
    // Soft locks draping forward over her collarbone
    [[-0.088, 0.02, -0.015], [-0.095, -0.09, -0.022], [-0.088, -0.19, -0.048]],
    [[0.088, 0.02, -0.015], [0.095, -0.09, -0.022], [0.088, -0.19, -0.048]],
  ];
  for (const pts of backLocks) strand(hairFlow, mats.hair, 0.024, pts);
  // Subtle rose/gold hair clip at side
  const clip = addMesh(head, new T.BoxGeometry(0.028, 0.008, 0.01), mats.hairAccent, 0.076, 0.055, -0.042);
  clip.rotation.set(0.1, 0.55, -0.25);

  // Relaxed arms: left arm resting toward center console, right arm resting on lap
  const leftUpper = addMesh(torso, new T.CapsuleGeometry(0.036, 0.19, 6, 10), mats.top, -0.142, 0.21, -0.038);
  leftUpper.rotation.set(0.42, 0, -0.16);
  const leftFore = addMesh(torso, new T.CapsuleGeometry(0.028, 0.19, 6, 10), mats.skin, -0.142, 0.095, -0.165);
  leftFore.rotation.set(1.42, 0.14, 0);
  const leftHand = buildHand(mats.skin, -1, false);
  leftHand.position.set(-0.145, 0.082, -0.265);
  leftHand.scale.setScalar(0.82);
  torso.add(leftHand);

  const rightUpper = addMesh(torso, new T.CapsuleGeometry(0.036, 0.19, 6, 10), mats.top, 0.142, 0.21, -0.032);
  rightUpper.rotation.set(0.36, 0, 0.15);
  const rightFore = addMesh(torso, new T.CapsuleGeometry(0.028, 0.18, 6, 10), mats.skin, 0.096, 0.098, -0.155);
  rightFore.rotation.set(1.45, -0.36, 0);
  const rightHand = buildHand(mats.skin, 1, false);
  rightHand.position.set(0.048, 0.086, -0.238);
  rightHand.rotation.y = 0.45;
  rightHand.scale.setScalar(0.82);
  torso.add(rightHand);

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
  tmpMid.addVectors(from, to).multiplyScalar(0.5);
  mesh.position.copy(tmpMid);
  if (len > 1e-4) {
    tmpDir.divideScalar(len);
    mesh.quaternion.setFromUnitVectors(upVec, tmpDir);
  }
}

export class CabinOccupants {
  readonly group = new T.Group();
  private boy: ReturnType<typeof buildBoyDriver>;
  private girl: ReturnType<typeof buildGirlfriendPassenger>;
  private layout: CabinLayout;

  constructor(layout: CabinLayout = STOCK_CABIN) {
    this.layout = layout;
    this.group.name = "Free roam occupants";
    this.group.visible = false;

    const boySkin = new T.MeshPhysicalMaterial({
      color: 0xd3956c,
      roughness: 0.56,
      sheen: 0.25,
      sheenRoughness: 0.7,
      sheenColor: new T.Color(0xf2bda0),
    });
    const girlSkin = new T.MeshPhysicalMaterial({
      color: 0xdd9f79,
      roughness: 0.52,
      sheen: 0.28,
      sheenRoughness: 0.65,
      sheenColor: new T.Color(0xf7c8ae),
    });
    const boyHair = new T.MeshStandardMaterial({
      map: hairTexture("#181312", "#3a2d28"),
      roughness: 0.62,
      metalness: 0.05,
    });
    const girlHair = new T.MeshStandardMaterial({
      map: hairTexture("#1c1210", "#4b3129"),
      roughness: 0.48,
      metalness: 0.08,
    });
    const brow = new T.MeshStandardMaterial({ color: 0x1a1311, roughness: 0.85 });
    const sclera = new T.MeshStandardMaterial({ color: 0xf4f2ee, roughness: 0.25 });
    const iris = new T.MeshStandardMaterial({ color: 0x241712, roughness: 0.12, metalness: 0.1 });
    const boyLip = new T.MeshStandardMaterial({ color: 0xb16d56, roughness: 0.62 });
    const girlLip = new T.MeshStandardMaterial({ color: 0xc25461, roughness: 0.42 });

    const jacket = new T.MeshPhysicalMaterial({
      map: fabricTexture("#212936", "#354154", 16),
      roughness: 0.62,
      sheen: 0.3,
      sheenRoughness: 0.8,
      sheenColor: new T.Color(0x4b5c74),
    });
    const shirt = new T.MeshStandardMaterial({
      map: fabricTexture("#ebe6de", "#d4cec4", 12),
      roughness: 0.82,
    });
    const top = new T.MeshPhysicalMaterial({
      map: fabricTexture("#a7344b", "#cf556e", 18),
      roughness: 0.68,
      sheen: 0.35,
      sheenRoughness: 0.78,
      sheenColor: new T.Color(0xe0768b),
    });
    const jeans = new T.MeshStandardMaterial({
      map: fabricTexture("#222b3d", "#33415c", 22),
      roughness: 0.86,
    });
    const metal = new T.MeshStandardMaterial({ color: 0xd9dee6, roughness: 0.22, metalness: 0.9 });
    const gold = new T.MeshStandardMaterial({ color: 0xe6be68, roughness: 0.24, metalness: 0.88 });
    const hairAccent = new T.MeshStandardMaterial({ color: 0xe36b83, roughness: 0.36, metalness: 0.2 });

    this.boy = buildBoyDriver({
      skin: boySkin,
      hair: boyHair,
      brow,
      sclera,
      iris,
      lip: boyLip,
      jacket,
      shirt,
      jeans,
      metal,
    });
    this.girl = buildGirlfriendPassenger({
      skin: girlSkin,
      hair: girlHair,
      hairAccent,
      brow,
      sclera,
      iris,
      lip: girlLip,
      top,
      jeans,
      gold,
    });

    this.group.add(this.boy.root, this.girl.root);
    this.applyLayout(layout);
  }

  applyLayout(layout: CabinLayout) {
    this.layout = layout;
    this.boy.root.position.set(-layout.seatX, layout.seatY, layout.seatZ);
    this.boy.root.scale.setScalar(layout.scale);
    // Place wheelRig at the actual steering wheel position in boy torso-local space
    const relY = (layout.wheelY - layout.seatY) / layout.scale - 0.11;
    const relZ = (layout.wheelZ - layout.seatZ) / layout.scale - 0.045;
    this.boy.wheelRig.position.set(0, relY, relZ);

    this.girl.root.position.set(layout.seatX, layout.seatY - 0.012, layout.seatZ + 0.015);
    this.girl.root.scale.setScalar(layout.scale * 0.95);
    this.poseDriverArms(0);
  }

  private poseDriverArms(steerAngle: number) {
    this.boy.wheelRig.rotation.z = -steerAngle * 2.2;
    this.boy.wheelRig.updateMatrix();
    for (const arm of this.boy.armJoints) {
      const shoulder = tmpA.set(arm.side * 0.165, 0.335, -0.01);
      const hand = tmpB.copy(arm.hand.position).applyMatrix4(this.boy.wheelRig.matrix);
      // Natural elbow bend positioned outward and slightly below the shoulder-hand line
      tmpElbow.set(
        arm.side * 0.215,
        (shoulder.y + hand.y) * 0.5 - 0.09,
        (shoulder.z + hand.z) * 0.5 + 0.03,
      );
      linkLimb(arm.upper, shoulder, tmpElbow);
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
    const roll = reduced ? 0 : T.MathUtils.clamp(v.bodyRollRad * 1.45, -0.14, 0.14);
    const pitch = reduced ? 0 : T.MathUtils.clamp(v.bodyPitchRad * 1.25, -0.1, 0.1);
    const breath = reduced ? 0 : Math.sin(v.phase * 2.1) * 0.012;

    this.boy.torso.rotation.set(0.14 + pitch, 0, -roll * 0.7);
    this.boy.chest.scale.set(1 + breath, 1, 1 + breath * 1.4);
    this.boy.head.rotation.set(-pitch * 0.45, -steer * 0.58, -roll * 0.42);
    this.poseDriverArms(steer);

    const glance = reduced ? 0.1 : 0.16 + Math.sin(v.phase * 0.52) * 0.16;
    this.girl.torso.rotation.set(0.15 + pitch * 1.15, 0.09, -roll * 0.95);
    this.girl.chest.scale.set(1 + breath * 0.9, 1, 1 + breath * 1.3);
    this.girl.head.rotation.set(-pitch * 0.35, glance - steer * 0.2, -roll * 0.52);
    this.girl.hairFlow.rotation.set(Math.max(0, pitch * 0.8), 0, -roll * 0.85);
  }
}
