import { test, expect } from "vitest";
import { rallyDate, dayMs, week } from "@gravelday/shared";
import { db } from "../src/db";
import { payout, crate } from "../src/jobs/rewards";
import { drop } from "../src/routes/economy";
import { advance } from "../src/routes/laps";
import { build } from "../src/app";
import { profile, drive } from "./fixtures";
test("streak, inventory, duplicate conversion, Nations and exactly-once payouts", async () => {
  const app = await build(),
    reg = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: profile("gravel"),
    });
  const userId = reg.json().id,
    cookies = { gd: reg.cookies[0].value };
  const request = (
    url: string,
    method: "POST" | "PATCH" | "GET" = "GET",
    payload?: object,
  ) => app.inject({ url: "/api/" + url, method, cookies, payload });
  const yesterday = rallyDate(Date.now() - dayMs);
  expect(advance(rallyDate(Date.now() - 2 * dayMs), 6)).toBe(1);
  await db.user.update({
    where: { id: userId },
    data: { lastStreakDate: yesterday, currentStreak: 6, coins: 5000 },
  });
  expect((await request("laps", "POST", drive("mobile"))).statusCode).toBe(200);
  expect((await request("streak")).json().day).toBe(7);
  expect((await request("streak/claim", "POST")).json().tier).toBe(0);
  expect((await request("streak/claim", "POST")).statusCode).toBe(409);
  expect((await request("nations/current")).json()[0]._sum.points).toBe(100);
  await db.$transaction(async (tx) => {
    await crate(tx, userId, 0);
    expect((await drop(tx, userId, 0, 0, 1)).refund).toBe(0);
    expect((await drop(tx, userId, 0, 0, 1)).refund).toBe(80);
  });
  const offer = (await request("shop/today"))
    .json()
    .find((i: { itemId: number }) => i.itemId !== 4);
  const buy = await request("shop/buy", "POST", {
    index: offer.index,
    date: rallyDate(),
  });
  expect(buy.statusCode, buy.body).toBe(200);
  const car = offer.itemType === "car",
    equip = await request("garage/equip", "PATCH", {
      carId: car ? offer.itemId : 0,
      paintId: car ? 1 : offer.itemId,
    });
  expect(equip.statusCode).toBe(200);
  expect(
    (await request("auth/me")).json()[car ? "activeCarId" : "activePaintId"],
  ).toBe(offer.itemId);
  for (let i = 0; i < 2; i++) {
    await payout(Date.now() + dayMs);
    await payout(Date.parse(week()) + 7 * dayMs);
  }
  expect(await db.rewardPayout.count({ where: { userId } })).toBe(3);
  await db.user.delete({ where: { id: userId } });
  await app.close();
}, 20000);
