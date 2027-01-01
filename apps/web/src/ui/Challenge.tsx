import { useState, type CSSProperties } from "react";
import {
  Award,
  Check,
  ChevronRight,
  Flag,
  Home,
  Play,
  RotateCcw,
  Share2,
  Trophy,
  Timer,
} from "lucide-react";
import { lapTime, earned, GATES, medals, type Target } from "@gravelday/shared";
import { best } from "../engine/GhostManager";
import { game as g, ghost, ui, modal, toast } from "../store";
import { raceGhost, watch } from "./ReplayControls";
import { Modal } from "./common";
import { t } from "../i18n";
const colors = ["#efa46b", "#d4e3f6", "#ffca38"];
export function signed(ms: number) {
  return (
    (ms < 0 ? "−" : ms > 0 ? "+" : "") + (Math.abs(ms) / 1000).toFixed(3) + "s"
  );
}
function chase(target: Target) {
  ghost.selected = target.replay;
  g.tuning = false;
  modal();
  g.start(g.track, undefined, g.mode === "finish");
}
export function PaceButton() {
  const pb = best(g.track.date);
  const count = pb ? earned(g.targets, pb.claimedTimeMs) : 0;
  return (
    <button
      className="pace-link"
      onClick={() => modal("Pace cars")}
      aria-label={t("Pace cars")}
    >
      <span className="medal-dots" dir="ltr">
        {colors.map((color, i) => (
          <i
            key={color}
            style={{ color, background: i < count ? color : undefined }}
          >
            {i < count && <Check />}
          </i>
        ))}
      </span>
      {t("Pace cars")}
      <ChevronRight />
    </button>
  );
}
export function PaceCars() {
  const pb = best(g.track.date);
  return (
    <Modal title="Pace cars">
      <p>
        {t(
          "Follow a pace car to beat its time and earn a medal. Cars pass through each other.",
        )}
      </p>
      {g.targets.map((target, i) => (
        <div className="pace-entry" key={target.name}>
          <Award style={{ color: colors[i] }} size={34} />
          <div>
            <strong>{t(target.name)}</strong>
            <div dir="ltr" className="mono">
              {lapTime(target.ms)}
            </div>
          </div>
          {pb && pb.claimedTimeMs <= target.ms && <Check color="#58f3aa" />}
          <button
            onClick={() => chase(target)}
            aria-label={t("Race") + " " + t(target.name)}
          >
            {t("Race")}
            <ChevronRight />
          </button>
        </div>
      ))}
      {pb && (
        <button className="red" onClick={() => raceGhost(pb)}>
          {t("Personal best")} · {lapTime(pb.claimedTimeMs)}
        </button>
      )}
    </Modal>
  );
}
function Badge({ level }: { level: number }) {
  const tone = colors[level - 1] ?? "#f9f3e4";
  return (
    <div className="prize" style={{ color: tone }} aria-hidden="true">
      <svg viewBox="0 0 110 116">
        <path
          d="M26 63 8 105l21-5 10 14 17-42 14 42 11-14 21 5-18-42Z"
          fill="#f23c29"
          stroke="#120e1b"
          strokeWidth="4"
        />
        <path
          d="M35 78 24 105M76 78l12 27"
          fill="none"
          stroke="#ffc4a0"
          strokeWidth="4"
        />
        <path
          d="m55 3 31 11 17 28-6 31-24 19H37L13 73 7 42l17-28Z"
          fill="currentColor"
          stroke="#151221"
          strokeWidth="5"
        />
        <circle cx="55" cy="48" r="34" fill="#211b29" />
        <path
          d="M28 33 47 15h17l11 5"
          fill="none"
          stroke="#ffffff95"
          strokeWidth="3"
        />
      </svg>
      <Trophy />
    </div>
  );
}
function Celebration() {
  return (
    <div className="salute" aria-hidden="true">
      {Array.from({ length: 35 }, (_, i) => (
        <i
          key={i}
          style={
            {
              "--x": ((i * 41) % 101) + "vw",
              "--y": -12 - (i % 6) * 4 + "vh",
              "--delay": ((i * 11) % 23) * 0.028 + "s",
              "--hue": ["#ffcf3f", "#fa4334", "#fcfcf2", "#4af7be"][i % 4],
              "--drift": (i % 2 ? 1 : -1) * (3 + (i % 12)) + "vw",
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}
function Splits() {
  const ref = ghost.reference,
    rows = g.stats.sectors;
  function review(i: number) {
    const start = Math.max(0, (rows[i - 1]?.tick ?? 0) - 60);
    watch(g.lastReplay!, g.tuning ? g.history : undefined);
    g.seek(start);
  }
  const label = !ghost.selected
    ? "Personal best"
    : (g.targets.find((x) => x.replay === ghost.selected)?.name ?? "Ghost");
  return (
    <Modal title="Split times">
      <div className="split-table">
        <b>{t("Gate")}</b>
        <b>{t("Split times")}</b>
        <b>{ref ? "Δ " + t(label) : t("Clean")}</b>
        <span />
        {rows.map((s, i) => {
          const vs = ref
            ? s.ms - (ghost.gates[i] - (ghost.gates[i - 1] ?? 0))
            : null;
          return (
            <div key={i} className="split-row">
              <b>
                {String(i + 1).padStart(2, "0")} {s.clean ? "✓" : ""}
              </b>
              <span dir="ltr">{lapTime(s.ms)}</span>
              <span
                dir="ltr"
                className={vs === null ? "" : vs <= 0 ? "gain" : "loss"}
              >
                {vs === null ? (s.clean ? "✓" : "—") : signed(vs)}
              </span>
              {!g.custom && (
                <button
                  title={t("Replay") + " · " + t("Gate") + " " + (i + 1)}
                  onClick={() => review(i)}
                >
                  <Play size={13} fill="currentColor" />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </Modal>
  );
}
export function Results() {
  const { stats, sim, track } = g,
    ms = sim.lapTimeMs,
    { previousMs, newBest, modal: page } = ui();
  const [shareText, setShare] = useState("");
  const eligible = !g.tuning && !g.custom,
    level = eligible ? earned(g.targets, ms) : 0;
  const next = eligible
    ? g.targets[earned(g.targets, Math.min(previousMs ?? Infinity, ms))]
    : undefined;
  const pbDelta =
    previousMs !== undefined && eligible ? ms - previousMs : undefined;
  const medal = level ? t(medals[level - 1]) : "";
  const share = async () => {
    const text = [
      "GRAVELDAY · " + track.name + " · " + track.date,
      lapTime(ms) + (level ? " · " + medal : ""),
      stats.cleanCount +
        "/" +
        GATES +
        " " +
        t("Clean gates") +
        " · " +
        Math.round(stats.topSpeed) +
        " km/h",
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      toast(t("Result copied"));
    } catch {
      setShare(text);
    }
  };
  return (
    <section className={"results" + (g.settings.reducedMotion ? " still" : "")}>
      {(newBest || level > earned(g.targets, previousMs ?? Infinity)) &&
        !g.settings.reducedMotion &&
        g.settings.graphics !== "Potato" && <Celebration />}
      <div className="result-body">
        <div className="tag">
          <Flag size={17} fill="currentColor" />
          {eligible ? track.name : t("Unranked test laps")}
        </div>
        <div className="outcome">
          <div>
            <h2>{t(newBest ? "Personal best!" : "Lap complete")}</h2>
            <div className="result-time" dir="ltr">
              {lapTime(ms)}
            </div>
          </div>
          {level > 0 && (
            <div className="award">
              <Badge level={level} />
              <b style={{ color: colors[level - 1] }}>{medal}</b>
            </div>
          )}
        </div>
        {pbDelta !== undefined && (
          <div className="prior">
            <Timer size={16} />
            {t("Previous best")} <span dir="ltr">{lapTime(previousMs!)}</span>
            <strong dir="ltr" className={pbDelta <= 0 ? "gain" : "loss"}>
              {signed(pbDelta)}
            </strong>
          </div>
        )}
        <div className="telemetry">
          <div>
            <span>{t("Clean gates")}</span>
            <strong className={stats.perfect ? "gain" : ""}>
              {stats.cleanCount}/{GATES}
            </strong>
          </div>
          <div>
            <span>{t("Top speed")}</span>
            <strong>
              {Math.round(stats.topSpeed)} <small>KM/H</small>
            </strong>
          </div>
          {stats.bestDrift ? (
            <div>
              <span>{t("Best drift")}</span>
              <strong>
                {stats.bestDrift} <small>M</small>
              </strong>
            </div>
          ) : (
            <div>
              <span>{t("Average speed")}</span>
              <strong>
                {Math.round((track.length * 3600) / ms)} <small>KM/H</small>
              </strong>
            </div>
          )}
        </div>
        <button className="sector-button" onClick={() => modal("Split times")}>
          <span className="sector-line" dir="ltr">
            {stats.sectors.map((s, i) => (
              <i key={i} className={s.clean ? "clear" : ""} />
            ))}
          </span>
          {t("Split times")}
          <ChevronRight />
        </button>
        {next && (
          <button className="next-target" onClick={() => chase(next)}>
            <Award style={{ color: colors[g.targets.indexOf(next)] }} />
            {t("Chase")} {t(next.name)}
            <b dir="ltr">
              {lapTime(next.ms)} <small>{signed(next.ms - ms)}</small>
            </b>
            <ChevronRight />
          </button>
        )}
        {eligible && !ui.getState().me && (
          <div className="guest-nudge">
            <span>
              Great run! Claim a free Driver Pass to post verified times &amp;
              get 400 coins.
            </span>
            <button className="red" onClick={() => modal("Welcome")}>
              Driver Pass
            </button>
          </div>
        )}
        <div className="result-actions">
          <button className="red" onClick={() => g.action("KeyR")}>
            <RotateCcw />
            {t("Retry")}
          </button>
          {!g.custom && (
            <button
              onClick={() =>
                watch(g.lastReplay!, g.tuning ? g.history : undefined)
              }
            >
              <Play fill="currentColor" />
              {t("Replay")}
            </button>
          )}
          {eligible && (
            <button title={t("Copy result")} onClick={share}>
              <Share2 />
            </button>
          )}
          <button
            aria-label={t("Main menu")}
            title={t("Main menu")}
            onClick={() => {
              ghost.selected = undefined;
              g.home();
            }}
          >
            <Home />
            <span className="menu-caption">{t("Main menu")}</span>
          </button>
        </div>
        {shareText && (
          <textarea
            readOnly
            value={shareText}
            onFocus={(e) => e.target.select()}
          />
        )}
      </div>
      {page === "Split times" && <Splits />}
    </section>
  );
}
