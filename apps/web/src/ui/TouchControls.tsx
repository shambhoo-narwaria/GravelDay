import { useState, type PointerEvent } from "react";
import { Expand, Smartphone, X } from "lucide-react";
import { game as g, toast } from "../store";
import { t } from "../i18n";
import type { Control } from "../engine/TouchInput";

export function Fullscreen({ labeled = false }: { labeled?: boolean }) {
  if (!document.fullscreenEnabled) return null;
  return (
    <button
      title={t("Fullscreen")}
      aria-label={t("Fullscreen")}
      onClick={() => {
        const toggle = document.fullscreenElement
          ? document.exitFullscreen()
          : document.documentElement.requestFullscreen();
        void toggle.catch(() => toast(t("Fullscreen unavailable")));
      }}
    >
      <Expand />
      {labeled && t("Fullscreen")}
    </button>
  );
}

let dismissed = false;
export function RotateTip() {
  const [visible, setVisible] = useState(!dismissed);
  if (!visible) return null;
  const dismiss = () => {
    dismissed = true;
    setVisible(false);
  };
  return (
    <button className="rotate-tip" onPointerUp={dismiss} onClick={dismiss}>
      <Smartphone />
      {t("Rotate for wide view")}
      <X />
    </button>
  );
}

type ContactEvent = PointerEvent<HTMLButtonElement>;
function move(e: ContactEvent) {
  const pad = e.currentTarget.parentElement!.getBoundingClientRect();
  g.input.touch.move(e.pointerId, ((e.clientX - pad.left) * 2) / pad.width - 1);
}
function release(e: ContactEvent) {
  g.input.touch.release(e.pointerId);
}
function PadButton({ control, label }: { control: Control; label: string }) {
  const { touch } = g.input;
  const steering =
    control === "left" || control === "right" || control === "drag";
  return (
    <button
      className={"pad-" + control}
      aria-label={t(label)}
      aria-pressed={touch.held(control)}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        touch.down(e.pointerId, control);
        if (steering) move(e);
      }}
      onPointerMove={steering ? move : undefined}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
    >
      {control === "drag" ? (
        <i style={{ left: 50 + g.input.steer * 39 + "%" }} />
      ) : control === "left" ? (
        "◀"
      ) : control === "right" ? (
        "▶"
      ) : (
        t(label)
      )}
      {control === "gas" && g.settings.autoGas && <small>AUTO</small>}
    </button>
  );
}
export function TouchControls() {
  const s = g.settings;
  // If a saved tilt preference has no live sensor (e.g. HTTP), leave buttons usable.
  const tilt =
    s.steering === "tilt" &&
    g.input.tilt.ready &&
    !g.input.touch.held("left") &&
    !g.input.touch.held("right");
  return (
    <div
      className={"pedals" + (s.leftHanded ? " swapped" : "")}
      dir="ltr"
      style={{ opacity: s.opacity / 100 }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="steering-pad">
        {s.steering === "drag" ? (
          <PadButton control="drag" label="Drag slider" />
        ) : (
          !tilt && (
            <>
              <PadButton control="left" label="Left" />
              <PadButton control="right" label="Right" />
            </>
          )
        )}
      </div>
      {g.manual && (
        <div className="paddles">
          <button
            aria-label="Shift down"
            onPointerDown={(e) => {
              e.preventDefault();
              g.action("KeyQ");
            }}
            onClick={(e) => {
              if (e.detail === 0) g.action("KeyQ");
            }}
          >
            −
          </button>
          <button
            aria-label="Shift up"
            onPointerDown={(e) => {
              e.preventDefault();
              g.action("KeyE");
            }}
            onClick={(e) => {
              if (e.detail === 0) g.action("KeyE");
            }}
          >
            +
          </button>
        </div>
      )}
      <div className="pedal-pad">
        {s.dedicatedHB && <PadButton control="hb" label="HB" />}
        <PadButton control="brake" label="Brake" />
        <PadButton control="gas" label="Gas" />
      </div>
    </div>
  );
}
