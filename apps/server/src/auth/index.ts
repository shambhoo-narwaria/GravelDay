import { randomBytes, scrypt, createHash, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import type { User } from "@prisma/client";
import { z } from "zod";
import { countries, dayMs } from "@gravelday/shared";
import { db } from "../db";
import { sendVerificationEmail } from "./email";

const derive = promisify(scrypt);
const tokenHash = (v = "") => createHash("sha256").update(v).digest("hex");
const cookieOpts = () => ({
  path: "/",
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
});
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
const verifyPayload = z
  .object({
    token: z.string().trim().min(16).max(256),
  })
  .strict();

export function fail(message: string, statusCode = 400): never {
  throw Object.assign(Error(message), { statusCode });
}

export async function cleanupExpiredAuth(now = new Date()) {
  const [sessions, verifications] = await Promise.all([
    db.session.deleteMany({ where: { expiresAt: { lte: now } } }),
    db.emailVerification.deleteMany({ where: { expiresAt: { lte: now } } }),
  ]);
  return {
    sessions: sessions.count,
    verifications: verifications.count,
  };
}

export async function current(req: FastifyRequest) {
  if (!req.cookies.gd) return null;
  const row = await db.session.findUnique({
    where: { tokenHash: tokenHash(req.cookies.gd) },
    include: { user: true },
  });
  if (!row) return null;
  if (row.expiresAt <= new Date()) {
    await db.session.deleteMany({ where: { id: row.id } });
    return null;
  }
  return row.user;
}

export async function auth(req: FastifyRequest) {
  return (await current(req)) ?? fail("Sign in to continue", 401);
}

export function visible(u: User) {
  const {
    email,
    passwordHash,
    createdAt,
    usernameLower,
    emailVerifiedAt,
    ...data
  } = u;
  return data;
}

async function issueVerification(user: User, req: FastifyRequest) {
  const token = randomBytes(32).toString("base64url");
  await db.emailVerification.deleteMany({ where: { userId: user.id } });
  await db.emailVerification.create({
    data: {
      userId: user.id,
      tokenHash: tokenHash(token),
      expiresAt: new Date(Date.now() + dayMs),
    },
  });
  try {
    await sendVerificationEmail(
      user.email,
      user.username,
      token,
      req.headers.origin,
    );
  } catch (err) {
    req.log.error(err, "Failed to send verification email");
  }
  return token;
}

async function session(user: User, req: FastifyRequest, reply: FastifyReply) {
  const token = randomBytes(32).toString("base64url");
  await db.session.deleteMany({
    where: { userId: user.id, expiresAt: { lte: new Date() } },
  });
  await db.session.create({
    data: {
      userId: user.id,
      userAgent: (req.headers["user-agent"] || "").slice(0, 255),
      expiresAt: new Date(Date.now() + 30 * dayMs),
      tokenHash: tokenHash(token),
    },
  });
  reply.setCookie("gd", token, {
    ...cookieOpts(),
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
        usernameLower: data.username.toLowerCase(),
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
    await issueVerification(user, req);
    if (process.env.REQUIRE_EMAIL_VERIFICATION === "true") {
      return { ...visible(user), verificationRequired: true };
    }
    return session(user, req, res);
  });

  app.post("/api/auth/login", limit, async (req, res) => {
    const { email, password } = credentials.strict().parse(req.body);
    const user = await db.user.findUnique({ where: { email } });
    const [salt, h] = (user?.passwordHash ?? "0000.00").split(".");
    const key = (await derive(password, salt, 64)) as Buffer;
    const expected = Buffer.from(h || "", "hex");
    if (
      !user ||
      expected.length !== key.length ||
      !timingSafeEqual(key, expected)
    )
      return fail("Email or password is incorrect", 401);
    if (
      process.env.REQUIRE_EMAIL_VERIFICATION === "true" &&
      !user.emailVerified
    )
      return fail("Please verify your email before signing in", 403);
    return session(user, req, res);
  });

  app.post("/api/auth/verify-email", limit, async (req) => {
    const { token } = verifyPayload.parse(req.body);
    const record = await db.emailVerification.findUnique({
      where: { tokenHash: tokenHash(token) },
    });
    if (!record) return fail("Verification link is invalid or has expired", 400);
    if (record.expiresAt <= new Date()) {
      await db.emailVerification.deleteMany({ where: { id: record.id } });
      return fail("Verification link is invalid or has expired", 400);
    }
    const [updated] = await db.$transaction([
      db.user.update({
        where: { id: record.userId },
        data: { emailVerified: true, emailVerifiedAt: new Date() },
      }),
      db.emailVerification.deleteMany({ where: { userId: record.userId } }),
    ]);
    return visible(updated);
  });

  app.post("/api/auth/resend-verification", limit, async (req) => {
    const user = await auth(req);
    if (user.emailVerified) return { ok: true, alreadyVerified: true };
    await issueVerification(user, req);
    return { ok: true };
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
    if (req.cookies.gd) {
      await db.session.deleteMany({
        where: { tokenHash: tokenHash(req.cookies.gd) },
      });
    }
    res.clearCookie("gd", cookieOpts());
    return { ok: true };
  });

  app.delete("/api/auth/account", async (req, res) => {
    await db.user.delete({ where: { id: (await auth(req)).id } });
    res.clearCookie("gd", cookieOpts());
    return { ok: true };
  });
}
