import { SkipForward, Volume2, VolumeX } from "lucide-react";
import { game as g, settings, toast, modal } from "../store";
import { songs } from "../engine/AudioEngine";
import { cameras } from "../engine/CameraRig";
import { languages, t } from "../i18n";
import { Modal } from "./common";
import { trackSchema, validateTrack } from "@gravelday/shared";
export function Music() {
  const s = g.settings;
  return (
    <div className="music">
      <button
        title="Toggle audio"
        onClick={() => settings({ muted: !s.muted })}
      >
        {s.muted ? <VolumeX /> : <Volume2 />}
        <span>
          {s.song + 1}/6 · {songs[s.song]}
        </span>
      </button>
      <button
        title="Next song"
        onClick={() => settings({ song: (s.song + 1) % 6 })}
      >
        <SkipForward />
      </button>
    </div>
  );
}
async function requestTilt() {
  try {
    const d = DeviceOrientationEvent as typeof DeviceOrientationEvent & {
      requestPermission?: () => Promise<string>;
    };
    if (d.requestPermission && (await d.requestPermission()) !== "granted")
      throw Error();
    settings({ tilt: true });
  } catch {
    toast("Orientation unavailable or permission denied");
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
    k: "master" | "sfx" | "music" | "size" | "strength",
    name: string,
    min = 0,
    max = 1,
    step = 0.01,
  ) {
    return (
      <label>
        {t(name)} · {max === 1 ? Math.round(s[k] * 100) + "%" : s[k]}
        <input
          type="range"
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
            {cameras.slice(0, 5).map((x, i) => (
              <option key={x} value={i}>
                {x}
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
            {[30, 60, 120].map((n) => (
              <option key={n} value={n}>
                {n} FPS
              </option>
            ))}
          </select>
        </label>
      </div>
      <b>{t("Graphics")}</b>
      <div className="row flex-wrap">
        {(["Potato", "Low", "High"] as const).map((graphics) => (
          <button
            key={graphics}
            className={graphics === s.graphics ? "active" : ""}
            onClick={() =>
              settings({ graphics, fps: graphics === "High" ? 60 : 30 })
            }
          >
            {graphics}
          </button>
        ))}
      </div>
      <div className="row flex-wrap">
        {(["guidance", "reducedMotion"] as const).map((k) => (
          <label key={k}>
            <input
              type="checkbox"
              checked={s[k]}
              onChange={(e) => settings({ [k]: e.target.checked })}
            />{" "}
            {t(k === "guidance" ? "Corner guidance" : "Reduced motion")}
          </label>
        ))}
      </div>
      {range("master", "Master")}
      {range("sfx", "Effects")}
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
      <h3>{t("Controls")}</h3>
      <div className="row">
        <button
          className={!s.tilt ? "active" : ""}
          onClick={() => settings({ tilt: false })}
        >
          {t("Buttons")}
        </button>
        <button className={s.tilt ? "active" : ""} onClick={requestTilt}>
          {t("Tilt")}
        </button>
      </div>
      {range("strength", "Tilt strength", 1, 10, 1)}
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
      {range("size", "UI size", 75, 150, 5)}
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
    </Modal>
  );
}
