import * as T from "three";
import { angle, mix, type Vehicle, type Race } from "@gravelday/shared";
import { xyz } from "./TrackBuilder";
export const cameras = [
  "Chase (Close)",
  "Chase (Far)",
  "Hood / Bonnet",
  "Cockpit",
  "Bumper",
  "Trackside",
  "Drone",
  "Wheel",
  "Orbit",
];
export class CameraRig {
  yaw = 0;
  orbit = 0;
  private sway = 0;
  private brakeDip = 0;
  private jolt = 0;
  private surge = 0;
  last = -1;
  constructor(public camera: T.PerspectiveCamera) {}
  draw(
    c: Vehicle,
    s: Race,
    id: number,
    time: number,
    reduced = false,
    dt = 1 / 60,
    driver?: T.Object3D,
  ) {
    if (reduced && id === -1) time = 0;
    const cam = this.camera,
      mobile = cam.aspect < 0.91,
      speed = Math.min(1, c.speedKmh / c.topSpeedKmh);
    this.jolt = reduced
      ? 0
      : Math.max(c.impactIntensity, this.jolt * Math.exp(-dt * 11));
    this.surge = mix(
      this.surge,
      reduced ? 0 : T.MathUtils.clamp(c.bodyPitchRad * 7, -0.32, 0.28),
      1 - Math.exp(-dt * 10),
    );
    if (this.last !== id) this.yaw = c.yaw;
    const cut = this.last !== id;
    this.last = id;
    this.yaw += angle(c.yaw - this.yaw) * (1 - Math.pow(0.84, dt * 60));
    const local = (x: number, y: number, z: number, h = c.yaw) =>
      new T.Vector3(
        c.x + x * Math.cos(h) - z * Math.sin(h),
        c.y + y - z * c.suspensionPitch + x * c.suspensionRoll,
        c.z + x * Math.sin(h) + z * Math.cos(h),
      );
    if (id === 3 && driver) {
      driver.updateWorldMatrix(true, false);
      driver.getWorldPosition(cam.position);
      driver.getWorldQuaternion(cam.quaternion);
      cam.fov = (mobile ? 84 : 66) + speed * 5;
      cam.updateProjectionMatrix();
      return;
    }
    let fov = 55 + speed * 9,
      look = local(0, 0.7, -3);
    if (id === -3) {
      const h = c.yaw + 2.34 + (reduced ? 0 : Math.min(1, time / 3) * 0.14);
      const distance = mobile
        ? Math.max(8.6, 6.7 / cam.aspect)
        : Math.max(6.75, 12.25 / cam.aspect);
      cam.position.copy(local(0, 1.72, distance, h));
      look = local(
        mobile ? 0 : -distance * 0.268,
        mobile ? 0.77 - distance * 0.26 : 0.91,
        0,
        h,
      );
      fov = 44;
    } else if (id < 0 || id === 8) {
      const a =
        id === 8
          ? this.orbit
          : id === -2
            ? (reduced ? -0.83 : time * 0.4) + this.orbit
            : -0.78 + Math.sin(time * 0.18) * 0.16;
      const dist =
        id === -1
          ? mobile
            ? Math.max(9, 6.76 / cam.aspect)
            : Math.max(6.58, 11.7 / cam.aspect)
          : mobile
            ? 12
            : 6.4;
      const h = c.yaw - a;
      cam.position.copy(local(0, 2.04, dist, h));
      look = local(
        id === -1 && !mobile ? -dist * 0.208 : id === -2 && !mobile ? -1.12 : 0,
        id === -1 ? (mobile ? 1.55 : 1.19) : mobile ? -0.32 : 0.74,
        0,
        h,
      );
      fov = id === -1 ? 43 : 47;
    } else if (id <= 1) {
      const far = id === 1;
      const response = cut || reduced ? 1 : 1 - Math.exp(-dt * 6);
      this.sway = mix(
        this.sway,
        reduced
          ? 0
          : T.MathUtils.clamp(
              c.slipAngleDeg * (0.009 + 0.007 * c.driftIntensity),
              -0.38,
              0.38,
            ) * speed,
        response,
      );
      this.brakeDip = mix(
        this.brakeDip,
        !reduced && c.braking ? 0.18 * speed : 0,
        response,
      );
      const inset = mobile ? Math.min(1.6, (0.91 - cam.aspect) * 3.4) : 0;
      cam.position.copy(
        local(
          this.sway,
          (far ? 3.6 : 2.64) +
            inset * 0.25 +
            Math.sin(time * 49) * speed * (reduced ? 0 : 0.014),
          (far ? 7.4 : 6.15) + inset + this.surge,
          this.yaw,
        ),
      );
      look = local(
        0,
        0.78 - inset * 0.22 - this.brakeDip,
        -4.2 + inset * 0.75,
        this.yaw,
      );
    } else if (id <= 4) {
      const [x, y, z] = [
        [0, 1.11, -1.05],
        [-0.37, 1.227, -0.055],
        [0, 0.39, -2.44],
      ][id - 2];
      cam.position.copy(local(x, y, z));
      look = local(x, y - 0.58, -15);
      fov = 76 + speed * 6;
    } else if (id === 5) {
      const p = s.track.points,
        n = p.length,
        index = (Math.floor((s.progress * n) / 23) * 23 + 18 + n * 100) % n;
      cam.position.copy(xyz(p[index], 9, 2.5));
      look = local(0, 0.8, 0);
      fov = 24;
    } else if (id === 6) {
      cam.position.copy(local(4, 33, 13));
      look = local(0, 0, -8);
    } else {
      cam.position.copy(local(1.27, 0.41, 1.32));
      look = local(0.95, 0.48, -3);
    }
    if (id >= 0 && id <= 4 && !reduced) {
      cam.position.y +=
        this.jolt * 0.085 * Math.sin(time * 96) + c.rumble * 0.017;
      cam.position.x += this.jolt * 0.06 * Math.cos(time * 63);
    }
    cam.lookAt(look);
    if (id >= 0 && id <= 2 && !reduced) cam.rotateZ(c.bodyRollRad * 0.18);
    cam.fov = cut ? fov : mix(cam.fov, fov, 1 - Math.pow(0.64, dt * 60));
    cam.updateProjectionMatrix();
  }
}
