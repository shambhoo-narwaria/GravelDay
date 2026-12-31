import { t as tr } from "../i18n";
import { useMemo, type ReactNode } from "react";
import { X } from "lucide-react";
import { game, modal, ui, ghost } from "../store";
export function Modal({
  title,
  children,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <div
      className="shade"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) modal();
      }}
    >
      <section
        role="dialog"
        aria-label={tr(title)}
        className={wide ? "dialog wide" : "dialog"}
      >
        <header>
          <h2>{tr(title)}</h2>
          <button aria-label="Close" onClick={() => modal()}>
            <X />
          </button>
        </header>
        <div className="inside">{children}</div>
      </section>
    </div>
  );
}
export function MapPath({ live = false }: { live?: boolean }) {
  ui((s) => (live ? s.frame : 0));
  const { points } = game.track;
  const d = useMemo(
    () => "M" + points.map((p) => p.x + "," + p.z).join("L") + "Z",
    [points],
  );
  const c = game.sim.car;
  return (
    <svg className={live ? "mini" : "route"} viewBox="-300 -300 600 600">
      <path d={d} strokeWidth="43" stroke="#15131e" fill="none" />
      <path d={d} strokeWidth="21" stroke="#fff9ec" fill="none" />
      {live && (
        <>
          <path
            d={d}
            stroke="#ffb72d"
            strokeWidth={21}
            pathLength="1"
            strokeDasharray={Math.min(1, Math.max(0, game.sim.progress)) + " 1"}
            fill="none"
          />
          <rect
            x={points[0].x - 19}
            y={points[0].z - 19}
            width="38"
            height="38"
            fill="white"
            stroke="#16141d"
            strokeWidth={9}
          />
          {ghost.model?.root.visible && ghost.ghost && (
            <circle
              cx={ghost.ghost.car.x}
              cy={ghost.ghost.car.z}
              r={25}
              stroke="#15131e"
              strokeWidth={10}
              fill="#66edff"
            />
          )}
        </>
      )}
      <circle
        cx={c.x}
        cy={c.z}
        r="35"
        stroke="#17131c"
        strokeWidth="13"
        fill="#ff3823"
      />
    </svg>
  );
}
export function HowTo() {
  return (
    <Modal title="How to play">
      <p>
        A new Bengaluru stage opens at midnight IST. Cross all ten gates in
        order and beat your best time. Anyone can drive. Sign in for verified
        times and rewards.
      </p>
      <h3>{tr("Touch controls")}</h3>
      <p>
        {tr(
          "Hold Gas to accelerate. Brake slows the car, then reverses. Hold both pedals or use the optional HB button to slide.",
        )}
      </p>
      <p>
        {tr(
          "Slide between arrows to steer, or use Settings to choose Drag slider or Tilt. On HTTPS, tap Tilt to allow access, hold the phone level and tap Calibrate.",
        )}
      </p>
      <p>
        {tr(
          "Auto-accelerate drives until you brake. Swap sides with Left-handed layout. Adjust size, opacity and vibration in Settings. Use the top buttons for camera, restart, pause and fullscreen where available.",
        )}
      </p>
      <h3>{tr("Controls")}</h3>
      {[
        "W / ↑   Accelerate",
        "S / ↓   Brake • hold for reverse",
        "A D / ← →   Steer",
        "Space   Handbrake",
        "C   Camera",
        "P   Photo mode",
        "R   Restart",
        "Esc   Pause",
      ].map((line) => (
        <div className="line" key={line}>
          {line}
        </div>
      ))}
      <p>
        Lift off before a bend, turn in and use a short handbrake tap to rotate.
        Feed in power as you straighten up.
      </p>
      <p>With a controller use the left stick, triggers, X, Y and D-pad up.</p>
      <h3>{tr("Pace cars")}</h3>
      <p>
        {tr(
          "Follow a pace car to beat its time and earn a medal. Cars pass through each other.",
        )}
      </p>
      <p>
        Yellow arrows point to bends. Orange arrows mark tighter turns. Stay
        clear of barriers and off-track terrain to chain clean gates. Slide for
        at least 5 metres above 38 km/h and straighten up to record a drift.
        Only lap time counts for the leaderboard.
      </p>
      <h3>{tr("Add to Home Screen")}</h3>
      <p>
        {tr(
          "Use HTTPS. On iPhone open Safari → Share → Add to Home Screen. On Android use Chrome → Menu → Add to Home screen or Install app.",
        )}
      </p>
    </Modal>
  );
}
