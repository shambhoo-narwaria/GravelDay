# GRAVELDAY

**Daily Bengaluru rally time trials & metre-scale Bengaluru city Free Roam for desktop and mobile browsers.**

- **Play Live:** [gravelday.duckdns.org](https://gravelday.duckdns.org/)
- **Project Page (with automatic live-server status & local fallback):** [shambhoo-narwaria.github.io/GravelDay](https://shambhoo-narwaria.github.io/GravelDay/)

---

## Quick Start (Run Locally)

Requires **Node.js 22.12+ (or 24)** and **pnpm 10.34+**. No external API keys or secrets are needed—the server auto-initializes Prisma and SQLite (`apps/server/prisma/dev.db`).

```bash
git clone https://github.com/shambhoo-narwaria/GravelDay.git
cd GravelDay
pnpm install
pnpm dev
```

Open **`http://127.0.0.1:5173/`** in your browser. Vite proxies `/api` and `/ws` to Fastify on port `4000`.  
To play on a phone over the same Wi-Fi, open the **Network** URL printed by Vite (e.g. `http://192.168.x.x:5173/`).

---

## Features

- **Daily Rally (26 Bengaluru Stages):** A new deterministic stage opens every midnight IST (`Asia/Kolkata`). Features 3 live visual moods (`Friday Night`, `Monsoon Dusk`, `Morning Mist`), pace-car medals, ghost racing, clip recording, Nations Cup, and server-verified replays (`PHYSICS_VERSION = 3`).
- **Bengaluru Free Roam:** Metre-scale OpenStreetMap road network across 17 hubs with turn-by-turn GPS guidance, Church Street nightlife, local traffic, animated cabin occupants, Fullscreen toggle, and optional `Realistic Monsoon Grip`.
- **120 Hz Simcade Physics:** Weight transfer, Pacejka tire grip, ABS/TCS, 6-speed Auto/Manual gearbox, and configurable Free Roam top speed (`80–320 km/h`), power, and AWD/RWD/FWD drivetrain. Daily Rally always locks to the official spec for fair leaderboards.
- **Procedural Audio & Graphics:** Synthesized Web Audio engine/tire/wind/turbo audio, 6 music tracks, HDR + AgX Three.js renderer (Ultra/High/Low/Potato), Photo Mode (`P`), and Kannada/Hindi/English i18n.
- **Accounts & Security:** Scrypt password hashing, HTTP-only sessions with automatic expired-session cleanup, case-insensitive unique usernames, and optional email verification (console link in dev, Resend API in production via `.env.example`).

---

## Controls

| Action | Desktop Keyboard | Mobile Touch |
| --- | --- | --- |
| Drive / Brake / Reverse | `W A S D` or `Arrow Keys` | Split Arrows, Drag Slider, or Tilt + Gas/Brake |
| Handbrake / Drift | `Space` | `HB` button (or hold Gas + Brake) |
| Manual Gear Shift | `Q` (down) / `E` (up) | `−` / `+` paddles (when Manual is enabled) |
| Camera / Map / Reset | `C` / `M` / `R` | Top HUD buttons |
| Photo Mode / Pause | `P` / `Esc` | Pause menu / Top HUD |

Standard gamepads are also supported (left stick + triggers).

---

## Workspace Structure

- `packages/shared` — Deterministic 120 Hz vehicle solver, `vehicleSpecs.ts`, track generator, replay codec/verifier, and shared types.
- `apps/web` — Three.js renderer, Free Roam streamer/traffic/nightlife, procedural Web Audio, touch/desktop HUD, and offline service worker.
- `apps/server` — Fastify API, auth & email verification, WebSocket multiplayer rooms, replay verification, and IST reward settlement.
- `scripts/track-importer` — Imports custom GeoJSON circuits (with optional DEM elevation) into unranked practice stages.

---

## Commands

| Command | Purpose |
| --- | --- |
| `pnpm dev` | Run web (`5173`) and API (`4000`) servers together |
| `pnpm typecheck` | Strict TypeScript checks across all packages |
| `pnpm test` | Run shared, web, server, and track-importer test suites |
| `pnpm build` | Build all packages, production web bundle, and service worker |
| `pnpm smoke` | Playwright end-to-end check (requires `pnpm dev` running) |
| `pnpm --filter @gravelday/server seed` | Check registered drivers in SQLite |
| `pnpm --filter @gravelday/server rewards` | Settle daily & weekly leaderboard rewards |

---

## Further Documentation

- **[document/README.md](document/README.md)** — Complete architecture & learning guide (monorepo flow, 120 Hz physics, Three.js Free Roam, backend/auth/multiplayer, and deployment).
- **[document/DRIVING.md](document/DRIVING.md)** — Physics v3 setup, tuning presets, measurements, and verification commands.
- **[document/GRAPHICS.md](document/GRAPHICS.md)** — Rendering tiers, moods, HDR/PBR assets, hero car replacement, and mobile budgets.
- **[.env.example](.env.example)** — Optional production environment variables (`PORT`, `DATABASE_URL`, `APP_ORIGIN`, `RESEND_API_KEY`, `REQUIRE_EMAIL_VERIFICATION`, `STRIPE_SECRET_KEY`).

### Production Deployment Notes

Serve `apps/web/dist` over HTTPS and reverse-proxy `/api` and `/ws` to Fastify (`127.0.0.1:4000`) on the same origin with `Host` and `Origin` preserved. Set `NODE_ENV=production` for secure cookies. Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL 1.0).
