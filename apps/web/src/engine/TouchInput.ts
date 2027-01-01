import { clamp } from "@gravelday/shared";

export type Steering = "split" | "drag" | "tilt";
export type Control = "left" | "right" | "drag" | "gas" | "brake" | "hb";
// Normalized half-width of each pad. Keep a small buffer between arrows
// so a thumb can straddle the seam without alternating the steering sign.
const pad = { dragDeadZone: 0.04, switchMargin: 0.07, tiltDeadZoneDeg: 2 };
export function centeredAxis(value: number, deadZone: number) {
  return (
    Math.sign(value) *
    clamp((Math.abs(value) - deadZone) / (1 - deadZone), 0, 1)
  );
}
type Contact = { control: Control; value: number };

export class TouchInput {
  private contacts = new Map<number, Contact>();
  down(id: number, control: Control) {
    this.contacts.set(id, {
      control,
      value: control === "left" ? -1 : control === "right" ? 1 : 0,
    });
  }
  // Position is in pad coordinates, from -1 on the left to +1 on the right.
  move(id: number, position: number) {
    const contact = this.contacts.get(id);
    if (!contact) return;
    if (contact.control === "drag")
      contact.value = centeredAxis(position, pad.dragDeadZone);
    else if (contact.control === "left" || contact.control === "right") {
      if (Math.abs(position) < pad.switchMargin) return;
      contact.control = position < 0 ? "left" : "right";
      contact.value = position < 0 ? -1 : 1;
    }
  }
  release(id: number) {
    this.contacts.delete(id);
  }
  clear() {
    this.contacts.clear();
  }
  held(control: Control) {
    for (const c of this.contacts.values())
      if (c.control === control) return true;
    return false;
  }
  get steer() {
    let value = 0;
    for (const c of this.contacts.values()) value += c.value;
    return clamp(value, -1, 1);
  }
}

export class TiltInput {
  private zero = new Map<number, number>();
  private angle = 0;
  private raw?: number;
  get ready() {
    return this.raw !== undefined;
  }
  update(gamma: number, beta: number, angle: number) {
    this.angle = (angle + 360) % 360;
    // beta can continue past 90 degrees when a phone is held upright.
    const pitch =
      Math.sign(beta) * Math.min(Math.abs(beta), 180 - Math.abs(beta));
    this.raw =
      this.angle === 90
        ? pitch
        : this.angle === 270
          ? -pitch
          : this.angle === 180
            ? -gamma
            : gamma;
  }
  calibrate() {
    if (this.raw === undefined) return false;
    this.zero.set(this.angle, this.raw);
    return true;
  }
  read(strength: number) {
    if (this.raw === undefined) return 0;
    const diff = this.raw - (this.zero.get(this.angle) ?? 0);
    return (
      Math.sign(diff) *
      clamp(((Math.abs(diff) - pad.tiltDeadZoneDeg) * strength) / 125, 0, 1)
    );
  }
}
