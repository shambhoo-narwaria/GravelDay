import Fastify from "fastify";
import cookie from "@fastify/cookie";
import limit from "@fastify/rate-limit";
import { ZodError } from "zod";
import { Prisma } from "@prisma/client";
import { account, fail } from "./auth";
import { economy } from "./routes/economy";
import { laps } from "./routes/laps";
import { story } from "./routes/story";
import { multiplayer } from "./ws";
export async function build(now = Date.now) {
  const app = Fastify({ bodyLimit: 350000 });
  await app.register(cookie);
  await app.register(limit, { max: 180, timeWindow: "1 minute" });
  app.addHook("onRequest", async (req) => {
    if (req.headers.origin) {
      let originHost: string;
      try {
        originHost = new URL(req.headers.origin).host;
      } catch {
        fail("Origin rejected", 403);
      }
      if (originHost !== req.headers.host) fail("Origin rejected", 403);
    }
  });
  app.setErrorHandler((err: Error & { statusCode?: number }, req, res) => {
    if (err instanceof ZodError)
      return res.code(400).send({
        error: err.issues[0].path.join(".") + " " + err.issues[0].message,
      });
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === "P2002") {
        const target = Array.isArray(err.meta?.target)
          ? err.meta.target.join(",")
          : String(err.meta?.target ?? "");
        const error =
          target.includes("username")
            ? "That username is already taken"
            : target.includes("email")
              ? "An account with that email already exists"
              : "Already registered, claimed or submitted";
        return res.code(409).send({ error });
      }
      if (err.code === "P2025")
        return res.code(404).send({ error: "Record not found" });
    }
    if (!err.statusCode) req.log.error(err);
    return res
      .code(err.statusCode ?? 500)
      .send({ error: err.statusCode ? err.message : "Internal server error" });
  });
  account(app);
  laps(app);
  economy(app);
  story(app);
  await multiplayer(app, now);
  return app;
}
