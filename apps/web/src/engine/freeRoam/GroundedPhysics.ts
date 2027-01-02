export function impulse(speed: number, kind: string) {
  return Math.min(
    12,
    Math.abs(speed) *
      (kind === "bus"
        ? 1.38
        : kind === "auto"
          ? 0.8
          : kind === "bike" || kind === "scooter"
            ? 0.56
            : 1),
  );
}
export class Recovery {
  x = 0;
  z = 0;
  remaining = 0;
  duration = 0;
  impact(dx: number, dz: number, strength: number) {
    const scale = Math.min(6, strength) / Math.max(Math.hypot(dx, dz), 0.01);
    this.x = dx * scale;
    this.z = dz * scale;
    this.remaining = this.duration = strength >= 5 ? 1.85 : 0.52;
  }
  get tilt() {
    const t = this.duration - this.remaining;
    return this.duration > 1
      ? 1.36 * Math.max(0, Math.min(1, t * 3.8, this.remaining * 2.4))
      : 0.27 * Math.sin((Math.PI * this.remaining) / 0.52);
  }
  tick(dt: number) {
    this.remaining = Math.max(0, this.remaining - dt);
    const drag = Math.exp(-5.8 * dt);
    this.x *= drag;
    this.z *= drag;
  }
  reset() {
    this.remaining = this.duration = this.x = this.z = 0;
  }
}
// Analytic critically damped visual spring, independent of the vehicle integrator.
export class Suspension {
  y = 0;
  v = 0;
  step(dt: number) {
    const a = this.v + 14 * this.y,
      k = Math.exp(-14 * dt);
    this.y = (this.y + a * dt) * k;
    this.v = (this.v - 14 * a * dt) * k;
    return this.y;
  }
}
