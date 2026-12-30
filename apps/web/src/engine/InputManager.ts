import { clamp, type Input } from "@gravelday/shared";
export const defaults = {
  graphics: "High" as import("./Renderer").Graphics,
  fps: 60,
  camera: 0,
  tilt: false,
  strength: 5,
  smooth: true,
  guidance: true,
  reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
  size: 100,
  master: 0.6,
  sfx: 0.65,
  music: 0.28,
  song: 0,
  muted: false,
  language: navigator.language.split("-")[0],
};
export type Settings = typeof defaults;
export class InputManager {
  keys = new Set<string>();
  steer = 0;
  tilt = 0;
  last = [false, false];
  mobile =
    matchMedia("(pointer:coarse)").matches ||
    /Android|iPhone|iPad/.test(navigator.userAgent);
  constructor(public action: (key: string) => void) {
    addEventListener("keydown", this.down);
    addEventListener("keyup", this.up);
    addEventListener("blur", this.clear);
    addEventListener("deviceorientation", this.orient);
  }
  orient = (e: DeviceOrientationEvent) => {
    this.tilt = (e.gamma ?? 0) / 125;
  };
  down = (e: KeyboardEvent) => {
    if (
      e.code !== "Escape" &&
      ((e.target instanceof HTMLInputElement &&
        (e.target.type !== "range" || e.code.startsWith("Arrow"))) ||
        e.target instanceof HTMLSelectElement)
    )
      return;
    if (
      ["Space", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(
        e.code,
      )
    )
      e.preventDefault();
    if (!e.repeat) this.action(e.code);
    this.keys.add(e.code);
  };
  up = (e: KeyboardEvent) => this.keys.delete(e.code);
  clear = () => this.keys.clear();
  read(o: Settings): Input {
    const p = navigator.getGamepads?.()[0],
      b = (i: number) => p?.buttons[i]?.value ?? 0,
      k = (...keys: string[]) => (keys.some((a) => this.keys.has(a)) ? 1 : 0);
    const axis = p?.axes[0] ?? 0;
    [12, 3].forEach((n, i) => {
      if (b(n) && !this.last[i]) this.action(["KeyR", "KeyC"][i]);
      this.last[i] = !!b(n);
    });
    const desired = clamp(
      (o.tilt ? this.tilt * o.strength : 0) +
        (Math.abs(axis) > 0.1 ? axis : 0) +
        k("KeyD", "ArrowRight") -
        k("KeyA", "ArrowLeft"),
      -1,
      1,
    );
    this.steer += (desired - this.steer) * (o.smooth ? 0.26 : 1);
    const throttle = Math.max(k("KeyW", "ArrowUp"), b(7)),
      brake = Math.max(k("KeyS", "ArrowDown"), b(6));
    return {
      steer: this.steer,
      throttle,
      brake,
      handbrake: k("Space") || b(2) || (throttle && brake) ? 1 : 0,
    };
  }
  dispose() {
    removeEventListener("keydown", this.down);
    removeEventListener("keyup", this.up);
    removeEventListener("blur", this.clear);
    removeEventListener("deviceorientation", this.orient);
  }
}
