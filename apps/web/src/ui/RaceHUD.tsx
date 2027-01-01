import { DrivingActions, compactDrivingView } from "./DrivingActions";
import { DrivePanel, Instruments } from "./DrivePanel";
import { MoodSelector } from "./MoodSelector";
import { t as tr } from "../i18n";
import {
  Camera,
  RotateCcw,
  SlidersHorizontal,
  Pause,
  Home,
} from "lucide-react";
import { gearLabel, lapTime, sliders, ranked, GATES } from "@gravelday/shared";
import { game as g, ghost } from "../store";
import { online } from "../api/online";
import { MapPath } from "./common";
import { Results } from "./Challenge";
import { CoDriver, Progress } from "./CoDriver";
import { Fullscreen, RotateTip, TouchControls } from "./TouchControls";
import { cameras } from "../engine/CameraRig";
function Tuning() {
  const t = g.sim.tuning,
    c = g.sim.car;
  return (
    <div className="shade">
      <section
        className="panel drive-dialog"
        role="dialog"
        aria-label="Practice tuning"
      >
        <div className="drive-header">
          <div>
            <h3>{tr("Unranked test laps")}</h3>
            <div className="section">UNRANKED • {g.track.name}</div>
          </div>
          <button
            className="red"
            onClick={() => {
              g.driveOpen = false;
              g.action("Escape");
            }}
          >
            Drive
          </button>
        </div>
        <DrivePanel practice />
        <small>
          Gear {gearLabel(c.gear)} · Slip {c.slipAngleDeg.toFixed()}° · Forward{" "}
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
      </section>
    </div>
  );
}
export function RaceHUD() {
  const { sim: s } = g,
    c = s.car,
    d = ghost.delta;
  const compact = compactDrivingView();
  function openTuning() {
    g.tuning = true;
    g.driveOpen = true;
    g.paused = true;
    g.input.clear();
    g.configure(g.drive);
  }
  const multi = online((s) => s.racing);
  if (multi && g.mode === "finish") return null;
  if (g.mode === "finish") return <Results />;
  if (g.paused && g.driveOpen && g.tuning && !multi) return <Tuning />;
  if (g.paused)
    return (
      <section className="shade">
        <div className="panel finish">
          <span className="tag">{g.tuning ? "Unranked" : g.track.name}</span>
          <h2>{tr("Paused")}</h2>
          <strong>{lapTime(s.lapTimeMs)}</strong>
          <MoodSelector />
          <button className="red" onClick={() => g.action("Escape")}>
            {tr("Resume")}
          </button>
          <button onClick={() => g.action("KeyP")}>
            <Camera />
            Photo mode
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
    <div
      style={{ "--scale": g.settings.size / 100 } as React.CSSProperties}
      className={
        "hud" +
        (compact ? " compact-drive" : "") +
        (g.settings.showTouch ? " touch" : "") +
        (g.settings.dedicatedHB ? " has-hb" : "") +
        (g.settings.leftHanded ? " left-handed" : "") +
        (g.manual ? " manual" : "")
      }
    >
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
        {!compact && (
          <nav>
            <Fullscreen />
            {!multi && (
              <button title="Tuning" onClick={openTuning}>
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
        )}
      </div>
      <div className="stage-caption">
        <b>{g.track.name}</b>
        <span>{g.track.tagline}</span>
      </div>
      {compact ? (
        <DrivingActions multiplayer={multi} tune={openTuning} />
      ) : (
        <MoodSelector compact />
      )}
      {!g.tuning && <MapPath live />}
      {(g.countdown > 0 || s.tick < 32) && (
        <div className="count">{Math.ceil(g.countdown / 60) || "GO!"}</div>
      )}
      <Instruments compact={compact} data={s.telemetry} />
      {g.settings.showTouch && (
        <>
          <RotateTip />
          <TouchControls />
        </>
      )}
    </div>
  );
}
