import { t as tr } from "../i18n";
import {
  Camera,
  RotateCcw,
  SlidersHorizontal,
  Pause,
  Home,
} from "lucide-react";
import { lapTime, sliders, ranked, GATES } from "@gravelday/shared";
import { game as g, ghost } from "../store";
import { online } from "../api/online";
import { MapPath } from "./common";
import { Results } from "./Challenge";
import { CoDriver, Progress } from "./CoDriver";
import { cameras } from "../engine/CameraRig";
function Tuning() {
  const t = g.sim.tuning,
    c = g.sim.car;
  return (
    <aside className="tuning panel">
      <h3>{tr("Unranked test laps")}</h3>
      <small>
        Gear {c.gear || "R"} · Slip {c.slipAngleDeg.toFixed()}° · Forward{" "}
        {c.forwardSpeedKmh.toFixed()} km/h
      </small>
      {sliders.map(([key, label, min, max, desc]) => (
        <label key={key}>
          {label} <b>{t[key].toFixed(2)}</b>
          <input
            aria-label={label}
            type="range"
            min={min}
            max={max}
            step=".05"
            value={t[key]}
            onChange={(e) => {
              t[key] = +e.target.value;
              g.history[g.sim.tick] = { ...t };
              g.update();
            }}
          />
          <small>{desc}</small>
        </label>
      ))}
      <div className="row">
        <button
          onClick={() => {
            Object.assign(t, ranked);
            g.history[g.sim.tick] = { ...t };
          }}
        >
          {tr("Reset")}
        </button>
        <button
          className="red"
          onClick={() => {
            g.tuning = false;
            g.start(g.track, undefined, true);
          }}
        >
          {tr("Exit tuning")}
        </button>
      </div>
    </aside>
  );
}
function Touch({ name, code }: { name: string; code: string }) {
  return (
    <button
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        g.input.keys.add(code);
      }}
      onLostPointerCapture={() => g.input.keys.delete(code)}
    >
      {tr(name)}
    </button>
  );
}
export function RaceHUD() {
  const { sim: s } = g,
    c = s.car,
    d = ghost.delta;
  const multi = online((s) => s.racing);
  if (multi && g.mode === "finish") return null;
  if (g.mode === "finish") return <Results />;
  if (g.paused)
    return (
      <section className="shade">
        <div className="panel finish">
          <span className="tag">{g.tuning ? "Unranked" : g.track.name}</span>
          <h2>{tr("Paused")}</h2>
          <strong>{lapTime(s.lapTimeMs)}</strong>
          <button className="red" onClick={() => g.action("Escape")}>
            {tr("Resume")}
          </button>
          <button onClick={() => g.action("KeyR")}>
            <RotateCcw />
            {tr("Retry")}
          </button>
          <button
            onClick={() => {
              ghost.selected = undefined;
              g.home();
            }}
          >
            <Home />
            {tr("Main menu")}
          </button>
        </div>
      </section>
    );
  return (
    <div className="hud">
      <Progress />
      <CoDriver />
      <div className="top">
        <div>
          <div className="timer">{lapTime(s.lapTimeMs)}</div>
          <div className="section">
            {g.tuning || g.custom ? "UNRANKED • " : ""}
            {tr("Gates")} {s.checkpoint} / {GATES}{" "}
            {d !== undefined && (
              <b style={{ color: d <= 0 ? "#34efaa" : "#ff6252" }}>
                {d > 0 ? "+" : ""}
                {d.toFixed(3)}s
              </b>
            )}
          </div>
        </div>
        <nav>
          {!multi && (
            <button
              title="Tuning"
              onClick={() => {
                g.tuning = true;
                g.update();
              }}
            >
              <SlidersHorizontal />
              <span>{tr("Tuning")}</span>
            </button>
          )}
          <button aria-label="Camera" onClick={() => g.action("KeyC")}>
            <Camera />
            <span>{cameras[g.cam]}</span>
          </button>
          {!multi && (
            <>
              <button title="Restart" onClick={() => g.action("KeyR")}>
                <RotateCcw />
              </button>
              <button title="Pause" onClick={() => g.action("Escape")}>
                <Pause />
              </button>
            </>
          )}
        </nav>
      </div>
      {!g.tuning && <MapPath live />}
      {(g.countdown > 0 || s.tick < 32) && (
        <div className="count">{Math.ceil(g.countdown / 60) || "GO!"}</div>
      )}
      <div className="speed">
        <span>{Math.abs(c.forwardSpeedKmh).toFixed()}</span> KM/H{" "}
        <b>{c.gear || "R"}</b>
        <div className="rev">
          <i style={{ width: c.rpm / 80 + "%" }} />
        </div>
        <small>SLIP {Math.abs(c.slipAngleDeg).toFixed()}°</small>
      </div>
      {g.input.mobile && (
        <div className="pedals" style={{ fontSize: g.settings.size + "%" }}>
          <div>
            {!g.settings.tilt && (
              <>
                <Touch code="KeyA" name="◀" />
                <Touch code="KeyD" name="▶" />
              </>
            )}
          </div>
          <div>
            <Touch code="KeyS" name="Brake" />
            <Touch code="KeyW" name="Gas" />
          </div>
        </div>
      )}
      {g.tuning && <Tuning />}
    </div>
  );
}
