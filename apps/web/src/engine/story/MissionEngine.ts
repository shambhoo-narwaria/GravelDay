import script from "./story_missions.json";
import { save } from "./SaveManager";
export const missions = script.missions;
export type Mission = (typeof missions)[number];
export type Line = { speaker: string; text: string };
export type Phase =
  | "IDLE"
  | "BRIEFING"
  | "COUNTDOWN"
  | "ACTIVE"
  | "PAUSED"
  | "OUTRO_WIN"
  | "OUTRO_FAIL"
  | "SUMMARY";
type Reason =
  | "timeout"
  | "damage"
  | "busted"
  | "lost_tail"
  | "lost_duel"
  | "objectives";
export function starsFor(
  id: number,
  remain: number,
  d: number,
  warnings: number,
  bumped: boolean,
  heavy: number,
  kills: number,
  lead: number,
  misses: number,
) {
  const criteria = [
    [remain >= 25, remain >= 45 && d < 15],
    [d < 10, d < 3 && remain >= 20],
    [d < 35, d < 15 && remain >= 30],
    [remain >= 18, remain >= 32 && d < 20],
    [warnings <= 1, !warnings && !bumped],
    [d < 20, !heavy && remain >= 25],
    [misses >= 14, misses >= 18 && d < 25],
    [kills >= 1, kills >= 2 && d < 40],
    [lead >= 3, lead >= 6 && d < 25],
    [remain >= 20, remain >= 40 && d < 25],
  ][id - 1];
  return criteria[1] ? 3 : criteria[0] ? 2 : 1;
}
export class MissionEngine {
  phase: Phase = "BRIEFING";
  elapsed = 0;
  countdown = 3;
  damage = 0;
  heavy = 0;
  misses = 0;
  gates = 0;
  nextGate = 0;
  sync = 0;
  warnings = 0;
  bumped = false;
  grace = 0;
  escape = 0;
  pinned = 0;
  kills = 0;
  distance = Infinity;
  lead = 0;
  stars = 0;
  cash = 0;
  basePay = 0;
  reason?: Reason;
  radio?: Line;
  private until = 0;
  private lastCall = -30;
  private lastDamage = -1;
  dispose() {
    this.phase = "IDLE";
    this.queue.length = 0;
    this.radio = undefined;
    this.fired.clear();
  }
  private queue: Line[] = [];
  private fired = new Map<string, number>();
  constructor(readonly m: Mission) {}
  get left() {
    return Math.max(0, this.m.timeLimitSec - this.elapsed);
  }
  get done() {
    return this.phase.startsWith("OUTRO") || this.phase === "SUMMARY";
  }
  get retry() {
    return this.reason === "objectives"
      ? this.m.objectiveSummary
      : script.banks[("retry_" + this.reason) as keyof typeof script.banks]?.[0]
          ?.text;
  }
  dynamic(key: "near_miss_streak" | "heavy_crash" | "slipstream_start") {
    if (this.elapsed - this.lastCall < 18 || this.radio || this.queue.length)
      return;
    const bank = script.banks[key];
    this.queue.push(bank[Math.floor(this.elapsed) % bank.length]);
    this.lastCall = this.elapsed;
  }
  hit(power: number) {
    if (
      this.phase !== "ACTIVE" ||
      power < 0.09 ||
      this.elapsed - this.lastDamage < 0.38
    )
      return;
    this.lastDamage = this.elapsed;
    this.damage = Math.min(100, this.damage + power * 24);
    if (power > 0.43) {
      this.heavy++;
      if (this.m.id === 6) this.sync = Math.max(0, this.sync - 15);
      this.dynamic("heavy_crash");
    }
  }
  finish(reason?: Reason) {
    if (this.done) return;
    this.reason = reason;
    this.phase = reason ? "OUTRO_FAIL" : "OUTRO_WIN";
    this.queue.length = 0;
    this.radio = undefined;
    if (!reason) {
      this.stars = starsFor(
        this.m.id,
        this.left,
        this.damage,
        this.warnings,
        this.bumped,
        this.heavy,
        this.kills,
        this.lead,
        this.misses,
      );
      this.basePay =
        this.m.rewards.baseCash *
        (save.data.story.missionStars[this.m.id] ? 0.4 : 1);
      this.cash = save.complete(
        this.m.id,
        this.stars,
        this.elapsed,
        this.m.rewards.baseCash,
      );
    }
  }
  tick(
    dt: number,
    progress: number,
    speed: number,
    finish: boolean,
    actorDone: boolean,
  ) {
    if (this.phase !== "ACTIVE") return; // Freeze the mission clock while paused.
    this.elapsed += dt;
    const id = this.m.id,
      c = this.m.objectiveConfig;
    if (this.left <= 0) return this.finish("timeout");
    if (this.damage >= (c.maxDamagePercent ?? 100))
      return this.finish("damage");
    if (id === 3) {
      this.pinned = this.distance < 8 && speed < 3 ? this.pinned + dt : 0;
      if (this.pinned >= 4) return this.finish("busted");
      this.escape =
        this.distance > c.escapeDistanceMeters! ? this.escape + dt : 0;
      if (this.escape >= c.escapeHoldSeconds!) return this.finish();
    }
    if (id === 5) {
      const outside =
        this.distance < c.minDistMeters! || this.distance > c.maxDistMeters!;
      if (outside && !this.grace) this.warnings++;
      this.grace = outside ? this.grace + dt : 0;
      if (this.grace >= c.grace!) return this.finish("lost_tail");
      if (actorDone && !outside) return this.finish();
    }
    if (id === 6 || id === 10) {
      const inside =
        id === 6
          ? speed >= c.minSpeedKmh!
          : this.distance <= c.proximityMeters!;
      if (this.sync < 100)
        this.sync = Math.max(
          0,
          this.sync +
            dt * (inside ? 100 / c.syncSeconds! : id === 10 ? -1.2 : 0),
        );
      if (this.sync >= 100) {
        this.sync = 100;
        if (id === 6 || finish) return this.finish();
      }
      if (id === 10 && this.sync < 100 && actorDone)
        return this.finish("timeout");
    }
    if (id === 9 && actorDone && !finish) return this.finish("lost_duel");
    if (id === 8 && this.kills === 2) return this.finish();
    if (finish && ![5, 6, 10].includes(id)) {
      if (
        this.misses < (c.targetNearMisses ?? 0) ||
        this.gates < (c.speedGates ?? 0)
      )
        return this.finish("objectives");
      return this.finish();
    }
    for (const t of this.m.midDriveTriggers) {
      if (this.fired.has(t.id)) continue;
      const v = Number(t.value);
      const fire =
        t.type === "after_trigger"
          ? this.elapsed - (this.fired.get(String(t.value)) ?? Infinity) >= 3.8
          : t.type === "progress"
            ? progress >= v
            : t.type === "checkpoint"
              ? this.gates >= v
              : t.type === "near_miss_count"
                ? this.misses >= v
                : t.type === "sync_percent"
                  ? this.sync >= v
                  : t.type === "first_impact"
                    ? this.damage > 0
                    : t.type === "proximity_enter"
                      ? this.distance <= 50
                      : this.left <= v;
      if (fire) {
        this.fired.set(t.id, this.elapsed);
        this.queue.push(t);
      }
    }
    if (this.elapsed >= this.until) {
      this.radio = this.queue.shift();
      if (this.radio) this.until = this.elapsed + 3.5;
    }
  }
}
