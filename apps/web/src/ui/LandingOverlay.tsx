import {MoodSelector} from "./MoodSelector";
import { t as tr } from "../i18n";
import {
  CircleHelp,
  Settings,
  UserRound,
  Flag,
  ArrowRight,
  Trophy,
  CarFront,
  Clapperboard,
  Users,
  Globe2,
  Archive,
  Timer,
  MapPin,
  CalendarDays,
  Compass,
} from "lucide-react";
import { lapTime } from "@gravelday/shared";
import { game, modal, ui } from "../store";
import { best } from "../engine/GhostManager";
import { PaceButton } from "./Challenge";
import { Music } from "./Settings";
import { MapPath } from "./common";
const menu = [
  ["Standings", Trophy],
  ["Archive", Archive],
  ["Online", Globe2],
  ["Friends", Users],
  ["Garage", CarFront],
  ["My clips", Clapperboard],
] as const;
function stageLines(name: string) {
  const words = name.split(" ");
  let split = 1;
  let shortest = Infinity;
  for (let i = 1; i < words.length; i++) {
    const longest = Math.max(
      words.slice(0, i).join(" ").length,
      words.slice(i).join(" ").length,
    );
    if (longest <= shortest) {
      shortest = longest;
      split = i;
    }
  }
  return [words.slice(0, split).join(" "), words.slice(split).join(" ")];
}
export function Landing() {
  const me = ui((s) => s.me),
    t = game.track,
    pb = best(t.date),
    lines = stageLines(t.name);
  const day = new Date(t.date).toLocaleDateString(
    document.documentElement.lang === "en"
      ? "en-GB"
      : document.documentElement.lang,
    {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Kolkata",
    },
  );
  return (
    <main className="home">
      <div className="top">
        <div className="logo" dir="ltr">
          <span className="slashes" />
          GRAVELDAY<span>.IO</span>
        </div>
        <nav>
          <Music />
          <button onClick={() => modal("How to play")} title="How to play">
            <CircleHelp />
          </button>
          <button title="Settings" onClick={() => modal("Settings")}>
            <Settings />
          </button>
          <button onClick={() => modal("Account")}>
            <UserRound />
            {me?.username || tr("Sign in")}
          </button>
        </nav>
      </div>
      <div className="hero">
        <div className="flex items-center gap-4">
          <span className="tag">
            <Flag size={17} fill="currentColor" />
            {tr("Daily stage")}
          </span>
          <span className="date">{day}</span>
        </div>
        <h1
          aria-label={t.name}
          style={
            {
              "--letters": Math.max(10, ...lines.map((x) => x.length)),
            } as React.CSSProperties
          }
        >
          {lines.map((x) => (
            <span key={x}>{x} </span>
          ))}
        </h1>
        <div className="stats">
          <MapPath />
          <div>
            <div className="row">
              <MapPin />
              {t.tagline} <i /> {(t.length / 1000).toFixed(2)} km
            </div>
            <div className="row pb">
              <Timer />
              {tr("Personal best")}{" "}
              <b>{pb ? lapTime(pb.claimedTimeMs) : "--:--.---"}</b>
            </div>
          </div>
        </div>
        <button className="go" onClick={() => game.start()}>
          {tr("DO A LAP")} <ArrowRight strokeWidth={3.6} />
        </button>
        <button
          className="go"
          onClick={() => void game.freeRoam()}
          disabled={game.freeLoading}
        >
          <Compass /> {game.freeLoading ? "Loading Free Roam…" : "Free Roam"}
          <span>Unlimited · Bengaluru</span>
        </button>
        {game.freeError && <div className="toast">{game.freeError}</div>}
        <PaceButton />
        <MoodSelector compact/>
      </div>
      <div className="bottom">
        <nav className="dock">
          {menu.map(([title, Icon]) => (
            <button key={title} onClick={() => modal(title)}>
              <Icon />
              {tr(title)}
            </button>
          ))}
        </nav>
        <button className="streak" onClick={() => modal("Streak")}>
          <CalendarDays /> {me?.currentStreak ?? 0} {tr("Streak")}
        </button>
      </div>
    </main>
  );
}
