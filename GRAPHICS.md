# GRAVELDAY.IO graphics upgrade

## Playing and tuning

From the repository root, run `pnpm dev`. Select Graphics in Settings. New desktop profiles start on High and touch devices on Low. Existing preferences are preserved. Use **C** or the HUD camera icon for Chase (Close), Chase (Far), Hood / Bonnet, Cockpit and Bumper. Replay keeps its nine cameras.

Use **P** during a solo drive or replay, or **Photo mode** from the pause menu. Drag the view to orbit. Set zoom and field of view, change the mood and headlights, then choose **Save PNG**. The game exports the WebGL frame without controls. Exit with P, Escape or the close button. Entering from a paused run returns to pause. Photo mode is blocked during live online races, streaming startup and map editing.

### Color and rendering

Three.js r180 uses AgX and sRGB. The direct renderer applies the display transform on Low and Potato. High and Ultra render in linear half-float HDR on supported GPUs, with four MSAA samples when supported, then one OutputPass. Ultra adds half-resolution GTAO. Bloom threshold is 1.10 and radius is 0.41. The weather blend lasts 500 ms. Camera field of view increases by up to 9° with speed.

| Mood | Exposure | Bloom strength | Environment intensity | Target occupancy of rooms |
| --- | ---: | ---: | ---: | ---: |
| Friday Night | 1.05 | 0.34 | 0.24 | 55% |
| Monsoon Dusk | 0.98 | 0.29 | 0.57 | 45% |
| Morning Mist | 0.92 | 0.10 | 0.74 | 5% |

| Tier | DPR limit | Texture resolution | Shadow map | Wet mirror | Car probe | Lamp lights |
| --- | ---: | --- | --- | --- | --- | ---: |
| Ultra | 2 | 2K | 2048 | 0.50× | 256 px per face, 2 faces per frame | 8 |
| High | 1.5 | 1K | 2048 | 0.35× | 128 px per face, 1 face per frame | 6 |
| Low | 1 | 512 | 1024 | Off | Environment only | 0 |
| Potato | 1 | 512 color | Off | Off | Off | 0 |

The car probe publishes complete captures every three or six moving frames, respectively. It skips unchanged stationary views. Only the player receives the probe. The wet mirror uses a local road tangent for Rally and the horizontal city plane in Free Roam. It switches off in the dry morning. Camera-local rain, room animation, cloud drift and puddle timing hold still for photos.

## Assets

Run `pnpm assets:fetch:pbr` to restore or verify the assets. Restart Vite or rebuild after adding files. The download consists of 54 files totalling 105,757,778 bytes. Three [Poly Haven](https://polyhaven.com/license) HDR environments come in 1K and 2K. Six photographed material sets include color, OpenGL normal, roughness and ambient occlusion at both resolutions. See [the manifest](apps/web/public/textures/pbr/manifest.json) for each exact path and checksum, and [the asset guide](apps/web/public/ASSETS_README.md) for the source IDs and optional models. Missing assets use generated alternatives.

The first garage slot includes the desktop and mobile 458. To substitute your own car, replace both files or remove the mobile version and supply a self-contained, licensed `apps/web/public/models/cars/hero-car.glb` with +Y up and −Z forward. Name the four wheel groups `wheel_fl`, `wheel_fr`, `wheel_rl`, `wheel_rr`. Reverse forms such as `FL_wheel` are accepted. Use `rim_fl`, `tire_fl`, `disc_fl` and `caliper_fl` for separate parts. Use distinct materials named `BodyPaint`, `Glass`, `Rubber`, `Chrome`, `Headlight`, `Taillight` and `Reverse`. An optional `hero-car.json` controls fitting and lighting. Two other optional files, `ambient-auto.glb` and `ambient-sedan.glb`, replace roadside vehicles. The default slot uses the detailed GLB. Other slots and missing files retain procedural alternatives. See [the vehicle notes](apps/web/public/ASSETS_README.md#included-hero-car) for the touch-optimized version and source credits. Photographic surfaces and sky lighting are generic references. The game uses reconstructed scenery, approximate buildings and authored landmark models.

## Mobile rendering and car verification

The 458 has an animated steering wheel, speed and RPM gauges, a gear indicator and four steering or rotating wheel assemblies. Select **Cockpit** to use the driver camera. The full model on High and Ultra samples the body reflection capture for its rear-view mirror. The compact car uses a static reflective material there.

On the Low and Potato presets, repeated roadside objects outside the camera and fog range are skipped with a margin for nearby shadows and steering. This only changes the drawn instances. The full tile still supplies collision and navigation data. Touch devices on those presets can lower the drawing buffer to 85% and 72% of each dimension during a slow run and recover it gradually when the frame rate stabilizes. The HUD stays at its original resolution. Photo mode restores full resolution for the selected preset.

Run `node tests/hero-car.mjs` and `node tests/hero-car.mjs --mobile` with a development server. They check model selection, steering wheel, calipers, the desktop mirror, the route from Church Street to MG Road Metro and WebGL errors. They also capture the cockpit and photo views. In the 844 × 390 emulated touch test with Monsoon Dusk, the same starting view went from 439,386 triangles in 170 draw calls to 183,282 triangles in 146 calls after visibility filtering. These counts represent one camera view and exclude shadow passes. Actual phone frame rates vary.

## Changed files by phase

Engine paths below are relative to `apps/web/src/engine/`, UI paths to `apps/web/src/ui/`. Files shared by phases appear where first changed.

1. **Assets and rendering.** Root `package.json`, `scripts/assets/fetch-pbr-assets.ts`, `scripts/assets/tsconfig.json`, `apps/web/vite.config.ts`, `apps/web/public/ASSETS_README.md`, `apps/web/public/textures/pbr/manifest.json` and all 54 entries in that manifest under `apps/web/public/`. Engine `PbrAssetLoader.ts`, `textures/pbrTextures.ts`, `RealismPipeline.ts` (replaces `Atmosphere.ts`), `Renderer.ts`, `InputManager.ts`, `Effects.ts`, `GameEngine.ts`, `freeRoam/FreeRoam.ts`, `freeRoam/FreeRoamStreamer.ts`. UI `Settings.tsx`.
2. **Hero car.** Engine `CarBuilder.ts`, `car/HeroCarBuilder.ts` (replaces `PlayerModel.ts`), `car/BodyProbe.ts`. UI `Economy.tsx`. Existing local Draco decoders reused.
3. **Road and street lighting.** Engine `RoadLighting.ts`, `WetMirror.ts`, `RoadDetail.ts`, `StreetLighting.ts`, `TrackBuilder.ts`, `car/ParkedCars.ts`, `freeRoam/CityTileBuilder.ts`, `freeRoam/StreetFurniture.ts`, `freeRoam/StreetLife.ts`.
4. **Buildings, trees, sky and cameras.** Engine `Facade.ts`, `CityKit.ts`, `freeRoam/HeroLandmarkManager.ts`, `Foliage.ts`, `geometry.ts`, `moodPresets.ts`, `SceneTime.ts`, `CameraRig.ts`, `PhotoSession.ts`. UI `PhotoMode.tsx`, `photo.css`, `RaceHUD.tsx`, `FreeRoamHUD.tsx`, `common.tsx`. Integration in `apps/web/src/App.tsx` and `apps/web/src/store/index.ts`. Browser coverage in `tests/browser.mjs`, `tests/moods.mjs`, `tests/realism.mjs`, `tests/visual-assets.mjs` and this `GRAPHICS.md`.

## Verification

- `pnpm typecheck`, `pnpm test` and `pnpm build` passed across the workspace. The 33 tests cover the mobile rendering budget, scenery visibility, driving, all 272 directed hub pairs, clips, replay hashes, touch input, multiplayer, scoring, route import and accounts. Vite reports a large main client chunk of approximately 1.1 MB before gzip. The photographic assets load separately.
- `node --import tsx tests/realism.mjs` tested High → Potato → Low → Ultra → High with the three moods on each preset. The 640 × 360 browser check reported mirror widths of 224 and 320 pixels on High and Ultra and four MSAA samples. Exposure passed through 1.015 and 0.95 midway through the first two fades. The replay verifier and a seek to tick 780 followed by playback agreed on state hash `33400fc2` for the tested stage. WebGL reported no shader failures. The extracted PNG was 844 × 390 with no HUD.
- `node tests/visual-assets.mjs` exercised mobile controls and both orientations with a missing inventory, followed by a synthetic in-memory GLB with wheels, discs and calipers. The fixture is isolated inside Playwright. No model is installed by that test.
- The production preview was driven through route selection, live directions, a photo download, map selection and fast travel. A phone-sized touch browser covered 390 × 844 and 844 × 390. Actual phone performance, sustained frame rates and long-duration memory use still need device testing.

The graphics tests use a running development server. The source archive excludes installed dependencies, build output, local secrets, databases and test screenshots. After unpacking the archive, run `pnpm install --frozen-lockfile` then `pnpm dev`.
