# Bengaluru landmark models

Place an original or licensed, self-contained GLB in this directory. Choose the exact file name below. Restart the Vite development server or rebuild the production web app to refresh the model list. Missing files use the procedural silhouette without an asset request. High and Low load models near the selected area. Potato always uses a simple silhouette.

Use metres in Blender and apply scale and rotation. Put the pivot at bottom centre, with the front facing glTF +Z. Export GLB with +Y up, embedded textures and Draco compression. Target fewer than 300 KB and 1,500–8,000 triangles per model. Keep static geometry, use as few materials as practical and avoid external textures or scripts.

Use material names containing `window`, `glass`, `neon`, `glow`, `emissive`, `sign` or `light` for mood-responsive illumination. Set an emissive colour or texture. The loader grounds the bounding box and limits the model footprint to the available lot. The `heroes` entries in `maps/bengaluru/manifest.json` accept `scale`, `rotationDeg` and `yOffset` in metres. To preserve custom values through a new bake, add them to the matching hub when creating the manifest in `scripts/free-roam/fetch-city.ts`.

| File | Landmark |
| --- | --- |
| `church-street.glb` | Church Street |
| `mg-road-metro.glb` | MG Road Metro |
| `ub-city.glb` | UB City |
| `cunningham-road.glb` | Cunningham Road |
| `palace-grounds.glb` | Palace Grounds · Pebble |
| `orion-mall-wtc.glb` | Orion Mall & WTC |
| `sankey-mehkri.glb` | Sankey Tank · Mehkri |
| `new-bel-road.glb` | New BEL Road |
| `hebbal-flyover.glb` | Hebbal Flyover & Lake |
| `rmz-azure.glb` | RMZ Azure · Hebbal |
| `manyata-tech-park.glb` | Manyata Tech Park |
| `kalyan-nagar.glb` | Kalyan Nagar · 80ft |
| `sahakarnagar-60ft.glb` | Sahakarnagar 60ft |
| `phoenix-mall-of-asia.glb` | Phoenix Mall of Asia |
| `lt-raintree-boulevard.glb` | L&T Raintree Boulevard |
| `bhartiya-city.glb` | Bhartiya Mall · City |
| `yelahanka-new-town.glb` | Yelahanka New Town |
