import type { XY } from "./mapData";

type Moving = XY & { vx: number; vz: number; yaw: number };
type Body = { length: number; radius: number };
// 0 clear, 1 watch, 2 evade, 3 contact. One shared sweep per frame, including
// the last travelled segment so fast rides can't skip a walker on slow devices.
export class StreetDanger {
  private lastX = Infinity;
  private lastZ = Infinity;
  private x = 0;
  private z = 0;
  private dx = 0;
  private dz = 0;
  private sin = 0;
  private cos = 1;
  private radius = 0;
  private half = 0;
  private speed = 0;
  private crashX = 0;
  private crashZ = 0;
  private until = 0;
  private range = 0;
  clear() {
    this.lastX = Infinity;
    this.speed = this.until = 0;
  }
  crash(p: XY, power: number, time: number) {
    if ((p.y ?? 0) > 1.5 || power < 0.09) return;
    this.crashX = p.x;
    this.crashZ = p.z;
    this.until = time + 0.42;
    this.range = 8 + Math.min(power, 1) * 16;
  }
  prepare(v?: Moving, body?: Body) {
    if (!v || (v.y ?? 0) > 1.5) {
      this.lastX = Infinity;
      this.speed = 0;
      return;
    }
    this.x = v.x;
    this.z = v.z;
    this.dx = this.x - this.lastX;
    this.dz = this.z - this.lastZ;
    this.lastX = v.x;
    this.lastZ = v.z;
    if (this.dx * this.dx + this.dz * this.dz > 144) this.dx = this.dz = 0;
    this.sin = Math.sin(v.yaw);
    this.cos = Math.cos(v.yaw);
    this.radius = (body?.radius ?? 0.92) + 0.28;
    this.half = (body?.length ?? 4.08) * 0.5 + 0.2;
    this.speed = Math.hypot(v.vx, v.vz);
    if (this.speed > 0.4) {
      this.ux = v.vx / this.speed;
      this.uz = v.vz / this.speed;
    }
  }
  private ux = 0;
  private uz = 0;
  source = { x: 0, z: 0 };
  check(p: XY, time: number) {
    const x = p.x - this.x,
      z = p.z - this.z;
    this.source.x = this.x;
    this.source.z = this.z;
    if (this.speed > 0.4 && x * x + z * z < 36 * 36) {
      const along = x * this.ux + z * this.uz;
      const across = Math.abs(x * this.uz - z * this.ux);
      const span = this.dx * this.dx + this.dz * this.dz;
      const t =
        span > 0
          ? Math.min(1, Math.max(0, -(x * this.dx + z * this.dz) / span))
          : 0;
      const a = x + t * this.dx,
        b = z + t * this.dz;
      if (
        Math.abs(a * this.sin - b * this.cos) < this.half &&
        Math.abs(a * this.cos + b * this.sin) < this.radius
      )
        return 3;
      if (
        along >= -this.half &&
        along < this.half + Math.min(25, this.speed * 0.85) &&
        across < this.radius + Math.min(1.45, this.speed * 0.09)
      )
        return 2;
      if (
        this.speed > 6 &&
        along > 0 &&
        along < 14 &&
        across < this.radius + 3.4
      )
        return 1;
    }
    if (time < this.until) {
      const d = (p.x - this.crashX) ** 2 + (p.z - this.crashZ) ** 2;
      this.source.x = this.crashX;
      this.source.z = this.crashZ;
      if (d < this.range * this.range)
        return d < this.range * this.range * 0.3 ? 2 : 1;
    }
    return 0;
  }
}
