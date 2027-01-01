# One Crazy Night

## Playing

Choose **Story Mode** on the GRAVELDAY home screen. Open M01, read the briefing (or hit **Skip & Drive →** / `Enter` to jump straight in) and press Drive. Cross the amber gates at 100 km/h or faster. For a clean pass, go over 47 km/h, come within about 1.1 m of the side of another vehicle and clear its rear without touching it. Follow the turquoise line to the pink finish; missions with live targets or range/upload zones (like M05 tailing and M10's 50 m upload ring) also display a compact directional target arrow and live zone bar under the objective pill.

The upper-right row has Restart, Camera, Pause and More. More contains the horn, lights, Voice Radio toggle and fullscreen. Incoming story transmissions play a character-specific walkie-talkie chirp + static squelch and optional Web Speech Voice Radio (with automatic music/engine ducking while speaking; toggleable in Settings, the Story timeline, or the in-drive More menu). The route radar shows the target and the verification area in the finale. Pause to retry, return to the timeline, exit to Free Roam or go home. On a keyboard use R, C and Escape.

**Free Roam** works on a fresh profile. Open it directly from home or the timeline. Choose a start such as Yelahanka New Town, Hebbal Flyover, Manyata Tech Park or Sahakarnagar. Leave the destination empty for open driving. The city map also supports changing the start during a drive. The finale's **Continue in Free Roam** snaps to a nearby road with a clean coupe, regular city traffic and Golden Mist. Switch moods and headlights in More on phones. Replay Story opens Mission 01 and retains all earnings.

## State and ownership

* The mode selector and story save are separate from the ranked replay engine. The campaign uses the city scene, streamed tiles, shared 120 Hz vehicle step and existing GPS renderer. Each drive owns a fresh story runtime, route, AI list and damage effects. Exit disposes that scene, clears callbacks, input, camera impulses and radio, and restores the previous car and paint. The city session is rebuilt on a retry, so cold tiles may briefly show a loader.
* The browser stores progression locally in `gd.story.v1` for this origin, and signed-in players automatically cloud-sync their save via `GET/PUT /api/story/save` (`StorySave` table). Guest progress merges into an account on sign-in, offline changes retry on reconnect, and signing out clears the local account cache so shared browsers stay isolated. The save includes upgrades, best times, stars, cash, vehicle and unlocks. M06 adds Stage 2 ECU plus the **Metro Purple** paint in the Main Garage, and M10 awards the **Custom Matte Coupe**, sunrise mood, and unlocks **Namma Turbo** + **Mysuru Gold** in the Main Garage. Each mission first-clear also pays one-time Main Garage Coins (up to 1,990 coins total), and players can convert Story cash (`₹250 → 50 coins`) via `POST /api/story/convert-cash` inside the Story Garage. Story performance upgrades apply across Free Roam and Story Mode, and after M10 players can switch Free Roam freely between their Main Garage car/paint and the Custom Matte Coupe.
* A first pass earns the base amount plus 25% per star above one. A replay earns 40% plus only newly reached star tiers. The runtime guards against multiple payouts during the same result screen.
* The special actors follow connected graph paths with limited acceleration, corner anticipation, lateral offsets and checks for nearby ambient traffic. Kiran and the SUVs use variants of the existing traffic meshes. Vehicles use mass-weighted contact and displacement, with one dominant dent per vehicle. Damage is visual in Free Roam. The glass shader and pooled fragments approximate breakage. Parked cars and autos can be pushed, with state local to the loaded tile.

## Map and route decisions

[All resolved player, gate, finish and actor coordinates](story-coordinates.csv) include projected metres, heading in radians and approximate WGS84 coordinates. The source references remain in [story_missions.json](../apps/web/src/engine/story/story_missions.json). X increases east, Z south. Yaw zero faces north. Reference waypoints describe narrative locations. The playable gates are interpolated along the graph at equal distance intervals. M07–M10 follow the mapped road graph through the airport corridor. Their hub anchors take priority over the narrative coordinates. The road surface stays flat at flyovers. Buildings, gantries and toll booths are game scenery. The final upload locks at 100% and the player must reach Cargo Road before the deadline.

| Episode | Playable length | Resolution |
|---|---:|---|
| M01 | 3,100 m | Yelahanka graph route from 950 m, six amber gates before the finish |
| M02 | 3,040 m | Last section toward Manyata, starting 5,900 m into a long detour |
| M03 | 3,695 m | Hebbal approach from 950 m, plus a 35 m head start over two SUVs |
| M04 | 2,550 m | Service road toward Sahakara Nagar from 2,050 m |
| M05 | 3,030 m | Jakkur Main Road, first section with a 63 m lead for the sedan |
| M06 | 4,750 m | Relay relocated to Outer Ring Road, starting 2,390 m into the corridor |
| M07 | 5,917 m | Kogilu approach to KIA Airport Road via Bellary Road |
| M08 | 5,800 m | Northbound NH 44 via Chikkajala to Sadahalli Toll Plaza |
| M09 | 2,557 m | Toll approach through the Trumpet loop to the eastbound airport exit |
| M10 | 4,288 m | KIAL Entry Road and Terminal 1 access to Cargo Road |

## Tuning and file inventory

Paths below are relative to `apps/web/src/` unless otherwise indicated.

| Files | Responsibilities and controls |
|---|---|
| `engine/story/GameModeManager.ts`, `engine/story/SaveManager.ts` | Mode selection, unlocks, local storage, costs and upgrade factors. Set `UNLOCK_ALL_STORY_MISSIONS` to true for QA on a disposable browser profile and restore false before release. Default is false. |
| `engine/story/story_missions.json`, `engine/story/MissionEngine.ts` | Dialogue, triggers, timeLimitSec, objectiveConfig, trafficProfile density, mix and speedScale, reward amounts, star thresholds, radio timing and damage. The hit multiplier is 24 with a 0.38 s repeat guard. |
| `engine/story/StoryRoute.ts`, `engine/story/StoryRun.ts`, `engine/story/SpecialVehicleAI.ts` | Crop offsets, alternate corridor endpoints, wetness, grip and sky colours, countdown, gates, audio, live targets. Adjust the speed clamps and the multipliers on the distance behind for rubber-banding. |
| `ui/LandingOverlay.tsx`, `ui/FreeRoamUI.tsx`, `ui/StoryUI.tsx`, `ui/story.css`, `ui/roam.css` | Mode entries, timeline, briefing, garage, portraits, results, replay and finale. |
| `ui/DrivingActions.tsx`, `ui/drivingActions.css`, `ui/MoodSelector.tsx`, `ui/FreeRoamHUD.tsx`, `ui/MapPainter.ts` | Mobile controls, manual sunrise, objective and radio, target radar and proximity ring. |
| `engine/GameEngine.ts`, `engine/freeRoam/FreeRoam.ts`, `engine/freeRoam/FreeRoamPhysics.ts` | Session lifecycle, fixed steps, damage reset, city-only upgrade application, painted and loose surface modifiers. Top speed uses the existing 320 km/h ceiling and 5 km/h increments. |
| `packages/shared/src/physics/tuning.ts`, `packages/shared/src/physics/vehicle.ts` at repository root | Optional grip, drag, braking and roll multipliers, neutral by default. |
| `engine/freeRoam/TrafficDynamics.ts`, `engine/freeRoam/TrafficFlow.ts`, `engine/freeRoam/Traffic.ts` | Increase dynamics.bus.mass for heavier buses. Increase feel.passGap to ease close passes. Tune passMin, comboTime, draftDrag, glass, trauma and hitstop here. Vehicle AI and rendering use local distance checks and instancing. |
| `engine/freeRoam/CrashEffects.ts`, `engine/Effects.ts`, `engine/CameraRig.ts`, `engine/audio/CarAudio.ts`, `engine/DrivePulses.ts` | Damage shaders, debris, spray, impact shake and sound, draft and vibration. Particle budgets are in feel.sparksMobile and feel.sparksDesktop. |
| `engine/CarBuilder.ts`, `engine/car/HeroCarBuilder.ts`, `engine/car/ParkedCars.ts`, `engine/freeRoam/CityTileBuilder.ts`, `engine/freeRoam/StreetLife.ts`, `engine/freeRoam/FreeRoamStreamer.ts` | Body paint tagging, parked vehicle instances, street geometry, crosswalk metadata and tile lifetime. |
| `apps/web/test/story.test.ts`, `apps/web/test/traffic.test.ts`, `tests/story.mjs` at repository root | Objective, route simulation, collision and mobile integration coverage. |

## Verification and playtest checklist

The airport expansion adds 5 selectable stops to the original 17. The Sadahalli–Cargo Road route measures 6.845 km and includes an explicit left exit cue for the Trumpet ramp. The graph stores directed edges in two contiguous Uint32Arrays. Mobile streaming is limited to 9 active tiles and 18 cached tile records. See [the map bake guide](../scripts/free-roam/README.md) for the airport preset and [the mobile airport check](../tests/airport.mjs) for visit assertions.

The implementation run passed 97 tests across four packages, TypeScript checks, the production build and `git diff --check`. There is no root or web lint script. Mobile Chromium loaded all ten episodes without console errors. The integration tests covered initial access from the timeline, M01 radio and restart, M02 failure and retry, quitting an active M03 pursuit, M10 continuation and the restored manual controls. The More panel cleared the handbrake at both 844 × 390 and 714 × 278. A separate staged rear-end collision registered matching peak impact values in the camera and the player simulation. The items below are for hands-on validation.

Run `pnpm test`, `pnpm typecheck` and `pnpm build`. With the local dev server running, run `node tests/story.mjs` and `node tests/driving-actions.mjs`. The mobile browser test uses isolated storage, seeds progress, shortens countdowns and advances the final upload and finish position. The route test drives synthetic centreline positions against moving actors and real pass detection. Neither reproduces the skill of hand-steering through full traffic on a physical phone.

- [ ] Start Free Roam with no save. Try manual weather, lights, camera and an optional route. Return via the timeline.
- [ ] Start M01 in both orientations. Check for locked weather, readable radio messages that disappear after 3.5 s, no intercepted pedal touches, and working horn and restart.
- [ ] Crash in M02, retry, then pause M03 while pursued. Exit to Free Roam and check for a clean car, no target, no timer, no route and no radio.
- [ ] Beat M04 on the clock. Follow M05 between 30 and 110 m. Check the six-second grace warning and recovery.
- [ ] Maintain 80 km/h in M06 for 135 seconds of sync. Check the crash penalty, ECU unlock and garage purchases after reload.
- [ ] Score ten passes in M07. Test takedowns and evasion in M08, beat Kiran in M09, and verify proximity accumulation and decay in M10.
- [ ] Confirm the ending, badge, cash, stars, best times and coupe after reload. Check Replay Story and Continue in Free Roam, change sunrise back to rain, then try a ranked lap.
- [ ] Compare a glancing scrape, a rear-quarter hit, a head-on bus crash, a clipped bike and a parked auto. Inspect both vehicles, particles, directional sound, haptics and recovery after getting wedged.
- [ ] Chain three close passes including a bus, draft a car, hit a curb at speed and compare dry and wet braking. Repeat with reduced motion and vibration off. Profile dense junctions on target phones.
