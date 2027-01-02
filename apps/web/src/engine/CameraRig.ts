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
// Chase tuning. Rates are per second, preview is in metres and FOV in degrees.
const chase = {
  slowRate: 14,
  fastRate: 8.5,
  lookRate: 7.5,
  preview: 0.86,
  fovGain: 7,
};
export class CameraRig {
  yaw = 0;
  orbit = 0;
  lookYaw = 0;
  lookPitch = 0;
  lookActive = false;
  lookHold = 0;
  private sway = 0;
  private brakeDip = 0;
  private preview = 0;
  private jolt = 0;
  impactX=0;
  impactZ=0;
  rush=0;
  draft=0;
  private surge = 0;
  last = -1;
  constructor(public camera: T.PerspectiveCamera) {}
  addLook(dxRad: number, dyRad: number) {
    this.lookYaw = angle(this.lookYaw + dxRad);
    this.lookPitch = T.MathUtils.clamp(this.lookPitch + dyRad, -0.22, 0.62);
    this.lookHold = 2.6;
  }
  resetLook() {
    this.lookYaw = 0;
    this.lookPitch = 0;
    this.lookHold = 0;
    this.lookActive = false;
  }
  draw(
    c: Vehicle,
    s: Race,
    id: number,
    time: number,
    reduced = false,
    dt = 1 / 60,
    driver?: T.Object3D,
    chaseSize?:readonly [number,number],
  ) {
    if (reduced && id === -1) time = 0;
    const cam = this.camera,
      mobile = cam.aspect < 0.91,
      speed = reduced ? 0 : Math.min(1, c.speedKmh / 210),
      following = id === 0 || id === 1;
    this.rush*=reduced?0:Math.exp(-dt*6);
    const cut = this.last !== id;
    this.last = id;
    if (cut) this.resetLook();
    // GTA-style free-look: stay put while dragging or parked, smoothly recenter while driving
    if (!this.lookActive && (Math.abs(this.lookYaw) > 0.0005 || Math.abs(this.lookPitch) > 0.0005)) {
      if (Math.abs(c.speedKmh) >= 3) {
        if (this.lookHold > 0) {
          this.lookHold = Math.max(0, this.lookHold - dt);
        } else {
          const decay = Math.exp(-dt * 2.8);
          this.lookYaw *= decay;
          this.lookPitch *= decay;
          if (Math.abs(this.lookYaw) < 0.001) this.lookYaw = 0;
          if (Math.abs(this.lookPitch) < 0.001) this.lookPitch = 0;
        }
      }
    }
    this.jolt = reduced
      ? 0
      : Math.max(c.impactIntensity, this.jolt * Math.exp(-dt * 11));
    // Use the fixed shift clock so a 30 fps render cannot miss the impulse.
    const shiftKick =
      c.shiftCut > 0
        ? 0.1 * c.gas * Math.sin((Math.PI * c.shiftCut) / c.shiftDuration)
        : 0;
    this.surge = mix(
      this.surge,
      reduced
        ? 0
        : T.MathUtils.clamp(
            c.bodyPitchRad * 5 + c.aLong * 0.011 + shiftKick,
            -0.29,
            0.36,
          ),
      reduced || cut ? 1 : 1 - Math.exp(-dt * 10),
    );
    const yawRate = mix(chase.slowRate, chase.fastRate, speed);
    // Let the arm follow part of the velocity heading through a slide.
    const drift =
      following && !reduced
        ? T.MathUtils.clamp(c.slipAngleDeg * 0.005, -0.16, 0.16) *
          c.driftIntensity
        : 0;
    this.yaw +=
      angle(c.yaw + drift - this.yaw) *
      (cut || reduced ? 1 : 1 - Math.exp(-dt * yawRate));
    // Follow the road slope. Isolate the chase arm from pitch under braking.
    const pitch = following
      ? c.suspensionPitch - c.bodyPitchRad * (reduced ? 1 : 0.8)
      : c.suspensionPitch;
    const local = (x: number, y: number, z: number, h = c.yaw) =>
      new T.Vector3(
        c.x + x * Math.cos(h) - z * Math.sin(h),
        c.y + y - z * pitch + x * c.suspensionRoll,
        c.z + x * Math.sin(h) + z * Math.cos(h),
      );
    if (id === 3 && driver) {
      driver.updateWorldMatrix(true, false);
      driver.getWorldPosition(cam.position);
      driver.getWorldQuaternion(cam.quaternion);
      if (Math.abs(this.lookYaw) > 0.0005 || Math.abs(this.lookPitch) > 0.0005) {
        const yawClamped = T.MathUtils.clamp(this.lookYaw, -2.18, 2.18);
        const pitchClamped = T.MathUtils.clamp(this.lookPitch, -0.25, 0.35);
        cam.rotateY(-yawClamped);
        cam.rotateX(-pitchClamped);
      }
      cam.fov = (mobile ? 84 : 66) + speed * 5;
      cam.updateProjectionMatrix();
      return;
    }
    let fov = 55 + speed * chase.fovGain + this.rush*2.2,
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
      // Look where the car is turning, without following a thumb twitch or a spin.
      const bend = T.MathUtils.clamp((c.yawRate * c.speedMs) / 12, -1, 1);
      this.preview = mix(
        this.preview,
        reduced
          ? 0
          : bend *
              chase.preview *
              (mobile ? 0.7 : 1) *
              (1 - c.driftIntensity * 0.73),
        cut || reduced ? 1 : 1 - Math.exp(-dt * chase.lookRate),
      );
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
        reduced ? 0 : 0.14 * speed * T.MathUtils.clamp(-c.aLong / 10, 0, 1),
        response,
      );
      const inset = mobile ? Math.min(1.6, (0.91 - cam.aspect) * 3.4) : 0;
      const baseH = (chaseSize?.[1] ?? 2.64) + (far ? .96 : 0) + inset * 0.25;
      const baseDist = (chaseSize?.[0] ?? 6.15) + (far ? 1.25 : 0) + inset + this.surge;
      const orbitAmt = Math.min(
        1,
        Math.hypot(this.lookYaw, this.lookPitch) * 2.2,
      );
      if (orbitAmt > 0.001) {
        const radius = Math.hypot(baseDist, baseH - 0.96);
        const baseElev = Math.atan2(baseH - 0.96, baseDist);
        const elev = T.MathUtils.clamp(baseElev + this.lookPitch, 0.08, 1.05);
        const horiz = Math.cos(elev) * radius;
        const height = 0.96 + Math.sin(elev) * radius;
        const h = this.yaw + this.lookYaw;
        cam.position.copy(
          local(
            this.sway * (1 - orbitAmt),
            height +
              Math.sin(c.phase * 49) *
                (Math.max(0, speed - 0.55) * 0.022 +
                  (reduced ? 0 : c.tireSlip * 0.007)),
            horiz,
            h,
          ),
        );
        const chaseLook = local(
          this.preview,
          0.78 - inset * 0.22 - this.brakeDip,
          -4.2 + inset * 0.75,
          this.yaw,
        );
        const carLook = local(0, 0.98, 0.05, c.yaw);
        look = chaseLook.lerp(carLook, orbitAmt);
      } else {
        cam.position.copy(
          local(
            this.sway,
            baseH +
              Math.sin(c.phase * 49) *
                (Math.max(0, speed - 0.55) * 0.022 +
                  (reduced ? 0 : c.tireSlip * 0.007)),
            baseDist,
            this.yaw,
          ),
        );
        look = local(
          this.preview,
          0.78 - inset * 0.22 - this.brakeDip,
          -4.2 + inset * 0.75,
          this.yaw,
        );
      }
    } else if (id <= 4) {
      const [x, y, z] = [
        [0, 1.11, -1.05],
        [-0.37, 1.227, -0.055],
        [0, 0.39, -2.44],
      ][id - 2];
      cam.position.copy(local(x, y, z));
      const glance = T.MathUtils.clamp(
        this.lookYaw,
        id === 3 ? -2.18 : -1.35,
        id === 3 ? 2.18 : 1.35,
      );
      const vTilt = T.MathUtils.clamp(this.lookPitch, -0.25, 0.35);
      const lookDist = 15;
      look = local(
        x + Math.sin(glance) * lookDist,
        y - 0.58 - Math.sin(vTilt) * lookDist,
        z - Math.cos(glance) * lookDist,
      );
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
      const trauma=this.jolt*this.jolt;
      cam.position.x+=trauma*(this.impactX*.18+.045*Math.cos(time*63));
      cam.position.z+=trauma*this.impactZ*.18;
      cam.position.y+=this.draft*.007*Math.sin(c.phase*58);
    }
    cam.lookAt(look);
    if (id >= 0 && id <= 2 && !reduced) cam.rotateZ(c.bodyRollRad * 0.18);
    cam.fov =
      cut || reduced ? fov : mix(cam.fov, fov, 1 - Math.pow(0.64, dt * 60));
    cam.updateProjectionMatrix();
  }
}
