import { DrivePanel } from "./DrivePanel";
import { MoodSelector, HeadlightSelector } from "./MoodSelector";
import { game as g, settings, toast, modal } from "../store";
import { songs } from "../engine/AudioEngine";
import { cameras } from "../engine/CameraRig";
import { graphicsProfile, type Graphics } from "../engine/Renderer";
import { languages, t } from "../i18n";
import { Modal } from "./common";
import { trackSchema, validateTrack } from "@gravelday/shared";
async function requestTilt() {
  try {
    if (!window.isSecureContext) {
      toast(t("Tilt requires HTTPS"));
      return;
    }
    const d = DeviceOrientationEvent as typeof DeviceOrientationEvent & {
      requestPermission?: () => Promise<string>;
    };
    if (d.requestPermission && (await d.requestPermission()) !== "granted")
      throw Error();
    settings({ steering: "tilt" });
  } catch {
    toast(t("Orientation unavailable or permission denied"));
  }
}
async function custom(file: File) {
  try {
    const data = trackSchema.parse(JSON.parse(await file.text()));
    validateTrack(data, false);
    g.load(data);
    g.custom = true;
    g.start();
    modal();
  } catch {
    toast("Invalid track JSON");
  }
}
export function Settings() {
  const s = g.settings;
  function range(
    k:
      | "master"
      | "carVolume"
      | "pulseStrength"
      | "sfx"
      | "music"
      | "size"
      | "opacity"
      | "strength",
    name: string,
    min = 0,
    max = 1,
    step = 0.01,
  ) {
    return (
      <label>
        {t(name)} ·{" "}
        {max === 1
          ? Math.round(s[k] * 100) + "%"
          : s[k] + (k === "size" || k === "opacity" ? "%" : "")}
        <input
          type="range"
          aria-label={t(name)}
          min={min}
          max={max}
          step={step}
          value={s[k]}
          onChange={(e) => settings({ [k]: Number(e.target.value) })}
        />
      </label>
    );
  }
  return (
    <Modal title="Settings">
      <details className="drive-settings">
        <summary>
          Speed &amp; handling · {g.drive.mode} · {g.drive.topSpeedKmh} km/h
        </summary>
        <DrivePanel />
      </details>
      <label>
        {t("Language")}
        <select
          aria-label="Language"
          value={s.language}
          onChange={(e) => settings({ language: e.target.value })}
        >
          {languages.map(([code, name]) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label>
          {t("Camera")}
          <select
            value={s.camera}
            onChange={(e) => settings({ camera: +e.target.value })}
          >
            {[0, 1, 2, 3, 4].map((i) => (
              <option key={i} value={i}>
                {cameras[i]}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Frame rate")}
          <select
            value={s.fps}
            onChange={(e) => settings({ fps: +e.target.value })}
          >
            {[30, 60, 90, 120, 144].map((n) => (
              <option key={n} value={n}>
                {n} FPS
              </option>
            ))}
          </select>
        </label>
      </div>
      <b>{t("Bengaluru mood")}</b>
      <MoodSelector />
      <HeadlightSelector />
      <b>{t("Graphics")}</b>
      <div className="row flex-wrap">
        {(["Potato", "Low", "Medium", "High", "Ultra"] as const).map(
          (graphics: Graphics) => (
            <button
              key={graphics}
              className={graphics === s.graphics ? "active" : ""}
              onClick={() =>
                settings({
                  graphics,
                  fps: graphicsProfile(graphics, g.input.mobile).defaultFps,
                })
              }
            >
              {graphics}
            </button>
          ),
        )}
      </div>
      <small style={{ fontSize: 12, color: "#b8c7dc", marginTop: -4 }}>
        {
          {
            Potato: "Ultra-light 30 FPS · No shadows or rain · Max battery",
            Low: "Smooth 30 FPS · 1024 shadows · Adaptive resolution (phones)",
            Medium:
              "Balanced 60 FPS · Reflections & dust · Adaptive mobile scaling",
            High: "Rich 60 FPS · 2048 shadows, bloom & wet reflections",
            Ultra: "Maximum 60+ FPS · 2× pixel density, AO & full reflections",
          }[s.graphics]
        }
      </small>
      <div className="row flex-wrap">
        {(["guidance", "reducedMotion", "showFps"] as const).map((k) => (
          <label key={k}>
            <input
              type="checkbox"
              checked={s[k]}
              onChange={(e) => settings({ [k]: e.target.checked })}
            />{" "}
            {k === "showFps"
              ? "Show FPS & tiles"
              : t(k === "guidance" ? "Corner guidance" : "Reduced motion")}
          </label>
        ))}
      </div>
      {range("master", "Master")}
      {range("sfx", "Effects")}
      {range("carVolume", "Car sound")}
      {range("music", "Music")}
      <label>
        {t("Soundtrack")}
        <select
          value={s.song}
          onChange={(e) => settings({ song: +e.target.value })}
        >
          {songs.map((x, i) => (
            <option key={x} value={i}>
              {x}
            </option>
          ))}
        </select>
      </label>
      <div className="row flex-wrap">
        <label>
          <input
            type="checkbox"
            checked={s.voiceRadio}
            onChange={(e) => settings({ voiceRadio: e.target.checked })}
          />{" "}
          Voice radio (Story Mode)
        </label>
      </div>
      <h3>{t("Controls")}</h3>
      <div className="row flex-wrap modes">
        <button
          className={s.steering === "split" ? "active" : ""}
          onClick={() => settings({ steering: "split" })}
        >
          {t("Split buttons")}
        </button>
        <button
          className={s.steering === "drag" ? "active" : ""}
          onClick={() => settings({ steering: "drag" })}
        >
          {t("Drag slider")}
        </button>
        <button
          className={s.steering === "tilt" ? "active" : ""}
          onClick={requestTilt}
        >
          {t("Tilt")}
        </button>
      </div>
      {s.steering === "tilt" ? (
        <>
          {range("strength", "Tilt sensitivity", 1, 10, 1)}
          <button
            onClick={() =>
              toast(
                t(
                  g.input.tilt.calibrate()
                    ? "Tilt centered"
                    : "No sensor data. Tap Tilt to allow access.",
                ),
              )
            }
          >
            {t("Calibrate")}
          </button>
        </>
      ) : (
        s.steering === "split" && (
          <label>
            {t("Steering")}
            <select
              value={Number(s.smooth)}
              onChange={(e) => settings({ smooth: !!+e.target.value })}
            >
              <option value="1">{t("Smooth")}</option>
              <option value="0">{t("Instant")}</option>
            </select>
          </label>
        )
      )}
      <div className="option-list">
        {(
          [
            ["showTouch", "Touch controls"],
            ["autoGas", "Auto-accelerate"],
            ["dedicatedHB", "Handbrake button"],
            ["leftHanded", "Left-handed layout"],
            ["haptics", "Haptic vibration"],
          ] as const
        ).map(([key, name]) => (
          <label key={key}>
            <input
              type="checkbox"
              checked={s[key]}
              onChange={(e) => settings({ [key]: e.target.checked })}
            />
            {t(name)}
          </label>
        ))}
      </div>
      {s.haptics && range("pulseStrength", "Vibration strength")}
      {range("size", "Button size", 75, 150, 5)}
      {range("opacity", "Button opacity", 30, 100, 5)}
      <label>
        Custom stage · unranked
        <input
          type="file"
          accept=".json"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void custom(file);
          }}
        />
      </label>
      <small className="car-credit">
        GRAVELDAY · Built by Shambhoo Narwaria · Ferrari 458 Italia ·
        vicent091036 via Three.js ·{" "}
        <a href="/models/cars/CREDITS.txt" target="_blank" rel="noreferrer">
          Model credits &amp; license
        </a>
      </small>
    </Modal>
  );
}
