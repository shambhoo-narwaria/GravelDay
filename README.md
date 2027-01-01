<div align="center">

<img src="docs/assets/landing-showcase.png" alt="GRAVELDAY — Night driving, the couple on Church Street and a rear view in monsoon rain" width="100%" />

# GRAVELDAY

**Explore Bengaluru with Dante and Layla, take on ten Story missions, or set a time on the Daily Rally stage. Play on desktop or mobile.**

[![Play Live](https://img.shields.io/badge/Play%20Live-gravelday.duckdns.org-e11d48?style=for-the-badge)](https://gravelday.duckdns.org/)
[![Project Page](https://img.shields.io/badge/Project%20Page-GitHub%20Pages-111827?style=for-the-badge)](https://shambhoo-narwaria.github.io/GravelDay/)
[![Architecture Docs](https://img.shields.io/badge/Architecture-Docs-d97706?style=for-the-badge)](document/README.md)

![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178c6?style=flat-square&logo=typescript&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-r180-111111?style=flat-square&logo=threedotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-087ea4?style=flat-square&logo=react&logoColor=white)
![Fastify](https://img.shields.io/badge/Fastify-5-1f2937?style=flat-square&logo=fastify&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-SQLite-2d3748?style=flat-square&logo=prisma&logoColor=white)

[Play Online](https://gravelday.duckdns.org/) &nbsp;·&nbsp; [Gallery](#gameplay-gallery) &nbsp;·&nbsp; [Modes](#driving-modes) &nbsp;·&nbsp; [Quick Start](#quick-start) &nbsp;·&nbsp; [Controls](#controls-and-shortcuts) &nbsp;·&nbsp; [Documentation](#documentation)

</div>

---

| `120 Hz` | `26` | `22` | `80–320 km/h` | `0 KB` |
| :---: | :---: | :---: | :---: | :---: |
| Deterministic simcade solver | Rotating Bengaluru daily stages | Connected OpenStreetMap hubs | Configurable Free Roam top speed | External audio files (100% Web Audio) |

---

## Gameplay Gallery

<table>
  <tr>
    <td align="center" width="33%">
      <img src="docs/assets/church.webp" alt="Bengaluru Free Roam on Church Street" width="100%" /><br />
      <strong>Bengaluru Free Roam</strong><br />
      <sub>OpenStreetMap streets, Church Street nightlife, and local traffic</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/rally.webp" alt="Daily Rally start line" width="100%" /><br />
      <strong>Daily Rally Stages</strong><br />
      <sub>New deterministic stage every midnight IST with verified ghosts</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/cockpit.webp" alt="Cockpit view with live gauges" width="100%" /><br />
      <strong>Cockpit and Photo Mode</strong><br />
      <sub>Animated wheel, live gauge cluster, and Free Roam cabin occupants</sub>
    </td>
  </tr>
</table>

---

### Explore more gameplay

The galleries below feature in-game captures. Expand a section to browse, and select an image for full resolution.

<details>
<summary><strong>City driving</strong></summary>

<table>
  <tr>
    <td width="50%" align="center">
      <a href="docs/assets/showcase/night-drive.webp"><img src="docs/assets/showcase/night-drive.webp" alt="Church Street at night" loading="lazy" width="100%" /></a><br />
      <sub>Church Street at night</sub>
    </td>
    <td width="50%" align="center">
      <a href="docs/assets/showcase/traffic-bus.webp"><img src="docs/assets/showcase/traffic-bus.webp" alt="BMTC bus in city traffic" loading="lazy" width="100%" /></a><br />
      <sub>BMTC bus in city traffic</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="docs/assets/showcase/free-1366-map.webp"><img src="docs/assets/showcase/free-1366-map.webp" alt="Bengaluru route map" loading="lazy" width="100%" /></a><br />
      <sub>Bengaluru route map</sub>
    </td>
    <td width="50%" align="center">
      <a href="docs/assets/showcase/route-1366-drive.webp"><img src="docs/assets/showcase/route-1366-drive.webp" alt="GPS guidance on the road" loading="lazy" width="100%" /></a><br />
      <sub>GPS guidance on the road</sub>
    </td>
  </tr>
</table>

</details>

<details>
<summary><strong>Cars and cameras</strong></summary>

<table>
  <tr>
    <td width="50%" align="center">
      <a href="docs/assets/showcase/cabin-crew.webp"><img src="docs/assets/showcase/cabin-crew.webp" alt="Driver and passenger cabin" loading="lazy" width="100%" /></a><br />
      <sub>Driver and passenger cabin</sub>
    </td>
    <td width="50%" align="center">
      <a href="docs/assets/showcase/desktop-458-cockpit.webp"><img src="docs/assets/showcase/desktop-458-cockpit.webp" alt="Cockpit camera" loading="lazy" width="100%" /></a><br />
      <sub>Cockpit camera</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="docs/assets/showcase/photo-844.webp"><img src="docs/assets/showcase/photo-844.webp" alt="Photo Mode controls" loading="lazy" width="100%" /></a><br />
      <sub>Photo Mode controls</sub>
    </td>
    <td width="50%" align="center">
      <a href="docs/assets/showcase/desktop-458-monsoon.webp"><img src="docs/assets/showcase/desktop-458-monsoon.webp" alt="Car in monsoon conditions" loading="lazy" width="100%" /></a><br />
      <sub>Car in monsoon conditions</sub>
    </td>
  </tr>
</table>

</details>

<details>
<summary><strong>Rally and customization</strong></summary>

<table>
  <tr>
    <td width="50%" align="center">
      <a href="docs/assets/showcase/gravelday-1280-replay.webp"><img src="docs/assets/showcase/gravelday-1280-replay.webp" alt="Rally replay controls" loading="lazy" width="100%" /></a><br />
      <sub>Rally replay controls</sub>
    </td>
    <td width="50%" align="center">
      <a href="docs/assets/showcase/podium.webp"><img src="docs/assets/showcase/podium.webp" alt="Rally results and personal best" loading="lazy" width="100%" /></a><br />
      <sub>Rally results and personal best</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="docs/assets/showcase/drive-settings-1200.webp"><img src="docs/assets/showcase/drive-settings-1200.webp" alt="Speed and handling settings" loading="lazy" width="100%" /></a><br />
      <sub>Speed and handling settings</sub>
    </td>
    <td width="50%" align="center">
      <a href="docs/assets/showcase/gravelday-1280-home.webp"><img src="docs/assets/showcase/gravelday-1280-home.webp" alt="Daily Rally home screen" loading="lazy" width="100%" /></a><br />
      <sub>Daily Rally home screen</sub>
    </td>
  </tr>
</table>

</details>

---

## Driving Modes

| Capability | Daily Rally | Bengaluru Free Roam |
| --- | --- | --- |
| **World** | 26 procedural Bengaluru-themed rally stages rotating daily at 00:00 IST | Streamed metre-scale OpenStreetMap road network across 22 hubs from Church Street to KIA Terminal 1 |
| **Physics & Tuning** | Locked to official `PHYSICS_VERSION = 5` rally spec for fair leaderboards | Live top speed (`80–320 km/h`), power, AWD/RWD/FWD, Auto/Manual, Easy/Balanced/Pro |
| **Competition** | Server-verified replays, ghost racing, pace-car medals, Nations Cup, 1v1/private rooms | Open cruising, A* GPS turn-by-turn routing, landmark discovery, Church Street nightlife |
| **Weather & Moods** | `Friday Night`, `Monsoon Dusk`, `Morning Mist` (visual only; never alters ranked grip) | Same 3 live moods plus optional `Realistic Monsoon Grip` on wet asphalt |

### Engineering Highlights

* **Deterministic 120 Hz Vehicle Solver (`packages/shared`):** Fixed-step simulation (`2 × 1/120 s` per 60 Hz tick) with dynamic front/rear and lateral weight transfer, Pacejka tire curves, friction circle, ABS/TCS, 6-speed gearbox, and tangential wall-sliding collisions.
* **Anti-Cheat Replay Verification:** Every ranked lap packs quantized 60 Hz inputs into a compact Base64 replay. The Fastify server re-simulates the run from scratch and verifies bit-identical state hashes before posting to leaderboards.
* **HDR Three.js Pipeline & Procedural Audio:** AgX tone mapping, planar wet-road reflections, 4 quality tiers (`Ultra` / `High` / `Low` / `Potato`), Photo Mode (`P`), and a zero-asset Web Audio engine synthesizing engine harmonics, exhaust shift pops, turbo flutter, surface-aware tire scrub, and 6 music tracks.
* **Desktop, Mobile & Auth:** Multi-touch controls (Split Arrows, Drag Slider, Tilt, Manual shift paddles), Gamepad API, Fullscreen HUD, Kannada/Hindi/English i18n, offline PWA caching, scrypt password hashing, HTTP-only sessions, and optional email verification.

---

## Quick Start

**Requirements:** Node.js `22.12+` (or `24`) and `pnpm 10.34+`.  
No external secrets or API keys are needed — Prisma and SQLite (`apps/server/prisma/dev.db`) initialize automatically.

```bash
git clone https://github.com/shambhoo-narwaria/GravelDay.git
cd GravelDay
pnpm install
pnpm dev
```

Open **`http://127.0.0.1:5173/`** in your browser. Vite serves the web app and proxies `/api` and `/ws` to Fastify on port `4000`.

> **Testing on a phone:** Connect your PC and phone to the same Wi-Fi and open the **Network** address printed by Vite (for example, `http://192.168.x.x:5173/`).

---

## Controls and Shortcuts

**Free Roam** opens the Bengaluru map. Pick a starting point and leave the destination blank to explore. Tap a road to preview a route, then confirm it. You can also select Cafe Narwaria or an SN Customs bay from the location list.

| Free Roam action | Keyboard and mouse | Touch |
| --- | --- | --- |
| Step out at 14 km/h or slower, board nearby, cancel boarding | F | Exit Car, Drive, Cancel |
| Walk together, sprint, hop | WASD or arrows, Shift, Space | Stick, Run, Jump |
| Look around | Drag | Swipe outside the controls |
| Sound the horn | H | Speaker button |
| Stop for coffee on foot | E | Coffee prompt |
| Repair and change paint below 20 km/h | E in the marked bay | Respray & Repair |
| Find your car or enable pursuits | More | More |

City Heat starts off. Enable it in **More**, then hard impacts and near misses above 140 km/h attract patrols. Break line of sight for 18 seconds or use SN Customs. Coffee restores stamina and repairs a car parked within 22 metres. For the graphics budgets and verification guide see [Free Roam](document/FREE_ROAM.md).

<details open>
<summary><strong>Keyboard</strong></summary>

![Keyboard controls showing WASD and shortcut keys](docs/assets/keyboard-controls.svg)

| Input | Action |
| --- | --- |
| <kbd>W</kbd> / <kbd>↑</kbd> | Accelerate |
| <kbd>A</kbd> / <kbd>←</kbd> and <kbd>D</kbd> / <kbd>→</kbd> | Steer left and right |
| <kbd>S</kbd> / <kbd>↓</kbd> | Brake, then hold at a stop to reverse in Auto |
| <kbd>Space</kbd> | Handbrake |
| <kbd>Q</kbd> / <kbd>E</kbd> | Shift down / up in Manual |
| <kbd>C</kbd> | Cycle camera |
| <kbd>M</kbd> | Open Free Roam map |
| <kbd>R</kbd> | Reset or restart |
| <kbd>P</kbd> | Photo Mode |
| <kbd>H</kbd> | Toggle replay HUD |
| <kbd>Esc</kbd> | Pause or close the current panel |

</details>

<details>
<summary><strong>Mobile and touch</strong></summary>

![Touch layout showing steering on the left and pedals on the right](docs/assets/touch-controls.svg)

* Hold **Gas** to accelerate and **Brake** to slow down. Hold Brake at a stop to reverse in Auto.
* Use **Split Arrows**, **Drag Slider** or **Tilt** in Settings. Tilt requires a secure context and device permission where applicable. Calibrate with the phone held comfortably.
* Enable **Auto-Gas** for automatic acceleration. Use **Left-Handed** to swap sides and adjust control size and opacity.
* Tap **HB** for the handbrake. Manual transmission shows shift paddles.
* Use **More** (the three dots) for weather, headlights and fullscreen. In Free Roam, tap the speed preset there to cycle modes, or choose **Reset to road**. In solo Rally, use **More → Tuning** for unranked practice.

</details>

<details>
<summary><strong>Gamepad</strong></summary>

| Input | Action |
| --- | --- |
| Left stick | Analog steering |
| RT / LT | Gas / brake and reverse |
| X / Square | Handbrake |
| Y / Triangle | Cycle camera |
| D-pad up | Reset |

Controller mappings depend on browser and device support.

</details>

### Driving tips

1. Use **Smooth** for steering buttons or keyboard. Tap to change your line and hold for a tight turn. Drag, tilt and the gamepad stick steer directly.
2. Lift briefly or brush the brake as you enter a bend. For a hairpin, tap **HB** or **Space**, release, counter-steer and ease back onto the throttle.
3. In Free Roam, open the map, select a start and destination, and follow the blue-green road guide.

### Upgrade your car

Open **Speed & Handling** in Free Roam or Practice. Expand the steps below for setup guidance.

<details>
<summary><strong>Engine and top-speed upgrades</strong></summary>

1. Select **Stock**, **Sport**, **High torque** or **Extreme** for 1.0×, 1.5×, 2.0× or 2.5× engine power.
2. Adjust **Top speed** from 80 to 320 km/h. The engine power slider fine-tunes acceleration.
3. Choose AWD, RWD or FWD and Auto or Manual transmission.
4. Pick a handling assist and test on a clear stretch. The panel shows peak power and torque.

Daily Rally uses the official configuration for verified competition.

</details>

## First drive walkthrough

<details open>
<summary><strong>Daily Rally</strong></summary>

1. Select **Do a Lap** from the home screen.
2. Follow the route arrows and cross the gates in order.
3. Finish the lap to see your time. Sign in to submit verified results.
4. Open **Pace Cars** to chase a target time.

</details>

<details>
<summary><strong>Bengaluru Free Roam</strong></summary>

1. Select **Free Roam**, then choose a start and destination.
2. Select **Start driving** and follow the blue-green road guide.
3. Open the map to change your destination or explore another hub.
4. Open **Speed & Handling** to adjust the engine and driving assists.

</details>

<details>
<summary><strong>Local setup troubleshooting</strong></summary>

* If `pnpm` is missing, install it with `npm install -g pnpm@10.34.0` and reopen your terminal.
* If the game does not open, confirm both the web and API servers started. Open the Local URL printed by Vite.
* On a phone, use the Network URL on the same Wi-Fi. Tilt controls may require HTTPS.
* The development startup script stops processes listening on ports 4000 and 5173. Save other work using those ports before starting.

</details>

---

## Repository Structure

```text
GravelDay/
├── packages/shared/       # Pure deterministic 120 Hz physics, vehicle specs, tracks & replay verifier
├── apps/web/              # React 19 + Three.js r180 client, Bengaluru Free Roam, Web Audio & HUD
├── apps/server/           # Fastify 5 REST API, Prisma/SQLite, auth/email verification & WebSocket rooms
├── scripts/               # GeoJSON/DEM track importer, OSM city baker & PBR/hero asset scripts
├── docs/                  # GitHub Pages static site (live-server availability check + local fallback)
└── document/              # Detailed architecture, physics, graphics & deployment guides
```

---

## Documentation

Explore the full architecture and learning guides in [`document/`](document/README.md):

| Guide | Topics Covered |
| --- | --- |
| **[document/README.md](document/README.md)** | System overview diagram and recommended reading order |
| **[01-architecture.md](document/01-architecture.md)** | Monorepo layout, React/Zustand/Three.js boundary, frame lifecycle, same-origin proxy |
| **[02-physics-and-replays.md](document/02-physics-and-replays.md)** | 120 Hz solver, aerodynamic top-speed math, Pacejka tires, anti-cheat replay verification |
| **[03-rendering-and-freeroam.md](document/03-rendering-and-freeroam.md)** | HDR/AgX pipeline, moods, Hero Car & cabin occupants, OSM tile streaming, traffic, Web Audio |
| **[04-backend-auth-and-multiplayer.md](document/04-backend-auth-and-multiplayer.md)** | Fastify API, Prisma schema, scrypt sessions, email verification, economy, WebSocket rooms |
| **[05-testing-and-deployment.md](document/05-testing-and-deployment.md)** | Vitest & Playwright test suites, PWA build pipeline, Oracle VM + Caddy deployment |
| **[DRIVING.md](document/DRIVING.md)** | Physics v5 tuning, city turns, highway steering, drift recovery and braking measurements |
| **[GRAPHICS.md](document/GRAPHICS.md)** | Quality tiers, Poly Haven PBR assets, hero car GLB specification, mobile budgets |

---

<details>
<summary><strong>Workspace Commands and Production Notes</strong></summary>

| Command | Purpose |
| --- | --- |
| `pnpm dev` | Run web (`5173`) and API (`4000`) servers together |
| `pnpm typecheck` | Strict TypeScript checks across all packages |
| `pnpm test` | Run shared, web, server, and track-importer Vitest suites |
| `pnpm build` | Build all packages, production web bundle, and offline service worker |
| `pnpm smoke` | Playwright end-to-end check (requires `pnpm dev` running) |
| `pnpm --filter @gravelday/server seed` | Check registered drivers in SQLite |
| `pnpm --filter @gravelday/server rewards` | Settle daily and weekly leaderboard rewards |

**Production deployment:** Serve `apps/web/dist` over HTTPS (for example via Caddy) and reverse-proxy `/api` and `/ws` to Fastify (`127.0.0.1:4000`) on the same origin with `Host` and `Origin` preserved. Set `NODE_ENV=production` for secure cookies. Optional environment variables (`PORT`, `DATABASE_URL`, `APP_ORIGIN`, `RESEND_API_KEY`, `REQUIRE_EMAIL_VERIFICATION`, `STRIPE_SECRET_KEY`) are documented in [`.env.example`](.env.example).

</details>

---

<div align="center">
  <sub>Created by <a href="https://github.com/shambhoo-narwaria">Shambhoo Narwaria</a> &nbsp;·&nbsp; Map data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> (ODbL 1.0)</sub>
</div>
