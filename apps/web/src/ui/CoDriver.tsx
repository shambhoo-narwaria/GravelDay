import {
  ArrowUpLeft,
  CornerUpLeft,
  RotateCcw,
  Zap,
  FlagTriangleRight,
  CheckCheck,
  AlertTriangle,
} from "lucide-react";
import { upcoming, GATES, lapTime, clamp } from "@gravelday/shared";
import { game as g, ghost } from "../store";
import { online } from "../api/online";
import { t } from "../i18n";
import { signed } from "./Challenge";
export function Progress() {
  const { sim: s, stats } = g;
  return (
    <div dir="ltr" className="race-line">
      {Array.from({ length: GATES }, (_, i) => (
        <i key={i} className={stats.sectors[i]?.clean ? "clean" : ""}>
          <b
            style={{
              transform:
                "scaleX(" +
                clamp(Math.max(s.checkpoint, s.progress * GATES) - i, 0, 1) +
                ")",
            }}
          />
        </i>
      ))}
    </div>
  );
}
export function CoDriver() {
  const { sim: s, stats, settings: o, track } = g;
  const e = stats.event,
    dist = s.progress * track.length;
  const note = upcoming(g.notes, dist, s.car.forwardSpeedKmh);
  const goal = online.getState().racing ? undefined : ghost.reference;
  const label = !ghost.selected
    ? "Personal best"
    : (g.targets.find((x) => x.replay === ghost.selected)?.name ?? "Ghost");
  const reverse =
    s.progress < -0.005 ||
    s.car.forwardSpeedKmh < -8 ||
    (s.car.forwardSpeedKmh > 12 &&
      Math.cos(
        s.car.yaw -
          track.points[
            ((Math.round(s.progress * track.points.length) %
              track.points.length) +
              track.points.length) %
              track.points.length
          ].h,
      ) < -0.3);
  if (g.tuning || !o.guidance) return null;
  const split =
    e && goal && e.type !== "drift"
      ? Math.round((e.tick * 1000) / 60) - ghost.gates[e.gate - 1]
      : undefined;
  const cue = reverse
    ? "Wrong way"
    : s.surface === "offtrack"
      ? "Off track"
      : undefined;
  const arrow = note?.sharp ? <CornerUpLeft /> : <ArrowUpLeft />;
  return (
    <>
      {g.countdown > 0 && (
        <div className="launch-tip">
          {goal && (
            <span>
              {t(label)} <b dir="ltr">{lapTime(goal.claimedTimeMs)}</b>
            </span>
          )}
          {!g.input.mobile && (
            <span>
              <kbd>W</kbd> {t("Gas")} <kbd>A</kbd>
              <kbd>D</kbd> {t("Steering")} <kbd>S</kbd> {t("Brake")}
            </span>
          )}
        </div>
      )}
      {!g.countdown && s.tick >= 32 && (
        <>
          <div className="callouts">
            {cue ? (
              <div className="turn danger">
                {reverse ? <RotateCcw /> : <AlertTriangle />}
                {t(cue)}
              </div>
            ) : track.length - dist < 65 ? (
              <div className="turn">
                <FlagTriangleRight />
                {Math.max(0, Math.round(track.length - dist))} M
              </div>
            ) : (
              note && (
                <div
                  className={"turn " + (note.sharp ? "tight" : "")}
                  title={note.sharp ? t("Sharper turn") : undefined}
                >
                  <span style={{ transform: note.right ? "scaleX(-1)" : "" }}>
                    {arrow}
                  </span>
                  {note.metres} M
                </div>
              )
            )}
          </div>
          {!cue && e && s.tick - e.tick < 76 && (
            <div
              key={e.tick}
              className={"callout " + (o.reducedMotion ? "still" : "")}
            >
              {e.type === "drift" ? (
                <>
                  <Zap />
                  {t("Drift")} · {e.value} M
                </>
              ) : e.type === "clean" ? (
                <>
                  <CheckCheck />
                  {t("Clean")} ×{e.value}
                </>
              ) : (
                <>
                  {t("Gate")} {e.gate}
                </>
              )}
              {split !== undefined && (
                <strong dir="ltr" className={split <= 0 ? "gain" : "loss"}>
                  {signed(split)}
                </strong>
              )}
            </div>
          )}
        </>
      )}
    </>
  );
}
