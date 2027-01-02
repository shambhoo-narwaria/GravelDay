import { useEffect, useRef, useState } from "react";
import {
  Camera,
  Ellipsis,
  Map,
  Pause,
  RotateCcw,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { game as g, settings } from "../store";
import { t } from "../i18n";
import { MoodSelector, HeadlightSelector } from "./MoodSelector";
import { SpeedModeButton } from "./DrivePanel";
import { Fullscreen } from "./TouchControls";
import type { FreeRoam } from "../engine/freeRoam/FreeRoam";

// The driving HUD already refreshes on each telemetry update, including after rotation.
export function compactDrivingView() {
  return (
    g.input.mobile ||
    g.settings.showTouch ||
    innerWidth <= 900 ||
    innerHeight <= 560
  );
}

type Props = { city?: FreeRoam; multiplayer?: boolean; tune?: () => void };

export function DrivingActions({ city, multiplayer, tune }: Props) {
  const [expanded, setExpanded] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLDivElement>(null);
  function dismiss() {
    setExpanded(false);
    button.current?.focus({ preventScroll: true });
  }
  useEffect(() => {
    if (!expanded) return;
    // Close without swallowing a tap on a pedal or another driving control.
    function outside(e: Event) {
      const target = e.target as Node;
      if (
        !drawer.current?.contains(target) &&
        !button.current?.contains(target)
      )
        setExpanded(false);
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        dismiss();
      }
    }
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside);
    window.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside);
      window.removeEventListener("keydown", escape, true);
    };
  }, [expanded]);

  return (
    <div className="drive-tools">
      <nav
        aria-label="Driving controls"
        className={city ? "quick-actions roam-nav" : "quick-actions"}
      >
        {city && !city.story ? (
          <button
            title="City map"
            aria-label="City map"
            onClick={() => g.action("KeyM")}
          >
            <Map />
          </button>
        ) : (
          !multiplayer && (
            <button
              title="Restart"
              aria-label="Restart"
              onClick={() => g.action("KeyR")}
            >
              <RotateCcw />
            </button>
          )
        )}
        <button
          title="Camera"
          aria-label="Camera"
          onClick={() => g.action("KeyC")}
        >
          <Camera />
        </button>
        {!multiplayer && (
          <button
            title="Pause"
            aria-label="Pause"
            onClick={() => g.action("Escape")}
          >
            <Pause />
          </button>
        )}
        <button
          ref={button}
          title="More"
          aria-label="More"
          aria-expanded={expanded}
          aria-controls={expanded ? "driving-options" : undefined}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? <X /> : <Ellipsis />}
        </button>
      </nav>
      {expanded && (
        <div
          id="driving-options"
          className="driving-options"
          ref={drawer}
          role="group"
          aria-label="More driving controls"
        >
          {city?.story ? (
            <button
              onClick={() => {
                g.audio.beep(390, 0.32, 0.2, false, 0, "triangle");
                g.audio.beep(490, 0.32, 0.18, false, 0, "triangle");
              }}
            >
              Horn
            </button>
          ) : (
            <MoodSelector />
          )}
          <HeadlightSelector />
          <div className="drive-shortcuts">
            {city && !city.story && (
              <>
                <button
                  onClick={() => {
                    dismiss();
                    city.goHome();
                  }}
                >
                  Go Home
                </button>
                <button
                  title="Reset to road"
                  onClick={() => {
                    dismiss();
                    g.action("KeyR");
                  }}
                >
                  <RotateCcw /> Reset to road
                </button>
                {city.life && (
                  <>
                    <button
                      aria-pressed={city.life.heat.enabled}
                      onClick={() => {
                        const l = city.life!;
                        l.heat.enabled = !l.heat.enabled;
                        if (!l.heat.enabled) l.clear();
                        g.update();
                      }}
                    >
                      City Heat · {city.life.heat.enabled ? "On" : "Off"}
                    </button>
                    <button
                      aria-pressed={city.life.ambient}
                      onClick={() => {
                        city.life!.ambient = !city.life!.ambient;
                        g.update();
                      }}
                    >
                      Street life · {city.life.ambient ? "On" : "Off"}
                    </button>
                    <button
                      onClick={() => {
                        dismiss();
                        city.callCar();
                      }}
                    >
                      Call my car
                    </button>
                  </>
                )}
                <SpeedModeButton />
              </>
            )}
            {tune && !multiplayer && (
              <button title="Tuning" onClick={tune}>
                <SlidersHorizontal />
                {t("Tuning")}
              </button>
            )}
            {!multiplayer && !city?.story && (
              <button onClick={() => g.action("KeyP")}>
                <Camera /> Photo mode
              </button>
            )}
            {city?.story && (
              <button
                type="button"
                aria-pressed={g.settings.voiceRadio}
                onClick={() => settings({ voiceRadio: !g.settings.voiceRadio })}
              >
                {g.settings.voiceRadio ? <Volume2 /> : <VolumeX />}
                {g.settings.voiceRadio ? "Voice: On" : "Voice: Off"}
              </button>
            )}
            <Fullscreen labeled />
          </div>
        </div>
      )}
    </div>
  );
}
