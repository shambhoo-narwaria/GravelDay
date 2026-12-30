import * as T from "three";
import type { Vehicle } from "@gravelday/shared";
export class Effects {
  dust: T.InstancedMesh;
  skids: T.InstancedMesh;
  clouds;
  k = 0;
  j = 0;
  obj = new T.Object3D();
  constructor(world: T.Scene, color: string, mobile: boolean) {
    this.clouds = Array.from({ length: mobile ? 42 : 86 }, () => ({
      v: new T.Vector3(),
      age: 1,
      size: 0,
      dx: 0,
      dz: 0,
    }));
    this.dust = new T.InstancedMesh(
      new T.IcosahedronGeometry(1),
      new T.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.27,
        depthWrite: false,
      }),
      this.clouds.length,
    );
    this.skids = new T.InstancedMesh(
      new T.PlaneGeometry(0.22, 1.12),
      new T.MeshBasicMaterial({
        color: "#312436",
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        side: T.DoubleSide,
      }),
      640,
    );
    for (const m of [this.dust, this.skids]) {
      world.add(m);
      m.frustumCulled = false;
      m.count = 0;
    }
  }
  tint(color:T.Color) {
    (this.dust.material as T.MeshBasicMaterial).color.copy(color);
  }
  update(c: Vehicle) {
    const slip = Math.abs(c.slipAngleDeg),
      o = this.obj;
    if (Math.abs(c.forwardSpeedKmh) > 18) {
      for (const s of [-1, 1]) {
        o.position.set(
          c.x + s * 0.85 * Math.cos(c.yaw) - 1.4 * Math.sin(c.yaw),
          c.y + 0.04 + s * 0.85 * c.suspensionRoll - 1.4 * c.suspensionPitch,
          c.z + s * 0.85 * Math.sin(c.yaw) + 1.4 * Math.cos(c.yaw),
        );
        if (slip > 10 || c.braking) {
          o.rotation.set(-Math.PI / 2 + c.suspensionPitch, -c.yaw, 0, "YXZ");
          o.scale.setScalar(1);
          o.updateMatrix();
          this.skids.setMatrixAt(this.j++ % 640, o.matrix);
          this.skids.count = Math.min(this.j, 640);
          this.skids.instanceMatrix.needsUpdate = true;
        }
        const cloud = this.clouds[this.k++ % this.clouds.length];
        cloud.age = 0;
        const intensity = Math.min(1, Math.abs(c.forwardSpeedKmh) / 110);
        cloud.size = Math.min(0.85, 0.19 + slip * 0.036) * intensity;
        cloud.dx = (s * 0.026 * Math.cos(c.yaw) - c.vx * 0.0018) * intensity;
        cloud.dz = (s * 0.026 * Math.sin(c.yaw) - c.vz * 0.0018) * intensity;
        cloud.v.copy(o.position);
      }
    }
    this.clouds.forEach(({ v, age, size, dx, dz }, i) => {
      v.x += dx;
      v.z += dz;
      v.y += 0.014;
      this.clouds[i].age += 0.023;
      o.position.copy(v);
      o.rotation.set(age, i, age);
      o.scale.setScalar(Math.max(0, 1 - age) * (1 + age * 3) * size);
      o.updateMatrix();
      this.dust.setMatrixAt(i, o.matrix);
    });
    this.dust.count = Math.min(this.k, this.clouds.length);
    this.dust.instanceMatrix.needsUpdate = true;
  }
}
