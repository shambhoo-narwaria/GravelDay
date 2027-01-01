# GRAVELDAY driving update

## Set up a car

Open **Settings → Speed & handling** before you drive. In **Free Roam**, pause and choose **Drive settings**. The speed-mode button on the instrument panel cycles between City Cruise (120), Sport (185), Rally (230) and your last Custom value (initially 300 km/h). The slider covers 80–320 km/h in steps of 5. Changes persist locally. Select **Manual** for Q / E downshifts and upshifts, or tap − / + on a touchscreen. Shift down through neutral to reverse at rest and use Gas. In Auto, brake to a stop and hold briefly to reverse.

**Tuning** on a solo stage switches that run to unranked Practice. Exit tuning to start a fresh official lap. Monsoon grip only affects Free Roam. Ranked and multiplayer runs share a fixed rally chassis and stage surface regardless of cosmetic car, weather or saved preferences.

## Simulation and measurements

The solver integrates twice per 60 Hz input tick. Render frames contribute at most 50 ms each. Physics version 4 adds progressive third-to-sixth gear pickup and quicker high-speed steering response. Version 3 follows the initial version 2 drivetrain update and includes revised high-speed steering. The replay transport stays at version 1. The client flags legacy clips and skips older ghosts. The API rejects incompatible submissions, returns 410 for old replays and scopes leaderboards to the current physics version. Stored old scores are preserved.

Edit [vehicleSpecs.ts](packages/shared/src/physics/vehicleSpecs.ts) to change chassis values, presets, assists, surface properties, gear ratios and the official spec. Use `vehicleSpec(0, { topSpeedKmh: 300 })` for a custom test. Final drive targets 6,400 rpm in sixth. Drag balances power at the selected speed, with a soft torque taper near the limit.

On flat dry asphalt with the first chassis, default Sport, automatic AWD and full throttle, 0–100 km/h took **3.87 s**. Full braking at the first tick reaching 100 km/h took **35.30 m** to stop. Steady speed after 200 simulated seconds was **184.61 km/h**. These are simulation measurements.

In the 300 km/h Balanced steering check, 40 ticks of full right followed by 20 ticks of full left produced lateral acceleration of **−10.1 m/s²** at the end of the switch. Before the high-speed adjustment it was still **+9.1 m/s²**. A 100 ms right tap produced about **0.8 m** of lateral movement after one second. The assist fades out for the handbrake, scales down in Pro and adapts to available grip. Sharp bends still require braking.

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
- `DRIVING.md`
