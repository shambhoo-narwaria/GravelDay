# GRAVELDAY driving update

## Set up a car

Open **Settings → Speed & handling** before you drive. In **Free Roam**, pause and choose **Drive settings**. The speed preset in **More** on mobile or the instrument panel on desktop cycles between City Cruise (120), Sport (185), Rally (230) and your last Custom value (initially 300 km/h). The slider covers 80–320 km/h in steps of 5. Changes persist locally. Select **Manual** for Q / E downshifts and upshifts, or tap − / + on a touchscreen. Shift down through neutral to reverse at rest and use Gas. In Auto, brake to a stop and hold briefly to reverse.

**Tuning** on a solo stage switches that run to unranked Practice. Exit tuning to start a fresh official lap. Monsoon grip only affects Free Roam. Ranked and multiplayer runs share a fixed rally chassis and stage surface regardless of cosmetic car, weather or saved preferences.

## How to drive

With **Smooth** selected, tap a steering button to adjust your line. Hold for full lock. Slide your thumb to the opposite arrow to catch the rear. The seam has a small buffer to avoid accidental reversals. Drag, tilt and gamepad steering are linear outside their dead zones. Calibrate tilt with the phone in your usual driving position.

Lift the throttle or brush the brake as you enter a bend. To rotate more, turn in, briefly hold **HB** or **Space**, then release and steer toward the slide as you apply power. Easy catches the slide sooner. Balanced allows more rotation. Pro gives you more responsibility for straightening the car. AWD works well for learning, RWD gives more rotation under power, and FWD pulls the car through the exit.

## Physics v5

Inputs and replays run at 60 Hz. Each tick advances two 1/120 s steps. A render frame contributes at most 50 ms. Replays still use transport version 1. Version 4 scores stay stored, but older ghosts and laps are excluded from v5 competition. Update the client and server together.

| Where to tune | What to adjust |
| --- | --- |
| [handling.ts](../packages/shared/src/physics/handling.ts) | Steering time, sensitivity near centre, catch angle, tyre stiffness, brake and handbrake ramps, suspension damping, anti-roll balance, automatic shift thresholds and hold time |
| [vehicleSpecs.ts](../packages/shared/src/physics/vehicleSpecs.ts) | Speed presets, steering lock by speed, chassis, tyre grip by surface, torque curve, gear ratios and official spec |
| [TouchInput.ts](../apps/web/src/engine/TouchInput.ts) | Drag and tilt neutral zones and arrow switch margin |
| [CameraRig.ts](../apps/web/src/engine/CameraRig.ts) | Chase response, bend preview and speed FOV |

The dry tyre curve peaks near 10° of wheel slip. Scrub starts softly around 7° and reaches full strength at 12°. The angle of the car relative to its direction of travel is measured separately for drift scoring. Monsoon grip reduces tyre stiffness and peak traction in Free Roam. A fixed 120 Hz solver drives the suspension, shift timing and grip changes across display refresh rates.

## Measured changes

These are simulation results on a flat, unobstructed road with chassis 0, AWD, automatic transmission, Balanced assists and default power. The same input sequences ran on v4 (commit `947f7b0`) and v5. Tests use Sport with a 185 km/h target except for the 240 km/h tap, which uses a 300 km/h target.

| Test | v4 | v5 |
| --- | ---: | ---: |
| 0–100 km/h on dry asphalt | 3.68 s | 3.50 s |
| 100–0 km/h on dry asphalt | 35.35 m | 35.44 m |
| 100–0 km/h in Monsoon | 37.20 m | 37.90 m |
| 90° turn from 50 km/h on full throttle | 1.88 s | 1.68 s |
| Forward travel until the 90° turn completes | 19.13 m | 18.24 m |
| 240 km/h tap, lateral movement after 1 s | 0.91 m | 0.79 m |
| 240 km/h tap, heading change after 1 s | 0.95° | 0.82° |
| 85 km/h slide, peak body slip | 19.97° | 18.13° |
| Speed at handbrake release | 79.11 km/h | 81.46 km/h |
| Recovery after release | 0.62 s | 0.58 s |

The braking test switches to full brake on the first tick at or above 100 km/h. The highway test applies full right for 100 ms and releases for 900 ms. A single tap changes heading slightly. A second, opposite tap brings the car parallel to the original line.

The drift test uses 300 ms of full right and handbrake at 40% throttle, then 200 ms of 45% counter-steer at 70% throttle before centring. Recovery starts at release and ends once slip stays within 1° and yaw rate within 0.04 rad/s. In the 65 km/h turn-in test, a 28% brake input increased yaw rate from 0.87 to 1.09 rad/s compared with full throttle after 300 ms.

[Vehicle tests](../packages/shared/test/vehicle.test.ts) also cover automatic gear hunting, high-speed recovery, wet braking, suspension settling, direct analog response and a ±1.5 km/h top-speed tolerance at 80, 120, 185, 230, 300 and 320 km/h.

## Verification

Run `pnpm typecheck`, `pnpm test` and `pnpm build`. With a local game running, use `node tests/simcade.mjs` and `node tests/simcade.mjs --mobile`. Touch checks are browser emulation. City crosswalks are inferred from nearby roads, with no claim of surveyed markings. Highway tests use a clear, flat surface.

## Files added or modified for driving and road detail

- `apps/server/src/routes/laps.ts`
- `apps/web/src/engine/AudioEngine.ts`
- `apps/web/src/engine/audio/CarAudio.ts`
- `apps/web/src/engine/CameraRig.ts`
- `apps/web/src/engine/CarBuilder.ts`
- `apps/web/src/engine/car/Berlinetta.ts`
- `apps/web/src/engine/GameEngine.ts`
- `apps/web/src/engine/GhostManager.ts`
- `apps/web/src/engine/InputManager.ts`
- `apps/web/src/engine/freeRoam/FreeRoam.ts`
- `apps/web/src/engine/freeRoam/FreeRoamPhysics.ts`
- `apps/web/src/engine/RoadDetail.ts`
- `apps/web/src/engine/RoadLighting.ts`
- `apps/web/src/engine/freeRoam/CityTileBuilder.ts`
- `apps/web/src/ui/DrivePanel.tsx`
- `apps/web/src/ui/drive.css`
- `apps/web/src/ui/FreeRoamHUD.tsx`
- `apps/web/src/ui/RaceHUD.tsx`
- `apps/web/src/ui/ReplayControls.tsx`
- `apps/web/src/ui/Settings.tsx`
- `apps/web/src/ui/TouchControls.tsx`
- `apps/web/test/freeRoam.test.ts`
- `packages/shared/src/index.ts`
- `packages/shared/src/physics/handling.ts`
- `packages/shared/src/physics/vehicle.ts`
- `packages/shared/src/physics/vehicleSpecs.ts`
- `packages/shared/src/physics/bot.ts`
- `packages/shared/src/physics/tuning.ts`
- `packages/shared/src/physics/simulation.ts`
- `packages/shared/src/types.ts`
- `packages/shared/src/replay/codec.ts`
- `packages/shared/src/replay/verifier.ts`
- `packages/shared/test/core.test.ts`
- `packages/shared/test/vehicle.test.ts`
- `tests/simcade.mjs`
- `document/DRIVING.md`
