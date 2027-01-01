import { moods, type Headlights } from "./moodPresets";
import { clamp, type Input } from "@gravelday/shared";
import {
  centeredAxis,
  TiltInput,
  TouchInput,
  type Steering,
} from "./TouchInput";

const mobile =
  navigator.maxTouchPoints > 0 ||
  matchMedia("(any-pointer: coarse)").matches ||
  /Android|iPhone|iPad/.test(navigator.userAgent);
const lowEnd =
  mobile &&
  ((navigator.hardwareConcurrency || 8) <= 4 ||
    ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <=
      4);

export const defaults = {
  mood: moods[0] as (typeof moods)[number],
  headlights: "Auto" as Headlights,
  graphics: (mobile ? "Low" : "High") as import("./Renderer").Graphics,
  fps: mobile ? 30 : 60,
  camera: 0,
  steering: "split" as Steering,
  showTouch: mobile,
  autoGas: false,
  leftHanded: false,
  dedicatedHB: true,
  haptics: false,
  pulseStrength: 0.7,
  carVolume: 0.9,
  opacity: 90,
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
  voiceRadio: true,
  showFps: false,
  language: navigator.language.split("-")[0],
};
export type Settings = typeof defaults;
export function loadSettings(): Settings {
  const saved = JSON.parse(localStorage.getItem("gd.settings") || "{}");
  const { tilt, ...values } = saved;
  if (!moods.includes(values.mood)) delete values.mood;
  if (!["Auto", "On", "Off"].includes(values.headlights))
    delete values.headlights;
  if (!["Potato", "Low", "Medium", "High", "Ultra"].includes(values.graphics))
    delete values.graphics;
  return { ...defaults, steering: tilt ? "tilt" : "split", ...values };
}

export class InputManager {
  shift?: -1 | 1;
  keys = new Set<string>();
  steer = 0;
  tilt = new TiltInput();
  touch = new TouchInput();
  mobile = mobile;
  last = [false, false];
  suspended = false;
  constructor(public action: (key: string) => void) {
    addEventListener("keydown", this.down);
    addEventListener("keyup", this.up);
    addEventListener("focus", this.resume);
  }
  listenForTilt(active: boolean) {
    removeEventListener("deviceorientation", this.orient);
    if (active && window.isSecureContext)
      addEventListener("deviceorientation", this.orient);
  }
  orient = (e: DeviceOrientationEvent) => {
    if (e.gamma != null && e.beta != null)
      this.tilt.update(
        e.gamma,
        e.beta,
        screen.orientation?.angle ?? window.orientation ?? 0,
      );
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
  clear = () => {
    this.shift = undefined;
    this.keys.clear();
    this.touch.clear();
    this.steer = 0;
  };
  suspend = () => {
    this.suspended = true;
    this.clear();
  };
  resume = () => {
    this.suspended = false;
  };
  read(o: Settings): Input {
    if (this.suspended || document.hidden)
      return { steer: 0, throttle: 0, brake: 0, handbrake: 0 };
    const p = navigator.getGamepads?.()[0],
      b = (i: number) => p?.buttons[i]?.value ?? 0,
      k = (...keys: string[]) => (keys.some((a) => this.keys.has(a)) ? 1 : 0);
    const axis = p?.axes[0] ?? 0;
    [12, 3].forEach((n, i) => {
      if (b(n) && !this.last[i]) this.action(["KeyR", "KeyC"][i]);
      this.last[i] = !!b(n);
    });
    const buttons = k("KeyD", "ArrowRight") - k("KeyA", "ArrowLeft");
    const tilt = o.steering === "tilt" && this.tilt.ready;
    const analog =
      !buttons &&
      !this.touch.held("left") &&
      !this.touch.held("right") &&
      (o.steering === "drag" || tilt || !!p);
    const desired = clamp(
      (tilt ? this.tilt.read(o.strength) : 0) +
        this.touch.steer +
        centeredAxis(axis, 0.1) +
        buttons,
      -1,
      1,
    );
    const recenter =
      o.steering === "drag" && !this.touch.held("drag") && !desired;
    this.steer += (desired - this.steer) * (recenter ? 0.26 : 1);
    const brake = Math.max(
      k("KeyS", "ArrowDown"),
      b(6),
      Number(this.touch.held("brake")),
    );
    const throttle = Math.max(
      k("KeyW", "ArrowUp"),
      b(7),
      Number(this.touch.held("gas") || (o.autoGas && !brake)),
    );
    const shift = this.shift;
    this.shift = undefined;
    return {
      ...(shift ? { shift } : {}),
      ...(analog ? { analog: true } : {}),
      steer: this.steer,
      throttle,
      brake,
      handbrake:
        this.touch.held("hb") || k("Space") || b(2) || (throttle && brake)
          ? 1
          : 0,
    };
  }
  dispose() {
    removeEventListener("keydown", this.down);
    removeEventListener("keyup", this.up);
    removeEventListener("focus", this.resume);
    removeEventListener("deviceorientation", this.orient);
  }
}
