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
