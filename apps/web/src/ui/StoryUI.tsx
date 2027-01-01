import { useEffect, useState } from "react";
import { cars, paints } from "@gravelday/shared";
import { convertStoryCash, report } from "../api/client";
import { game as g, modal, settings, toast, ui } from "../store";
import { FreeRoam } from "../engine/freeRoam/FreeRoam";
import type { Atlas } from "../engine/freeRoam/mapData";
import { modes } from "../engine/story/GameModeManager";
import {
  missions,
  type Mission,
  type Line,
} from "../engine/story/MissionEngine";
import { resolveMission } from "../engine/story/StoryRoute";
import type { StoryRun } from "../engine/story/StoryRun";
import {
  save,
  factors,
  upgradeCosts,
  type Part,
} from "../engine/story/SaveManager";
import "./story.css";

function drive(atlas: Atlas, m?: Mission, sunrise = false) {
  const previous = g.roam;
  let route;
  try {
    route = m ? resolveMission(m, atlas.streets!, atlas.manifest) : undefined;
  } catch {
    toast(
      "This route is unavailable in the loaded map. Try Free Roam or reload the city.",
    );
    return;
  }
  const at = route?.start ?? previous!.car;
  if (!m) modes.free();
  g.exitRoam();
  g.pulses.reset();
  g.driveOpen = false;
  g.speed = 1;
  g.cam = g.settings.camera;
  g.acc = 0;
  g.rig.last = -1;
  g.roam = new FreeRoam(
    g,
    atlas,
    at,
    route && { ...route.end, name: m!.title },
    route,
    m ? { mission: m, retry: () => drive(atlas, m) } : undefined,
  );
  g.roam.sunrise = sunrise;
  g.mode = "free";
  g.update();
  modal();
}
const time = (n: number) =>
  Math.floor(n / 60) + ":" + String(Math.floor(n % 60)).padStart(2, "0");

function useStorySave() {
  const [, setVersion] = useState(0);
  useEffect(() => save.subscribe(() => setVersion((v) => v + 1)), []);
}

function CloudStatus({ fromRun = false }: { fromRun?: boolean }) {
  useStorySave();
  const me = ui((s) => s.me);
  if (!me) {
    return (
      <button
        type="button"
        className="cloud-pill guest"
        onClick={() => {
          if (fromRun) g.home();
          modal("Account");
        }}
      >
        Local save only · Sign in to cloud save
      </button>
    );
  }
  const state = save.cloudState;
  const label =
    state === "syncing"
      ? "Syncing cloud save…"
      : state === "offline"
        ? "Saved locally · Will sync online"
        : `Cloud synced · ${me.username}`;
  return (
    <span className={"cloud-pill " + state} role="status">
      {label}
    </span>
  );
}
const SPEAKER_COLORS: Record<string, string> = {
  KABIR: "#ffc369",
  MEERA: "#78f9ee",
  ROHAN: "#c2a1ff",
  KIRAN: "#ff776c",
  VIKRAM: "#a6bcdd",
  UNKNOWN: "#ff9e7d",
};

function Portrait({ name }: { name: string }) {
  const i = ["KABIR", "MEERA", "ROHAN", "KIRAN", "VIKRAM"].indexOf(name);
  return (
    <svg
      viewBox="0 0 40 40"
      className="com-face"
      aria-hidden
      style={{
        color: SPEAKER_COLORS[name] ?? "#aaa",
      }}
    >
      <circle cx="20" cy="20" r="19" fill="#111522" stroke="currentColor" />
      {i < 0 ? (
        <text x="15" y="26" fill="currentColor">
          ?
        </text>
      ) : (
        <>
          <path
            fill="currentColor"
            d="M6 32L15 27V24L12 18V11L19 7L28 11V18L25 24V27L34 32Q20 44 6 32"
          />
          <path
            fill="#111522"
            d={
              [
                "M10 17L13 6L27 4L30 15L22 11Z",
                "M8 30L11 10L20 5L30 10L32 29L25 23L23 11L14 18L15 25Z",
                "M10 15V8Q20 0 30 8V15ZM12 21L20 24L28 21L21 29Z",
                "M9 18L15 4L30 9L26 14ZM12 16H28L25 20H15Z",
                "M12 13L12 7L27 8L28 14L21 10ZM15 23L20 20L25 23Z",
              ][i]
            }
          />
          <path
            d="M15 17h3m4 0h3M21 12L20 21L23 20"
            stroke="#141828"
            fill="none"
          />
        </>
      )}
    </svg>
  );
}
function Dialogue({ lines }: { lines: Line[] }) {
  return (
    <>
      {lines.map((l, i) => (
        <p className="com-line" key={i}>
          <Portrait name={l.speaker} />
          <span>
            <b>{l.speaker}</b> {l.text}
          </span>
        </p>
      ))}
    </>
  );
}
function Garage({
  back,
  fromRun = false,
}: {
  back: () => void;
  fromRun?: boolean;
}) {
  useStorySave();
  const me = ui((s) => s.me);
  const [busy, setBusy] = useState(false);
  const garage = save.data.garage;
  const story = save.data.story;
  const labels = {
    engine: "Torque & top speed",
    brakes: "Stopping force",
    tires: "Road grip",
    suspension: "Roll stability",
  };
  const openMain = (target: "Garage" | "Shop" | "Account") => {
    if (fromRun) g.home();
    modal(target);
  };
  async function exchange(cashAmount: number) {
    if (busy) return;
    setBusy(true);
    try {
      await convertStoryCash(cashAmount);
    } catch (e) {
      report(e);
    } finally {
      setBusy(false);
    }
  }
  const m06Done = story.completedMissions.includes(6);
  const m10Done = story.storyCompleted;
  const useMatte = m10Done && garage.equippedCarId === "custom_matte_coupe";
  return (
    <div className="night-screen">
      <section>
        <small>
          SHARED GARAGE · ₹{garage.cash}
          {me ? ` · ${me.coins} GARAGE COINS` : ""}
        </small>
        <h2>{m10Done ? "SN Edition" : "Starter"} Matte Coupe</h2>
        {(Object.keys(upgradeCosts) as Part[]).map((k) => {
          const level = garage.upgrades[k],
            price = upgradeCosts[k][level];
          return (
            <div className="pit-row" key={k}>
              <div>
                <b>
                  {k} · {level}/3
                </b>
                <br />
                {labels[k]} +{Math.round(100 * (factors[k][level] - 1))}%
              </div>
              <button
                disabled={!price || garage.cash < price}
                onClick={() => {
                  if (save.buy(k)) {
                    g.audio.reward("gate");
                  }
                }}
              >
                {price ? "Upgrade · ₹" + price : "Max"}
              </button>
            </div>
          );
        })}
        <p>
          Stage 2 ECU Overdrive ·{" "}
          {garage.stage2EcuUnlocked
            ? "+10% acceleration and draft"
            : "Complete M06"}
        </p>

        <div className="garage-bridge">
          <div className="bridge-head">
            <b>Main Garage Bridge</b>
            <span>
              {m06Done ? "✓" : "○"} M06: Metro Purple · {m10Done ? "✓" : "○"}{" "}
              M10: Namma Turbo &amp; Mysuru Gold
            </span>
          </div>
          <div className="bridge-actions">
            {me ? (
              <>
                <button
                  type="button"
                  disabled={busy || garage.cash < 250}
                  onClick={() => void exchange(250)}
                >
                  ₹250 → +50 Coins
                </button>
                <button
                  type="button"
                  disabled={busy || garage.cash < 1000}
                  onClick={() => void exchange(1000)}
                >
                  ₹1,000 → +200 Coins
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => openMain("Account")}
              >
                Sign in to convert ₹ → Garage Coins
              </button>
            )}
            <button type="button" onClick={() => openMain("Garage")}>
              Main Garage
            </button>
            <button type="button" onClick={() => openMain("Shop")}>
              Shop
            </button>
          </div>
          {m10Done && (
            <div className="bridge-ride">
              <span>
                Free Roam Ride:{" "}
                <b>
                  {useMatte
                    ? "SN Edition Matte Coupe"
                    : `${cars[g.car]} · ${paints[g.paint][0]}`}
                </b>
              </span>
              <button
                type="button"
                onClick={() =>
                  save.setFreeRoamRide(
                    useMatte ? "main_garage" : "custom_matte_coupe",
                  )
                }
              >
                {useMatte ? "Use Main Garage Car" : "Use SN Edition Coupe"}
              </button>
            </div>
          )}
        </div>

        <button className="launch" onClick={back}>
          Back
        </button>
      </section>
    </div>
  );
}
export function StoryTimeline({ atlas }: { atlas: Atlas }) {
  useStorySave();
  const [m, select] = useState<Mission | undefined>(() =>
      missions.find((m) => m.id === modes.selected),
    ),
    [garage, open] = useState(false),
    [briefCollapsed, setBriefCollapsed] = useState(false);

  useEffect(() => {
    setBriefCollapsed(false);
  }, [m?.id]);

  useEffect(() => {
    if (!m || garage) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter" && !e.repeat) {
        e.preventDefault();
        drive(atlas, m);
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [atlas, m, garage]);

  if (garage) return <Garage back={() => open(false)} />;
  const s = save.data.story;
  return (
    <div className="night-screen">
      <section key={m?.code ?? "timeline"}>
        <div className="night-head">
          <small>GRAVELDAY / {m?.actTitle ?? "STORY MODE"}</small>
          <button
            type="button"
            aria-pressed={g.settings.voiceRadio}
            onClick={() => settings({ voiceRadio: !g.settings.voiceRadio })}
          >
            Voice Radio: {g.settings.voiceRadio ? "On" : "Off"}
          </button>
          <button onClick={() => open(true)}>
            Garage · ₹{save.data.garage.cash}
          </button>
          <button
            onClick={() => {
              modes.free();
              g.update();
            }}
          >
            Free Roam — Explore Bengaluru
          </button>
          <button onClick={() => (m ? select(undefined) : modal())}>
            {m ? "Timeline" : "Main Menu"}
          </button>
        </div>
        {m ? (
          <>
            <div className="brief-top">
              <div>
                <h2>
                  {m.code} / {m.title}
                </h2>
                <small>
                  {m.clockLabel} · {m.weatherLabel} ·{" "}
                  {m.zoneLabel.replace("->", "→")}
                </small>
              </div>
              <div className="brief-quick">
                <button
                  type="button"
                  onClick={() => setBriefCollapsed((v) => !v)}
                >
                  {briefCollapsed ? "Show Briefing" : "Skip Text"}
                </button>
                <button
                  type="button"
                  className="launch"
                  onClick={() => drive(atlas, m)}
                >
                  Skip &amp; Drive →
                </button>
              </div>
            </div>
            {!briefCollapsed && <Dialogue lines={m.preDrive} />}
            <div className="night-task">
              {time(m.timeLimitSec)} · {m.objectiveSummary}
            </div>
            <p>
              {m.starRules.twoStar}　 {m.starRules.threeStar}
            </p>
            <button className="launch" onClick={() => drive(atlas, m)}>
              Drive
            </button>
          </>
        ) : (
          <>
            <h2>One Crazy Night</h2>
            <div className="night-meta">
              <p>
                Kabir / Mechanic & test driver　·　
                {s.completedMissions.length}/10 complete{" "}
                {s.storyCompleted && " · Sunrise unlocked"}
              </p>
              <CloudStatus />
            </div>
            {!atlas.streets && (
              <p>Road network unavailable. Reopen Story Mode to retry.</p>
            )}
            <div className="episodes">
              {missions.map((v) => (
                <button
                  key={v.code}
                  className={v.id === s.highestUnlockedMission ? "next" : ""}
                  disabled={!atlas.streets || !modes.unlocked(v.id)}
                  onClick={() => select(v)}
                >
                  <small>
                    {v.code}　{v.clockLabel}
                  </small>
                  <strong>{v.title}</strong>
                  {s.missionStars[v.id]
                    ? "★".repeat(s.missionStars[v.id]) +
                      " · " +
                      time(s.missionBestTimesSec[v.id])
                    : modes.unlocked(v.id)
                      ? "Briefing →"
                      : "Locked"}
                </button>
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
export function StoryHUD({ run: r }: { run: StoryRun }) {
  const meter = r.countdown <= 0 ? r.hudMeter : undefined;
  return (
    <div className="night-hud">
      {r.countdown > 0 ? (
        <strong>{Math.ceil(r.countdown)}</strong>
      ) : (
        <>
          <div className={"night-pill" + (r.grace ? " warning" : "")}>
            <b>{time(Math.ceil(r.left))}</b>　{r.objective}
          </div>
          {meter && (
            <div className={"night-meter " + meter.tone}>
              {meter.bearingDeg !== undefined && (
                <span
                  className="target-arrow"
                  aria-hidden
                  style={{
                    transform: `rotate(${Math.round(meter.bearingDeg)}deg)`,
                  }}
                >
                  ▲
                </span>
              )}
              <div className="meter-body">
                <div className="meter-row">
                  <span>{meter.label}</span>
                  <em>{meter.detail}</em>
                </div>
                {meter.bar && (
                  <div className="meter-track">
                    {meter.bar.kind === "zone" ? (
                      <>
                        <span
                          className="meter-zone"
                          style={{
                            left: `${(meter.bar.min ?? 0) * 100}%`,
                            width: `${((meter.bar.max ?? 1) - (meter.bar.min ?? 0)) * 100}%`,
                          }}
                        />
                        <i
                          className="meter-pin"
                          style={{ left: `${meter.bar.value * 100}%` }}
                        />
                      </>
                    ) : (
                      <span
                        className="meter-fill"
                        style={{ width: `${meter.bar.value * 100}%` }}
                      />
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
          {r.radio && (
            <aside
              role="status"
              style={{
                borderLeftColor: SPEAKER_COLORS[r.radio.speaker] ?? "#ffc56e",
              }}
            >
              <Portrait name={r.radio.speaker} />
              <div>
                <span className="radio-head">
                  <b>{r.radio.speaker}</b>
                  <span className="radio-wave" aria-hidden>
                    <i />
                    <i />
                    <i />
                  </span>
                </span>{" "}
                {r.radio.text}
              </div>
            </aside>
          )}
        </>
      )}
    </div>
  );
}
export function StoryOverlay({ run: r }: { run: StoryRun }) {
  useStorySave();
  useEffect(() => {
    if (r.done) r.phase = "SUMMARY";
  }, [r]);
  const [garage, open] = useState(false);
  if (garage) return <Garage back={() => open(false)} fromRun />;
  const m = r.m,
    atlas = r.city.atlas,
    win = r.done && !r.reason,
    final = win && m.id === 10;
  const menu = () => {
    g.home();
    modes.open();
    modal("Free Roam");
  };
  return (
    <div className="night-screen">
      <section>
        <small>
          {m.code} / {m.title}　·　{final ? "06:00 AM" : m.clockLabel}
        </small>
        <h2>
          {final
            ? "The Long Way Home"
            : win
              ? "Mission complete"
              : r.done
                ? "Run failed"
                : "Paused"}
        </h2>
        {win ? (
          <>
            <small>
              {"★".repeat(r.stars)} · {time(r.elapsed)} · ₹{r.basePay} + ₹
              {r.cash - r.basePay} star bonus · Wallet ₹{save.data.garage.cash}
            </small>
            <Dialogue lines={m.postDrive} />
            {m.id === 6 && (
              <p>
                Stage 2 ECU Overdrive unlocked · +10% acceleration and draft
              </p>
            )}
            {final && (
              <p>
                ONE CRAZY NIGHT · SN EDITION · SN Edition Matte Coupe, Namma
                Turbo, Mysuru Gold &amp; Golden Mist sunrise unlocked
              </p>
            )}
          </>
        ) : (
          <p>
            {r.reason
              ? r.reason.replaceAll("_", " ").toUpperCase() + " · " + r.retry
              : m.objectiveSummary}
          </p>
        )}
        {save.unsaved && (
          <p>Storage unavailable. Progress will last for this session only.</p>
        )}
        {r.done && (
          <div className="night-meta">
            <CloudStatus fromRun />
          </div>
        )}
        <div className="night-end">
          {final ? (
            <>
              <button
                className="launch"
                onClick={() => drive(atlas, undefined, true)}
              >
                Continue in Free Roam
              </button>
              <button
                onClick={() => {
                  modes.selected = 1;
                  g.home();
                  modal("Free Roam");
                }}
              >
                Replay Story
              </button>
            </>
          ) : (
            <>
              {!r.done && (
                <button
                  className="launch"
                  onClick={() => r.city.action("Escape")}
                >
                  Resume
                </button>
              )}
              {win && (
                <button
                  className="launch"
                  onClick={() => {
                    modes.selected = m.id + 1;
                    g.home();
                    modal("Free Roam");
                  }}
                >
                  Next Mission
                </button>
              )}
              <button
                className={r.reason ? "launch" : ""}
                onClick={r.retryDrive}
              >
                {win ? "Replay" : "Retry"}
              </button>
              <button onClick={() => drive(atlas)}>Exit to Free Roam</button>
            </>
          )}
          {r.done && <button onClick={() => open(true)}>Garage</button>}
          <button onClick={menu}>Story Menu</button>
          <button onClick={() => g.home()}>Main Menu</button>
        </div>
      </section>
    </div>
  );
}
