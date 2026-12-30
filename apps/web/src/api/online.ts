import { create } from "zustand";
import {
  stage,
  type Room,
  type Message,
  type Result,
  type Replay,
} from "@gravelday/shared";
import { game, ghost, modal, toast, ui } from "../store";
import { RemoteCars } from "../engine/RemoteCars";
import { refresh } from "./client";
type Online = {
  room?: Room;
  you: string;
  queued: boolean;
  racing: boolean;
  lap: number;
  rank: number;
  results: Result[];
  complete: boolean;
};
const initial: Online = {
  you: "",
  queued: false,
  racing: false,
  lap: 1,
  rank: 1,
  results: [],
  complete: false,
};
export const online = create(() => initial);
let socket: WebSocket | undefined,
  remote: RemoteCars | undefined,
  total = 0;
export function send(type: string, data: object = {}) {
  if (socket?.readyState === 1) socket.send(JSON.stringify({ type, ...data }));
}
export function leave() {
  send("room_leave");
  socket?.close();
  socket = undefined;
  remote?.dispose();
  remote = undefined;
  if (online.getState().racing) {
    game.home();
    void refresh().catch(() => {});
  }
  online.setState(initial, true);
  modal();
}
export function connect(type: string, code?: string) {
  socket?.close();
  const ws = (socket = new WebSocket(
    (location.protocol === "https:" ? "wss://" : "ws://") +
      location.host +
      "/ws",
  ));
  ws.onopen = () => {
    send("auth");
    send(type, { code });
  };
  ws.onclose = () => {
    if (socket === ws) {
      toast("Room disconnected");
      leave();
    }
  };
  ws.onmessage = (e) => {
    if (socket !== ws) return;
    const p = JSON.parse(e.data) as Message;
    const s = online.getState();
    switch (p.type) {
      case "queued":
        online.setState({ queued: true });
        break;
      case "error":
        toast(p.error);
        if (p.error === "Room expired" || p.error === "Invalid lap") leave();
        break;
      case "match_found":
      case "room_state":
        online.setState({ room: p.room, you: p.you, queued: false });
        break;
      case "race_countdown": {
        if (!s.room) return;
        const before = performance.now();
        modal();
        ghost.selected = undefined;
        game.tuning = false;
        game.start(stage(s.room.date));
        if (ghost.model) ghost.model.root.visible = false;
        total = 0;
        remote = new RemoteCars(
          game,
          s.room.players.filter((x) => x.id !== s.you),
        );
        game.countdown = Math.max(
          1,
          Math.round((p.start - p.now - (performance.now() - before)) * 0.06),
        );
        online.setState({ racing: true });
        break;
      }
      case "race_start":
        if (game.countdown > 0) game.countdown = 0;
        break;
      case "peer_state":
        remote?.cars.get(p.id)?.push(p.state);
        break;
      case "peer_finish":
        online.setState({ results: [...s.results, p.result] });
        break;
      case "race_results":
        online.setState({ results: p.results, complete: true });
        break;
    }
  };
}
export function onlineStep() {
  if (!remote) {
    ghost.step();
    return;
  }
  const s = game.sim,
    c = s.car,
    { lap } = online.getState();
  if (s.tick % 3) return;
  const progress = lap - 1 + s.progress;
  send("state_update", {
    state: {
      tick: s.tick + total,
      x: c.x,
      y: c.y,
      z: c.z,
      yaw: c.yaw,
      vx: c.vx,
      vz: c.vz,
      steer: c.steerAngle,
      brake: c.braking,
      handbrake: !!game.frames.at(-1)?.handbrake,
      progress,
    },
  });
  online.setState({
    rank:
      1 +
      [...remote.cars.values()].filter(
        (d) => (d.frames.at(-1)?.progress ?? 0) > progress,
      ).length,
  });
}
export function onlineFinish(r: Replay) {
  const s = online.getState();
  if (!s.racing) return;
  send("lap_finish", { replay: r });
  if (s.room && s.lap < s.room.laps) {
    total += r.tickCount;
    online.setState({ lap: s.lap + 1 });
    game.start();
    game.countdown = 0;
  }
}
export function onlineDraw() {
  remote?.draw();
}
export function invite() {
  const code = new URLSearchParams(location.search).get("room")?.toUpperCase();
  if (code && /^[A-Z0-9]{6}$/.test(code)) {
    modal("Friends");
    connect("room_join", code);
    history.replaceState(null, "", location.pathname);
  }
}
