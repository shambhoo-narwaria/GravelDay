# GRAVELDAY.IO local graphics

## Photographed surfaces and reflection maps

Run these commands at the repository root on a machine with network access.

```sh
pnpm assets:fetch:pbr
pnpm dev
```

Restart the development server after changing the public files. For a production release run `pnpm build` again. Vite includes an inventory of files present at startup so missing optional files generate no requests. The game itself never loads remote artwork.

The download command uses [Poly Haven](https://polyhaven.com/our-api). The [assets are CC0](https://polyhaven.com/license). The local PBR manifest lists each source identifier, resolution and provider checksum. Existing verified files are reused. A complete install contains 54 files plus the PBR manifest.

| Local set | Poly Haven asset |
| --- | --- |
| Friday Night | modern_buildings_night |
| Monsoon Dusk | qwantani_dusk_2 |
| Morning Mist | bryanston_park_sunrise |
| asphalt_worn | worn_asphalt |
| pavers_interlock | interlocking_concrete_pavers |
| concrete_weathered | concrete_wall_004 |
| plaster_urban | grey_plaster |
| metal_galvanized | metal_plate_02 |
| bark_dark | bark_brown_01 |

Each environment has 1K and 2K RGBE files under `apps/web/public/env`. Each texture has albedo, OpenGL normal, roughness and occlusion JPEGs under `apps/web/public/textures/pbr`. The loader composites AO into the color texture. The HDR images provide lighting references. They are not photographs of the Bengaluru locations.

## Car models

### Included hero car

The default player garage slot loads the [Ferrari 458 Italia model by vicent091036](https://threejs.org/examples/webgl_materials_car.html) distributed with Three.js r180. See [vehicle credits and source notes](models/cars/CREDITS.txt) before distribution. Other garage slots keep their distinct bodies. In a drive, press **C** three times from Close Chase or choose **Cockpit** under Settings → Camera. The steering wheel turns with the front hubs. The instrument display reads the simulation's speed, RPM and gear.

| File | Mesh triangles | Size |
| --- | ---: | ---: |
| `hero-car.glb` | 358,788 | 1,674,392 bytes |
| `hero-car-mobile.glb` | 74,632 | 487,404 bytes |

Touch devices request only the compact model. The service worker stores it and the local Draco decoder for offline use. On desktop High and Ultra, the cockpit mirror samples the car's existing reflection probe. The mobile and lower graphics views use a reflective material.

Both assets are checked in. To regenerate them from the pinned source after installing project dependencies, run `node scripts/assets/prepare-hero.mjs` from the repository root. That command replaces both files. Alternatively, pass the original downloaded GLB as its first argument. The script checks the source, restores consistent face winding and simplifies a welded copy while preserving the rig. Do not run it over custom artwork.

### Using another model

Replace the desktop and mobile GLBs together. Remove the compact file if you want the same replacement on desktop and mobile. The built-in car has a model-specific profile. Custom cars use the generic rig below.


Use self-contained GLB files with textures embedded. Use +Y up, -Z forward, +X right. Place the player model at `apps/web/public/models/cars/hero-car.glb`. The older filename `player-car.glb` also works. Place optional parked models at `apps/web/public/models/cars/ambient-auto.glb` or `apps/web/public/models/cars/ambient-sedan.glb`. Supply only assets you have permission to use.

For the hero car name wheel groups `wheel_fl`, `wheel_fr`, `wheel_rl` and `wheel_rr`. The reverse order such as `FL_wheel` works too. Name separate parts `rim_fl`, `tire_fl`, `disc_fl`, and `caliper_fl` with the corresponding corner suffix. Calipers steer with each hub. Paint, glass, rubber, chrome, rim, headlight, taillight and reverse materials are recognized by name. Use **Keep Original** to retain the supplied base colors.

An optional `apps/web/public/models/cars/hero-car.json` can override the defaults. Rotation is in radians applied before fitting. A supplied scale is absolute. Offsets and light positions are in metres in fitted car space.

```json
{
  "rotation": [0, 0, 0],
  "wheelRadius": 0.34,
  "wheelOffsets": {"fl": [0,0,0]},
  "paintMaterial": "BodyPaint",
  "headlights": [[-0.61,0.68,-2.1],[0.61,0.68,-2.1]],
  "taillights": [[-0.60,0.8,2.15],[0.60,0.8,2.15]],
  "exhausts": [[-0.64,0.29,2.15],[0.64,0.29,2.15]]
}
```

## Bengaluru landmarks

Place `<hub-id>.glb` under `apps/web/public/models/bengaluru/` such as `church-street.glb`. See [the landmark list](models/bengaluru/README.md) for the supported names. Restart or rebuild after adding files. The procedural models continue to cover any missing assets.
