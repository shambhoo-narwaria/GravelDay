import {
  defaults,
  assists,
  modes,
  type DriveSettings,
  type CarTelemetry,
  gearLabel,
  vehicleSpec,
} from "@gravelday/shared";
import { game as g, settings } from "../store";
import { Gauge, RotateCcw, ChevronRight } from "lucide-react";
import "./drive.css";

const presets = ["City Cruise", "Sport", "Rally", "Custom"] as const;
const handling = { Easy: "Chill", Balanced: "Balanced", Pro: "Realistic" };
function selectMode(mode: DriveSettings["mode"]) {
  if (mode === "Custom") g.configure({ mode, topSpeedKmh: customSpeed() });
  else g.configure({ mode });
}
function customSpeed() {
  try {
    return Number(localStorage.getItem("gd.customSpeed")) || 300;
  } catch {
    return 300;
  }
}
export function DrivePanel({ practice = false }: { practice?: boolean }) {
  const d = g.drive;
  const borrowed =
    !practice && g.mode === "free" ? g.roam?.borrowedSlot : undefined;
  const engine = borrowed ? g.roam!.physics.spec : vehicleSpec(g.car, d);
  function slider(
    field: "topSpeedKmh" | "power" | "counterSteer",
    label: string,
    min: number,
    max: number,
    step: number,
    readout: string,
  ) {
    return (
      <label className="drive-range">
        <span>
          {label}
          <output>{readout}</output>
        </span>
        <input
          aria-label={label}
          type="range"
          min={min}
          max={max}
          step={step}
          value={d[field]}
          onChange={(e) => {
            const value = e.currentTarget.valueAsNumber;
            if (field === "topSpeedKmh") {
              try {
                localStorage.setItem("gd.customSpeed", String(value));
              } catch {}
              g.configure({ mode: "Custom", topSpeedKmh: value });
            } else g.configure({ [field]: value });
          }}
        />
      </label>
    );
  }
  return (
    <section className="drive-panel" dir="ltr" aria-label="Speed and handling">
      <div className="drive-heading">
        <Gauge size={18} /> {practice ? "Practice" : "Free Roam & Practice"}
        {!borrowed && (
          <button
            title="Reset to Default"
            onClick={() => {
              try {
                localStorage.removeItem("gd.customSpeed");
              } catch {}
              g.configure(defaults);
            }}
          >
            <RotateCcw size={14} /> Reset to Default
          </button>
        )}
      </div>
      {borrowed ? (
        <div className="drive-hint">
          {g.roam?.onFoot?.playerVehicleLabel} · {engine.mass.toLocaleString()}{" "}
          kg · {engine.peakPowerKw} kW · {engine.topSpeedKmh} km/h ·{" "}
          {borrowed === "scooter"
            ? "CVT"
            : engine.drivetrain + " " + engine.transmission}
          <br />
          Call your car to change engine and speed settings.
        </div>
      ) : (
        <>
          <div role="group" aria-label="Speed mode" className="drive-pills">
            {presets.map((mode) => (
              <button
                key={mode}
                aria-pressed={mode === d.mode}
                onClick={() => selectMode(mode)}
              >
                {mode}
                <b>
                  {mode === "Custom"
                    ? d.mode === "Custom"
                      ? d.topSpeedKmh
                      : customSpeed()
                    : modes[mode]}
                </b>
              </button>
            ))}
          </div>
          <div className="engine-upgrades">
            <strong>Engine upgrades</strong>
            <div
              className="drive-pills engine-presets"
              role="group"
              aria-label="Engine upgrade"
            >
              {(
                [
                  ["Stock", 1],
                  ["Sport", 1.5],
                  ["High torque", 2],
                  ["Extreme", 2.5],
                ] as const
              ).map(([name, power]) => (
                <button
                  key={name}
                  aria-pressed={d.power === power}
                  onClick={() => g.configure({ power })}
                >
                  {name}
                  <b>{power.toFixed(1)}×</b>
                </button>
              ))}
            </div>
            <div className="drive-hint">
              Peak power {Math.round(engine.peakPowerKw)} kW · Engine torque{" "}
              {Math.round(engine.torqueNm)} Nm at peak power
            </div>
          </div>
          <div className="drive-grid">
            {slider(
              "topSpeedKmh",
              "Top speed",
              80,
              320,
              5,
              d.topSpeedKmh + " km/h",
            )}
            {slider(
              "power",
              "Engine power",
              0.7,
              2.5,
              0.05,
              d.power.toFixed(2) + "×",
            )}
            <label>
              Drivetrain
              <select
                aria-label="Drivetrain"
                value={d.drivetrain}
                onChange={(e) =>
                  g.configure({
                    drivetrain: e.target.value as DriveSettings["drivetrain"],
                  })
                }
              >
                <option value="AWD">AWD · Planted</option>
                <option value="RWD">RWD · Drift</option>
                <option value="FWD">FWD · Front pull</option>
              </select>
            </label>
            <label>
              Transmission
              <select
                aria-label="Transmission"
                value={d.transmission}
                onChange={(e) =>
                  g.configure({
                    transmission: e.target
                      .value as DriveSettings["transmission"],
                  })
                }
              >
                <option>Auto</option>
                <option>Manual</option>
              </select>
            </label>
          </div>
        </>
      )}
      {engine.transmission === "Manual" && (
        <div className="drive-hint">
          Shift with Q / E or the − / + paddles. At rest, shift down through N
          to R, then use Gas.
        </div>
      )}
      <div className="drive-pills handling" role="group" aria-label="Handling">
        {(Object.keys(handling) as (keyof typeof handling)[]).map((key) => (
          <button
            key={key}
            aria-pressed={d.handling === key}
            onClick={() =>
              g.configure({
                handling: key,
                counterSteer: assists[key],
                abs: key !== "Pro",
                tcs: key !== "Pro",
              })
            }
          >
            {key === "Balanced" ? key : key + " / " + handling[key]}
          </button>
        ))}
      </div>
      <details>
        <summary>Advanced assists</summary>
        <div className="drive-options">
          {(
            [
              ["abs", "ABS"],
              ["tcs", "TCS · Traction control"],
              ["monsoon", "Realistic Monsoon Grip"],
            ] as const
          ).map(([k, name]) =>
            practice && k === "monsoon" ? null : (
              <label key={k}>
                <input
                  type="checkbox"
                  checked={d[k]}
                  onChange={() => g.configure({ [k]: !d[k] })}
                />
                {name}
                {k === "monsoon" && <em>Free Roam only</em>}
              </label>
            ),
          )}
          {slider(
            "counterSteer",
            "Counter-steer assist",
            0,
            100,
            5,
            d.counterSteer + "%",
          )}
          <label>
            <input
              type="checkbox"
              checked={g.settings.haptics}
              onChange={() => settings({ haptics: !g.settings.haptics })}
            />
            Haptic feedback
          </label>
        </div>
      </details>
      <div className="drive-hint">
        Daily Rally locks tuning to official spec for fair leaderboards.
      </div>
    </section>
  );
}
export function SpeedModeButton() {
  if (g.roam?.borrowedSlot)
    return (
      <span className="speed-mode">{g.roam.physics.spec.topSpeedKmh} km/h</span>
    );
  const d = g.drive;
  return (
    <button
      className="speed-mode"
      aria-label="Cycle speed mode"
      title="Cycle speed mode"
      onClick={() => selectMode(presets[(presets.indexOf(d.mode) + 1) % 4])}
    >
      {d.mode} · {d.topSpeedKmh}
      <ChevronRight size={14} />
    </button>
  );
}
export function Instruments({
  data,
  city = false,
  compact = false,
}: {
  data: CarTelemetry;
  city?: boolean;
  compact?: boolean;
}) {
  if (compact)
    return (
      <div
        className="speed instruments compact-speed"
        dir="ltr"
        role="group"
        aria-label="Speed and gear"
      >
        <span>{data.speedKmh.toFixed()}</span>
        <em>km/h</em>
        <b aria-label={"Gear " + gearLabel(data.gear)}>
          {gearLabel(data.gear)}
        </b>
      </div>
    );
  const rpm = data.rpm / data.maxRpm;
  return (
    <div
      className={"speed instruments" + (rpm > 0.916 ? " shift-now" : "")}
      dir="ltr"
    >
      <div
        className="dial-line"
        role="meter"
        aria-label="Engine RPM"
        aria-valuemin={0}
        aria-valuemax={data.maxRpm + 100}
        aria-valuenow={Math.round(data.rpm)}
      >
        <i
          style={{
            clipPath: "inset(0 " + Math.max(0, 100 - rpm * 100) + "% 0 0)",
          }}
        />
      </div>
      <div className="dial-main">
        <div className="assist-lights">
          <i className={data.absActive ? "lit" : ""}>ABS</i>
          <i className={data.tcsActive ? "lit" : ""}>TCS</i>
        </div>
        <span>{data.speedKmh.toFixed()}</span>
        <em>KM/H</em>
        <b>{gearLabel(data.gear)}</b>
      </div>
      {city ? (
        <SpeedModeButton />
      ) : (
        <div className="slip-angle">
          SLIP {Math.abs(data.slipAngleDeg).toFixed()}°
        </div>
      )}
    </div>
  );
}
