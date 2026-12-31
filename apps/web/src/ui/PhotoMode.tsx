import { Camera, X, Lightbulb } from "lucide-react";
import { useRef } from "react";
import { game, settings } from "../store";
import { moods } from "../engine/moodPresets";
import "./photo.css";

export function PhotoMode() {
  const shot = game.photo!;
  const drag = useRef<{ x: number; y: number; id: number } | null>(null);
  return (
    <section className="photo-studio" aria-label="Photo mode">
      <div
        className="photo-orbit"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
        }}
        onLostPointerCapture={() => {
          drag.current = null;
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || d.id !== e.pointerId) return;
          shot.orbit(e.clientX - d.x, e.clientY - d.y);
          d.x = e.clientX;
          d.y = e.clientY;
        }}
        onWheel={(e) => {
          shot.distance = Math.min(
            22,
            Math.max(3, shot.distance + e.deltaY * 0.008),
          );
          game.update();
        }}
      />
      <button
        className="photo-close"
        onClick={() => game.action("Escape")}
        aria-label="Exit photo mode"
      >
        <X />
      </button>
      <div className="photo-tray">
        <div className="photo-light">
          {moods.map((m) => (
            <button
              key={m}
              aria-pressed={game.settings.mood === m}
              onClick={() => settings({ mood: m })}
            >
              {m}
            </button>
          ))}
        </div>
        <label>
          FOV {shot.fov}°
          <input
            aria-label="Field of view"
            type="range"
            min="20"
            max="86"
            value={shot.fov}
            onChange={(e) => {
              shot.fov = +e.target.value;
              game.update();
            }}
          />
        </label>
        <label>
          Zoom
          <input
            aria-label="Zoom"
            type="range"
            min="3"
            max="22"
            step=".1"
            value={shot.distance}
            onChange={(e) => {
              shot.distance = +e.target.value;
              game.update();
            }}
          />
        </label>
        <button
          className="photo-beams"
          title="Headlights"
          aria-label="Headlights"
          aria-pressed={game.headlights > 0.5}
          onClick={() =>
            settings({ headlights: game.headlights > 0.5 ? "Off" : "On" })
          }
        >
          <Lightbulb />
        </button>
        <button
          className="red"
          onClick={() => {
            shot.snap = true;
          }}
        >
          <Camera />
          Save PNG
        </button>
      </div>
    </section>
  );
}
