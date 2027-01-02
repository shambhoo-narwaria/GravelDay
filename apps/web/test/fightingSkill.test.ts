import { beforeEach, describe, expect, it } from "vitest";
import { fightingSkill, FIGHTING_TIERS } from "../src/engine/freeRoam/FightingSkill";
import { MeleeCombatSystem } from "../src/engine/freeRoam/MeleeCombatSystem";

describe("Boy Fighting Skill & Street Combat", () => {
  beforeEach(() => {
    fightingSkill.reset();
  });

  it("progresses from Lv 1 Street Rookie to Lv 5 Bengaluru Legend and unlocks uppercut, kick, and counter", () => {
    const melee = new MeleeCombatSystem();
    expect(fightingSkill.level).toBe(1);
    expect(melee.maxHp).toBe(100);

    // Lv 1: 3-hit combo is jab -> cross -> hook
    melee.begin(false, false);
    expect(melee.move).toBe("jab");
    melee.begin(false, false);
    expect(melee.move).toBe("cross");
    melee.begin(false, false);
    expect(melee.move).toBe("hook");

    // Award XP to reach Lv 2 (Street Brawler) -> unlocks Heavy Uppercut
    const lv2 = fightingSkill.award({ xp: FIGHTING_TIERS[1].minXp });
    expect(lv2.leveledUp).toBe(true);
    expect(fightingSkill.level).toBe(2);
    melee.begin(true, false);
    expect(melee.move).toBe("uppercut");

    // Award XP to reach Lv 3 (Kickboxer) -> unlocks High Kick on combo hit 3
    fightingSkill.award({ xp: FIGHTING_TIERS[2].minXp - fightingSkill.xp });
    expect(fightingSkill.level).toBe(3);
    melee.chain = 0;
    melee.begin(false, false); // hit 1: jab
    melee.begin(false, false); // hit 2: cross
    melee.begin(false, false); // hit 3: kick!
    expect(melee.move).toBe("kick");
    expect(melee.reach).toBeGreaterThan(1.9);

    // Award XP to reach Lv 4 (Counter Master) -> perfect dodge unlocks Counter Uppercut
    fightingSkill.award({ xp: FIGHTING_TIERS[3].minXp - fightingSkill.xp });
    expect(fightingSkill.level).toBe(4);
    expect(melee.evade()).toBe(true);
    expect(melee.hit(15)).toBe(0);
    expect(melee.counter).toBeGreaterThan(0);
    melee.begin(false, false);
    expect(melee.move).toBe("counter");
    expect(melee.power).toBeGreaterThan(3.5);

    // Award XP to reach Lv 5 (Bengaluru Legend) -> 145 max HP
    fightingSkill.award({ xp: FIGHTING_TIERS[4].minXp - fightingSkill.xp });
    expect(fightingSkill.level).toBe(5);
    expect(melee.maxHp).toBe(145);
    expect(fightingSkill.progress).toBe(1);
  });

  it("awards XP, tracks knockouts, and displays combat banners on landed hits", () => {
    const melee = new MeleeCombatSystem();
    melee.begin(false, false);
    const res1 = melee.recordLanded(false);
    expect(res1.leveledUp).toBe(false);
    expect(fightingSkill.xp).toBeGreaterThan(0);
    expect(melee.comboHits).toBe(1);
    expect(melee.inStance).toBe(true);

    // Knockout awards +55 bonus XP and displays KNOCKOUT banner
    const xpBeforeKo = fightingSkill.xp;
    melee.recordLanded(true);
    expect(fightingSkill.xp).toBeGreaterThanOrEqual(xpBeforeKo + 65);
    expect(fightingSkill.knockouts).toBe(1);
    expect(melee.banner).toMatch(/KNOCKOUT|FIGHTING LV/);
  });
});
