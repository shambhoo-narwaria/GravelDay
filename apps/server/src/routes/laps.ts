import { z } from "zod";
import type { FastifyInstance } from "fastify";
import {
  stage,
  archive,
  rallyDate,
  verifyReplay,
  MAX_TICKS,
  PHYSICS_VERSION,
  dayMs,
  week,
} from "@gravelday/shared";
import { auth, fail } from "../auth";
import { db, type Tx } from "../db";
const replayTag = "v" + PHYSICS_VERSION + ".";
const date = z
  .string()
  .date()
  .refine((v) => v <= rallyDate() && v >= rallyDate(Date.now() - 14 * dayMs));
export const replaySchema = z
  .object({
    version: z.literal(1),
    physicsVersion: z.literal(PHYSICS_VERSION),
    stageDate: date,
    seed: z.number().int(),
    tickCount: z.number().int().positive().max(MAX_TICKS),
    claimedTimeMs: z.number().int().positive(),
    finalHash: z.string().regex(/^[a-f0-9]{1,8}$/),
    platform: z.enum(["mobile", "desktop"]),
    inputs: z.string().max(MAX_TICKS * 8),
    carId: z.number().int().min(0).max(5),
    paintId: z.number().int().min(0).max(11),
  })
  .strict();
export const meta = {
  id: true,
  user: { select: { username: true, countryCode: true } },
  carId: true,
  paintId: true,
  platform: true,
  verified: true,
  stageDate: true,
  lapTimeMs: true,
};
export function advance(
  last: string | null,
  count: number,
  today = rallyDate(),
) {
  return last === today
    ? count
    : last === rallyDate(Date.parse(today) - dayMs)
      ? count + 1
      : 1;
}
export async function own(
  tx: Tx,
  userId: string,
  carId: number,
  paintId: number,
) {
  if (
    (await tx.userItem.count({
      where: {
        userId,
        OR: [
          { itemType: "car", itemId: carId },
          { itemType: "paint", itemId: paintId },
        ],
      },
    })) !== 2
  )
    fail("Item locked");
}
export function laps(app: FastifyInstance) {
  app.get("/api/stages/today", async () => stage());
  app.get("/api/stages/archive", async () => archive());
  app.get("/api/stages/:date", async (req) =>
    stage(z.object({ date }).parse(req.params).date),
  );
  app.post(
    "/api/laps",
    { config: { rateLimit: { max: 15, timeWindow: "1 minute" } } },
    async (req) => {
      const { id: userId } = await auth(req),
        r = replaySchema.parse(req.body);
      const result = verifyReplay(r);
      if (!result.verified) fail(result.reason, 422);
      const { stageDate, carId, paintId, platform } = r;
      return db.$transaction(async (tx) => {
        await own(tx, userId, carId, paintId);
        const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
        const where = {
          stageDate,
          userId,
          isBestForUserStage: true,
          replayBase64: { startsWith: replayTag },
        };
        const old = await tx.lapRecord.findFirst({ where }),
          isBest = !old || result.lapTimeMs < old.lapTimeMs;
        if (isBest && old)
          await tx.lapRecord.updateMany({
            where,
            data: { isBestForUserStage: false },
          });
        const lap = await tx.lapRecord.create({
          data: {
            userId,
            stageDate,
            carId,
            paintId,
            platform,
            verified: true,
            lapTimeMs: result.lapTimeMs,
            stateHash: result.stateHash,
            replayBase64: replayTag + r.inputs,
            isBestForUserStage: isBest,
          },
          select: meta,
        });
        let coins = 0;
        if (stageDate === rallyDate()) {
          const count = advance(user.lastStreakDate, user.currentStreak);
          coins = !old ? 100 : isBest ? 45 : 10;
          await tx.user.update({
            where: { id: userId },
            data: {
              coins: { increment: coins },
              currentStreak: count,
              longestStreak: Math.max(count, user.longestStreak),
              lastStreakDate: stageDate,
            },
          });
          const weekKey = week(),
            points = 10 + (!old ? 90 : isBest ? 30 : 0);
          await tx.nationsScore.upsert({
            where: { weekKey_userId: { userId, weekKey } },
            create: { userId, weekKey, countryCode: user.countryCode, points },
            update: { points: { increment: points } },
          });
        }
        return { ...lap, isBest, coins };
      });
    },
  );
  app.get("/api/leaderboard/:date", async (req) => {
    const stageDate = z.object({ date }).parse(req.params).date;
    const { tab, platform, page } = z
      .object({
        tab: z.enum(["verified", "all", "mine"]).default("verified"),
        platform: z.enum(["all", "mobile"]).default("all"),
        page: z.coerce.number().int().min(1).max(10000).default(1),
      })
      .strict()
      .parse(req.query);
    return db.lapRecord.findMany({
      where: {
        stageDate,
        replayBase64: { startsWith: replayTag },
        verified: tab === "verified" ? true : undefined,
        platform: platform === "mobile" ? platform : undefined,
        userId: tab === "mine" ? (await auth(req)).id : undefined,
      },
      distinct: tab === "mine" ? undefined : ["userId"],
      orderBy: [{ lapTimeMs: "asc" }, { createdAt: "asc" }],
      select: meta,
      take: 25,
      skip: 25 * (page - 1),
    });
  });
  app.get("/api/laps/:id/replay", async (req) => {
    const { id } = z.object({ id: z.string().cuid() }).parse(req.params);
    const lap = await db.lapRecord.findUniqueOrThrow({
      where: { id },
      select: { ...meta, replayBase64: true, stateHash: true },
    });
    if (!lap.replayBase64.startsWith(replayTag))
      fail("Replay uses an older physics version", 410);
    const { stageDate, carId, paintId, platform, lapTimeMs } = lap;
    return {
      driver: lap.user,
      replay: {
        version: 1,
        physicsVersion: PHYSICS_VERSION,
        stageDate,
        seed: stage(stageDate).seed,
        tickCount: Math.round(lapTimeMs * 0.06),
        claimedTimeMs: lapTimeMs,
        finalHash: lap.stateHash,
        inputs: lap.replayBase64.slice(replayTag.length),
        carId,
        paintId,
        platform,
      },
    };
  });
}
