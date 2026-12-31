import { rallyDate } from "@gravelday/shared";
import { lazy, Suspense, useLayoutEffect, useRef, useState } from "react";
import { useWakeLock } from "./engine/useWakeLock";
import { GameEngine } from "./engine/GameEngine";
import { bind, game, toast, ui } from "./store";
import { MyClips, ReplayControls } from "./ui/ReplayControls";
import { online } from "./api/online";
import { invite } from "./api/online";
import { Online, Position } from "./ui/Online";
import { PaceCars } from "./ui/Challenge";
import { Settings } from "./ui/Settings";
import { Economy } from "./ui/Economy";
import { Account, Archive, Standings } from "./ui/Accounts";
import { api, refresh, report } from "./api/client";
import { Landing } from "./ui/LandingOverlay";
import { PhotoMode } from "./ui/PhotoMode";
import { RaceHUD } from "./ui/RaceHUD";
import { HowTo } from "./ui/common";
const Roam = lazy(() => import("./ui/FreeRoamUI"));
export function App() {
  const ref = useRef<HTMLCanvasElement>(null),
    [ready, set] = useState(false);
  const { modal, notice, offline } = ui();
  useWakeLock(
    ready && (game.mode === "race" || game.mode === "free") && !game.paused,
  );
  useLayoutEffect(() => {
    const g = new GameEngine(ref.current!);
    bind(g);
    invite();
    let lastCheck = 0;
    const check = () => {
      lastCheck = Date.now();
      if (!navigator.onLine) ui.setState({ offline: true });
      else void refresh().catch(() => {});
    };
    const interval = setInterval(() => {
      if (g.mode === "home" && g.track.date !== rallyDate()) g.home();
      if (
        ui.getState().offline &&
        navigator.onLine &&
        Date.now() - lastCheck > 30000
      )
        check();
    const params = new URLSearchParams(location.search);
    const verifyToken = params.get("verifyToken");
    if (verifyToken) {
      params.delete("verifyToken");
      const qs = params.toString();
      history.replaceState(null, "", location.pathname + (qs ? "?" + qs : ""));
      void api("auth/verify-email", "POST", { token: verifyToken })
        .then(() => refresh())
        .then(() => toast("Email verified"))
        .catch(report);
    }
    }, 1000);
    const suspend = () => {
      g.input.suspend();
      if (
        !online.getState().racing &&
        (g.mode === "race" ||
          g.mode === "replay" ||
          (g.mode === "free" && !g.roam?.mapOpen))
      ) {
        g.paused = true;
        g.update();
      }
    };
    const visibility = () => (document.hidden ? suspend() : g.input.resume());
    document.addEventListener("visibilitychange", visibility);
    addEventListener("blur", suspend);
    addEventListener("offline", check);
    addEventListener("online", check);
    check();
    const params = new URLSearchParams(location.search);
    const verifyToken = params.get("verifyToken");
    if (verifyToken) {
      params.delete("verifyToken");
      const qs = params.toString();
      history.replaceState(null, "", location.pathname + (qs ? "?" + qs : ""));
      void api("auth/verify-email", "POST", { token: verifyToken })
        .then(() => refresh())
        .then(() => toast("Email verified"))
        .catch(report);
    }
    if (import.meta.env.DEV) Object.assign(window, { game: g });
    set(true);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      removeEventListener("blur", suspend);
      clearInterval(interval);
      removeEventListener("online", check);
      removeEventListener("offline", check);
      g.dispose();
    };
  }, []);
  return (
    <>
      <canvas ref={ref} id="world" />
      {ready && game.photo ? (
        <PhotoMode />
      ) : (
        ready && (
          <>
            {game.mode === "free" || modal === "Free Roam" ? (
              <Suspense
                fallback={
                  <div className="shade">
                    Loading Free Roam · Map data © OpenStreetMap contributors
                  </div>
                }
              >
                <Roam />
              </Suspense>
            ) : game.mode === "garage" ? null : game.mode === "home" ? (
              <Landing />
            ) : game.mode === "replay" ? (
              <ReplayControls />
            ) : (
              <RaceHUD />
            )}
            {["Garage", "Shop", "Crates", "Streak", "Nations Cup"].includes(
              modal,
            ) && <Economy key={game.track.date} page={modal} />}
            <Position />
            {(modal === "Friends" || modal === "Online") && (
              <Online quick={modal === "Online"} />
            )}
            {modal === "Pace cars" && <PaceCars />}
            {modal === "Settings" && <Settings />}
            {modal === "Account" && <Account />}
            {modal === "Archive" && <Archive />}
            {modal === "Standings" && <Standings key={game.track.date} />}
            {modal === "My clips" && <MyClips />}
            {modal === "How to play" && <HowTo />}
            {offline && (
              <div className="offline">Timing offline — Practice available</div>
            )}
            {notice && <div className="toast">{notice}</div>}
          </>
        )
      )}
    </>
  );
}
