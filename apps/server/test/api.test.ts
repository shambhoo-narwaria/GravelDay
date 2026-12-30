import { expect, test } from "vitest";
import { build } from "../src/app";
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
