import { test, expect } from "vitest";
import type { WebSocket } from "ws";
import type { Message } from "@gravelday/shared";
import { build } from "../src/app";
import { drive } from "./fixtures";
function client(socket: WebSocket) {
  const list: Message[] = [];
  socket.on("message", (d) => list.push(JSON.parse(d.toString())));
  return {
    send: (type: string, fields: object = {}) =>
      socket.send(JSON.stringify({ type, ...fields })),
    wait: async (type: Message["type"]) => {
      const end = Date.now() + 11000;
      while (Date.now() < end) {
        const i = list.findIndex((p) => p.type === type);
        if (i !== -1) return list.splice(i, 1)[0];
        await new Promise((r) => setTimeout(r, 15));
      }
      throw Error("Missing " + type + JSON.stringify(list));
    },
    close: () => socket.close(),
  };
}
test("three clients race and finish", async () => {
  let now = Date.now();
  const app = await build(() => now);
  await app.ready();
  const players = await Promise.all(
    [0, 1, 2].map(async () => client(await app.injectWS("/ws"))),
  );
  const [a, b, c] = players;
  a.send("room_create");
  const msg = await a.wait("room_state");
  if (msg.type !== "room_state") throw Error();
  const { code } = msg.room;
  expect(code).toMatch(/^[A-Z0-9]{6}$/);
  for (const p of [b, c]) {
    p.send("room_join", { code });
    await p.wait("room_state");
  }
  a.send("room_start");
  await b.wait("race_countdown");
  now += 3100;
  await c.wait("race_start");
  a.send("state_update", {
    state: {
      tick: 3,
      x: 1,
      y: 0,
      z: 0,
      yaw: 0,
      vx: 4,
      vz: 1,
      steer: 0,
      handbrake: false,
      brake: false,
      progress: 0.1,
    },
  });
  expect(await b.wait("peer_state")).toMatchObject({ state: { x: 1 } });
  now += 100000;
  const replay = drive();
  for (const p of players) p.send("lap_finish", { replay });
  expect(await c.wait("race_results")).toMatchObject({
    results: [{ coins: 0 }, { coins: 0 }, { coins: 0 }],
  });
  players.forEach((p) => p.close());
  await app.close();
}, 20000);
test("quick match uses an identified server bot after 8 seconds", async () => {
  const app = await build();
  await app.ready();
  const p = client(await app.injectWS("/ws"));
  const t = Date.now();
  p.send("queue_1v1");
  await p.wait("queued");
  const m = await p.wait("match_found");
  expect(Date.now() - t).toBeGreaterThanOrEqual(7950);
  expect(m).toMatchObject({
    room: { players: [{ ready: true }, { bot: true }] },
  });
  p.close();
  await app.close();
}, 18000);
