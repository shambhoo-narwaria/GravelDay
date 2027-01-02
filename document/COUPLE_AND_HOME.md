# GRAVELDAY · Free Roam character and home update

## Try it

Select **Our Home · New BEL Road** as a start or destination. The route ends on ISRO Road. Leave the vehicle and walk south down the paved path. The house is fictional. Its courtyard and covered sitting room are open to the player. Use **E** or **Rest together at home** to recover stamina.

On foot, press **Space** to jump, **J** for his straight punch or **K** for her jab. The touch button alternates between the two. Aim with the camera. A hit requires a nearby resident in front of the attacker at the moment of contact. Residents back away, and some can push back once before leaving. City Heat still follows the player's setting. **G** keeps its friendly greeting and directions.

## Measurements and decisions

Measurements use metres, Y up and forward toward negative Z. The table lists normalized directions in parent bone space, then standing world space. Values are rounded to four decimal places. The rendered shoe test reads the deformed vertex positions from the actual GLBs.

| Bone pair | Local | World |
|---|---|---|
| Boy left ankle to toe | .0112, .9813, −.1921 | −.1469, −.6210, −.7700 |
| Boy right ankle to toe | −.0113, .9812, −.1929 | .1340, −.6216, −.7718 |
| Girl left ankle to toe | .0113, .9809, −.1941 | −.1191, −.6226, −.7734 |
| Girl right ankle to toe | −.0139, .9711, −.2383 | .1427, −.6574, −.7399 |
| Boy left index 1 to 2 | −.0475, .9862, .1588 | −.5258, −.7944, −.3040 |
| Boy right index 1 to 2 | −.1078, .9694, .2205 | .5449, −.8287, −.1280 |
| Girl left index 1 to 2 | −.0467, .9928, .1099 | −.4617, −.8780, −.1263 |
| Girl right index 1 to 2 | −.0416, .9979, .0487 | .5165, −.8549, −.0492 |

The original solver aligned the ankle-to-toe chord horizontally, lifting the toes by roughly 38–41 degrees. The standing ankle heights above the model minimum are approximately 120.8 and 123.6 mm for the driver and 105.3 and 107.3 mm for the passenger. The new frame preserves the standing sole slope. The wrist-to-middle vector is local +Y. The cross product of the index-to-pinky vector with the wrist-to-middle vector gives the left palm direction. The right hand reverses that sign. Each knuckle curls about its own finger direction crossed with this normal. The thumb also aims toward the middle knuckle. A single fixed X axis for all joints and a fixed +Z wrist reference did not account for the different joint orientations.

The auto passenger's old wrist targets were at Z +.145 and Y 1.135. A ray through the backrest at X .155 and Y 1.1 intersected Z −.095 to −.05. These points were separated by air. The new wrists follow the animated thigh from 35 to 49 percent along the femur. The auto driver's yellow seat box reached Y .648 at X .17 and Z −.52. The open wells at X .33 sit near Y .308, so the boots now straddle the box. Rear footwell rays returned Y .424.

The auto cylinder cut accepted triangles up to 1.04 times a .255 m radius around approximate axle centers, including connected bodywork. It now retains the entire source and adds .102 m hub discs. The front axle is near Z −1.00 and rear near +.864. The bus, scooter and bike rear wheel also retain their fused shells and use spinning hubs. The detached bike front wheel still spins independently. Original extracted wheel materials stay separate from body paint. The auto canopy tint was left alone.

The old bike light box was at (0, .78, −.83), about .417 m in front of the first mesh intersection at that height. Auto boxes were at (±.42, .72, −1.16), about .361 m ahead of the measured right nose at Z −.799. The bike and auto now use their modeled lamps.

## Change map

All paths below are relative to apps/web/src unless otherwise shown.

| File | Change |
|---|---|
| engine/car/CabinOccupants.ts | Reuse the active pair’s input object and follow the bike bank |
| engine/car/mixamoIK.ts | Calibrated basis, joint-specific finger curl and reach reporting |
| engine/car/couplePoseConfig.ts | Saddle, bench, grips, waist, floor and peg targets |
| engine/car/CouplePoseSystem.ts | Same-frame thigh support, corner posture, pillion peek and wrist placement |
| engine/freeRoam/Traffic.ts | Contact hardware and removal of floating lamps |
| engine/freeRoam/WheelRigSplitter.ts | Intact welded shells and spinning hubs |
| engine/freeRoam/CharacterActor.ts | Jump leg motion and two strike poses |
| engine/freeRoam/OnFootController.ts | Jump and strike timing, stamina, partner interaction and home prompt |
| engine/freeRoam/Crowd.ts | Seven shared defensive animation samples, evaluated at load time |
| engine/freeRoam/CityLife.ts | Short-range reactions and brief defensive push |
| engine/freeRoam/FreeRoam.ts | Actions, feedback, rest and hardware cleanup |
| engine/freeRoam/SharedHome.ts | Home model, collision shapes and approach |
| engine/freeRoam/FreeRoamStreamer.ts | Load the home with its city tile |
| engine/freeRoam/StreetLife.ts | Keep generated street props clear of the home entrance |
| engine/freeRoam/CityTileBuilder.ts | Residential facade detail and home material disposal |
| ui/CouplePoseDebug.tsx | Inspect player meshes, moving wheels and shoe vertices |
| ui/FreeRoamHUD.tsx | Home map selection |
| ui/OnFootControls.tsx | Touch strike control and keyboard hints |
| ui/roam.css | Separate portrait action prompts |
| apps/web/test/couplePose.test.ts | Skeleton, reach, curl and contact tests |
| apps/web/test/wheelRig.test.ts | Welded shell integrity and cached split checks |
| apps/web/test/cityLife.test.ts | Jump timing, attacks, range and cooldown |
| tests/pose-review.mjs | Browser pose measurements and 24 screenshots |
| tests/shared-home.mjs | Touch actions, walking path and home rest |
| document/COUPLE_AND_HOME.md | Controls, measurements and change map |

## Reproduce

Run `pnpm run typecheck`, `pnpm test` and `pnpm run build`. With the development server running, use `node tests/pose-review.mjs`, `node tests/shared-home.mjs` and `node tests/city-life.mjs`. The pose page is at `/?debug=couple-pose`. Browser captures are local test output. Physical phone frame times and vibration require hardware checks.
