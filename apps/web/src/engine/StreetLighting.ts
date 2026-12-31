import * as T from "three";
import type { MoodState } from "./moodPresets";
import { surface } from "./textures/pbrTextures";
import type { Graphics } from "./Renderer";
export type Post = {
  x: number;
  y: number;
  z: number;
  yaw: number;
  bank?: number;
  pitch?: number;
  cool?: boolean;
};
export class Lamps {
  private steel = new T.MeshStandardMaterial({
    color: 0x858691,
    metalness: 0.58,
    roughness: 0.46,
  });
  private fixture = new T.MeshStandardMaterial({
    emissive: 0xffffff,
    color: 0xbbc0c3,
    roughness: 0.33,
  });
  private pools = new T.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  private halo = new T.MeshBasicMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    forceSinglePass: true,
  });
  constructor() {
    const el = document.createElement("canvas");
    el.width = el.height = 128;
    const c = el.getContext("2d")!,
      gradient = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, "#ffffffff");
    gradient.addColorStop(0.33, "#ffffff85");
    gradient.addColorStop(1, "#ffffff00");
    c.fillStyle = gradient;
    c.fillRect(0, 0, 128, 128);
    this.pools.map = this.halo.map = new T.CanvasTexture(el);
    this.fixture.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace(
        "#include <emissivemap_fragment>",
        "totalEmissiveRadiance*=vColor.rgb;",
      );
    };
  }
  build(root: T.Object3D, posts: Post[], quality?: Graphics) {
    if (!posts.length) return;
    const power = new T.InstancedMesh(
      new T.PlaneGeometry(10, 15).rotateX(-Math.PI / 2),
      this.pools,
      posts.length,
    );
    const spots: T.Vector3[] = [];
    const haze = new T.InstancedMesh(
      new T.PlaneGeometry(2.8, 2.8),
      this.halo,
      2 * posts.length,
    );
    power.name = "lamp pools";
    power.userData.bulbs = spots;
    root.add(power);
    const simple = quality === "Potato";
    // A curved tubular arm and luminaire share the same local axis (+X).
    const mast = new T.InstancedMesh(
      simple
        ? new T.CylinderGeometry(0.065, 0.1, 7, 6).translate(0, 3.5, 0)
        : new T.TubeGeometry(
            new T.CatmullRomCurve3([
              new T.Vector3(),
              new T.Vector3(0, 5.8, 0),
              new T.Vector3(0.28, 6.61, 0),
              new T.Vector3(1.14, 7.04, 0),
              new T.Vector3(2.12, 7.08, 0),
            ]),
            14,
            0.081,
            6,
          ),
      this.steel,
      posts.length,
    );
    const led = new T.InstancedMesh(
      new T.BoxGeometry(0.91, 0.153, 0.46),
      this.fixture,
      posts.length,
    );
    const o = new T.Object3D();
    posts.forEach((p, i) => {
      const dx = Math.cos(p.yaw),
        dz = -Math.sin(p.yaw),
        d = simple ? 0 : 2.06;
      o.position.set(p.x, p.y, p.z);
      o.rotation.set(0, p.yaw, 0, "YXZ");
      o.updateMatrix();
      mast.setMatrixAt(i, o.matrix);
      o.position.set(p.x + dx * d, p.y + 7.01, p.z + dz * d);
      o.updateMatrix();
      led.setMatrixAt(i, o.matrix);
      const tint = new T.Color(p.cool ? 0xf0f5ff : 0xff9d47);
      spots.push(Object.assign(o.position.clone(), { tint }));
      led.setColorAt(i, tint);
      power.setColorAt(i, tint);
      for (const j of [0, 1]) {
        o.rotation.y = p.yaw + Math.PI * 0.5 * j;
        o.updateMatrix();
        haze.setMatrixAt(i * 2 + j, o.matrix);
        haze.setColorAt(i * 2 + j, tint);
      }
      o.rotation.set(p.pitch ?? 0, p.yaw, p.bank ?? 0, "YXZ");
      o.position.set(
        p.x + dx * 2.53,
        p.y + 0.022 + 2.53 * (p.bank ?? 0),
        p.z + dz * 2.53,
      );
      o.updateMatrix();
      power.setMatrixAt(i, o.matrix);
    });
    root.add(mast, led, haze);
  }
  update(s: MoodState, g: Graphics) {
    surface(this.steel, "steel", g);
    this.fixture.emissiveIntensity = 3.1 * s.lamps;
    this.halo.opacity = s.lamps * (0.14 + 0.19 * s.wet);
    this.pools.opacity = s.lamps * (0.19 + 0.12 * s.wet);
  }
  dispose() {
    this.pools.map?.dispose();
    this.halo.dispose();
    this.pools.dispose();
    this.steel.dispose();
    this.fixture.dispose();
  }
}

// Six fixed light slots keep shader variants stable when buildings stream.
export class LampPool {
  readonly lights = Array.from(
    { length: 8 },
    () => new T.PointLight(0xffc783, 0, 21, 1.7),
  );
  private last = new T.Vector3(Infinity, 0, 0);
  private frame = 0;
  private count = 0;
  constructor(private world: T.Scene) {}
  quality(g: Graphics) {
    for (const l of this.lights) {
      const active =
        g === "Ultra" || (g === "High" && this.lights.indexOf(l) < 6);
      if (active && !l.parent) this.world.add(l);
      if (!active) l.removeFromParent();
    }
    this.frame = 0;
  }
  update(center: T.Vector3, camera: T.Camera, lamps: number) {
    if (!this.lights[0].parent) return;
    if (this.frame++ % 20 === 0 || center.distanceToSquared(this.last) > 25) {
      this.last.copy(center);
      const aim = camera
        .getWorldDirection(new T.Vector3())
        .multiplyScalar(11)
        .add(center);
      const candidates: T.Vector3[] = [];
      this.world.traverseVisible((node) => {
        const points = node.userData.bulbs as T.Vector3[] | undefined;
        if (points)
          for (const p of points)
            if (p.distanceToSquared(aim) < 10000) candidates.push(p);
      });
      candidates.sort(
        (a, b) => a.distanceToSquared(aim) - b.distanceToSquared(aim),
      );
      this.count = Math.min(candidates.length, this.lights.length);
      for (let i = 0; i < this.count; i++) {
        const l = this.lights[i];
        l.color.copy((candidates[i] as T.Vector3 & { tint: T.Color }).tint);
        l.position.copy(candidates[i]);
        l.position.y -= 0.3;
      }
    }
    for (let i = 0; i < this.lights.length; i++)
      this.lights[i].intensity = i < this.count ? lamps * 53 : 0;
  }
}
