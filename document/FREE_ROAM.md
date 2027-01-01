# GRAVELDAY | Bengaluru Free Roam

Choose **Free Roam** for an open drive or walk, **Story Mode** for One Crazy Night, or **Do a Lap** for the daily timed stage. The [controls reference](../README.md#controls-and-shortcuts) covers keyboard and touch.

## A first outing

1. Start at Church Street and set Cafe Narwaria as your destination. Slow to 14 km/h or less and step out. Drag to look around Dante and Layla. Walk to hold hands or sprint to separate.
2. Try a hop and stop for coffee. A three-second camera move frames the couple. Move to leave early. Rest or walk to recover a full sprint in five seconds.
3. Board the car. For a different ride, approach a parked street vehicle. The cyan marker keeps your original location on the map. **More → Call my car** returns your own car to a nearby road.
4. Choose SN Customs on MG Road, New BEL Road or Airport Road. Slow below 20 km/h at the green bay to repair the car and cycle the paint.
5. For a chase, turn on City Heat under **More**. A hard impact or a fast near miss can attract up to three patrols. Use a repair bay or break contact for 18 seconds. The setting resets when you leave Free Roam.

## Runtime budgets

| Graphics | Moving sidewalk pedestrians | Moving traffic, mobile | Moving traffic, desktop |
| --- | ---: | ---: | ---: |
| Potato | 0 | 10 | 10 |
| Low | 6 | 19 | 19 |
| Medium | 12 | 22 | 28 |
| High | 18 | 24 | 40 |
| Ultra | 18 | 28 | 40 |

These are maximum active counts. Free Roam pedestrians share two instanced GLB meshes and one instanced ground-shadow layer. Church Street readers and Friday-night queues draw from the same cap. Static scenery, the two character rigs and parked vehicles are separate. Patrols use traffic slots. City Heat and street activities only exist in a Free Roam session. The shared Daily Rally solver and replay verifier receive no new inputs.

## People and doors

The two city GLBs reuse the character textures, original 52-bone skins, and walking and idle clips. `Crowd.ts` samples 24 poses per motion once at load time. Its vertex shader looks up each pedestrian's pose, so individual residents need no per-frame animation mixer. Clothing colour, build and walking pace vary. The models share the two original faces. Potato keeps the pedestrian pool off.

The driver exits on the left and the passenger on the right. Door panels, mirrors and trim rotate on two front hinges. Closing the doors restores the normal car meshes. The stock garage cars use their hull and side-window geometry. Press F or move during the approach to cancel before boarding begins.

To rebuild the derived GLBs and door masks from the bundled assets, run `node scripts/assets/prepare-city.mjs` at the repository root. Run `node tests/doors.mjs` against the dev server to verify both car variants. A replacement car needs new panel selection rules if its mesh names, orientation or geometry change.

## Elevation

The [map baker](../scripts/free-roam/README.md) estimates bridge heights. Terrain outside the road network remains level. Road vertices drive the deck, car, traffic, route ribbon, and Story gates. The current height distinguishes an underpass from the deck above. Test both levels at the Airport Trumpet Flyover crossing with Ballari Road, around local coordinates (6649.43, −17815.57).

## Verification

Use `pnpm run typecheck`, `pnpm test` and `pnpm run build`. With the dev server running, use `node tests/city-life.mjs`, `node tests/airport.mjs` and `node tests/story.mjs` for browser checks. The Story test uses a temporary profile and advances progress for testing. Browser emulation checks layout and game state. Profile frame time on actual devices separately.

## Implementation files

- Character and door work covers `engine/freeRoam/Crowd.ts`, `engine/freeRoam/CharacterActor.ts`, `engine/freeRoam/ChurchStreet.ts`, `engine/car/Doors.ts`, `engine/car/HeroCarBuilder.ts`, `engine/car/CabinOccupants.ts` and `engine/CarBuilder.ts` under `apps/web/src/`. The generated assets are `characters/city-boy.glb`, `characters/city-girl.glb`, `cars/doors.json` and `cars/doors-mobile.json` under `apps/web/public/models/`.
- Under `apps/web/src/engine/freeRoam/`, the new `CityLife.ts` handles pedestrians, patrols and service bays. `OnFootController.ts` handles boarding, walking and camera transitions. `FreeRoam.ts` connects input, activities and rendering.
- Road and traffic changes in that folder cover `mapData.ts`, `Navigation.ts`, `RouteRibbon.ts`, `CityTileBuilder.ts`, `FreeRoamPhysics.ts`, `HeroLandmarkManager.ts`, `Traffic.ts`, `TrafficFlow.ts`, `TrafficDynamics.ts` and `CrashEffects.ts`.
- Other engine changes cover `AudioEngine.ts`, `Effects.ts`, `GameEngine.ts`, `story/StoryRoute.ts`, `story/StoryRun.ts` and `story/SpecialVehicleAI.ts`.
- The interface in `apps/web/src/ui/` uses `LandingOverlay.tsx`, `FreeRoamHUD.tsx`, `OnFootControls.tsx`, `DrivingActions.tsx`, `MapPainter.ts`, `drivingActions.css` and `roam.css`.
- Tests include `apps/web/test/cityLife.test.ts`, `apps/web/test/onFoot.test.ts`, `apps/web/test/story.test.ts`, `tests/airport.mjs` and `tests/city-life.mjs`. Related documentation lives in `README.md`, `document/STORY.md`, `document/FREE_ROAM.md` and `scripts/free-roam/README.md`.
