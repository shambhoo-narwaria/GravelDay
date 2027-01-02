import {
  fightingSkill,
  type FightingTier,
  type StrikeMove,
} from "./FightingSkill";

// Simulation seconds. Input is consumed at the contact point, once per swing.
export const fight = {
  buffer: 0.22,
  chain: 1.05,
  iframe: 0.3,
  perfect: 0.2,
  guard: 0.24,
  regenDelay: 7.5,
  heavyHold: 0.34,
  stanceHold: 4.5,
};

export class MeleeCombatSystem {
  hp = fightingSkill.tier.maxHp;
  quiet = 10;
  combo = 0;
  comboHits = 0;
  chain = 0;
  dodge = 0;
  counter = 0;
  guard = false;
  heavy = false;
  move: StrikeMove = "jab";
  queued = -1;
  freeze = 0;
  cooldown = 0;
  banner = "";
  bannerTimer = 0;

  get tier(): FightingTier {
    return fightingSkill.tier;
  }

  get maxHp(): number {
    return this.tier.maxHp;
  }

  get power(): number {
    const base =
      this.move === "counter"
        ? 2.6
        : this.move === "uppercut"
          ? 2.25
          : this.move === "kick"
            ? 2.0
            : this.move === "hook"
              ? 1.6
              : this.move === "cross"
                ? 1.2
                : 1.0;
    return base * this.tier.damageMul;
  }

  get duration(): number {
    const base =
      this.move === "counter"
        ? 0.56
        : this.move === "uppercut"
          ? 0.64
          : this.move === "kick"
            ? 0.62
            : this.move === "hook"
              ? 0.54
              : 0.44;
    return base / this.tier.speedMul;
  }

  get reach(): number {
    return this.tier.reach + (this.move === "kick" ? 0.22 : 0);
  }

  get active(): boolean {
    return this.quiet < 3.5;
  }

  get inStance(): boolean {
    return this.quiet < fight.stanceHold;
  }

  begin(heavy = false, partner = false) {
    const tier = this.tier;
    const isCounter = !partner && this.counter > 0;
    const wantHeavy = !partner && heavy;
    this.heavy = wantHeavy || isCounter;
    this.counter = 0;
    this.combo = this.chain > 0 ? (this.combo % 3) + 1 : 1;
    this.chain = fight.chain;
    this.quiet = 0;
    this.queued = -1;

    if (partner) {
      this.move = "jab";
    } else if (isCounter) {
      this.move = tier.unlockCounter ? "counter" : "uppercut";
    } else if (wantHeavy) {
      this.move = tier.unlockHeavy ? "uppercut" : "hook";
    } else if (this.combo === 1) {
      this.move = "jab";
    } else if (this.combo === 2) {
      this.move = "cross";
    } else {
      this.move = tier.unlockKick ? "kick" : "hook";
    }
  }

  evade() {
    if (this.cooldown > 0) return false;
    this.cooldown = 0.54;
    this.dodge = fight.iframe;
    this.quiet = 0;
    return true;
  }

  hit(amount: number) {
    this.quiet = 0;
    if (this.dodge > 0) {
      if (this.dodge >= fight.iframe - fight.perfect) {
        this.counter = 1.4;
        this.freeze = 0.11;
        this.showBanner("PERFECT DODGE!", 1.3);
      }
      return 0;
    }
    const damage = amount * (this.guard ? fight.guard : 1);
    this.hp = Math.max(0, this.hp - damage);
    if (!this.guard) this.comboHits = 0;
    return damage;
  }

  recordLanded(ko: boolean): { leveledUp: boolean; tier: FightingTier } {
    this.comboHits++;
    this.quiet = 0;
    const xpGain =
      (this.move === "counter"
        ? 35
        : this.move === "uppercut" || this.move === "kick"
          ? 24
          : this.move === "hook"
            ? 18
            : 12) + (ko ? 55 : 0);
    const result = fightingSkill.award({
      xp: xpGain,
      ko,
      comboHits: this.comboHits,
    });
    if (result.leveledUp) {
      this.hp = result.tier.maxHp;
      this.showBanner(
        `FIGHTING LV ${result.tier.level} · ${result.tier.title.toUpperCase()}!`,
        2.6,
      );
    } else if (ko) {
      this.showBanner("KNOCKOUT!", 1.6);
    } else if (this.move === "counter") {
      this.showBanner("COUNTER UPPERCUT!", 1.3);
    } else if (this.move === "kick") {
      this.showBanner(`${this.comboHits}x KICK FINISHER!`, 1.2);
    } else if (this.move === "uppercut") {
      this.showBanner("POWER UPPERCUT!", 1.2);
    } else if (this.comboHits >= 3) {
      this.showBanner(`${this.comboHits}x COMBO!`, 1.1);
    }
    return result;
  }

  showBanner(text: string, duration = 1.2) {
    this.banner = text;
    this.bannerTimer = duration;
  }

  tick(dt: number) {
    this.quiet += dt;
    this.dodge = Math.max(0, this.dodge - dt);
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.chain = Math.max(0, this.chain - dt);
    if (this.chain <= 0) this.comboHits = 0;
    this.counter = Math.max(0, this.counter - dt);
    this.freeze = Math.max(0, this.freeze - dt);
    if (this.bannerTimer > 0) {
      this.bannerTimer = Math.max(0, this.bannerTimer - dt);
      if (this.bannerTimer === 0) this.banner = "";
    }
    if (this.hp > 0 && this.quiet > fight.regenDelay) {
      this.hp = Math.min(this.maxHp, this.hp + dt * 7);
    }
  }

  reset() {
    this.hp = this.maxHp;
    this.quiet = 10;
    this.combo =
      this.comboHits =
      this.chain =
      this.dodge =
      this.counter =
      this.cooldown =
      this.freeze =
      this.bannerTimer =
        0;
    this.banner = "";
    this.move = "jab";
    this.heavy = this.guard = false;
    this.queued = -1;
  }
}
