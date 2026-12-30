# GRAVELDAY.IO

GRAVELDAY.IO is a daily rally time trial for browsers. Each midnight in Bengaluru (Asia/Kolkata, UTC+05:30), a new road opens for everyone. The 26 names and scenery themes celebrate Bengaluru. Daily Rally uses procedural courses. Free Roam uses a local, metre-scale OpenStreetMap network. The car models, road, scenery, effects, sound effects and six music sequences are generated locally.

## Bengaluru driving modes

Choose **Free Roam** and select **Start** and **Destination** from the 17 Bengaluru locations. You can also choose A or B and tap a landmark or a spot on the map. Swap the two points to preview the return journey. Leave the destination empty for unlimited cruising. **Start driving** begins the drive on the nearest connected street. The cyan road guide and radar lead to your destination. The turn card shows the next maneuver and remaining road distance.

Press **M** or tap the radar to change your trip. Keep **Current position** as your start and choose **Set GPS Pin** to update guidance while staying in place. **Fast Travel** moves the car to the selected destination and clears the route. **R** places the car back on a nearby road. **C** changes camera. **Esc** pauses the session or closes the map. Discoveries near each of the 17 hubs are saved on this device. See the [offline map guide](scripts/free-roam/README.md) and [GLB model guide](apps/web/public/models/bengaluru/README.md). Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).

Choose **Do a Lap** for the timed Daily Rally. The same 16 signed stops appear on each lap, with an extra local streetscape on each of the 26 daily stages. Use the moon, rain or sunrise buttons on the driving HUD, pause panel or in Settings to switch between Friday Night, Monsoon Dusk and Morning Mist. Settings also offers automatic or manual headlights. Your preferences stay on this device. Mood changes leave car handling and replay data untouched.

High targets 60 FPS with a 5×5 Free Roam tile window, venue signs, illuminated decorations and projected headlight beams. Low targets 30 FPS with a 3×3 window and fewer decorations. Potato uses a 3×3 window with simpler buildings and disables shadows, outlines and projected beams. Daily Rally keeps its 16 signed stops on every setting, with simple buildings on Low and signs alone on Potato.

## Run

Use Node 22.12+ or Node 24 and pnpm 10.34+. A fresh install needs registry access and permission to fetch the native Prisma engines.

```sh
pnpm install
pnpm dev
```

Open [the rally](http://127.0.0.1:5173/). Vite proxies the API and WebSocket to port 4000. The server prepares the Prisma client and SQLite file in `apps/server/prisma/dev.db`. No account or secret is required. Start one dev server per checkout.

## Play directly on a phone

1. Connect your PC and phone to the same trusted Wi-Fi. In PowerShell from this checkout run `pnpm dev` and wait for both servers. Install with `pnpm install` once after updating dependencies.
2. Open the **Network** address printed by Vite on the phone, such as `http://192.168.1.15:5173/`. Choose your Wi-Fi adapter's IPv4 address from `ipconfig` if there are several. The address may change after reconnecting. Keep the PC awake and the command running.
3. If blocked, check that guest/client isolation is off and that Windows Firewall allows Node on your private network for TCP 5173. Both dev servers bind to all interfaces. Phone traffic, including multiplayer, goes through port 5173. Use test accounts on plain HTTP. Do not expose the dev server to the public internet.

**Optional HTTPS testing.** Use an access-controlled HTTPS tunnel such as ngrok to port 5173. Keep the public Host and Origin intact. Set `$env:TUNNEL_HOST = "your-assigned-host.ngrok.app"` (hostname only) before starting `pnpm dev`. A tunnel can expose development files and endpoints, so restrict access and stop it when done. For iOS tilt, open the HTTPS URL, tap **Settings → Tilt**, grant permission and tap **Calibrate** in your usual driving position. HTTP over Wi-Fi supports the arrow and drag controls. Wake lock, file sharing and home screen installation depend on browser support and HTTPS. Test offline installation with a production build served over HTTPS. Use **Share → Add to Home Screen** in Safari or **Menu → Add to Home screen** in Chrome on Android.

### Touch controls

- Hold **Gas** to accelerate. **Brake** slows you down, then reverses. Hold both to handbrake. With **Auto-accelerate**, Brake cuts automatic throttle. Use both pedals or enable **HB** for a slide.
- Slide one thumb between arrows in **Split buttons**, or steer on the **Drag slider** and lift to recenter. Select Smooth or Instant response. **Tilt** uses a 2° dead zone and sensitivity from 1 to 10. Calibrate separately after rotating. Without sensor data, arrows stay visible.
- **Left-handed layout** swaps sides. Adjust size (75–150%, limited by screen width), opacity (30–100%), optional vibration and the manual touch overlay under **Settings**. Landscape gives a wider view. Portrait also works.
- The top row offers camera, fullscreen where supported, tuning, restart and pause. In multiplayer, leave using the position button. Solo races pause on loss of focus. Multiplayer releases inputs and continues.
- Choose **ಕನ್ನಡ** in **Settings → Language** for Kannada navigation and controls. Noto Sans Kannada is bundled for offline play. Hindi is also available.

### Desktop and progression

**DO A LAP** starts a three-second countdown. Use WASD or arrow keys, Space for the handbrake, C for cameras, R to restart and Esc to pause. Hold brake near a stop for reverse. Lift off to turn in and apply power to stabilize the slide. On mobile, hold both pedals for handbrake. Tilt needs permission and a secure context. A standard gamepad uses the left stick, triggers, X, Y and D-pad Up.

The default starter garage includes two paints. Sign in before a lap for timing and rewards. Ranked cars share one physics configuration. Tuning changes the session to unranked practice until **Exit tuning** restarts on standard settings. Archive boards accept times for the previous 14 IST days. Only today's stage earns daily progression.

### Upgrading an existing installation

No database migration is required. Existing UTC day strings stay on their original keys. Each date keeps its seed and road geometry, so clips, records, unlocks and replays remain valid. Day boundaries now arrive 5 hours 30 minutes earlier than before. Nations Cup resets at Monday 00:00 IST and retains the existing country codes. The app keeps the original package, cookie and storage identifiers. Device settings, local bests and clips are scoped to the browser origin, so switching from localhost to a LAN or tunnel URL starts a separate local history.

## Racing a pace car

Open **Pace cars** on the start screen to follow Bronze, Silver or Gold. Each time comes from a deterministic drive around the actual course. Match or beat it in a standard lap to earn that medal. These goals are available to guests and work offline. The medal marks on the start screen reflect this device’s personal best. There are no bonus seconds or power-ups.

- Numbered yellow flags mark each gate. The strip at the top fills as you drive. Green marks a clean section between gates. Keep off the barriers and out of the rough, and avoid reversing more than four metres.
- Yellow arrows announce bends and orange arrows warn of sharper turns. The distance counts down to the bend. Toggle **Corner guidance** or **Reduced motion** in Settings. Solo runs pause when the tab is hidden.
- Slide through at least five metres of new track at 38 km/h or faster, then straighten up to bank a drift. A collision or off-track excursion cancels the slide. The finish screen shows your longest drift, or your average speed if there was no qualifying drift.
- Tap **Split times** at the finish to compare each section with your ghost. Select a play button to watch from just before that section. Drag the replay timeline or use its arrow keys to review a moment. Recording locks the timeline until you stop.
- **Retry** restarts the same challenge. **Chase** selects the next medal. The share icon copies a short result to the clipboard for you to paste wherever you choose.

**My clips** keeps the latest 12 completed runs in IndexedDB. Personal bests are stored separately in localStorage. During playback use 1–9 for cameras, Space for pause, H to hide the interface and R to restart. Drag in orbit view. Video recording starts at the current replay position. On stop or finish, use **Share clip** or **Download** on supported devices. Other browsers download directly. The recorder prefers MP4, with WebM as a fallback. The recorder draws a centered crop from the active WebGL canvas. Output dimensions do not guarantee native detail. MediaRecorder codec, audio and 4K support depend on the browser and GPU.

## Workspace and checks

| Command | Purpose |
| --- | --- |
| `pnpm typecheck` | Strict TypeScript across all workspaces |
| `pnpm test` | Track invariants, repeatable simulation, replay validation, clip FIFO, API, progression, multiplayer and import tests |
| `pnpm build` | Compile packages and create the production web bundle and offline cache worker |
| `pnpm format` | Format TypeScript, CSS and browser checks |
| `pnpm --filter @gravelday/server seed` | Inspect the empty or populated database. Stage, stock and starter inventory are generated on demand |
| `pnpm --filter @gravelday/server rewards` | Settle yesterday's two top-100 boards and last week's top ten per country |
| `pnpm smoke` | Playwright browser test with a temporary local account and verified lap |

Start `pnpm dev` in a separate terminal before browser checks. The runner finds Chrome or Edge on Windows. Else set `CHROME` to your Chromium executable or run `pnpm exec playwright install chromium`. To check offline reload, run `pnpm --filter @gravelday/web exec vite preview --host 127.0.0.1` after building, then run `node tests/offline.mjs`. Run `node tests/mobile.mjs` for 1280×720 desktop and 390×844 / 844×390 touch checks. For LAN testing set `$env:GAME_URL` to your Vite Network URL. Additional checks are `node tests/drive.mjs`, `node tests/hud.mjs`, `node tests/clips.mjs`, `node tests/challenge.mjs`, `node tests/touch.mjs` and `node tests/room.mjs`. The tests use a development-only game reference to advance real input frames quickly. Server tests use a disposable SQLite file and the checked-in migration. Never point browser tests at a public deployment.

- `packages/shared` contains pure simulation, track geometry and queries, input quantization, the replay codec, verification and network data types. Inputs are sampled at 60 ticks per second. The checksum includes the input sequence as well as final state.
- `apps/web` owns the Three.js render loop, controls, procedural Web Audio, replay and UI. The service worker is generated during production builds. It caches only the application shell and assets. Visit once online for offline reload. Network features need a server.
- `apps/server` provides Fastify, password and session handling, replay verification, room management and transactional rewards. An IST settlement check runs every minute. Payout keys prevent repeat grants. A date argument to the rewards command can backfill a missed settlement, for example `pnpm --filter @gravelday/server rewards 2026-12-31`.
- `scripts/track-importer` converts WGS84 circuits to the same geometry as daily tracks.

## Import a course

```sh
pnpm --filter @gravelday/track-importer run import sample.geojson orchard.json
```

Paths are relative to `scripts/track-importer`. Supply a GeoJSON LineString, Polygon exterior, or a single Feature with one of those geometries. Use a circuit with at least five evenly spaced control points. The importer closes the loop and fits a spline. Optional third coordinates supply altitude in metres. An optional third CLI argument overrides elevation with a CSV (one row per control point in input order, last column altitude), an ESRI ASCII grid or a north-up single-band GeoTIFF in geographic WGS84. Reproject projected rasters before use. The validator checks grade, corner radius and clearance. Use **Settings → Custom stage** to load the JSON as unranked practice. Custom imports are excluded from daily clips and boards. Respect attribution and licensing for any imported map or DEM data.

## Deployment notes

Serve `apps/web/dist` over HTTPS with the API and WebSocket upgrade on the same origin. Preserve Host and Origin when proxying. Run the TypeScript server with `pnpm --filter @gravelday/server exec tsx src/index.ts` after generating the Prisma client and deploying migrations. Production binds to loopback. Set NODE_ENV=production for secure cookies and to disable free checkout. The optional runtime variables are in [.env.example](.env.example). The Vite proxy targets port 4000 by default. The dev proxy uses PORT when specified. Set environment variables in your process manager.

For PostgreSQL, change the Prisma datasource provider to postgresql and its URL to env("DATABASE_URL"). Generate a fresh PostgreSQL migration history in a separate branch or deployment directory using `prisma migrate dev --name init` against a disposable PostgreSQL instance. Review the SQL, regenerate the client and use `prisma migrate deploy` on the target. Export and validate existing SQLite data separately before switching. The SQLite migration is dialect-specific.

The matchmaking queue and rooms are in process. Keep one instance or move membership, expiry, queue claims and peer broadcasts into shared storage and pub/sub before scaling horizontally. The supporter pack uses an explicitly free local development unlock. Supply the checkout adapter in `routes/economy.ts` and a verified payment webhook before accepting money. A Stripe key alone disables local unlocks. The game never collects card numbers.

Server verification establishes that inputs reproduce a valid lap. It cannot establish that a person supplied the inputs or confirm the physical device behind the mobile tag. Before public competition, evaluate abuse controls, add operational monitoring and backups, and benchmark frame pacing on target phones. Language options cover core navigation, settings and driving controls. Some help, economy and status text remains in English.
