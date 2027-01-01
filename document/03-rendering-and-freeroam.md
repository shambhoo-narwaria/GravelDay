# 03 — Three.js 3D Engine, Bengaluru Free Roam & Web Audio

The `apps/web` client combines a custom Three.js rendering pipeline, a chunked Bengaluru OpenStreetMap city engine, procedural vehicles + GLTF Hero Car, and a zero-asset Web Audio synthesizer.

---

## 1. 3D Rendering & Mood Pipeline (`apps/web/src/engine/`)

| File | Responsibility |
| --- | --- |
| `Renderer.ts` | Manages `WebGLRenderer` (AgX tone mapping, sRGB, shadow maps), dynamic mobile resolution scaling (`MobileBudget.ts`), and sky/fog. |
| `RealismPipeline.ts` | Post-processing on High/Ultra: linear half-float HDR target, 4× MSAA, bloom (`threshold 1.10`), and half-res GTAO on Ultra. |
| `moodPresets.ts` | Defines `Friday Night`, `Monsoon Dusk`, and `Morning Mist` lighting, exposure, fog, rain, and smooth 500 ms transitions (`MoodTransition`). |
| `WetMirror.ts` | Planar wet-road reflection pass active during night/monsoon moods on High/Ultra. |
| `RoadLighting.ts` & `RoadDetail.ts` | Custom shader injection for headlight cones, wet sheen, painted lane stripes, wheel-path wear, and rally apex rumble strips. |
| `CameraRig.ts` | 9 camera modes (Chase Close/Far, Hood, Cockpit, Bumper, Trackside, Drone, Wheel, Orbit) driven by `bodyPitchRad`, `slipAngleDeg`, `impactIntensity`, and dynamic speed FOV. |
| `PhotoSession.ts` | Pauses simulation, unlocks free orbit/FOV/mood/headlight controls, and exports clean HUD-free PNG frames. |

---

## 2. Car Models & Cabin Occupants (`apps/web/src/engine/car/`)

- **`CarBuilder.ts`**: Builds all 6 procedural cars, animated wheel hubs (counter-compensated for body pitch/roll so tires stay planted), headlights/spotlights, brake/reverse lights, and Indian license plates.
- **`HeroCarBuilder.ts` + `Berlinetta.ts`**: Loads the optimized Draco/Meshopt GLTF hero car (`hero-car.glb` on desktop, `hero-car-mobile.glb` on touch devices) for slot 0, rigs all 4 wheel/caliper pivots, animates the steering wheel and live canvas instrument cluster, and captures body reflections (`BodyProbe.ts`).
- **`CabinOccupants.ts`**: Adds a sculpted boy driver and girlfriend passenger inside the player car during **Free Roam** (and Free Roam Photo Mode):
  - Automatically adapts seat & steering-wheel coordinates for both `HERO_CABIN` (Berlinetta) and `STOCK_CABIN` (procedural cars).
  - Driver hands stay IK-linked to the steering wheel rim as it turns; both occupants animate with breathing, cornering G-lean, and head tracking.
  - In **Cockpit camera (`cam === 3`)**, the driver hides so he never blocks the camera while the girlfriend remains visible in the passenger seat.

---

## 3. Bengaluru Free Roam City Engine (`apps/web/src/engine/freeRoam/`)

Unlike Daily Rally's procedural loop, Free Roam streams a real metre-scale map of central Bengaluru baked from OpenStreetMap into `apps/web/public/maps/bengaluru/`.

```mermaid
graph TD
    Atlas[Bengaluru Atlas] --> Streamer[FreeRoamStreamer]
    Streamer --> TileBuilder[CityTileBuilder]
    TileBuilder --> Visibility[VisibleProps]
    Atlas --> Nav[Navigation]
    Nav --> Ribbon[RouteRibbon]
    Streamer --> Physics[FreeRoamPhysics]
    Streamer --> Traffic[TrafficFlow]
    Streamer --> Nightlife[ChurchStreet]
    Atlas --> Heroes[HeroLandmarks]
```

Key design details:
- **Spatial Hash Collisions (`FreeRoamPhysics.ts`):** Building polygons are indexed into 32 m × 32 m `Blocks` cells. Each `1/120 s` sub-step resolves only polygons in the car's current cell, keeping collision checks $O(1)$ across a multi-kilometre city.
- **Surface Detection:** Checks road polylines and park polygons in the active 32 m cell to return `asphalt_dry`, `asphalt_wet` (when `Monsoon Dusk` + `Realistic Monsoon Grip` are enabled), `curb`, or `grass`.
- **Navigation (`Navigation.ts`):** Runs shortest-path routing across the baked road graph between any two of the 22 hubs or arbitrary map pins, feeding both the 3D `RouteRibbon` and the 2D `MapPainter.ts` radar.
- **Church Street & Traffic:** `ChurchStreet.ts` and `PubFronts.ts` enrich the nightlife corridor with glowing storefronts and street life, while `TrafficFlow.ts` + `Traffic.ts` simulate lightweight local city traffic within the mobile draw-call budget.

---

## 4. Procedural Web Audio (`apps/web/src/engine/audio/`)

No `.mp3` or `.wav` files are downloaded. Everything is synthesized in real time via the Web Audio API:
- **`CarAudio.ts`**:
  - **Engine:** 3 detuned oscillators (triangle, sawtooth, sine sub-harmonic) routed through a throttle/RPM-modulated low-pass filter and warm `WaveShaperNode` saturation.
  - **Transients:** Exhaust upshift pop (`justShifted === "up"`), turbo lift-off flutter (`offThrottleLift`), and impact thuds scaled by `impactIntensity`.
  - **Tires, Wind & Curbs:** Filtered procedural noise buffers whose center frequency and Q shift dynamically between dry asphalt squeal, wet hiss, and gravel crunch, plus speed-scaled wind roar above `90 km/h` and 61 Hz curb rumble.
- **`AudioEngine.ts`**: Unlocks `AudioContext` cleanly on first user gesture, mixes `CarAudio` with synthesized UI/reward chimes and 6 procedural music loops, and routes audio into a `MediaStreamAudioDestinationNode` so `ClipRecorder.ts` can capture video with sound.
