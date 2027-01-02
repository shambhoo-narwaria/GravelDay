# GRAVELDAY open-world development brief

Work as a gameplay engineer and interaction designer on an original Bengaluru driving adventure. Aim for the continuity, physical weight and street activity of a modern open-world game. Keep the existing characters, story, local landmarks, artwork and controls. Free Roam stays available from first launch through the finale. Keep Daily Rally one tap away.

For each pass, reproduce the issue in game, identify its cause, implement the smallest coherent change and verify it before moving on. Preserve existing saves, route data and unrelated work. Record concrete evidence and device limitations. Never infer performance from a screenshot.

## Playable acceptance route

1. **City life**. Spawn on Church Street. Watch both pedestrian models through a full walking loop, a pause, a horn reaction and a turnaround. Feet stay under hips. Shadows never rotate bodies. Stable identities survive tile changes.
2. **On foot**. Exit, turn, walk slowly, sprint, reverse, jump and land. Compare 30 and 60 Hz. Both partners should lean, settle and adjust cadence to ground movement. No steps against walls. Rejoin around the bonnet, enter and close both doors.
3. **Street interactions**. Walk toward parked and moving vehicles. Traffic must respond to either partner on the same road level. Respect elevated decks. Stop at a venue and return to the car.
4. **Driving and navigation**. Check throttle, brake, wet turns and a collision. Route from Hebbal toward KIA. Verify deck heights at crossings, toll lanes, rerouting and route cleanup.
5. **Story and recovery**. Start a mission, pause, retry and exit into Free Roam. Check saved upgrades and removal of mission actors. Verify finale continuation and Daily Rally access.
6. **Presentation**. Check touch reach in landscape, camera clearance, sound and haptic settings. Keep the road center clear. Exercise keyboard and mobile paths.
7. **Release**. Run workspace tests, type checks, production build and applicable browser scenarios. Compare built assets with the tested source. On real phones measure warm frame times and memory through a repeated drive before claiming a mobile budget.

Treat this as a test plan. Mark a pass complete only with recorded evidence.

## First pass verification

- Church Street in Chromium at 844 × 390 with touch emulation and 1200 × 680 desktop. Verified all visible instance transforms and measured both skins across 48 sampled poses each. Minimum sampled heights were 1.728 and 1.730 m. Both doors opened and closed in both directions.
- The city-life browser scenario covered horn, exit, jump, portrait and landscape controls, re-entry, heat, repair, travel and the walking map. The movement test compared 30 and 60 Hz.
- All 122 workspace tests passed. The production web build passed. Simulated online, failed-network and server-error launches against the generated worker.
- Still open for manual playtesting are extended pedestrian encounters, the complete mission and airport drive, physical phone performance and the deployed server. The development refresh guard compiled but needs a live module replacement check.

## Street life and fleet audit

Shambhoo Narwaria

### How to play

Walk with WASD or the touch stick. Hold Alt for a 1.6 m/s stroll. Push the stick partway for slower movement on mobile. Full walking speed is 2.75 m/s. Hold Shift or RUN for 6 m/s. Stop near a walker away from the car and venue prompts. Press G or tap Wave. The closest available resident within 3.8 m responds. Stay nearby and tap Ask a local or press G again. Choose Show route to visit their suggested landmark. If you already have a destination, the resident gives its straight-line distance and keeps your route intact. Horn and sprint reactions take priority. Walking pairs can pause for a conversation or move aside. Residents share the two existing models and a GPU atlas with idle, walking and waving poses.

Press F or use the action prompt for a nearby vehicle. Move during the approach to cancel. Press C for camera changes and use Call My Car to recover the original vehicle. FleetProfile.ts defines contact dimensions, mass, camera offsets and access points. FleetDynamics.ts defines power, drag, launch limits, brakes, grip, wheelbase and handling for the eight street vehicles. They share the fixed-step vehicle solver. The scooter uses a continuously variable ratio. Two-wheelers use a narrow four-contact approximation. Personal garage upgrades resume when you call your car.

EngineVoices.ts defines the sound and launch pulse for each of six garage cars and eight city rides. CarAudio.ts reuses the active oscillators. DrivePulses.ts handles brake onset, shifts, surfaces and impacts. Mobile Free Roam caps ordinary traffic by quality at 6, 10, 14, 18 or 22 and requests at most two ambient models concurrently. Story density uses the mission settings.

Run `pnpm --filter @gravelday/web exec vitest run test/fleetDynamics.test.ts` for standing starts and dry and wet stops from 60 km/h on flat pavement. With the development server running, `node tests/fleet.mjs` checks engine output and vehicle transfers. Use `node tests/city-life.mjs` for the touch interaction.

### Reproducible measurements

- Four seconds from rest at both 30 and 60 Hz produced 10.8553 m and 13 walking footsteps, or 23.5200 m and 18 sprint footsteps. The test then holds movement against a fixed obstruction for one second and checks for zero new steps.
- The two pedestrian batches still share one shadow batch. Nearby pair checks run at 5 Hz with a maximum of 15 pairs on Low, 66 on Medium and 153 on High and Ultra. Potato skips crowds and the automatic traffic GLB preload. Borrowing a vehicle can still fetch models. No device frame-time claims are implied.
- The eight traffic files and two unoccupied rides were already present in the workspace. The largest is ride-bike.glb at 434,616 bytes. The main hero model is separate from this limit.
- `tests/fleet.mjs` uses injected nearby vehicle targets to exercise the handoff and advances boarding with fixed steps. It captures chase, side, front three-quarter and cockpit views. This isolates model alignment from random traffic. It does not measure a moving interception or force the player through a specific traffic route.

### Vehicle inspection

Measurements are camera height in metres at the Church Street spawn. Seating refers to visible poses. The stock test uses rally model 1 because model 0 is replaced asynchronously by the hero coupe.

| Vehicle | Boarding and seat arrangement | Camera height | Glass and cockpit |
| --- | --- | ---: | --- |
| Hero coupe | Opposite doors, two seats | 1.00 | Original glass, dashboard and mirror |
| Stock rally | Opposite doors, two seats | 1.23 | Original glass and stock wheel |
| Commuter bike | Side mount, passenger behind driver | 1.59 | Open, visible handlebars |
| Scooter | Side mount, narrower stance, passenger behind | 1.53 | Open, mirrors and handlebars |
| Auto | Left front bay and left rear bench | 1.33 | Canopy, separate cockpit with amber frame |
| BMTC bus | Both approach the left front, right-hand driver | 2.34 | High panoramic view with 335E display |
| Hatchback | Two side portals, paired seats | 1.30 | Tapered window mask and SN dashboard |
| Sedan | Lower paired seats | 1.11 | Lower window band and SN dashboard |
| SUV | Raised paired seats | 1.45 | Higher beltline and SN dashboard |
| Patrol | Raised paired seats, roof bar | 1.53 | Separate glazing profile and SN dashboard |

The borrowed closed vehicles use a lightweight interior when in first person because their traffic GLBs were made to be viewed from outside. Dashboard markings are decorative. The live speed is in the HUD. Window masks approximate the glazing on single-material shells. The camera and shader checks are not a guarantee of zero clipping at every steering angle, body pose or street obstruction.

### Files in this pass

- Added `apps/web/src/engine/freeRoam/FleetProfile.ts`, `apps/web/src/engine/freeRoam/FleetCabin.ts` and `tests/fleet.mjs`.
- Changed under `apps/web/src/engine/freeRoam/` the files `CharacterActor.ts`, `OnFootController.ts`, `CityLife.ts`, `Crowd.ts`, `FreeRoam.ts`, `FreeRoamPhysics.ts`, `Traffic.ts`, `TrafficDynamics.ts` and `TrafficFlow.ts`.
- Changed under `apps/web/src/engine/` the files `car/CabinOccupants.ts`, `CameraRig.ts`, `AudioEngine.ts` and `audio/CarAudio.ts`.
- Changed `apps/web/src/ui/FreeRoamHUD.tsx`, `apps/web/src/ui/OnFootControls.tsx`, `apps/web/test/onFoot.test.ts`, `apps/web/test/traffic.test.ts`, `apps/web/test/cityLife.test.ts`, `tests/city-life.mjs` and this brief.
- The shared rally simulation, story scripts and existing vehicle binaries were left intact.

### Earlier verification record

- Workspace type checking, production build and 125 tests passed. Shared tests include Daily Rally and replay checks. Web tests include story progression and routes.
- Chromium passed the fleet, doors, city-life and airport scenarios. The fleet run checked the eight street transfers, personal car recovery and 40 screenshots across ten layouts. The mobile and desktop door runs measured standing height above 1.72 m across 72 poses per model. The touch scenario checked control rectangles at 844 × 390, 390 × 844 and 1280 × 720. It positioned the player near a walker and triggered the greeting directly.
- The 6,844.65 m airport route passed, including deck and ground access at the Trumpet crossing. Nine tiles were active and 18 cached at KIA. The first run revealed that an empty crowd could compile without its instance color buffer. Preallocating it resolved the WebGL error on rerun.
- Open checks include physical mobile profiling, extended free play in each mood, moving interceptions under real input, and a full manual story playthrough. No production deployment was performed.
