import * as T from "three";
import type { Vehicle } from "@gravelday/shared";

export type CabinLayout = {
  seatX: number;
  seatY: number;
  seatZ: number;
  scale: number;
};

export const HERO_CABIN: CabinLayout = {
  seatX: 0.345,
  seatY: 0.49,
  seatZ: 0.145,
  scale: 0.9,
};

export const STOCK_CABIN: CabinLayout = {
  seatX: 0.38,
  seatY: 0.68,
  seatZ: 0.18,
  scale: 1,
};

function part(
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
  m.receiveShadow = false;
  parent.add(m);
  return m;
}

function buildBoyDriver(mats: {
  skin: T.Material;
  hair: T.Material;
  jacket: T.Material;
  shirt: T.Material;
  jeans: T.Material;
  shades: T.Material;
}) {
  const root = new T.Group();
  root.name = "Boy driver";

  // Seated hips & thighs
  part(root, new T.CapsuleGeometry(0.115, 0.14, 6, 12), mats.jeans, 0, 0.08, 0.02).rotation.z =
    Math.PI / 2;
  for (const s of [-1, 1]) {
    const thigh = part(
      root,
      new T.CapsuleGeometry(0.068, 0.24, 6, 10),
      mats.jeans,
      s * 0.088,
      0.075,
      -0.14,
    );
    thigh.rotation.x = Math.PI / 2 - 0.12;
  }

  // Torso (slightly reclined against the bucket seat)
  const torso = new T.Group();
  torso.position.set(0, 0.12, 0.04);
  torso.rotation.x = 0.13;
  root.add(torso);

  part(torso, new T.CapsuleGeometry(0.125, 0.22, 6, 14), mats.jacket, 0, 0.19, 0);
  // Inner tee visible at the chest/collar
  part(torso, new T.CylinderGeometry(0.065, 0.082, 0.18, 12), mats.shirt, 0, 0.23, -0.055);
  // Broad shoulders
  const shoulders = part(
    torso,
    new T.CapsuleGeometry(0.068, 0.24, 6, 12),
    mats.jacket,
    0,
    0.32,
    0,
  );
  shoulders.rotation.z = Math.PI / 2;

  // Neck & Head pivot
  part(torso, new T.CylinderGeometry(0.044, 0.05, 0.08, 12), mats.skin, 0, 0.39, -0.01);
  const head = new T.Group();
  head.position.set(0, 0.485, -0.015);
  torso.add(head);

  part(head, new T.SphereGeometry(0.105, 16, 14), mats.skin, 0, 0, 0).scale.set(0.92, 1.05, 0.96);
  // Styled short dark hair (crown + back + slight front quiff)
  const crown = part(head, new T.SphereGeometry(0.109, 14, 12), mats.hair, 0, 0.025, 0.016);
  crown.scale.set(0.95, 0.92, 1.02);
  const quiff = part(head, new T.CapsuleGeometry(0.036, 0.075, 5, 10), mats.hair, 0, 0.095, -0.045);
  quiff.rotation.z = Math.PI / 2 - 0.12;
  // Sunglasses for crisp silhouette through the windshield
  part(head, new T.BoxGeometry(0.135, 0.032, 0.028), mats.shades, 0, 0.015, -0.092);

  // Arms reaching forward to grip the steering wheel
  const arms = new T.Group();
  arms.position.set(0, 0.3, -0.03);
  torso.add(arms);
  for (const s of [-1, 1]) {
    const upper = part(
      arms,
      new T.CapsuleGeometry(0.045, 0.18, 5, 10),
      mats.jacket,
      s * 0.165,
      -0.06,
      -0.11,
    );
    upper.rotation.set(1.12, 0, s * 0.14);
    const fore = part(
      arms,
      new T.CapsuleGeometry(0.036, 0.18, 5, 10),
      mats.jacket,
      s * 0.145,
      -0.085,
      -0.29,
    );
    fore.rotation.set(1.42, s * -0.18, 0);
    // Hand on wheel rim
    part(arms, new T.SphereGeometry(0.036, 10, 8), mats.skin, s * 0.125, -0.075, -0.4);
  }

  return { root, torso, head, arms };
}

function buildGirlfriendPassenger(mats: {
  skin: T.Material;
  hair: T.Material;
  hairAccent: T.Material;
  top: T.Material;
  scarf: T.Material;
  jeans: T.Material;
}) {
  const root = new T.Group();
  root.name = "Girlfriend passenger";

  // Seated hips & thighs
  part(root, new T.CapsuleGeometry(0.105, 0.12, 6, 12), mats.jeans, 0, 0.075, 0.02).rotation.z =
    Math.PI / 2;
  for (const s of [-1, 1]) {
    const thigh = part(
      root,
      new T.CapsuleGeometry(0.06, 0.23, 6, 10),
      mats.jeans,
      s * 0.074,
      0.07,
      -0.135,
    );
    thigh.rotation.x = Math.PI / 2 - 0.1;
  }

  // Slightly petite, relaxed torso angled very subtly toward the driver
  const torso = new T.Group();
  torso.position.set(0, 0.11, 0.04);
  torso.rotation.set(0.14, 0.08, 0);
  root.add(torso);

  part(torso, new T.CapsuleGeometry(0.105, 0.21, 6, 14), mats.top, 0, 0.18, 0);
  const shoulders = part(
    torso,
    new T.CapsuleGeometry(0.056, 0.2, 6, 12),
    mats.top,
    0,
    0.3,
    0,
  );
  shoulders.rotation.z = Math.PI / 2;
  // Warm cream scarf / collar accent
  const scarf = part(
    torso,
    new T.TorusGeometry(0.066, 0.024, 8, 18),
    mats.scarf,
    0,
    0.335,
    -0.01,
  );
  scarf.rotation.x = Math.PI / 2 + 0.15;

  // Neck & Head pivot
  part(torso, new T.CylinderGeometry(0.036, 0.042, 0.078, 12), mats.skin, 0, 0.37, -0.01);
  const head = new T.Group();
  head.position.set(0, 0.46, -0.012);
  torso.add(head);

  part(head, new T.SphereGeometry(0.097, 16, 14), mats.skin, 0, 0, 0).scale.set(0.92, 1.03, 0.95);
  // Long flowing dark hair: crown + back fall + side locks framing face
  const crown = part(head, new T.SphereGeometry(0.104, 14, 12), mats.hair, 0, 0.022, 0.018);
  crown.scale.set(0.97, 0.95, 1.04);
  const backHair = part(
    head,
    new T.CapsuleGeometry(0.082, 0.19, 6, 12),
    mats.hair,
    0,
    -0.09,
    0.068,
  );
  backHair.rotation.x = 0.22;
  for (const s of [-1, 1]) {
    const lock = part(
      head,
      new T.CapsuleGeometry(0.032, 0.17, 5, 10),
      mats.hair,
      s * 0.082,
      -0.065,
      -0.01,
    );
    lock.rotation.z = s * -0.08;
  }
  // Subtle rose hair clip / scrunchie at the back
  part(head, new T.TorusGeometry(0.034, 0.012, 6, 14), mats.hairAccent, 0, -0.02, 0.115);

  // Relaxed arms: left hand near center console, right hand on lap
  const leftUpper = part(
    torso,
    new T.CapsuleGeometry(0.036, 0.16, 5, 10),
    mats.top,
    -0.135,
    0.2,
    -0.04,
  );
  leftUpper.rotation.set(0.42, 0, -0.18);
  const leftFore = part(
    torso,
    new T.CapsuleGeometry(0.03, 0.16, 5, 10),
    mats.skin,
    -0.135,
    0.1,
    -0.15,
  );
  leftFore.rotation.set(1.38, 0.12, 0);

  const rightUpper = part(
    torso,
    new T.CapsuleGeometry(0.036, 0.16, 5, 10),
    mats.top,
    0.135,
    0.2,
    -0.03,
  );
  rightUpper.rotation.set(0.35, 0, 0.16);
  const rightFore = part(
    torso,
    new T.CapsuleGeometry(0.03, 0.15, 5, 10),
    mats.skin,
    0.095,
    0.1,
    -0.14,
  );
  rightFore.rotation.set(1.42, -0.35, 0);

  return { root, torso, head };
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

    const boySkin = new T.MeshStandardMaterial({ color: 0xd69971, roughness: 0.62 });
    const girlSkin = new T.MeshStandardMaterial({ color: 0xdca07a, roughness: 0.58 });
    const boyHair = new T.MeshStandardMaterial({ color: 0x1a1615, roughness: 0.78 });
    const girlHair = new T.MeshStandardMaterial({ color: 0x211512, roughness: 0.64 });
    const jacket = new T.MeshStandardMaterial({ color: 0x1f3654, roughness: 0.72 });
    const shirt = new T.MeshStandardMaterial({ color: 0xe8e4dc, roughness: 0.8 });
    const top = new T.MeshStandardMaterial({ color: 0xc9425b, roughness: 0.68 });
    const scarf = new T.MeshStandardMaterial({ color: 0xf2e7da, roughness: 0.82 });
    const hairAccent = new T.MeshStandardMaterial({ color: 0xe8647f, roughness: 0.45 });
    const jeans = new T.MeshStandardMaterial({ color: 0x232a3a, roughness: 0.84 });
    const shades = new T.MeshStandardMaterial({
      color: 0x101318,
      roughness: 0.18,
      metalness: 0.6,
    });

    this.boy = buildBoyDriver({ skin: boySkin, hair: boyHair, jacket, shirt, jeans, shades });
    this.girl = buildGirlfriendPassenger({
      skin: girlSkin,
      hair: girlHair,
      hairAccent,
      top,
      scarf,
      jeans,
    });

    this.group.add(this.boy.root, this.girl.root);
    this.applyLayout(layout);
  }

  applyLayout(layout: CabinLayout) {
    this.layout = layout;
    this.boy.root.position.set(-layout.seatX, layout.seatY, layout.seatZ);
    this.boy.root.scale.setScalar(layout.scale);
    this.girl.root.position.set(layout.seatX, layout.seatY - 0.015, layout.seatZ + 0.015);
    this.girl.root.scale.setScalar(layout.scale * 0.94);
  }

  update(v: Vehicle, cam: number, visible: boolean, reduced = false) {
    this.group.visible = visible;
    if (!visible) return;
    // Hide the driver in cockpit view so his head never blocks the eye camera,
    // while keeping the girlfriend visible in the passenger seat beside you.
    this.boy.root.visible = cam !== 3;
    this.girl.root.visible = true;

    const steer = v.steerAngle;
    const roll = reduced ? 0 : T.MathUtils.clamp(v.bodyRollRad * 1.4, -0.14, 0.14);
    const pitch = reduced ? 0 : T.MathUtils.clamp(v.bodyPitchRad * 1.2, -0.1, 0.1);

    this.boy.torso.rotation.set(0.13 + pitch, 0, -roll * 0.7);
    this.boy.head.rotation.set(-pitch * 0.4, -steer * 0.5, -roll * 0.4);
    this.boy.arms.rotation.z = -steer * 0.45;

    const glance = reduced ? 0.1 : 0.14 + Math.sin(v.phase * 0.55) * 0.14;
    this.girl.torso.rotation.set(0.14 + pitch * 1.15, 0.08, -roll * 0.95);
    this.girl.head.rotation.set(-pitch * 0.35, glance - steer * 0.22, -roll * 0.55);
  }
}
