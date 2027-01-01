# Bengaluru Free Roam map

GRAVELDAY includes the North and Central city tiles and the NH 44 airport corridor. The game streams local files from `apps/web/public/maps/bengaluru/` at play time. The data uses a flat, metre-scale projection. OSM bridge spans rise to an estimated 7.4 m with up to 155 m of approach along connecting roads. The renderer, navigation graph and vehicle queries use the same baked heights. Elevated rail runs above it. The route planner runs locally. Use this map for gameplay only. It has no live traffic, turn restriction relations, or current closures.

The default **airport** bake uses the original north cache and two additional Overpass extracts. It includes the through roads, ramps and selected surrounding features rather than full district coverage outside the highway corridor. Airport Road, Sadahalli Toll Plaza, Trumpet Interchange, Cargo Road and Terminal 1 are selectable. Their anchors are on the public road approach. The terminal, toll canopy and signage are procedural. The older north and quick bakes lack the M07–M10 routes. Run `node tests/airport.mjs` against the dev server to exercise the corridor and mobile streaming limits.

## Road directions

The bake writes `routes.json` alongside the small overview. It contains street names, indexed way vertices at decimetre resolution, one-way flags, widths and simplified park outlines. Build this file with the same region and source as the tiles. It is loaded when opening Free Roam. If the file is missing, free driving and fast travel are still available.

Shared coordinates before tile clipping form the junctions. A geometric crossing alone does not join two streets. The baker marks vertices outside the largest strongly connected component, keeping isolated streets visible on the map. A* projects each endpoint to a reachable segment, respects one-way edges and slightly favors wider roads. The displayed distance uses actual polyline lengths. Building entrances and pins away from the road use a nearby access point. A destination on the same access point requires choosing another street.

The radar rotates with the car. Chevrons on the road, the next-turn instruction, and the remaining route use the same path. Moving more than 20 metres from the path triggers a replan once the car is near a connected street. On unmapped ground the guide points back to the route. Press **M** to change either endpoint, fit the route or city, or clear guidance. The street furniture, parked vehicles, storefronts and lighting are procedural details. Their placement is illustrative.

## Bake a region

Run from the repository root with installed dependencies. Each command publishes the selected region to the same directory. Add `--output test-results/my-map` for a separate test bake.

```sh
pnpm map:fetch:city --region quick
pnpm map:fetch:city --region north
pnpm map:fetch:city --region airport
pnpm map:fetch:city --bbox "12.80,77.40,13.20,77.80" --tile-size 500
```

The last line is an example wider city rectangle. For this size, use a local extract as described below. Rebuild the web app to publish changed public assets. Refresh any open game tab after rebaking.

| Preset | South | West | North | East |
| --- | --- | --- | --- | --- |
| quick | 13.030 | 77.575 | 13.085 | 77.610 |
| airport (default) | 12.965 | 77.545 | 13.216 | 77.723 |
| north | 12.965 | 77.545 | 13.115 | 77.655 |

The origin stays at 13.0400 N and 77.6000 E. Positive X points east and negative Z points north. The tile key uses floor division on each axis. Geometry coordinates are rounded to 0.1 m. The importer clips line and area features to cell boundaries and assigns buildings and venues by centroid. Structure heights without reliable tags are estimates. Polygon interiors such as courtyards are simplified to the outer footprint.

For a tiny synthetic test fixture, run `pnpm exec tsx scripts/free-roam/write-fallback.ts`. It writes only to `test-results/roam-sample/` so the real city remains in place.

The default offline importer uses Overpass with a 0.025 degree grid, a delay between requests and exponential retry delays. Set `OVERPASS_URL` to a compatible interpreter URL if using another provider. Raw responses, including missing relation members, are cached in the ignored `scripts/free-roam/.cache/` directory. Repeat the command after an interrupted fetch. A complete north cache also supplies the quick crop. Keep a separate cache directory when refreshing all source data.

## Local PBF source

Download a recent [Geofabrik Southern Zone extract](https://download.geofabrik.de/asia/india/southern-zone/) or use your own OSM PBF. Install [Osmium Tool](https://osmcode.org/osmium-tool/). Create a local crop with [osmium extract](https://docs.osmcode.org/osmium/latest/osmium-extract.html) and stream its labelled features using [osmium export](https://docs.osmcode.org/osmium/latest/osmium-export.html). Osmium takes longitude first. The game CLI takes latitude first.

```sh
osmium extract -b 77.40,12.80,77.80,13.20 -s smart southern-zone-latest.osm.pbf -o bengaluru.osm.pbf
osmium export bengaluru.osm.pbf -f geojsonseq -o bengaluru.geojsonseq
pnpm map:fetch:city --bbox "12.80,77.40,13.20,77.80" --tile-size 500 --geojsonseq bengaluru.geojsonseq
```

The last command reads local GeoJSON sequence records only. Place large extracts outside the checkout or in the ignored cache. Check the resulting file counts and hero match log. To restore the included region after testing, run the airport command. Unlisted tile files are ignored by the game.

## Data and credits

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The derived map database is available under [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The map footer links to attribution. Keep the attribution and the data licence with redistributed tiles.

Thirteen of the seventeen included hub anchors matched nearby named OSM features. Sankey Tank · Mehkri, RMZ Azure · Hebbal, Manyata Tech Park and L&T Raintree Boulevard use the supplied coordinates. Hub pins represent locations, while the model, roadside label and driving start each use a nearby clear spot. The generated models are stylized approximations. See the [model guide](../../apps/web/public/models/bengaluru/README.md).

## Verification

Run `pnpm typecheck`, `pnpm test` and `pnpm build`. With `pnpm dev` running, use `node tests/free-roam.mjs` to check the included airport dataset, graphics levels, both phone layouts, all 22 hubs, GPS, reset, discovery persistence, map streaming and return to a timed lap. Run `node tests/navigation.mjs` to check the dropdowns, pin selection, swap, route preview, live directions, rerouting, arrival and switching destinations. Run `node --import tsx tests/moods.mjs` to check same-pose lighting, replay state and graphics controls on Daily Rally.

## File guide

- The offline pipeline is in `scripts/free-roam/{source,geometry,fetch-city,write-fallback}.ts` and `tsconfig.json`. The root `package.json` exposes the CLI. The map folder contains `manifest.json`, `overview.json`, `tiles/t_<x>_<z>.json` and the data licence.
- Under `apps/web/src/engine/freeRoam/`, `FreeRoam.ts` owns a session, `FreeRoamPhysics.ts` selects the current driving surface, `FreeRoamStreamer.ts` manages the cache, and `CityTileBuilder.ts` builds indexed geometry. `mapData.ts`, `heroLandmarks.ts` and `HeroLandmarkManager.ts` define the data, hubs and models.
- Under `apps/web/src/`, the mode uses `App.tsx`, `engine/GameEngine.ts`, `ui/LandingOverlay.tsx`, `ui/FreeRoamUI.tsx`, `ui/FreeRoamHUD.tsx`, `ui/roam.css` and `ui/mobile.css`. `apps/web/vite.config.ts` indexes GLBs and `apps/web/public/draco/` supplies local decoding.
- The three moods and Daily Rally scenery use `engine/{moodPresets,nightlifeCatalog,roadside,CityKit,BengaluruBuildings,NightlifeProps,RoadLighting,Renderer,TrackBuilder,CarBuilder,Effects,RemoteCars,GhostManager,InputManager}.ts`, `store/index.ts`, `i18n/index.ts`, `ui/{MoodSelector,RaceHUD,ReplayControls,Settings}.tsx` and `ui/moods.css`.
- Tests live in `apps/web/test/{freeRoam,moods}.test.ts`, `tests/free-roam.mjs` and `tests/moods.mjs`.
