import {sounds,type VoiceId} from "./audio/EngineVoices";
import type { CarTelemetry } from "@gravelday/shared";

// Return a single pulse per event. Use simulation time for transitions,
// so a low frame rate doesn't suppress events between rendered frames.
export class DrivePulses {
  private next = 0;
  private hit = 0;
  private last = -1;
  private pulling = false;
  private braking=false;
  private sliding = false;
  private abs = false;
  private road = false;
  reset() {
    this.last = -1;
    this.next = this.hit = 0;
    this.braking=this.pulling = this.sliding = this.abs = this.road = false;
  }
  sample(v: CarTelemetry, time: number, stone: boolean,id:VoiceId="hero") {
    if (time < this.last) this.reset();
    this.last = time;
    const strength=sounds[id].pulse;
    const speed = Math.abs(v.speedMs);
    const pulling = v.gas > 0.62 && !v.isBraking;
    const sliding =
      speed > 6 &&
      Math.max(v.tireSlip, v.driftIntensity) > (this.sliding ? 0.19 : 0.44);
    const abs = v.absActive && speed > 3;
    const road =
      speed > 3 &&
      (stone ||
        v.surface === "curb" ||
        v.surface === "gravel" ||
        v.surface === "grass");
    let ms = 0;
    if (v.impactIntensity > 0.07 && time >= this.hit) {
      ms = Math.round(18 + 39 * Math.min(1, v.impactIntensity));
      this.hit = time + 0.22;
    } else if (v.justShifted && speed > 2 && time >= this.hit) {
      ms = v.justShifted === "up" ? Math.round(10 + 11 * v.gas) : 12;
    } else if (time >= this.next) {
      if (pulling && !this.pulling && speed < 4) ms = strength;
      else if(v.isBraking&&!this.braking&&speed>6)ms=Math.round(strength*.72);
      else if (abs && !this.abs) ms = 17;
      else if (sliding && !this.sliding) ms = 15;
      else if (road && !this.road) ms = 12;
      else if (v.surface === "curb" && speed > 3) ms = 8;
      else if (road && speed > 6) ms = 6;
    }
    this.braking=v.isBraking;
    this.pulling = pulling;
    this.sliding = sliding;
    this.abs = abs;
    this.road = road;
    if (ms)
      this.next =
        time +
        (ms === 6
          ? Math.max(0.36, 0.75 - speed * 0.012)
          : ms === 8
            ? 0.2
            : 0.16);
    // Preserve crash priority, scale the shifter and surface sensation only.
    return ms&&v.impactIntensity<=.07&&ms!==strength?Math.max(4,Math.round(ms*(.55+.45*strength/19))):ms;
  }
}

export function pulse(ms: number, strength: number, mobile: boolean) {
  if (!ms || !(strength > 0) || document.hidden) return;
  const length = Math.round(ms * (0.42 + 0.88 * strength));
  try {
    const pad = navigator.getGamepads?.()[0]?.vibrationActuator;
    if (pad?.playEffect) {
      void pad
        .playEffect("dual-rumble", {
          duration: length + 14,
          startDelay: 0,
          weakMagnitude: strength * 0.6,
          strongMagnitude: strength * Math.min(1, ms / 35),
        })
        .catch(() => {});
      return;
    }
  } catch {}
  if (mobile)
    try {
      navigator.vibrate?.(length);
    } catch {}
}
