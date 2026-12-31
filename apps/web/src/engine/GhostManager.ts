import {
  race,
  PHYSICS_VERSION,
  decode,
  type Race,
  type Replay,
  type Input,
} from "@gravelday/shared";
import { buildCar } from "./CarBuilder";
import { dispose } from "./Renderer";
import type { GameEngine } from "./GameEngine";
export const pbKey = (date: string) => "gd.pb." + date;
export function best(date: string): Replay | undefined {
  try {
    const r = JSON.parse(localStorage.getItem(pbKey(date)) || "null");
    return r?.physicsVersion === PHYSICS_VERSION ? r : undefined;
  } catch {
    return;
  }
}
export class GhostManager {
  model?: ReturnType<typeof buildCar>;
  ghost?: Race;
  inputs: Input[] = [];
  splits: number[] = [];
  gates: number[] = [];
  reference?: Replay;
  private cached?: Replay;
  delta?: number;
  selected?: Replay;
  enabled = false;
  constructor(public game: GameEngine) {}
  reset() {
    const g = this.game;
    if (this.model?.root.parent) dispose(this.model.root);
    this.model = undefined;
    this.ghost = undefined;
    this.delta = undefined;
    const r = this.selected ?? best(g.track.date);
    this.reference = undefined;
    if (
      g.custom ||
      !r ||
      r.physicsVersion !== PHYSICS_VERSION ||
      (g.replay && !this.enabled) ||
      r.stageDate !== g.track.date
    )
      return;
    const cached =
      this.cached?.finalHash === r.finalHash &&
      this.cached.stageDate === r.stageDate &&
      this.cached.inputs === r.inputs;
    if (!cached) {
      try {
        this.inputs = decode(r.inputs);
      } catch {
        return;
      }
      const run = race(g.track);
      this.splits = [];
      this.gates = [];
      for (const i of this.inputs) {
        run.step(i);
        if (run.checkpoint > this.gates.length) this.gates.push(run.lapTimeMs);
        this.splits[Math.floor(run.progress * 1000)] ??= run.tick;
      }
      if (!run.finished || run.stateHash !== r.finalHash) {
        this.cached = undefined;
        return;
      }
      this.cached = r;
    }
    this.reference = r;
    this.ghost = race(g.track);
    this.model = buildCar(r.carId, r.paintId, true);
    g.renderer.world.add(this.model.root);

    this.model.sync(this.ghost.car);
    this.model.root.visible = false;
  }
  step() {
    const s = this.ghost,
      g = this.game;
    if (!s || !this.model) return;
    const frame = this.inputs[s.tick];
    if (frame) s.step(frame);
    this.model.sync(s.car);
    const t = this.splits[Math.floor(g.sim.progress * 1000)];
    this.delta =
      t === undefined || g.sim.progress < 0.002
        ? undefined
        : (g.sim.tick - t) / 60;
    this.model.root.visible =
      !s.finished &&
      Math.hypot(g.sim.car.x - s.car.x, g.sim.car.z - s.car.z) > 0.65;
  }
  seek() {
    if (!this.ghost || !this.model) return;
    const sim = (this.ghost = race(this.game.track));
    const until = Math.min(this.game.sim.tick, this.inputs.length);
    for (let i = 0; i < until; i++) sim.step(this.inputs[i]);
    this.model.sync(sim.car);
    this.model.root.visible =
      until > 0 &&
      !sim.finished &&
      Math.hypot(
        this.game.sim.car.x - sim.car.x,
        this.game.sim.car.z - sim.car.z,
      ) > 0.65;
  }
  save(r: Replay) {
    const pb = best(r.stageDate);
    if (pb && pb.claimedTimeMs <= r.claimedTimeMs) return false;
    localStorage.setItem(pbKey(r.stageDate), JSON.stringify(r));
    return true;
  }
}
