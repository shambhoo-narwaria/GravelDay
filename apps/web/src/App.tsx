import { rallyDate } from "@gravelday/shared";
import { lazy, Suspense, useLayoutEffect, useRef, useState } from "react";
import { useWakeLock } from "./engine/useWakeLock";
import { GameEngine } from "./engine/GameEngine";
import { bind, game, modal as openModal, toast, ui } from "./store";
import { MyClips, ReplayControls } from "./ui/ReplayControls";
import { online } from "./api/online";
import { invite } from "./api/online";
const Menus = lazy(() => import("./ui/Menus"));
import { api, refresh, report } from "./api/client";
import { Landing } from "./ui/LandingOverlay";
import { PhotoMode } from "./ui/PhotoMode";
import { RaceHUD } from "./ui/RaceHUD";
import { HowTo } from "./ui/common";
const Roam = lazy(() => import("./ui/FreeRoamUI"));
const VehicleRegistryDebug = lazy(() => import("./ui/VehicleRegistryDebug"));
const CouplePoseDebug = lazy(() => import("./ui/CouplePoseDebug"));

function getDebugRoute(): "vehicle-registry" | "couple-pose" | null {
  try {
    const mode = new URLSearchParams(window.location.search).get("debug");
    if (mode === "vehicle-registry" || mode === "couple-pose") return mode;
    return null;
  } catch {
    return null;
  }
}

export function App() {
  const debugMode = getDebugRoute();
  if (debugMode === "vehicle-registry") {
    return (
      <Suspense fallback={<div className="shade">Loading Vehicle Registry Showcase…</div>}>
        <VehicleRegistryDebug />
      </Suspense>
    );
  }
  if (debugMode === "couple-pose") {
    return (
      <Suspense fallback={<div className="shade">Loading Couple Pose Showcase…</div>}>
        <CouplePoseDebug />
      </Suspense>
    );
  }
  return <MainApp />;
}

function MainApp() {
  const ref = useRef<HTMLCanvasElement>(null),
    [engine, setEngine] = useState<GameEngine>();
  // Refresh can replace the store before layout effects rebind it.
  const ready = !!engine && engine === game;
  const racing = online((s) => s.racing);
  const { modal, notice, offline } = ui();
  useWakeLock(
    ready && (game.mode === "race" || game.mode === "free") && !game.paused,
  );
  useLayoutEffect(() => {
    const g = new GameEngine(ref.current!);
    bind(g);
    invite();
    let lastCheck = 0;
    const check = (initial = false) => {
      lastCheck = Date.now();
      if (!navigator.onLine) ui.setState({ offline: true });
      else
        void refresh()
          .then(() => {
            if (
              initial &&
              !navigator.webdriver &&
              !ui.getState().me &&
              !ui.getState().modal &&
              g.mode === "home"
            ) {
              try {
                if (!sessionStorage.getItem("gd.welcomeSeen")) {
                  sessionStorage.setItem("gd.welcomeSeen", "1");
                  openModal("Welcome");
                }
              } catch {}
            }
          })
          .catch(() => {});
    };
    const interval = setInterval(() => {
      if (g.mode === "home" && g.track.date !== rallyDate()) g.home();
      if (
        ui.getState().offline &&
        navigator.onLine &&
        Date.now() - lastCheck > 30000
      )
        check();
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
        g.audio.stopRadio();
        g.update();
      }
    };
    const visibility = () => (document.hidden ? suspend() : g.input.resume());
    const onNetwork = () => check();
    const blockContextMenu = (e: MouseEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.closest("input, textarea, a")) return;
      e.preventDefault();
    };
    document.addEventListener("visibilitychange", visibility);
    addEventListener("blur", suspend);
    addEventListener("offline", onNetwork);
    addEventListener("online", onNetwork);
    addEventListener("contextmenu", blockContextMenu);
    check(true);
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
    setEngine(g);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      removeEventListener("blur", suspend);
      clearInterval(interval);
      removeEventListener("online", onNetwork);
      removeEventListener("offline", onNetwork);
      removeEventListener("contextmenu", blockContextMenu);
      g.dispose();
    };
  }, []);
  return (
    <>
      <canvas ref={ref} id="world" onContextMenu={(e) => e.preventDefault()} />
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
            {(racing ||
              (modal &&
                !["Free Roam", "My clips", "How to play"].includes(modal))) && (
              <Suspense fallback={<div className="shade">Loading…</div>}>
                <Menus modal={modal} racing={racing} />
              </Suspense>
            )}
            {modal === "My clips" && <MyClips />}
            {modal === "How to play" && <HowTo />}
            {game.settings.showFps &&
              (game.mode === "free" || game.mode === "race") && (
                <div
                  style={{
                    position: "fixed",
                    bottom: "max(8px, env(safe-area-inset-bottom))",
                    left: "50%",
                    transform: "translateX(-50%)",
                    zIndex: 60,
                    pointerEvents: "none",
                    padding: "3px 9px",
                    borderRadius: 999,
                    background: "rgba(9, 16, 27, 0.82)",
                    border: "1px solid rgba(120, 249, 238, 0.35)",
                    color: "#9efcf3",
                    font: '700 11px/1.2 "Inter Variable", system-ui, sans-serif',
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {game.liveFps || game.settings.fps} FPS ·{" "}
                  {game.settings.graphics}
                  {game.roam
                    ? ` · ${game.roam.streamer.loaded.size} tiles`
                    : ""}
                  {game.renderer.budgetScale < 1
                    ? ` · ${Math.round(game.renderer.budgetScale * 100)}% res`
                    : ""}
                </div>
              )}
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
