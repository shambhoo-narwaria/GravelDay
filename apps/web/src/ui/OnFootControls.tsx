import {
  equipHeroPaint,
  getHeroPaints,
} from "../engine/freeRoam/registry/HeroPaintStore";
import { applyHeroVariantFromPool } from "../engine/car/HeroCarBuilder";
import { fightingSkill } from "../engine/freeRoam/FightingSkill";
import { MoodSelector } from "./MoodSelector";
import { useEffect, useRef, useState } from "react";
import { CarFront, Coffee, Footprints, Sparkles } from "lucide-react";
import type { FreeRoam } from "../engine/freeRoam/FreeRoam";
import { game as g } from "../store";

export function OnFootControls({ session: r }: { session: FreeRoam }) {
  const onFoot = r.onFoot;
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const lookPointer = useRef<{
    id: number;
    x: number;
    y: number;
    startX: number;
    startY: number;
    downAt: number;
    isMouse: boolean;
  } | null>(null);
  const attackStart = useRef(0);
  const guardStart = useRef(0);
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
          lookPointer.current = {
            id: e.pointerId,
            x: e.clientX,
            y: e.clientY,
            startX: e.clientX,
            startY: e.clientY,
            downAt: performance.now(),
            isMouse: e.pointerType === "mouse" && e.button === 0,
          };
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
          const lp = lookPointer.current;
          if (lp?.id === e.pointerId) {
            const moved = Math.hypot(
              e.clientX - lp.startX,
              e.clientY - lp.startY,
            );
            if (
              lp.isMouse &&
              moved < 7 &&
              onFoot.phase === "on_foot" &&
              !onFoot.insideHome &&
              !onFoot.room
            ) {
              const heldMs = performance.now() - lp.downAt;
              onFoot.startStrike(false, heldMs >= 260);
            }
            lookPointer.current = null;
          }
        }}
        onPointerCancel={(e) => {
          if (lookPointer.current?.id === e.pointerId)
            lookPointer.current = null;
        }}
      />

      {/* GTA Action Prompts (center bottom — clickable on desktop & touch) */}
      <div className="onfoot-prompts" onContextMenu={(e) => e.preventDefault()}>
        {onFoot.scene && (
          <>
            <button
              className="gta-prompt primary"
              onClick={() => r.interactVenue()}
            >
              {g.settings.showTouch ? "Stand up" : "E · Stand up"}
            </button>
            <MoodSelector compact />
          </>
        )}
        {onFoot.canHold &&
          !onFoot.nearbyVenue &&
          !onFoot.nearbyCar &&
          !r.canGreet && (
            <button
              className="gta-prompt venue"
              onClick={() => {
                onFoot.handsEnabled = !onFoot.handsEnabled;
                g.update();
              }}
            >
              {g.settings.showTouch ? "" : "H · "}
              {onFoot.handsEnabled ? "Let go" : "Hold hands"}
            </button>
          )}
        {r.garage && onFoot.nearbyVenue?.action === "Garage" && (
          <div className="home-finishes">
            {getHeroPaints().map((f) => (
              <button
                key={f.id}
                disabled={!f.owned}
                aria-pressed={f.equipped}
                onClick={() => {
                  equipHeroPaint(f.id);
                  r.goHome();
                  applyHeroVariantFromPool(g.model.root, f.id);
                }}
              >
                {f.label}
                {f.owned ? "" : " · Locked"}
              </button>
            ))}
            <button onClick={() => r.goHome()}>Recall car</button>
          </div>
        )}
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
            {onFoot.nearbyVenue.isCafeNarwaria ||
            /coffee/i.test(onFoot.nearbyVenue.action) ? (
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
        {!onFoot.scene &&
          (!onFoot.nearbyVenue || onFoot.insideHome) &&
          r.canGreet && (
            <button className="gta-prompt venue" onClick={() => r.greet()}>
              {(g.settings.showTouch ? "" : "G · ") + r.greetAction}
            </button>
          )}
        {!r.canGreet &&
          !onFoot.nearbyCar &&
          !onFoot.nearbyVenue &&
          !g.settings.showTouch && (
            <div className="onfoot-hint">
              <Footprints size={14} />
              <span>
                On foot with partner · Car {carDist} m away
                {!g.settings.showTouch &&
                  " · Drag to look · WASD / Shift · Click or J punch · L heavy · X dodge/block · K partner"}
              </span>
            </div>
          )}
      </div>

      {(onFoot.melee.hp < onFoot.melee.maxHp ||
        onFoot.melee.active ||
        onFoot.melee.bannerTimer > 0) &&
        !onFoot.insideHome &&
        !onFoot.room && (
          <div
            style={{
              position: "fixed",
              left: "50%",
              bottom: g.settings.showTouch ? 132 : 92,
              transform: "translateX(-50%)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 6,
              pointerEvents: "none",
              zIndex: 24,
            }}
          >
            {onFoot.melee.banner && (
              <div
                style={{
                  padding: "4px 12px",
                  borderRadius: 999,
                  background: "rgba(18, 22, 30, 0.88)",
                  border: "1px solid rgba(255, 196, 72, 0.65)",
                  color: "#ffd97d",
                  fontSize: 12,
                  fontWeight: 800,
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                }}
              >
                {onFoot.melee.banner}
              </div>
            )}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "5px 10px",
                borderRadius: 10,
                background: "rgba(12, 16, 24, 0.82)",
                border: "1px solid rgba(255,255,255,0.14)",
                fontSize: 11,
                color: "#e2e8f0",
              }}
            >
              <span style={{ color: "#fbbf24", fontWeight: 700 }}>
                FIGHT LV {fightingSkill.level} · {fightingSkill.tier.title}
              </span>
              <div
                style={{
                  width: 56,
                  height: 5,
                  borderRadius: 999,
                  background: "rgba(255,255,255,0.15)",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    width: `${Math.round(fightingSkill.progress * 100)}%`,
                    height: "100%",
                    background: "#fbbf24",
                  }}
                />
              </div>
            </div>
            <progress
              className="foot-health"
              aria-label="Health"
              max={onFoot.melee.maxHp}
              value={onFoot.melee.hp}
              style={{ position: "static", transform: "none" }}
            />
          </div>
        )}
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

          {!onFoot.scene && (
            <div className="onfoot-actions">
              {!onFoot.room && (
                <>
                  <button
                    type="button"
                    className="onfoot-btn"
                    aria-label="Punch"
                    onPointerDown={() => {
                      attackStart.current = performance.now();
                    }}
                    onClick={(e) =>
                      onFoot.startStrike(
                        false,
                        e.detail !== 0 &&
                          performance.now() - attackStart.current > 280,
                      )
                    }
                  >
                    PUNCH
                  </button>
                  <button
                    type="button"
                    className="onfoot-btn evade"
                    onPointerDown={(e) => {
                      guardStart.current = performance.now();
                      e.currentTarget.setPointerCapture(e.pointerId);
                      onFoot.touchGuard = true;
                    }}
                    onPointerUp={() => {
                      onFoot.touchGuard = false;
                      if (performance.now() - guardStart.current < 230)
                        onFoot.evade();
                    }}
                    onLostPointerCapture={() => {
                      onFoot.touchGuard = false;
                    }}
                    onPointerCancel={() => {
                      onFoot.touchGuard = false;
                    }}
                  >
                    DODGE
                  </button>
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
                </>
              )}
              <button
                type="button"
                className="onfoot-btn enter"
                onClick={() => onFoot.jump()}
              >
                JUMP
              </button>
            </div>
          )}
        </div>
      )}
    </>
  );
}
