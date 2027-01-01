<div align="center">

<img src="docs/assets/night.webp" alt="GRAVELDAY — Red sports car on a lamp-lit Bengaluru road at night" width="100%" />

# GRAVELDAY

**Daily Bengaluru rally time trials and metre-scale Bengaluru city Free Roam for desktop and mobile browsers.**

[![Play Live](https://img.shields.io/badge/Play%20Live-gravelday.duckdns.org-e11d48?style=for-the-badge)](https://gravelday.duckdns.org/)
[![Project Page](https://img.shields.io/badge/Project%20Page-GitHub%20Pages-111827?style=for-the-badge)](https://shambhoo-narwaria.github.io/GravelDay/)
[![Architecture Docs](https://img.shields.io/badge/Architecture-Docs-d97706?style=for-the-badge)](document/README.md)

![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178c6?style=flat-square&logo=typescript&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-r180-111111?style=flat-square&logo=threedotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-087ea4?style=flat-square&logo=react&logoColor=white)
![Fastify](https://img.shields.io/badge/Fastify-5-1f2937?style=flat-square&logo=fastify&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-SQLite-2d3748?style=flat-square&logo=prisma&logoColor=white)

[Play Online](https://gravelday.duckdns.org/) &nbsp;·&nbsp; [Gallery](#gameplay-gallery) &nbsp;·&nbsp; [Modes](#driving-modes) &nbsp;·&nbsp; [Quick Start](#quick-start) &nbsp;·&nbsp; [Controls](#controls) &nbsp;·&nbsp; [Documentation](#documentation)

</div>

---

| `120 Hz` | `26` | `17` | `80–320 km/h` | `0 KB` |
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

## Driving Modes

| Capability | Daily Rally | Bengaluru Free Roam |
| --- | --- | --- |
| **World** | 26 procedural Bengaluru-themed rally stages rotating daily at 00:00 IST | Streamed metre-scale OpenStreetMap road network across 17 central hubs |
| **Physics & Tuning** | Locked to official `PHYSICS_VERSION = 3` rally spec for fair leaderboards | Live top speed (`80–320 km/h`), power, AWD/RWD/FWD, Auto/Manual, Easy/Balanced/Pro |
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

<div align="center">

```text
  [ Q ] Shift Down    [ W ] Gas          [ E ] Shift Up       [ R ] Reset Car
  [ A ] Steer Left    [ S ] Brake / Rev  [ D ] Steer Right    [ C ] Camera (1-9)
  [   SPACE   ] Handbrake / Drift        [ M ] City Map       [ P ] Photo Mode     [ ESC ] Pause
```

</div>

<details open>
<summary><strong>Desktop Keyboard Shortcuts</strong></summary>

| Keys | Action | Notes |
| --- | --- | --- |
| <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> or <kbd>↑</kbd> <kbd>←</kbd> <kbd>↓</kbd> <kbd>→</kbd> | Drive, Steer, Brake | Hold <kbd>S</kbd> / <kbd>↓</kbd> briefly at a stop to engage Reverse |
| <kbd>Space</kbd> | Handbrake / Drift | Releases rear grip to initiate controlled drifts |
| <kbd>Q</kbd> / <kbd>E</kbd> | Shift Down / Up | Active when Transmission is set to `Manual` |
| <kbd>C</kbd> | Cycle Camera | Chase Close, Chase Far, Hood, Cockpit, Bumper (Replays: <kbd>1</kbd>–<kbd>9</kbd>) |
| <kbd>M</kbd> | City Map | Open Bengaluru Free Roam route planner &amp; Fast Travel |
| <kbd>R</kbd> | Reset | Restart Daily Rally lap or snap back to nearest street in Free Roam |
| <kbd>P</kbd> | Photo Mode | Free orbit camera, FOV, mood, headlights, and clean PNG export |
| <kbd>H</kbd> | Hide HUD | Toggle HUD visibility during replay playback |
| <kbd>Esc</kbd> | Pause / Close | Pause drive or close active modal / map |

</details>

<details>
<summary><strong>Mobile Touch Controls</strong></summary>

| Control | Action | Notes |
| --- | --- | --- |
| **Split Arrows** / **Drag Slider** / **Tilt** | Steer | Choose mode, size (`75–150%`), opacity, and Left-Handed swap in Settings |
| **Gas** / **Brake** | Accelerate / Brake / Reverse | Optional **Auto-Gas** drives until you press Brake |
| **HB** (or Gas + Brake) | Handbrake / Drift | Dedicated `HB` button enabled by default |
| **`-` / `+` Paddles** | Manual Gear Shift | Shown automatically when Manual transmission is enabled |
| **Top HUD Bar** | Camera, Fullscreen, Map, Reset, Pause | Quick 1-tap speed-mode cycler sits on the Free Roam speedometer |

</details>

<details>
<summary><strong>Gamepad Controls</strong></summary>

| Input | Action |
| --- | --- |
| **Left Stick** | Analog steering (bypasses keyboard ramp for direct precision) |
| **Right Trigger (RT)** / **Left Trigger (LT)** | Analog throttle / brake &amp; reverse |
| **X / Square** | Handbrake |
| **Y / Triangle** | Cycle Camera |
| **D-Pad Up** | Reset / Restart |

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
| **[DRIVING.md](document/DRIVING.md)** | Physics v3 tuning presets, measured 0–100 / 100–0 benchmarks, verification commands |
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

**Production:** Serve `apps/web/dist` over HTTPS (for example via Caddy) and reverse-proxy `/api` and `/ws` to Fastify (`127.0.0.1:4000`) on the same origin with `Host` and `Origin` preserved. Set `NODE_ENV=production` for secure cookies. Optional environment variables (`PORT`, `DATABASE_URL`, `APP_ORIGIN`, `RESEND_API_KEY`, `REQUIRE_EMAIL_VERIFICATION`, `STRIPE_SECRET_KEY`) are documented in [`.env.example`](.env.example).

</details>

---

<div align="center">
  <sub>Created by <a href="https://github.com/shambhoo-narwaria">Shambhoo Narwaria</a> &nbsp;·&nbsp; Map data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> (ODbL 1.0)</sub>
</div>
