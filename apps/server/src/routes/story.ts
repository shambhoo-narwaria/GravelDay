import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { db } from "../db";
import { auth, fail } from "../auth";

const missionKey = z.string().regex(/^(?:[1-9]|10)$/);

export const STORY_MISSION_COINS: Record<number, number> = {
  1: 80,
  2: 100,
  3: 120,
  4: 140,
  5: 160,
  6: 220,
  7: 200,
  8: 220,
  9: 250,
  10: 500,
};

export const STORY_MILESTONE_ITEMS: Record<
  number,
  Array<{ itemType: "car" | "paint"; itemId: number }>
> = {
  6: [{ itemType: "paint", itemId: 4 }], // Metro Purple
  10: [
    { itemType: "car", itemId: 5 }, // Namma Turbo
    { itemType: "paint", itemId: 5 }, // Mysuru Gold
  ],
};

export const CASH_PER_COIN = 5; // ₹250 -> 50 Garage Coins

const storySaveSchema = z
  .object({
    schemaVersion: z.literal(1),
    garage: z
      .object({
        cash: z.number().int().min(0).max(10_000_000),
        ownedCars: z.array(z.string().min(1).max(64)).min(1).max(20),
        equippedCarId: z.string().min(1).max(64),
        upgrades: z
          .object({
            engine: z.number().int().min(0).max(3),
            brakes: z.number().int().min(0).max(3),
            tires: z.number().int().min(0).max(3),
            suspension: z.number().int().min(0).max(3),
          })
          .strict(),
        stage2EcuUnlocked: z.boolean(),
        unlockedPresets: z.array(z.string().min(1).max(64)).max(20),
      })
      .strict(),
    story: z
      .object({
        highestUnlockedMission: z.number().int().min(1).max(10),
        completedMissions: z.array(z.number().int().min(1).max(10)).max(10),
        missionStars: z.record(missionKey, z.number().int().min(1).max(3)),
        missionBestTimesSec: z.record(
          missionKey,
          z.number().finite().min(0).max(86400),
        ),
        storyCompleted: z.boolean(),
      })
      .strict(),
  })
  .strict();

const convertSchema = z
  .object({
    cashAmount: z
      .number()
      .int()
      .min(250)
      .max(10_000)
      .refine((v) => v % 250 === 0, "Must be a multiple of 250"),
  })
  .strict();

type StorySavePayload = z.infer<typeof storySaveSchema>;

async function grantStoryMilestones(userId: string, save: StorySavePayload) {
  const completed = Array.from(new Set(save.story.completedMissions)).filter(
    (id) => id >= 1 && id <= 10,
  );
  if (!completed.length) return { coins: 0, items: [] as Array<{ itemType: "car" | "paint"; itemId: number }> };

  return db.$transaction(async (tx) => {
    const existing = await tx.rewardPayout.findMany({
      where: { userId, kind: "story_mission" },
      select: { periodKey: true },
    });
    const claimed = new Set(existing.map((r) => r.periodKey));

    let coinsAwarded = 0;
    const unlockedItems: Array<{ itemType: "car" | "paint"; itemId: number }> =
      [];

    for (const id of completed) {
      const periodKey = "m" + String(id).padStart(2, "0");
      if (claimed.has(periodKey)) continue;
      const coins = STORY_MISSION_COINS[id] ?? 0;
      await tx.rewardPayout.create({
        data: {
          userId,
          kind: "story_mission",
          periodKey,
          rank: id,
          coinsAwarded: coins,
        },
      });
      coinsAwarded += coins;

      for (const item of STORY_MILESTONE_ITEMS[id] ?? []) {
        const has = await tx.userItem.findUnique({
          where: {
            userId_itemType_itemId: {
              userId,
              itemType: item.itemType,
              itemId: item.itemId,
            },
          },
        });
        if (!has) {
          await tx.userItem.create({
            data: { userId, itemType: item.itemType, itemId: item.itemId },
          });
          unlockedItems.push(item);
        }
      }
    }

    if (coinsAwarded > 0) {
      await tx.user.update({
        where: { id: userId },
        data: { coins: { increment: coinsAwarded } },
      });
    }

    return { coins: coinsAwarded, items: unlockedItems };
  });
}

export function story(app: FastifyInstance) {
  app.get("/api/story/save", async (req) => {
    const { id } = await auth(req);
    const row = await db.storySave.findUnique({ where: { userId: id } });
    if (!row) return { save: null, updatedAt: null };
    try {
      const parsed = storySaveSchema.parse(JSON.parse(row.data));
      return { save: parsed, updatedAt: row.updatedAt.toISOString() };
    } catch {
      return { save: null, updatedAt: null };
    }
  });

  app.put("/api/story/save", async (req) => {
    const { id } = await auth(req);
    const parsed = storySaveSchema.parse(req.body);
    const row = await db.storySave.upsert({
      where: { userId: id },
      create: { userId: id, data: JSON.stringify(parsed) },
      update: { data: JSON.stringify(parsed) },
    });
    const rewards = await grantStoryMilestones(id, parsed);
    return {
      save: parsed,
      updatedAt: row.updatedAt.toISOString(),
      rewards,
    };
  });

  app.post("/api/story/convert-cash", async (req) => {
    const { id } = await auth(req);
    const { cashAmount } = convertSchema.parse(req.body);
    const coinsAdded = Math.floor(cashAmount / CASH_PER_COIN);

    return db.$transaction(async (tx) => {
      const row = await tx.storySave.findUnique({ where: { userId: id } });
      if (!row) fail("Sync your Story save before converting cash", 400);
      const parsed = storySaveSchema.parse(JSON.parse(row.data));
      if (parsed.garage.cash < cashAmount)
        fail("Not enough Story cash to convert", 400);

      parsed.garage.cash -= cashAmount;
      await tx.storySave.update({
        where: { userId: id },
        data: { data: JSON.stringify(parsed) },
      });
      const user = await tx.user.update({
        where: { id },
        data: { coins: { increment: coinsAdded } },
        select: { coins: true },
      });
      return {
        save: parsed,
        cashSpent: cashAmount,
        coinsAdded,
        coins: user.coins,
      };
    });
  });
}
