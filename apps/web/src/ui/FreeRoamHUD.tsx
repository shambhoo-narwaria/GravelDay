import { Compass, Map, RotateCcw, Home, Pause } from "lucide-react";
import { useEffect, useState } from "react";
import { game as g } from "../store";
import { MoodSelector } from "./MoodSelector";
import type { Overview } from "../engine/freeRoam/mapData";

export function FreeRoamHUD() {
  const car = g.freePhysics?.car;
  const position = car ? `${(g.freePhysics!.distance / 1000).toFixed(2)} km` : "0.00 km";
  const [overview, setOverview] = useState<Overview>();
  useEffect(() => {
    void fetch("/maps/bengaluru/overview.json")
      .then((r) => r.json() as Promise<Overview>)
      .then(setOverview)
      .catch(() => {});
  }, []);
  const bounds = g.freeMap?.boundsM;
  return (
    <div className="hud free-roam-hud">
      <div className="top">
        <div>
          <div className="timer">{Math.abs(car?.forwardSpeedKmh ?? 0).toFixed()} KM/H</div>
          <div className="section">Unlimited · North Bengaluru</div>
        </div>
        <nav>
          <button title="Reset to nearest road" onClick={() => g.action("KeyR")}><RotateCcw /></button>
          <button title="Pause" onClick={() => g.action("Escape")}><Pause /></button>
        </nav>
      </div>
      <div className="stage-caption">
        <b><Compass /> Free Roam</b>
        <span>Map data © OpenStreetMap contributors</span>
      </div>
      <div className="free-roam-stats">
        <strong>{position}</strong>
        <span>Session distance</span>
      </div>
      <MoodSelector compact />
      <button
        className="free-roam-map"
        title="Full map"
        onClick={() => {
          g.freeMapOpen = !g.freeMapOpen;
          g.update();
        }}
      >
        <Map /> Map
      </button>
      <button className="free-roam-home" title="Main menu" onClick={() => g.exitFreeRoam()}><Home /> Exit</button>
      {g.freeMapOpen && bounds && (
        <div className="free-map-overlay" role="dialog" aria-label="Bengaluru free roam map">
          <button
            className="free-map-close"
            onClick={() => {
              g.freeMapOpen = false;
              g.update();
            }}
          >
            Close
          </button>
          <div className="free-map-pins">
            {overview?.heroes.map((hub) => (
              <button
                key={hub.id}
                style={{
                  left: `${((hub.model.x - bounds.minX) / (bounds.maxX - bounds.minX)) * 100}%`,
                  top: `${((bounds.maxZ - hub.model.z) / (bounds.maxZ - bounds.minZ)) * 100}%`,
                }}
                title={hub.name}
                onClick={() => g.fastTravel(hub)}
              >
                {hub.name}
              </button>
            ))}
          </div>
          <small>Map data © OpenStreetMap contributors</small>
        </div>
      )}
    </div>
  );
}
