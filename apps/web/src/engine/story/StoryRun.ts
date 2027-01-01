import * as T from "three";
import { MoodTransition } from "../moodPresets";
import { MissionEngine, type Mission } from "./MissionEngine";
import { pointAt, weather } from "./StoryRoute";
import { SpecialVehicleAI } from "./SpecialVehicleAI";
import type { FreeRoam } from "../freeRoam/FreeRoam";
import { track } from "../freeRoam/Navigation";

export function atmosphere(id: number) {
  const [wet, , horizon, zenith] = weather[id - 1];
  const s = new MoodTransition(
    id === 1 || id >= 9
      ? "Morning Mist"
      : wet
        ? "Monsoon Dusk"
        : "Friday Night",
  ).state;
  s.horizon.setHex(horizon);
  s.zenith.setHex(zenith);
  s.haze.lerp(s.horizon, 0.48);
  s.wet = wet;
  s.density = 0.0028 + 0.002 * wet + (id === 10 ? 0.001 : 0);
  s.beams = id === 1 ? 0 : id === 10 ? 0.32 : 1;
  s.lamps = s.beams;
  if (id === 1 || id === 10) s.sun.copy(s.horizon);
  return s;
}
export class StoryRun extends MissionEngine {
  readonly ai: SpecialVehicleAI;
  readonly sky;
  private markers: T.Group[] = [];
  private target = new T.Mesh(
    new T.OctahedronGeometry(0.65),
    new T.MeshBasicMaterial({ color: 0xffaa36, fog: false }),
  );
  private drafting = false;
  constructor(
    m: Mission,
    readonly city: FreeRoam,
    readonly retryDrive: () => void,
  ) {
    super(m);
    const r = city.route!;
    this.sky = atmosphere(m.id);
    this.ai = new SpecialVehicleAI(this, r, city.traffic!.flow);
    this.phase = "COUNTDOWN";
    const bar = new T.BoxGeometry();
    const total = m.id === 1 ? 7 : 4;
    for (let i = 1; i <= total; i++) {
      const p = pointAt(r, (r.length * i) / total),
        gate = new T.Group();
      const mat = new T.MeshBasicMaterial({
        color: i === total ? 0xff387a : m.id === 1 ? 0xffbb38 : 0x38ffe2,
        transparent: true,
        opacity: 0.72,
        blending: T.AdditiveBlending,
        depthWrite: false,
      });
      for (const side of [-1, 0, 1]) {
        const beam = new T.Mesh(bar, mat);
        beam.scale.set(side ? 0.19 : 10, side ? 4.6 : 0.15, 0.19);
        beam.position.set(side * 5, side ? 2.3 : 4.6, 0);
        gate.add(beam);
      }
      gate.position.set(p.x, p.y, p.z);
      gate.rotation.y = -p.yaw;
      this.markers.push(gate);
      city.root.add(gate);
    }
    this.target.visible = false;
    city.root.add(this.target);
  }
  step(dt: number) {
    const city = this.city,
      g = city.game,
      r = city.route!,
      c = city.car;
    if (this.phase === "COUNTDOWN") {
      const prev = this.countdown;
      this.countdown -= dt;
      if (prev === 3 || Math.ceil(prev) !== Math.ceil(this.countdown))
        g.audio.beep(this.countdown > 0 ? 690 : 1320, 0.11);
      if (this.countdown <= 0) this.phase = "ACTIVE";
      return;
    }
    if (this.phase !== "ACTIVE") return;
    // Evaluate contact and progress on the same physics tick.
    const pos = track(r, c, city.progress);
    if (pos.distance < 20) city.progress = pos.meters;
    const meters = city.progress,
      ratio = meters / r.length;
    const finished = this.ai.step(c, meters, dt);
    const a = this.ai.actors[0];
    this.target.visible = !!a && a.role !== "pace" && this.sync < 100;
    if (this.target.visible)
      this.target.position.set(a.x, (a.y ?? 0) + 3.4, a.z);
    const speed = c.forwardSpeedKmh;
    const gate = this.markers[this.nextGate];
    if (
      gate &&
      ratio * this.markers.length >= this.nextGate + 1 - 0.004 &&
      pos.distance < 10
    ) {
      gate.visible = false;
      this.nextGate++;
      if (speed >= (this.m.objectiveConfig.minGateSpeedKmh ?? 0)) {
        this.gates++;
        g.audio.reward("gate");
      } else g.audio.beep(165, 0.17);
    }
    const draft = this.ai.flow.draft > 0.28;
    if (draft && !this.drafting) this.dynamic("slipstream_start");
    this.drafting = draft;
    this.hit(c.impactIntensity);
    const old = this.radio;
    this.tick(
      dt,
      ratio,
      speed,
      r.length - meters < 1.5 && pos.distance < 9,
      finished,
    );
    if (this.radio && old !== this.radio) g.audio.radio?.(this.radio);
    else if (old && !this.radio && !this.done) g.audio.endRadio?.(old.speaker);
    if (this.done) {
      g.paused = true;
      g.acc = 0;
      g.input.clear();
      g.audio.stopRadio?.();
      g.audio.update(undefined);
      if (this.reason) g.audio.beep(119, 0.4);
      else {
        g.audio.reward("finish");
        if (g.audio.ctx)
          for (let i = 0; i < this.stars; i++)
            g.audio.beep(
              880 + i * 220,
              0.12,
              0.1,
              false,
              g.audio.ctx.currentTime + 0.24 + i * 0.13,
            );
      }
      g.update();
    }
  }
  dispose() {
    this.city.game.audio.stopRadio?.();
    super.dispose();
  }
  get objective() {
    const d = Math.round(this.distance),
      damage = Math.floor(this.damage) + "%",
      remaining = Math.ceil(this.ai.route.length - this.city.progress) + " m";
    if ((this.city.wrongWay || this.city.offRoute) && this.m.id !== 6)
      return "Return to route";
    switch (this.m.id) {
      case 1:
        return this.gates >= 3 && this.misses >= 3
          ? remaining
          : "100+ · " + this.gates + "/3 gates · " + this.misses + "/3 passes";
      case 2:
        return damage + " / 20% · " + remaining;
      case 3:
        return this.pinned
          ? "Move! " + Math.ceil(4 - this.pinned) + "s"
          : d + " m · " + Math.floor(this.escape) + "/5s";
      case 5:
        return (
          d +
          " m · " +
          (this.grace
            ? (d < 30 ? "Back off " : "Close in ") +
              Math.ceil(6 - this.grace) +
              "s"
            : "Shadow")
        );
      case 6:
        return "80+ · " + Math.floor(this.sync) + "% sync · " + damage;
      case 7:
        return this.misses + "/10 passes · " + remaining;
      case 8:
        return this.kills + "/2 out · " + remaining;
      case 9:
        return (
          Math.round(this.city.progress - this.ai.actors[0].at) + " m vs Kiran"
        );
      case 10:
        if (this.sync >= 100) return "Cargo Road · " + remaining;
        return d + " m · " + Math.floor(this.sync) + "% upload";
      default:
        return remaining + " · " + damage;
    }
  }
}
