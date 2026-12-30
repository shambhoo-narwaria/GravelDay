import { dayMs, rallyDate, week } from "@gravelday/shared";
import { db, type Tx } from "../db";
export async function crate(tx: Tx, userId: string, tier: number) {
  await tx.userCrate.upsert({
    where: { userId_tier: { userId, tier } },
    create: { userId, tier, count: 1 },
    update: { count: { increment: 1 } },
  });
}
async function award(
  kind: string,
  periodKey: string,
  userId: string,
  rank: number,
) {
  const key = { kind, periodKey, userId };
  return db.$transaction(async (tx) => {
    if (
      await tx.rewardPayout.findUnique({
        where: { kind_periodKey_userId: key },
      })
    )
      return;
    const weekly = kind === "nations_weekly",
      coinsAwarded = weekly ? 0 : 201 - rank;
    await tx.rewardPayout.create({
      data: { ...key, rank, coinsAwarded, crateTier: weekly ? 1 : null },
    });
    if (weekly) await crate(tx, userId, 1);
    else
      await tx.user.update({
        where: { id: userId },
        data: { coins: { increment: coinsAwarded } },
      });
  });
}
export async function payout(now = Date.now()) {
  const stageDate = rallyDate(now - dayMs),
    weekKey = week(now - 7 * dayMs);
  for (const mobile of [false, true]) {
    const drivers = await db.lapRecord.findMany({
      where: {
        stageDate,
        verified: true,
        platform: mobile ? "mobile" : undefined,
      },
      distinct: ["userId"],
      select: { userId: true },
      orderBy: [{ lapTimeMs: "asc" }, { createdAt: "asc" }],
      take: 100,
    });
    for (const [i, row] of drivers.entries())
      await award(
        mobile ? "daily_mobile" : "daily_all",
        stageDate,
        row.userId,
        i + 1,
      );
  }
  const groups = await db.nationsScore.findMany({
    where: { weekKey },
    distinct: ["countryCode"],
    select: { countryCode: true },
  });
  for (const { countryCode } of groups) {
    const top = await db.nationsScore.findMany({
      where: { weekKey, countryCode },
      orderBy: [{ points: "desc" }, { userId: "asc" }],
      take: 10,
    });
    for (const [i, row] of top.entries())
      await award("nations_weekly", weekKey, row.userId, i + 1);
  }
}
