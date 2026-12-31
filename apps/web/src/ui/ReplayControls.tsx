import { MoodSelector } from "./MoodSelector";
import { t as tr } from "../i18n";
import { useEffect, useState } from "react";
import {
  stage,
  PHYSICS_VERSION,
  lapTime,
  cars,
  type Replay,
} from "@gravelday/shared";
import { game as g, ghost, ui, modal, recorder, toast } from "../store";
import { listClips, type Clip } from "../storage/clips";
import { cameras } from "../engine/CameraRig";
import { Modal } from "./common";
export function watch(r: Replay, tuning?: Clip["tuning"]) {
  if (r.physicsVersion !== PHYSICS_VERSION)
    return toast("Older physics version · choose a new lap");
  ghost.selected = undefined;
  g.tuning = !!tuning;
  g.history = tuning ?? {};
  g.start(stage(r.stageDate), r);
  if (tuning && tuning[0]) Object.assign(g.sim.tuning, tuning[0]);
  g.equip(r.carId, r.paintId);
  modal();
}
export function raceGhost(r: Replay) {
  if (r.physicsVersion !== PHYSICS_VERSION)
    return toast("Older physics version · choose a new lap");
  recorder.stop();
  recorder.pending = undefined;
  restore();
  g.tuning = false;
  ghost.selected = r;
  g.start(stage(r.stageDate));
  modal();
}
function restore() {
  const m = ui.getState().me;
  g.equip(m?.activeCarId ?? 0, m?.activePaintId ?? 1);
}
export function MyClips() {
  const [clips, set] = useState<Clip[]>();
  useEffect(() => {
    listClips()
      .then(set)
      .catch(() => toast("Local storage unavailable"));
  }, []);
  return (
    <Modal title="My clips">
      <p>Your last 12 laps on this device. Replay a lap to export video.</p>
      {clips?.length === 0 && <h3>Finish a lap to save your first replay</h3>}
      {clips?.map((c) => (
        <div key={c.id} className="line">
          <div>
            {stage(c.stageDate).name} · {lapTime(c.lapTimeMs)}
            <p>
              {c.stageDate} · {cars[c.carId]} {c.tuning ? "· Unranked" : ""}
            </p>
          </div>
          {c.replayPayload.physicsVersion !== PHYSICS_VERSION ? (
            <small>Older physics · playback unavailable</small>
          ) : (
            <button onClick={() => watch(c.replayPayload, c.tuning)}>
              {tr("Replay")}
            </button>
          )}
        </div>
      ))}
    </Modal>
  );
}
function Timeline() {
  const [drag, setDrag] = useState<number | null>(null);
  const value = drag ?? g.sim.tick;
  const apply = (tick: number) => {
    g.seek(tick);
    setDrag(null);
  };
  return (
    <div className="timeline" dir="ltr">
      <span>{lapTime(Math.round((value * 1000) / 60))}</span>
      <input
        type="range"
        min={0}
        max={g.frames.length}
        disabled={recorder.active}
        value={value}
        aria-label={tr("Replay")}
        onChange={(e) => setDrag(+e.target.value)}
        onPointerUp={(e) => apply(+e.currentTarget.value)}
        onPointerCancel={() => setDrag(null)}
        onKeyUp={(e) => apply(+e.currentTarget.value)}
      />
      <span>{lapTime(g.replay!.claimedTimeMs)}</span>
    </div>
  );
}
export function ReplayControls() {
  const hidden = ui((s) => s.hidden),
    [sound, set] = useState(true);
  const restart = () => {
    recorder.stop();
    g.action("KeyR");
  };
  function record(vertical = false, scale = 1) {
    if (g.sim.finished) restart();
    g.paused = false;
    recorder.record(vertical, scale, sound);
  }
  useEffect(() => {
    const show = () => {
      if (ui.getState().hidden) ui.setState({ hidden: false });
    };
    window.addEventListener("pointermove", show);
    window.addEventListener("pointerdown", show);
    return () => {
      window.removeEventListener("pointermove", show);
      window.removeEventListener("pointerdown", show);
    };
  }, []);
  if (hidden && !recorder.pending) return null;
  return (
    <div className="replay">
      <div className="top">
        <span className="timer">{lapTime(g.sim.lapTimeMs)}</span>
        <div className="stage-caption">
          <b>{g.track.name}</b>
          <span>{g.track.tagline}</span>
        </div>
        <button
          onClick={() => {
            recorder.stop();
            recorder.pending = undefined;
            restore();
            g.home();
          }}
        >
          {tr("Exit")}
        </button>
      </div>
      <MoodSelector compact />
      <div className="replay-bar">
        <Timeline />
        <div className="row">
          <button onClick={g.sim.finished ? restart : () => g.action("Space")}>
            {g.sim.finished ? "Play again" : tr(g.paused ? "Play" : "Pause")}
          </button>
          <button onClick={restart}>{tr("Restart")}</button>
          {[0.25, 0.5, 1].map((v) => (
            <button
              key={v}
              className={v === g.speed ? "active" : ""}
              onClick={() => (g.speed = v)}
            >
              {v}×
            </button>
          ))}
          <button
            onClick={() => {
              ghost.enabled = !ghost.enabled;
              ghost.reset();
              ghost.seek();
            }}
            className={ghost.enabled ? "active" : ""}
          >
            + My best
          </button>
          {!g.tuning && (
            <button onClick={() => raceGhost(g.replay!)}>
              Race this ghost
            </button>
          )}
        </div>
        <div className="row">
          {cameras.map((c, i) => (
            <button
              key={c}
              title={c}
              className={i === g.cam ? "active" : ""}
              onClick={() => (g.cam = i)}
            >
              {i + 1}
            </button>
          ))}
          {cameras[g.cam]}{" "}
          <button onClick={() => g.action("KeyH")}>Hide (H)</button>
        </div>
        <div className="row">
          {recorder.pending ? (
            <>
              <button className="red" onClick={() => void recorder.share()}>
                {tr("Share clip")}
              </button>
              <button onClick={() => recorder.download()}>
                {tr("Download")}
              </button>
              <button
                onClick={() => {
                  recorder.pending = undefined;
                }}
              >
                {tr("Close")}
              </button>
            </>
          ) : recorder.active ? (
            <button className="red" onClick={() => recorder.stop()}>
              ● Stop ·{" "}
              {((performance.now() - recorder.start) / 1000).toFixed(1)}s
            </button>
          ) : (
            <>
              <button className="red" onClick={() => record()}>
                Clip it
              </button>
              <button onClick={() => record(true)}>Vertical 9:16</button>
              <button onClick={() => record(false, 2)}>Clip 4K</button>
              <label>
                <input
                  type="checkbox"
                  checked={sound}
                  onChange={(e) => set(e.target.checked)}
                />{" "}
                Record with sound
              </label>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
