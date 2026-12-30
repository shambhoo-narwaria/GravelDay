import { randomInt } from "node:crypto";
import { z } from "zod";
import type { FastifyInstance } from "fastify";
import {
  rallyDate,
  week,
  dayMs,
  random,
  hash,
  countries,
  crates,
  rarity,
  milestones,
  type Item,
} from "@gravelday/shared";
import { db, type Tx } from "../db";
import { auth, fail, visible } from "../auth";
import { own } from "./laps";
import { crate } from "../jobs/rewards";
const items = Array.from({ length: 15 }, (_, i) => ({
  itemType: i < 10 ? ("paint" as const) : ("car" as const),
  itemId: i < 10 ? i + 2 : i - 9,
  grade: [0, 1, 0, 1, 0, 2, 1, 2, 3, 3, 1, 2, 2, 3, 3][i],
}));
export function shop() {
  const rng = random(hash(rallyDate() + "-shop")),
    pool = [...items];
  return Array.from({ length: 5 }, (_, index) => {
    const item = pool.splice(Math.floor(rng() * pool.length), 1)[0];
    return { index, ...item, price: [200, 380, 650, 1100][item.grade] };
  });
}
async function debit(tx: Tx, id: string, price: number) {
  const ok = await tx.user.updateMany({
    where: { id, coins: { gte: price } },
    data: { coins: { decrement: price } },
  });
  if (!ok.count) fail("More coins required");
}
export async function drop(
  tx: Tx,
  userId: string,
  tier: number,
  roll = randomInt(100),
  pick = randomInt(120),
) {
  const ok = await tx.userCrate.updateMany({
    where: { userId, tier, count: { gt: 0 } },
    data: { count: { decrement: 1 } },
  });
  if (!ok.count) fail("No crate available");
  const grade = crates[tier].weights.findIndex((w) => (roll -= w) < 0);
  const pool = items.filter((x) => x.grade === grade);
  const { itemType, itemId } = pool[pick % pool.length],
    data = { userId, itemType, itemId };
  const refund = (await tx.userItem.findUnique({
    where: { userId_itemType_itemId: data },
  }))
    ? [80, 160, 320, 600][grade]
    : 0;
  if (refund)
    await tx.user.update({
      where: { id: userId },
      data: { coins: { increment: refund } },
    });
  else await tx.userItem.create({ data });
  return { itemType, itemId, rarity: rarity[grade], refund };
}
const tierSchema = z.object({ tier: z.number().int().min(0).max(2) }).strict();
type Checkout = (userId: string, secret: string) => Promise<{ url: string }>;
export function economy(app: FastifyInstance, checkout?: Checkout) {
  app.get("/api/garage", async (req) =>
    db.userItem.findMany({
      where: { userId: (await auth(req)).id },
      select: { itemType: true, itemId: true },
    }),
  );
  app.patch("/api/garage/equip", async (req) => {
    const { id } = await auth(req);
    const { carId, paintId } = z
      .object({ carId: z.number().int(), paintId: z.number().int() })
      .strict()
      .parse(req.body);
    await own(db, id, carId, paintId);
    return visible(
      await db.user.update({
        where: { id },
        data: { activeCarId: carId, activePaintId: paintId },
      }),
    );
  });
  app.get("/api/shop/today", async () => shop());
  app.post("/api/shop/buy", async (req) => {
    const { id: userId } = await auth(req);
    const { index, date } = z
      .object({
        index: z.number().int().min(0).max(4),
        date: z.literal(rallyDate()),
      })
      .strict()
      .parse(req.body);
    const { itemType, itemId, price } = shop()[index];
    return db.$transaction(async (tx) => {
      await debit(tx, userId, price);
      return tx.userItem.create({ data: { userId, itemType, itemId } });
    });
  });
  app.get("/api/crates", async (req) =>
    db.userCrate.findMany({ where: { userId: (await auth(req)).id } }),
  );
  app.post("/api/crates/buy", async (req) => {
    const userId = (await auth(req)).id,
      { tier } = tierSchema.parse(req.body);
    return db.$transaction(async (tx) => {
      await debit(tx, userId, crates[tier].price);
      await crate(tx, userId, tier);
      return { ok: true };
    });
  });
  app.post("/api/crates/open", async (req) => {
    const userId = (await auth(req)).id,
      { tier } = tierSchema.parse(req.body);
    return db.$transaction((tx) => drop(tx, userId, tier));
  });
  app.get("/api/streak", async (req) => {
    const u = await auth(req);
    const count =
      (u.lastStreakDate ?? "") >= rallyDate(Date.now() - dayMs)
        ? u.currentStreak
        : 0;
    const day = count ? ((count - 1) % 30) + 1 : 0;
    const claimed = !!(await db.streakClaim.findFirst({
      where: { userId: u.id, streakCycleId: rallyDate() },
    }));
    return {
      count,
      day,
      claimable: u.lastStreakDate === rallyDate() && !claimed,
    };
  });
  app.post("/api/streak/claim", async (req) => {
    const u = await auth(req);
    if (u.lastStreakDate !== rallyDate()) fail("Finish today’s stage first");
    const dayNumber = ((u.currentStreak - 1) % 30) + 1,
      tier = milestones.indexOf(dayNumber),
      coins = tier < 0 ? 30 : (tier + 1) * 120;
    return db.$transaction(async (tx) => {
      await tx.streakClaim.create({
        data: { userId: u.id, streakCycleId: rallyDate(), dayNumber },
      });
      if (tier >= 0) await crate(tx, u.id, tier);
      await tx.user.update({
        where: { id: u.id },
        data: { coins: { increment: coins } },
      });
      return { coins, tier };
    });
  });
  app.get("/api/nations/current", async () =>
    db.nationsScore.groupBy({
      by: ["countryCode"],
      where: { weekKey: week() },
      _sum: { points: true },
      _count: { userId: true },
      orderBy: { _sum: { points: "desc" } },
    }),
  );
  app.get("/api/nations/:weekKey/:countryCode", async (req) => {
    const where = z
      .object({
        weekKey: z.string().date(),
        countryCode: z.string().refine((c) => countries.includes(c)),
      })
      .parse(req.params);
    return db.nationsScore.findMany({
      where,
      select: { points: true, user: { select: { username: true } } },
      take: 10,
      orderBy: [{ points: "desc" }, { userId: "asc" }],
    });
  });
  app.post("/api/billing/supporter-pack", async (req) => {
    const { id } = await auth(req);
    if (process.env.STRIPE_SECRET_KEY && checkout)
      return checkout(id, process.env.STRIPE_SECRET_KEY);
    if (process.env.NODE_ENV === "production" || process.env.STRIPE_SECRET_KEY)
      fail("Checkout provider not configured", 503);
    await db.user.update({ where: { id }, data: { supporterPack: true } });
    return { dev: true };
  });
}
