import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "vitest";
import { build } from "../src/app";
import { cleanupExpiredAuth } from "../src/auth";
import { db } from "../src/db";
import { drive, profile } from "./fixtures";
import { rallyDate, verifyReplay } from "@gravelday/shared";

test("authentication, verification, rankings, session revocation and erasure", async () => {
  const app = await build();
  const payload = profile("pilot");
  const register = await app.inject({
    method: "POST",
    url: "/api/auth/register",
    payload,
  });
  expect(register.statusCode, register.body).toBe(200);
  expect(register.json().emailVerified).toBe(false);
  const login = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    payload: { email: payload.email, password: payload.password },
  });
  const cookies = { gd: login.cookies[0].value };
  const r = drive();
  const submit = await app.inject({
    method: "POST",
    url: "/api/laps",
    cookies,
    payload: r,
  });
  expect(submit.json().verified, submit.body).toBe(true);
  const ghost = await app.inject("/api/laps/" + submit.json().id + "/replay");
  expect(verifyReplay(ghost.json().replay).verified).toBe(true);
  const bad = await app.inject({
    method: "POST",
    url: "/api/laps",
    cookies,
    payload: { ...r, finalHash: "00" },
  });
  expect(bad.statusCode).toBe(422);
  const board = "/api/leaderboard/" + rallyDate();
  expect((await app.inject(board)).json()[0].id).toBe(submit.json().id);
  expect((await app.inject(board + "?platform=mobile")).json()).toHaveLength(0);
  const phone = await app.inject({
    method: "POST",
    url: "/api/laps",
    cookies,
    payload: drive("mobile", 0.47),
  });
  expect((await app.inject(board + "?platform=mobile")).json()[0].id).toBe(
    phone.json().id,
  );
  await app.inject({ url: "/api/auth/logout-others", method: "POST", cookies });
  expect(
    (
      await app.inject({
        url: "/api/auth/me",
        cookies: { gd: register.cookies[0].value },
      })
    ).body,
  ).toBe("null");
  expect(
    (await app.inject({ method: "DELETE", url: "/api/auth/account", cookies }))
      .statusCode,
  ).toBe(200);
  expect((await app.inject(board)).json()).toHaveLength(0);
  await app.close();
}, 20000);

test("auth hardening: case-insensitive usernames, origin validation, session cleanup and email verification", async () => {
  const app = await build();
  const first = profile("DriverOne");
  const reg = await app.inject({
    method: "POST",
    url: "/api/auth/register",
    payload: first,
  });
  expect(reg.statusCode, reg.body).toBe(200);
  const userId = reg.json().id as string;
  const cookies = { gd: reg.cookies[0].value };

  // Case-insensitive username collision returns clear 409
  const dupUser = await app.inject({
    method: "POST",
    url: "/api/auth/register",
    payload: { ...profile("driverone"), email: "other@example.org" },
  });
  expect(dupUser.statusCode).toBe(409);
  expect(dupUser.json().error).toBe("That username is already taken");

  // Duplicate email returns clear 409
  const dupEmail = await app.inject({
    method: "POST",
    url: "/api/auth/register",
    payload: { ...profile("DriverTwo"), email: first.email },
  });
  expect(dupEmail.statusCode).toBe(409);
  expect(dupEmail.json().error).toBe("An account with that email already exists");

  // Malformed Origin header returns 403, not 500
  const nullOrigin = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    headers: { origin: "null" },
    payload: { email: first.email, password: first.password },
  });
  expect(nullOrigin.statusCode).toBe(403);
  expect(nullOrigin.json().error).toBe("Origin rejected");

  // Expired session is rejected AND removed from DB on lookup
  const expiredToken = randomBytes(32).toString("base64url");
  const expiredHash = createHash("sha256").update(expiredToken).digest("hex");
  const expiredRow = await db.session.create({
    data: {
      userId,
      tokenHash: expiredHash,
      userAgent: "test",
      expiresAt: new Date(Date.now() - 1000),
    },
  });
  const meExpired = await app.inject({
    method: "GET",
    url: "/api/auth/me",
    cookies: { gd: expiredToken },
  });
  expect(meExpired.body).toBe("null");
  expect(
    await db.session.findUnique({ where: { id: expiredRow.id } }),
  ).toBeNull();

  // Periodic cleanup removes other expired sessions & verification tokens
  const stale = await db.session.create({
    data: {
      userId,
      tokenHash: createHash("sha256").update("stale-token").digest("hex"),
      userAgent: "test",
      expiresAt: new Date(Date.now() - 1000),
    },
  });
  const cleaned = await cleanupExpiredAuth();
  expect(cleaned.sessions).toBeGreaterThanOrEqual(1);
  expect(await db.session.findUnique({ where: { id: stale.id } })).toBeNull();

  // Email verification flow
  expect(
    await db.emailVerification.count({ where: { userId } }),
  ).toBe(1);
  const badVerify = await app.inject({
    method: "POST",
    url: "/api/auth/verify-email",
    payload: { token: "invalid-verification-token-123456" },
  });
  expect(badVerify.statusCode).toBe(400);

  const rawToken = randomBytes(32).toString("base64url");
  await db.emailVerification.create({
    data: {
      userId,
      tokenHash: createHash("sha256").update(rawToken).digest("hex"),
      expiresAt: new Date(Date.now() + 60000),
    },
  });
  const okVerify = await app.inject({
    method: "POST",
    url: "/api/auth/verify-email",
    payload: { token: rawToken },
  });
  expect(okVerify.statusCode, okVerify.body).toBe(200);
  expect(okVerify.json().emailVerified).toBe(true);
  expect(await db.emailVerification.count({ where: { userId } })).toBe(0);

  const resendAfter = await app.inject({
    method: "POST",
    url: "/api/auth/resend-verification",
    cookies,
  });
  expect(resendAfter.statusCode).toBe(200);
  expect(resendAfter.json().alreadyVerified).toBe(true);

  // Logout clears cookie with HttpOnly and SameSite=Lax
  const logout = await app.inject({
    method: "POST",
    url: "/api/auth/logout",
    cookies,
  });
  expect(logout.statusCode).toBe(200);
  expect(String(logout.headers["set-cookie"])).toContain("HttpOnly");
  expect(String(logout.headers["set-cookie"])).toContain("SameSite=Lax");

  await db.user.delete({ where: { id: userId } });
  await app.close();
}, 20000);

test("story cloud save: auth required, validation, persistence, and cascade delete", async () => {
  const app = await build();

  // Unauthenticated access is rejected
  const anonGet = await app.inject({ method: "GET", url: "/api/story/save" });
  expect(anonGet.statusCode).toBe(401);
  const anonPut = await app.inject({
    method: "PUT",
    url: "/api/story/save",
    payload: {},
  });
  expect(anonPut.statusCode).toBe(401);

  const userPayload = profile("StoryDriver");
  const reg = await app.inject({
    method: "POST",
    url: "/api/auth/register",
    payload: userPayload,
  });
  expect(reg.statusCode, reg.body).toBe(200);
  const userId = reg.json().id as string;
  const cookies = { gd: reg.cookies[0].value };

  // Initially no cloud save exists
  const empty = await app.inject({
    method: "GET",
    url: "/api/story/save",
    cookies,
  });
  expect(empty.statusCode).toBe(200);
  expect(empty.json()).toEqual({ save: null, updatedAt: null });

  // Invalid payload is rejected with 400
  const invalid = await app.inject({
    method: "PUT",
    url: "/api/story/save",
    cookies,
    payload: {
      schemaVersion: 1,
      garage: {
        cash: -50,
        ownedCars: ["starter_matte_coupe"],
        equippedCarId: "starter_matte_coupe",
        upgrades: { engine: 9, brakes: 0, tires: 0, suspension: 0 },
        stage2EcuUnlocked: false,
        unlockedPresets: [],
      },
      story: {
        highestUnlockedMission: 1,
        completedMissions: [],
        missionStars: {},
        missionBestTimesSec: {},
        storyCompleted: false,
      },
    },
  });
  expect(invalid.statusCode).toBe(400);

  // Valid save is persisted and returned on subsequent GET
  const savePayload = {
    schemaVersion: 1,
    garage: {
      cash: 1450,
      ownedCars: ["starter_matte_coupe"],
      equippedCarId: "starter_matte_coupe",
      upgrades: { engine: 2, brakes: 1, tires: 1, suspension: 0 },
      stage2EcuUnlocked: true,
      unlockedPresets: [],
    },
    story: {
      highestUnlockedMission: 7,
      completedMissions: [1, 2, 3, 4, 5, 6],
      missionStars: { "1": 3, "2": 2, "3": 3, "4": 2, "5": 3, "6": 2 },
      missionBestTimesSec: { "1": 89.4, "2": 112.1, "6": 150.5 },
      storyCompleted: false,
    },
  };
  const saved = await app.inject({
    method: "PUT",
    url: "/api/story/save",
    cookies,
    payload: savePayload,
  });
  expect(saved.statusCode, saved.body).toBe(200);
  expect(saved.json().save).toEqual(savePayload);
  expect(typeof saved.json().updatedAt).toBe("string");
  // M01..M06 milestone rewards: 80+100+120+140+160+220 = 820 coins + Metro Purple paint (id 4)
  expect(saved.json().rewards).toEqual({
    coins: 820,
    items: [{ itemType: "paint", itemId: 4 }],
  });

  // Re-syncing the same save never double-awards milestone coins or items
  const resync = await app.inject({
    method: "PUT",
    url: "/api/story/save",
    cookies,
    payload: savePayload,
  });
  expect(resync.statusCode).toBe(200);
  expect(resync.json().rewards).toEqual({ coins: 0, items: [] });

  // Completing M10 awards +500 coins and unlocks Namma Turbo (car 5) + Mysuru Gold (paint 5)
  const finalePayload = {
    ...savePayload,
    story: {
      ...savePayload.story,
      highestUnlockedMission: 10,
      completedMissions: [1, 2, 3, 4, 5, 6, 10],
      storyCompleted: true,
    },
  };
  const finaleSaved = await app.inject({
    method: "PUT",
    url: "/api/story/save",
    cookies,
    payload: finalePayload,
  });
  expect(finaleSaved.statusCode, finaleSaved.body).toBe(200);
  expect(finaleSaved.json().rewards).toEqual({
    coins: 500,
    items: [
      { itemType: "car", itemId: 5 },
      { itemType: "paint", itemId: 5 },
    ],
  });

  // Convert ₹500 Story cash -> +100 Garage coins atomically
  const badStep = await app.inject({
    method: "POST",
    url: "/api/story/convert-cash",
    cookies,
    payload: { cashAmount: 300 },
  });
  expect(badStep.statusCode).toBe(400);

  const tooMuch = await app.inject({
    method: "POST",
    url: "/api/story/convert-cash",
    cookies,
    payload: { cashAmount: 2000 },
  });
  expect(tooMuch.statusCode).toBe(400);

  const converted = await app.inject({
    method: "POST",
    url: "/api/story/convert-cash",
    cookies,
    payload: { cashAmount: 500 },
  });
  expect(converted.statusCode, converted.body).toBe(200);
  expect(converted.json().cashSpent).toBe(500);
  expect(converted.json().coinsAdded).toBe(100);
  expect(converted.json().save.garage.cash).toBe(950);
  // Starting 400 + 820 (M01-M06) + 500 (M10) + 100 (converted) = 1820 coins
  expect(converted.json().coins).toBe(1820);

  const fetched = await app.inject({
    method: "GET",
    url: "/api/story/save",
    cookies,
  });
  expect(fetched.statusCode).toBe(200);
  expect(fetched.json().save.garage.cash).toBe(950);

  const garageItems = await app.inject({
    method: "GET",
    url: "/api/garage",
    cookies,
  });
  expect(garageItems.json()).toEqual(
    expect.arrayContaining([
      { itemType: "paint", itemId: 4 },
      { itemType: "car", itemId: 5 },
      { itemType: "paint", itemId: 5 },
    ]),
  );

  // Deleting account cascades to StorySave
  const del = await app.inject({
    method: "DELETE",
    url: "/api/auth/account",
    cookies,
  });
  expect(del.statusCode).toBe(200);
  expect(await db.storySave.findUnique({ where: { userId } })).toBeNull();

  await app.close();
}, 20000);
