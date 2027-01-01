import * as T from "three";
import type { Vehicle } from "@gravelday/shared";
import { texture, type Graphics } from "./Renderer";
export class Effects {
  dust: T.InstancedMesh;
  skids: T.InstancedMesh;
  clouds;
  private skidBorn = new T.InstancedBufferAttribute(new Float32Array(640), 1);
  private tick = { value: 0 };
  private spray = 0;
  private camera = new T.Quaternion();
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
      new T.PlaneGeometry(2, 2),
      new T.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.28,
        map: texture(64, 64, (c) => {
          const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
          g.addColorStop(0, "#fff");
          g.addColorStop(0.56, "#ffffff60");
          g.addColorStop(1, "#ffffff00");
          c.fillStyle = g;
          c.fillRect(0, 0, 64, 64);
        }),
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
    this.skids.geometry.setAttribute("born", this.skidBorn);
    (this.skids.material as T.Material).onBeforeCompile = (shader) => {
      shader.uniforms.clockTick = this.tick;
      shader.vertexShader =
        "attribute float born; varying float age; uniform float clockTick;\n" +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\n age=clockTick-born;",
        );
      shader.fragmentShader =
        "varying float age;\n" +
        shader.fragmentShader.replace(
          "#include <opaque_fragment>",
          "diffuseColor.a*=1.-smoothstep(210.,600.,age);\n#include <opaque_fragment>",
        );
    };
    for (const m of [this.dust, this.skids]) {
      world.add(m);
      m.frustumCulled = false;
      m.count = 0;
    }
  }
  tint(color: T.Color, wet: number, g: Graphics, camera: T.Camera) {
    this.spray = wet;
    this.camera.copy(camera.quaternion);
    const dust = this.dust.material as T.MeshBasicMaterial;
    dust.color.copy(color).lerp(new T.Color(0xcfeaff), wet * 0.85);
    dust.opacity =
      g === "High" || g === "Ultra" ? 0.31 : g === "Medium" ? 0.2 : 0;
    this.skids.visible = g !== "Potato";
  }
  burst(x: number, z: number, energy: number, ground = 0) {
    // Reuse the tyre spray pool so an impact needs no new material or draw call.
    for (let i = 0; i < 8; i++) {
      const puff = this.clouds[this.k++ % this.clouds.length];
      puff.v.set(
        x,
        ground + (energy < 0.15 ? 0.06 : 0.38) + energy * 0.09 * i,
        z,
      );
      puff.age = 0;
      puff.size = (0.38 + i * 0.064) * energy;
      puff.dx = Math.cos(i * 2.4) * 0.043;
      puff.dz = Math.sin(i * 2.4) * 0.043;
    }
  }
  update(c: Vehicle, roadHeight = 0) {
    this.tick.value++;
    const slip = c.rearScrub,
      o = this.obj;
    if (Math.abs(c.forwardSpeedKmh) > 18) {
      for (const s of [-1, 1]) {
        o.position.set(
          c.x + s * 0.85 * Math.cos(c.yaw) - 1.4 * Math.sin(c.yaw),
          c.y +
            (roadHeight ||
              0.038 + s * 0.85 * c.suspensionRoll - 1.4 * c.suspensionPitch),
          c.z + s * 0.85 * Math.sin(c.yaw) + 1.4 * Math.cos(c.yaw),
        );
        if (slip > 0.31) {
          o.rotation.set(-Math.PI / 2 + c.suspensionPitch, -c.yaw, 0, "YXZ");
          // Keep the tread marks continuous at speeds above 240 km/h.
          o.scale.set(0.75 + 0.25 * slip, Math.max(1, c.speedMs / 64), 1);
          o.updateMatrix();
          this.skidBorn.setX(this.j % 640, this.tick.value);
          this.skidBorn.needsUpdate = true;
          this.skids.setMatrixAt(this.j++ % 640, o.matrix);
          this.skids.count = Math.min(this.j, 640);
          this.skids.instanceMatrix.needsUpdate = true;
        }
        const cloud = this.clouds[this.k++ % this.clouds.length];
        cloud.age = 0;
        const intensity = Math.min(1, Math.abs(c.forwardSpeedKmh) / 110);
        cloud.size =
          Math.min(0.85, 0.115 + slip * 0.62 + this.spray * 0.3) * intensity;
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
      o.quaternion.copy(this.camera);
      o.rotateZ(i + age);
      o.scale.setScalar(Math.max(0, 1 - age) * (1 + age * 3) * size);
      o.updateMatrix();
      this.dust.setMatrixAt(i, o.matrix);
    });
    this.dust.count = Math.min(this.k, this.clouds.length);
    this.dust.instanceMatrix.needsUpdate = true;
  }
}
