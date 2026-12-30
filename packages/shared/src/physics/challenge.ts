import { GATES } from "../constants";
import { capture } from "../replay/verifier";
import type { Input } from "../types";
import type { TrackData } from "../track/schema";
import { bot } from "./bot";
import { race, type Race } from "./simulation";

// Every target is the finish time of an actual drive, including the launch and bends.
export const medals = ["Bronze", "Silver", "Gold"] as const;
export function makeTargets(track: TrackData) {
  return [-0.5, 0, 0.62].map((skill, level) => {
    const sim = race(track),
      inputs: Input[] = [];
    while (!sim.finished && sim.tick < 60 * 180) {
      const frame = bot(sim, skill);
      inputs.push(frame);
      sim.step(frame);
    }
    if (!sim.finished) throw Error("Pace car could not complete the stage");
    return {
      name: medals[level],
      ms: sim.lapTimeMs,
      replay: capture(sim, inputs, [4, 3, 5][level], [9, 8, 5][level]),
    };
  });
}
export type Target = ReturnType<typeof makeTargets>[number];
export const earned = (targets: Target[], ms: number) =>
  targets.filter((t) => ms <= t.ms).length;

export type Sector = { tick: number; clean: boolean; ms: number };
export type Feedback = {
  type: "drift" | "clean" | "gate";
  tick: number;
  value: number;
  gate: number;
};
export class LapStats {
  sectors: Sector[] = [];
  topSpeed = 0;
  bestDrift = 0;
  streak = 0;
  clean = true;
  event?: Feedback;
  private drift = 0;
  private recovery = 0;
  private furthest = 0;
  private previous = 0;
  private bank(s: Race) {
    if (this.drift >= 5) {
      const value = Math.floor(this.drift);
      this.bestDrift = Math.max(this.bestDrift, value);
      this.event = { type: "drift", tick: s.tick, value, gate: s.checkpoint };
    }
    this.drift = this.recovery = 0;
  }
  step(s: Race) {
    const c = s.car,
      speed = c.forwardSpeedKmh;
    const advance = Math.max(0, s.progress - this.furthest) * s.track.length;
    this.topSpeed = Math.max(this.topSpeed, speed);
    this.furthest = Math.max(this.furthest, s.progress);
    if (
      c.hit ||
      s.surface === "offtrack" ||
      (this.furthest - s.progress) * s.track.length > 4
    ) {
      this.clean = false;
      this.drift = this.recovery = 0;
    } else if (
      speed >= 38 &&
      Math.abs(c.slipAngleDeg) >= 6 &&
      Math.abs(c.slipAngleDeg) < 55
    ) {
      this.drift += advance;
      this.recovery = 0;
    } else if (this.drift > 0 && ++this.recovery >= 12) this.bank(s);
    if (s.finished) this.bank(s);
    if (s.checkpoint > this.sectors.length) {
      const ms = s.lapTimeMs - this.previous;
      this.sectors.push({ tick: s.tick, ms, clean: this.clean });
      this.previous = s.lapTimeMs;
      this.streak = this.clean ? this.streak + 1 : 0;
      this.event = {
        type: this.clean ? "clean" : "gate",
        tick: s.tick,
        value: this.streak,
        gate: s.checkpoint,
      };
      this.clean = true;
    }
  }
  get cleanCount() {
    return this.sectors.filter((s) => s.clean).length;
  }
  get perfect() {
    return this.cleanCount === GATES;
  }
}
