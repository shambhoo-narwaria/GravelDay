import { useEffect, useRef, useState } from "react";
import { CarFront, Coffee, Footprints, Sparkles } from "lucide-react";
import type { FreeRoam } from "../engine/freeRoam/FreeRoam";
import { game as g } from "../store";

export function OnFootControls({ session: r }: { session: FreeRoam }) {
  const onFoot = r.onFoot;
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const lookPointer = useRef<{ id: number; x: number; y: number } | null>(null);
  const stickRef = useRef<HTMLDivElement>(null);
  const stickPointer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (onFoot) {
        onFoot.touchMove.x = 0;
        onFoot.touchMove.y = 0;
        onFoot.touchSprint = false;
      }
    };
  }, [onFoot]);

  if (!onFoot || !onFoot.active) return null;

  const updateStick = (clientX: number, clientY: number) => {
    const el = stickRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const maxR = rect.width * 0.38;
    let dx = (clientX - cx) / maxR;
    let dy = (cy - clientY) / maxR; // up is +1 forward
    const mag = Math.hypot(dx, dy);
    if (mag > 1) {
      dx /= mag;
      dy /= mag;
    }
    onFoot.touchMove.x = dx;
    onFoot.touchMove.y = dy;
    setKnob({ x: dx * maxR, y: -dy * maxR });
  };

  const resetStick = () => {
    stickPointer.current = null;
    onFoot.touchMove.x = 0;
    onFoot.touchMove.y = 0;
    setKnob({ x: 0, y: 0 });
  };

  const carDist = Math.round(
    Math.hypot(onFoot.boy.x - r.car.x, onFoot.boy.z - r.car.z),
  );

  return (
    <>
      {/* Full-screen camera orbit surface (mouse drag on desktop, right-thumb drag on phone) */}
      <div
        className="onfoot-look"
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          if (lookPointer.current) return;
          lookPointer.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
          (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const lp = lookPointer.current;
          if (!lp || lp.id !== e.pointerId) return;
          const dx = e.clientX - lp.x;
          const dy = e.clientY - lp.y;
          lp.x = e.clientX;
          lp.y = e.clientY;
          onFoot.addLook(dx * 0.0065, dy * 0.0045);
        }}
        onPointerUp={(e) => {
          if (lookPointer.current?.id === e.pointerId)
            lookPointer.current = null;
        }}
        onPointerCancel={(e) => {
          if (lookPointer.current?.id === e.pointerId)
            lookPointer.current = null;
        }}
      />

      {/* GTA Action Prompts (center bottom — clickable on desktop & touch) */}
      <div className="onfoot-prompts" onContextMenu={(e) => e.preventDefault()}>
        {onFoot.canCancel && (
          <button
            className="gta-prompt primary"
            onClick={() => onFoot.cancel()}
          >
            Cancel
          </button>
        )}
        {onFoot.phase === "on_foot" && onFoot.nearbyCar && (
          <button
            type="button"
            className="gta-prompt primary"
            onClick={() => r.toggleOnFoot()}
          >
            <CarFront size={18} />
            <span>
              {g.settings.showTouch
                ? onFoot.nearbyCar.kind === "traffic"
                  ? "Take"
                  : "Drive"
                : onFoot.nearbyCar.kind === "traffic"
                  ? "F · Take"
                  : "F · Drive"}{" "}
              {onFoot.nearbyCar.label}
            </span>
          </button>
        )}
        {onFoot.phase === "on_foot" && !onFoot.coffee && onFoot.nearbyVenue && (
          <button
            type="button"
            className="gta-prompt venue"
            onClick={() => r.interactVenue()}
          >
            {onFoot.nearbyVenue.isCafeNarwaria ? (
              <Coffee size={18} />
            ) : (
              <Sparkles size={18} />
            )}
            <span>
              {g.settings.showTouch ? "" : "E · "}
              {onFoot.nearbyVenue.action}
            </span>
          </button>
        )}
        {r.canGreet && <button className="gta-prompt venue" onClick={()=>r.greet()}>{(g.settings.showTouch?"":"G · ")+r.greetAction}</button>}
        {!r.canGreet && !onFoot.nearbyCar && !onFoot.nearbyVenue && !g.settings.showTouch && (
          <div className="onfoot-hint">
            <Footprints size={14} />
            <span>
              On foot with partner · Car {carDist} m away
              {!g.settings.showTouch &&
                " · Drag to look · WASD / Shift / Alt · Space to jump"}
            </span>
          </div>
        )}
      </div>

      {/* Mobile Virtual Thumbstick + Sprint / Enter Buttons */}
      {g.settings.showTouch && (
        <div className="onfoot-touch" onContextMenu={(e) => e.preventDefault()}>
          <div
            ref={stickRef}
            className="onfoot-stick"
            onPointerDown={(e) => {
              e.stopPropagation();
              stickPointer.current = e.pointerId;
              (e.currentTarget as HTMLDivElement).setPointerCapture(
                e.pointerId,
              );
              updateStick(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (stickPointer.current !== e.pointerId) return;
              updateStick(e.clientX, e.clientY);
            }}
            onPointerUp={(e) => {
              if (stickPointer.current === e.pointerId) resetStick();
            }}
            onPointerCancel={resetStick}
          >
            <div
              className="onfoot-knob"
              style={{
                transform: `translate(${knob.x}px, ${knob.y}px)`,
              }}
            />
          </div>

          <div className="onfoot-actions">
            <button
              type="button"
              className="onfoot-btn sprint"
              onPointerDown={(e) => {
                e.stopPropagation();
                onFoot.touchSprint = true;
              }}
              onPointerUp={() => {
                onFoot.touchSprint = false;
              }}
              onPointerCancel={() => {
                onFoot.touchSprint = false;
              }}
              onPointerLeave={() => {
                onFoot.touchSprint = false;
              }}
            >
              RUN
            </button>
            <button
              type="button"
              className="onfoot-btn enter"
              onClick={() => onFoot.jump()}
            >
              JUMP
            </button>
          </div>
        </div>
      )}
    </>
  );
}
