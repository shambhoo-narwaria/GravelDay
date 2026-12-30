import { randomBytes, scrypt, createHash, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import type { User } from "@prisma/client";
import { z } from "zod";
import { countries, dayMs } from "@gravelday/shared";
import { db } from "../db";
const derive = promisify(scrypt);
const tokenHash = (v = "") => createHash("sha256").update(v).digest("hex");
const credentials = z.object({
  email: z.string().trim().email().max(254).toLowerCase(),
  password: z.string().min(8).max(128),
});
const profile = z.object({
  countryCode: z.string().refine((c) => countries.includes(c)),
  emailOptIn: z.boolean().default(false),
});
const register = credentials
  .merge(profile)
  .extend({
    username: z
      .string()
      .trim()
      .regex(/^[a-zA-Z0-9_]{3,18}$/),
  })
  .strict();
export function fail(message: string, statusCode = 400): never {
  throw Object.assign(Error(message), { statusCode });
}
export async function current(req: FastifyRequest) {
  if (!req.cookies.gd) return null;
  const row = await db.session.findUnique({
    where: { tokenHash: tokenHash(req.cookies.gd) },
    include: { user: true },
  });
  return row && row.expiresAt > new Date() ? row.user : null;
}
export async function auth(req: FastifyRequest) {
  return (await current(req)) ?? fail("Sign in to continue", 401);
}
export function visible(u: User) {
  const { email, passwordHash, createdAt, ...data } = u;
  return data;
}
async function session(user: User, req: FastifyRequest, reply: FastifyReply) {
  const token = randomBytes(32).toString("base64url");
  await db.session.create({
    data: {
      userId: user.id,
      userAgent: (req.headers["user-agent"] || "").slice(0, 255),
      expiresAt: new Date(Date.now() + 30 * dayMs),
      tokenHash: tokenHash(token),
    },
  });
  reply.setCookie("gd", token, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 30 * 86400,
  });
  return visible(user);
}
const limit = { config: { rateLimit: { max: 12, timeWindow: "1 minute" } } };
export function account(app: FastifyInstance) {
  app.post("/api/auth/register", limit, async (req, res) => {
    const { password, ...data } = register.parse(req.body),
      salt = randomBytes(16).toString("hex");
    const hash = (await derive(password, salt, 64)) as Buffer;
    const user = await db.user.create({
      data: {
        ...data,
        passwordHash: salt + "." + hash.toString("hex"),
        items: {
          create: [
            { itemType: "car", itemId: 0 },
            { itemType: "paint", itemId: 0 },
            { itemType: "paint", itemId: 1 },
          ],
        },
      },
    });
    return session(user, req, res);
  });
  app.post("/api/auth/login", limit, async (req, res) => {
    const { email, password } = credentials.strict().parse(req.body);
    const user = await db.user.findUnique({ where: { email } });
    const [salt, h] = (user?.passwordHash ?? "0000.00").split(".");
    const key = (await derive(password, salt, 64)) as Buffer;
    if (!user || !timingSafeEqual(key, Buffer.from(h, "hex")))
      return fail("Email or password is incorrect", 401);
    return session(user, req, res);
  });
  app.get("/api/auth/me", async (req) => {
    const user = await current(req);
    return user ? visible(user) : null;
  });
  app.patch("/api/auth/profile", async (req) =>
    visible(
      await db.user.update({
        where: { id: (await auth(req)).id },
        data: profile.partial().strict().parse(req.body),
      }),
    ),
  );
  app.post("/api/auth/logout-others", async (req) =>
    db.session.deleteMany({
      where: {
        userId: (await auth(req)).id,
        tokenHash: { not: tokenHash(req.cookies.gd) },
      },
    }),
  );
  app.post("/api/auth/logout", async (req, res) => {
    await db.session.deleteMany({
      where: { tokenHash: tokenHash(req.cookies.gd) },
    });
    res.clearCookie("gd", { path: "/" });
    return { ok: true };
  });
  app.delete("/api/auth/account", async (req, res) => {
    await db.user.delete({ where: { id: (await auth(req)).id } });
    res.clearCookie("gd", { path: "/" });
    return { ok: true };
  });
}
