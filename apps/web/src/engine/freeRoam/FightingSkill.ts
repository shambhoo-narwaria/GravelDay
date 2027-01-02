export type StrikeMove =
  | "jab"
  | "cross"
  | "hook"
  | "uppercut"
  | "kick"
  | "counter";

export type FightingTier = {
  level: number;
  title: string;
  minXp: number;
  maxHp: number;
  reach: number;
  damageMul: number;
  speedMul: number;
  staminaCost: number;
  unlockHeavy: boolean;
  unlockKick: boolean;
  unlockCounter: boolean;
  unlockNote: string;
};

export const FIGHTING_TIERS: readonly FightingTier[] = [
  {
    level: 1,
    title: "Street Rookie",
    minXp: 0,
    maxHp: 100,
    reach: 1.58,
    damageMul: 1.0,
    speedMul: 1.0,
    staminaCost: 0.07,
    unlockHeavy: false,
    unlockKick: false,
    unlockCounter: false,
    unlockNote: "3-Hit Jab · Cross · Hook + Guard & Dodge",
  },
  {
    level: 2,
    title: "Street Brawler",
    minXp: 100,
    maxHp: 112,
    reach: 1.66,
    damageMul: 1.18,
    speedMul: 1.08,
    staminaCost: 0.062,
    unlockHeavy: true,
    unlockKick: false,
    unlockCounter: false,
    unlockNote: "Unlocked Heavy Uppercut (L / Shift+J / Hold Punch)",
  },
  {
    level: 3,
    title: "Kickboxer",
    minXp: 260,
    maxHp: 124,
    reach: 1.74,
    damageMul: 1.32,
    speedMul: 1.15,
    staminaCost: 0.055,
    unlockHeavy: true,
    unlockKick: true,
    unlockCounter: false,
    unlockNote: "Unlocked High Kick Finisher on Combo Hit 3",
  },
  {
    level: 4,
    title: "Counter Master",
    minXp: 480,
    maxHp: 132,
    reach: 1.8,
    damageMul: 1.48,
    speedMul: 1.21,
    staminaCost: 0.048,
    unlockHeavy: true,
    unlockKick: true,
    unlockCounter: true,
    unlockNote: "Unlocked Perfect-Dodge Counter Uppercut",
  },
  {
    level: 5,
    title: "Bengaluru Legend",
    minXp: 780,
    maxHp: 145,
    reach: 1.88,
    damageMul: 1.68,
    speedMul: 1.28,
    staminaCost: 0.04,
    unlockHeavy: true,
    unlockKick: true,
    unlockCounter: true,
    unlockNote: "Max Power · 145 HP · Legend Knockouts",
  },
] as const;

const STORAGE_KEY = "gravelday_fighting_skill_v1";

type PersistedSkill = {
  xp: number;
  knockouts: number;
  bestCombo: number;
};

export function tierForXp(xp: number): FightingTier {
  const safeXp = Math.max(0, Math.floor(xp));
  let tier = FIGHTING_TIERS[0];
  for (const t of FIGHTING_TIERS) {
    if (safeXp >= t.minXp) tier = t;
  }
  return tier;
}

export class FightingSkillStore {
  xp = 0;
  knockouts = 0;
  bestCombo = 0;

  constructor() {
    this.load();
  }

  get tier(): FightingTier {
    return tierForXp(this.xp);
  }

  get level(): number {
    return this.tier.level;
  }

  get nextTier(): FightingTier | undefined {
    return FIGHTING_TIERS[this.level];
  }

  // Normalized 0..1 progress toward next level (1 at max level)
  get progress(): number {
    const cur = this.tier;
    const next = this.nextTier;
    if (!next) return 1;
    return Math.min(
      1,
      Math.max(0, (this.xp - cur.minXp) / Math.max(1, next.minXp - cur.minXp)),
    );
  }

  award(opts: {
    xp: number;
    ko?: boolean;
    comboHits?: number;
  }): { leveledUp: boolean; tier: FightingTier } {
    const prevLevel = this.level;
    this.xp = Math.max(0, Math.floor(this.xp + opts.xp));
    if (opts.ko) this.knockouts++;
    if (opts.comboHits && opts.comboHits > this.bestCombo) {
      this.bestCombo = opts.comboHits;
    }
    this.save();
    const tier = this.tier;
    return { leveledUp: tier.level > prevLevel, tier };
  }

  reset() {
    this.xp = 0;
    this.knockouts = 0;
    this.bestCombo = 0;
    this.save();
  }

  private load() {
    if (typeof localStorage === "undefined") return;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<PersistedSkill>;
      if (typeof parsed.xp === "number" && Number.isFinite(parsed.xp)) {
        this.xp = Math.max(0, Math.floor(parsed.xp));
      }
      if (
        typeof parsed.knockouts === "number" &&
        Number.isFinite(parsed.knockouts)
      ) {
        this.knockouts = Math.max(0, Math.floor(parsed.knockouts));
      }
      if (
        typeof parsed.bestCombo === "number" &&
        Number.isFinite(parsed.bestCombo)
      ) {
        this.bestCombo = Math.max(0, Math.floor(parsed.bestCombo));
      }
    } catch {
      // Ignore storage errors in restricted environments
    }
  }

  private save() {
    if (typeof localStorage === "undefined") return;
    try {
      const payload: PersistedSkill = {
        xp: this.xp,
        knockouts: this.knockouts,
        bestCombo: this.bestCombo,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage errors
    }
  }
}

export const fightingSkill = new FightingSkillStore();
