import { t as tr } from "../i18n";
import { useState, useEffect } from "react";
import { stage, archive, cars, lapTime } from "@gravelday/shared";
import { online, connect, send, leave } from "../api/online";
import { game, modal, toast } from "../store";
import { Remaining } from "./Economy";
import { Modal } from "./common";
export function Online({ quick }: { quick: boolean }) {
  const { room: r, you, queued } = online(),
    [code, C] = useState("");
  useEffect(
    () => () => {
      if (!online.getState().racing) leave();
    },
    [],
  );
  if (quick)
    return (
      <Modal title="Online">
        <h3>One lap • Head to head</h3>
        <p>
          Race another driver on today's stage. A bot joins after eight seconds
          if no opponent is available.
        </p>
        {queued ? (
          <>
            <p>Finding a driver…</p>
            <button onClick={leave}>Cancel</button>
          </>
        ) : (
          <button className="red" onClick={() => connect("queue_1v1")}>
            {tr("Quick match")}
          </button>
        )}
      </Modal>
    );
  if (!r)
    return (
      <Modal title="Friends">
        <button className="red" onClick={() => connect("room_create")}>
          {tr("Host a race")}
        </button>
        <label>
          Room code
          <input
            maxLength={6}
            value={code}
            onChange={(e) => C(e.target.value.toUpperCase())}
          />
        </label>
        <button
          disabled={code.length !== 6}
          onClick={() => connect("room_join", code)}
        >
          {tr("Join race")}
        </button>
      </Modal>
    );
  const host = r.host === you;
  return (
    <Modal title={"Room " + r.code}>
      <div className="line">
        <Remaining end={r.expires} />
        <button
          onClick={() =>
            !navigator.clipboard
              ? toast("Share code " + r.code)
              : navigator.clipboard
                  .writeText(location.origin + "/?room=" + r.code)
                  .then(() => toast("Link copied"))
                  .catch(() => toast("Share code " + r.code))
          }
        >
          Copy invite
        </button>
      </div>
      <label>
        Map
        <select
          disabled={!host}
          value={r.date}
          onChange={(e) =>
            send("room_config", { date: e.target.value, laps: r.laps })
          }
        >
          {[stage(), ...archive()].map((a) => (
            <option key={a.date} value={a.date}>
              {a.date} • {a.name}
            </option>
          ))}
        </select>
      </label>
      <div className="row">
        Laps{" "}
        {[1, 2, 3, 5].map((laps) => (
          <button
            key={laps}
            disabled={!host}
            className={r.laps === laps ? "active" : ""}
            onClick={() => send("room_config", { date: r.date, laps })}
          >
            {laps}
          </button>
        ))}
      </div>
      {Array.from({ length: 5 }, (_, i) => {
        const d = r.players[i];
        return (
          <div key={i} className="line">
            {d ? (
              <>
                <b>
                  {d.username} · {d.id === you ? "YOU" : "FRIEND"}
                </b>
                {cars[d.carId]} · Ready
              </>
            ) : (
              <p>Open slot · +1 can join</p>
            )}
          </div>
        );
      })}
      {host && (
        <button
          className="red"
          disabled={r.players.length < 2}
          onClick={() => send("room_start")}
        >
          Start race
        </button>
      )}
      <button onClick={leave}>Leave</button>
    </Modal>
  );
}
export function Position() {
  const s = online();
  if (!s.racing || !s.room) return null;
  if (game.mode === "finish")
    return (
      <div className="shade">
        <div className="panel">
          <h2>{s.complete ? "Results" : "Waiting for drivers"}</h2>
          {s.results.map((r, i) => (
            <div key={r.id} className="line">
              #{i + 1} {s.room?.players.find((x) => x.id === r.id)?.username}{" "}
              <b>
                {lapTime(r.time)} • +{r.coins}
              </b>
            </div>
          ))}
          <button onClick={leave}>{tr("Main menu")}</button>
        </div>
      </div>
    );
  return (
    <button className="position" onClick={leave}>
      P{s.rank} / {s.room.players.length} • Lap {s.lap}/{s.room.laps} · Leave
    </button>
  );
}
