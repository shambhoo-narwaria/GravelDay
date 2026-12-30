import { Compass, Map, RotateCcw, Home, Pause } from "lucide-react";
import { game as g } from "../store";
import { MoodSelector } from "./MoodSelector";

export function FreeRoamHUD() {
  const car = g.freePhysics?.car;
  const position = car ? `${(g.freePhysics!.distance / 1000).toFixed(2)} km` : "0.00 km";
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
      <button className="free-roam-map" title="Full map" onClick={() => g.action("KeyM")}><Map /> Map</button>
      <button className="free-roam-home" title="Main menu" onClick={() => g.exitFreeRoam()}><Home /> Exit</button>
    </div>
  );
}
