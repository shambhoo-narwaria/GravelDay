import { randomInt, randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import websocket from "@fastify/websocket";
import type { WebSocket } from "ws";
import { z } from "zod";
import {
  bot,
  generate,
  race,
  stage,
  rallyDate,
  verifyReplay,
  snapshot,
  mapDate,
  type Message,
  type Peer,
  type Room,
  type Result,
  type Race,
} from "@gravelday/shared";
import { current } from "../auth";
import { db } from "../db";
import { replaySchema } from "../routes/laps";
const packet = z.discriminatedUnion("type", [
  z.object({ type: z.literal("auth") }).strict(),
  z.object({ type: z.literal("queue_1v1") }).strict(),
  z.object({ type: z.literal("cancel_1v1") }).strict(),
  z.object({ type: z.literal("room_create") }).strict(),
  z
    .object({
      type: z.literal("room_join"),
      code: z.string().regex(/^[A-Z0-9]{6}$/),
    })
    .strict(),
  z.object({ type: z.literal("room_leave") }).strict(),
  z.object({ type: z.literal("room_start") }).strict(),
  z
    .object({
      type: z.literal("room_config"),
      date: mapDate,
      laps: z
        .number()
        .int()
        .refine((n) => [1, 2, 3, 5].includes(n)),
    })
    .strict(),
  z.object({ type: z.literal("state_update"), state: snapshot }).strict(),
  z.object({ type: z.literal("lap_finish"), replay: replaySchema }).strict(),
]);
type Member = {
  socket?: WebSocket;
  userId?: string;
  peer: Peer;
  room?: Lobby;
  timeout?: NodeJS.Timeout;
  laps: number;
  elapsed: number;
  skill: number;
};
type Lobby = {
  info: Room;
  drivers: Member[];
  start: number;
  results: Result[];
  ai?: Race;
  clock?: NodeJS.Timeout;
  expiry?: NodeJS.Timeout;
};
function send(m: Member, msg: Message) {
  if (m.socket?.readyState === 1) m.socket.send(JSON.stringify(msg));
}
const error = (m: Member, error: string) => send(m, { type: "error", error });
function broadcast(room: Lobby, msg: Message, except?: Member) {
  for (const driver of room.drivers) if (driver !== except) send(driver, msg);
}
function sync(room: Lobby, quick = false) {
  room.info.players = room.drivers.map((x) => x.peer);
  for (const d of room.drivers)
    send(d, {
      type: quick ? "match_found" : "room_state",
      room: room.info,
      you: d.peer.id,
    });
}
export async function multiplayer(app: FastifyInstance, now = Date.now) {
  await app.register(websocket, { options: { maxPayload: 300000 } });
  const rooms = new Map<string, Lobby>(),
    queue = new Set<Member>();
  function close(room: Lobby) {
    clearInterval(room.clock);
    clearTimeout(room.expiry);
    rooms.delete(room.info.code);
    for (const d of room.drivers) d.room = undefined;
  }
  function check(r: Lobby) {
    if (
      r.results.length &&
      r.drivers.every((d) => r.results.some((x) => x.id === d.peer.id))
    ) {
      broadcast(r, { type: "race_results", results: r.results });
      close(r);
    }
  }
  function leave(m: Member) {
    clearTimeout(m.timeout);
    queue.delete(m);
    const room = m.room;
    if (!room) return;
    m.room = undefined;
    room.drivers = room.drivers.filter((d) => d !== m);
    if (!room.drivers.some((d) => d.socket)) return close(room);
    room.info.host = room.drivers[0].peer.id;
    sync(room);
    check(room);
  }
  function add(r: Lobby, d: Member) {
    r.drivers.push(d);
    d.room = r;
    d.laps = d.elapsed = 0;
  }
  function create(m: Member) {
    const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    let code = "";
    do {
      code = Array.from(
        { length: 6 },
        () => alphabet[randomInt(alphabet.length)],
      ).join("");
    } while (rooms.has(code));
    const r: Lobby = {
      info: {
        code,
        host: m.peer.id,
        expires: now() + 840000,
        date: rallyDate(),
        laps: 1,
        players: [],
      },
      drivers: [],
      results: [],
      start: 0,
    };
    rooms.set(code, r);
    add(r, m);
    r.expiry = setTimeout(() => {
      broadcast(r, { type: "error", error: "Room expired" });
      close(r);
    }, 840000);
    return r;
  }
  function complete(r: Lobby, m: Member) {
    if (r.results.some((x) => x.id === m.peer.id)) return;
    const coins = m.userId ? Math.max(10, 60 - r.results.length * 12) : 0;
    const result = { id: m.peer.id, time: m.elapsed, coins };
    r.results.push(result);
    if (m.userId)
      void db.user
        .updateMany({
          where: { id: m.userId },
          data: { coins: { increment: coins } },
        })
        .catch((e) => app.log.error(e));
    broadcast(r, { type: "peer_finish", result });
    check(r);
  }
  function start(r: Lobby) {
    if (r.start) return;
    r.start = now() + 3000;
    broadcast(r, { type: "race_countdown", start: r.start, now: now() });
    let started = false;
    r.clock = setInterval(() => {
      const ms = now() - r.start;
      if (ms < 0) return;
      if (!started) {
        started = true;
        broadcast(r, { type: "race_start" });
      }
      const s = r.ai,
        driver = r.drivers.find((d) => d.peer.bot);
      if (!s || s.finished || !driver) return;
      while (s.tick < ms * 0.06 && !s.finished) s.step(bot(s, driver.skill));
      const { x, y, z, yaw, vx, vz, steerAngle: steer, braking: brake } = s.car;
      broadcast(r, {
        type: "peer_state",
        id: driver.peer.id,
        state: {
          tick: s.tick,
          x,
          y,
          z,
          yaw,
          vx,
          vz,
          steer,
          brake,
          handbrake: false,
          progress: s.progress,
        },
      });
      if (s.finished) {
        driver.elapsed = s.lapTimeMs;
        complete(r, driver);
      }
    }, 50);
  }
  function match(m: Member, other?: Member) {
    queue.delete(m);
    clearTimeout(m.timeout);
    const r = create(m);
    if (other) add(r, other);
    else {
      r.ai = race(generate());
      add(r, {
        peer: {
          id: "cpu",
          username: "SAM NARWARIA · BOT",
          countryCode: "IN",
          carId: 2,
          paintId: 2,
          ready: true,
          bot: true,
        },
        laps: 0,
        elapsed: 0,
        skill: m.skill,
      });
    }
    sync(r, true);
    start(r);
  }
  function handle(m: Member, p: z.infer<typeof packet>) {
    const r = m.room;
    if (p.type === "room_leave" || p.type === "cancel_1v1") return leave(m);
    if (p.type === "auth") {
      if (r) sync(r);
      return;
    }
    if (!r) {
      if (queue.has(m)) return;
      if (p.type === "queue_1v1") {
        const waiting = [...queue].find(
          (x) => !x.userId || x.userId !== m.userId,
        );
        if (waiting) return match(waiting, m);
        queue.add(m);
        send(m, { type: "queued" });
        m.timeout = setTimeout(() => {
          if (queue.has(m)) match(m);
        }, 8000);
        return;
      }
      if (p.type === "room_create") return sync(create(m));
      if (p.type === "room_join") {
        const lobby = rooms.get(p.code);
        if (
          !lobby ||
          lobby.start ||
          lobby.drivers.length >= 5 ||
          (m.userId && lobby.drivers.some((d) => d.userId === m.userId))
        )
          return error(m, "Room unavailable or full");
        add(lobby, m);
        return sync(lobby);
      }
      return;
    }
    if (p.type === "room_config" || p.type === "room_start") {
      if (r.info.host !== m.peer.id || r.start)
        return error(m, "Only the host can change this room");
      if (p.type === "room_config") {
        r.info.date = p.date;
        r.info.laps = p.laps;
        return sync(r);
      }
      if (r.drivers.length < 2) return error(m, "Waiting for a second driver");
      start(r);
      return;
    }
    if (!r.start || now() < r.start || m.laps >= r.info.laps) return;
    if (p.type === "state_update")
      broadcast(r, { type: "peer_state", state: p.state, id: m.peer.id }, m);
    if (p.type === "lap_finish") {
      const x = p.replay;
      if (
        x.stageDate !== r.info.date ||
        m.elapsed + x.claimedTimeMs > now() - r.start + 350 ||
        !verifyReplay(x).verified
      )
        return error(m, "Invalid lap");
      m.laps++;
      m.elapsed += x.claimedTimeMs;
      if (m.laps === r.info.laps) complete(r, m);
    }
  }
  app.get("/ws", { websocket: true }, (socket, req) => {
    const member: Member = {
      socket,
      peer: {
        id: randomUUID(),
        username: "Guest " + randomInt(1000, 9999),
        countryCode: "",
        carId: 0,
        paintId: 1,
        ready: true,
      },
      laps: 0,
      elapsed: 0,
      skill: 0.52,
    };
    const ready = current(req).then(async (user) => {
      if (!user) return;
      member.userId = user.id;
      Object.assign(member.peer, {
        username: user.username,
        countryCode: user.countryCode,
        carId: user.activeCarId,
        paintId: user.activePaintId,
      });
      const best = await db.lapRecord.findFirst({
        where: { userId: user.id, stageDate: rallyDate() },
        orderBy: { lapTimeMs: "asc" },
      });
      if (best)
        member.skill = Math.max(
          0.2,
          Math.min(1, (85000 - best.lapTimeMs) / 38000),
        );
    });
    let windowStart = now(),
      count = 0;
    socket.on("message", async (data) => {
      if (now() - windowStart > 1000) {
        count = 0;
        windowStart = now();
      }
      if (++count > 45) {
        socket.close(1008);
        return;
      }
      try {
        const p = packet.parse(JSON.parse(data.toString()));
        await ready;
        if (socket.readyState === 1) handle(member, p);
      } catch {
        error(member, "Invalid message");
      }
    });
    socket.on("close", () => leave(member));
  });
  app.addHook("onClose", async () => {
    for (const r of rooms.values()) close(r);
    for (const m of queue) leave(m);
  });
}
