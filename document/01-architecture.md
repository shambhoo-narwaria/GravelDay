# 01 — Monorepo Architecture & Runtime Flow

GRAVELDAY is a **pnpm monorepo** written in strict TypeScript (`tsconfig.base.json`). Its core architectural rule is **shared determinism**: the exact same vehicle simulation code runs in the browser (at 60–144 FPS) and on the Node.js server (to verify ranked lap replays).

---

## 1. Workspace Layout

| Package / Folder | Role | Key Technologies |
| --- | --- | --- |
| `packages/shared` | Pure, zero-DOM simulation, track generation, replay codec/verifier, and API/WS types. | TypeScript, Zod |
| `apps/web` | 3D game client, Free Roam city engine, procedural Web Audio, and HUD/menus. | React 19, Vite, Three.js r180, Zustand, Tailwind CSS |
| `apps/server` | REST API, auth/sessions, replay verification, economy, and WebSocket multiplayer. | Fastify 5, Prisma 6, SQLite, `@fastify/websocket`, Zod |
| `scripts/track-importer` | CLI tool converting GeoJSON + optional elevation DEMs into playable stages. | TypeScript, Vitest |
| `scripts/free-roam` | Offline pipeline that builds Bengaluru OpenStreetMap tiles (`apps/web/public/maps/bengaluru/`). | TypeScript, OSM data |
| `scripts/assets` | Fetches Poly Haven HDRIs/PBR textures and prepares hero car GLBs. | TypeScript, Node.js |
| `tests/` | End-to-end Playwright browser verification scripts (`smoke.mjs`, `simcade.mjs`, `mobile.mjs`, etc.). | Playwright |

### Why `packages/shared` has zero browser or Node-only APIs
Because `packages/shared` is imported by both `apps/web` (bundled by Vite) and `apps/server` (executed by Node/tsx), it avoids `window`, `document`, `fs`, `Math.random()`, and `Date.now()` inside simulation steps. This guarantees bit-identical physics across browsers and the server.

---

## 2. How React, Zustand, and Three.js Coexist

A common mistake in WebGL React apps is putting 60 FPS state into React `useState` (causing massive re-renders). GRAVELDAY avoids this cleanly:

1. **Imperative 3D Engine (`apps/web/src/engine/GameEngine.ts`):**
   - Owns the `<canvas>`, Three.js `Renderer`, `requestAnimationFrame` loop, physics accumulator, `InputManager`, `AudioEngine`, `CameraRig`, and `FreeRoam` session.
   - Runs at display refresh rate (or mobile FPS cap) without touching React on every frame.
2. **Thin Zustand Store (`apps/web/src/store/index.ts`):**
   - Holds UI state (`modal`, `notice`, `offline`, `me`, `newBest`) and a throttled `frame` counter.
   - `GameEngine` calls `this.update()` at most every **55 ms** (~18 Hz) during driving so HUD numbers (speed, RPM, gear, lap timer) stay crisp while keeping React overhead tiny.
3. **React UI Layer (`apps/web/src/ui/`):**
   - Renders overlays on top of `<canvas id="world">`: `LandingOverlay.tsx`, `RaceHUD.tsx`, `FreeRoamHUD.tsx`, `DrivePanel.tsx`, `TouchControls.tsx`, `Accounts.tsx`, `Economy.tsx`, `Settings.tsx`, `PhotoMode.tsx`, and `ReplayControls.tsx`.

---

## 3. Single-Frame Lifecycle

```mermaid
sequenceDiagram
    participant RAF as requestAnimationFrame
    participant GE as GameEngine / FreeRoam
    participant IN as InputManager
    participant SIM as vehicle.ts (120 Hz)
    participant THREE as Renderer + CarBuilder
    participant AUD as AudioEngine + CarAudio
    participant UI as React HUD (~18 Hz)

    RAF->>GE: frame(now)
    GE->>GE: dt = clamp(elapsed, 0, 0.05)
    loop while acc >= 1/60s
        GE->>IN: read(settings) -> Input
        GE->>SIM: stepCar() (2x 1/120s sub-steps)
        GE->>AUD: car.event(telemetry) + haptics
    end
    GE->>GE: interpolate(prev, curr, acc / FIXED_DT)
    GE->>THREE: model.sync(), rig.draw(), renderer.draw()
    GE->>AUD: audio.update(telemetry)
    opt every 55ms
        GE->>UI: ui.setState(frame++)
    end
```

---

## 4. Networking & Same-Origin Architecture

Both development and production keep the frontend, REST API, and WebSocket on the **same origin** so HTTP-only session cookies (`gd`) work automatically without cross-site CORS headaches:

- **Development (`pnpm dev`):**
  - Vite runs on `http://127.0.0.1:5173` (`apps/web/vite.config.ts`) and proxies `/api/*` → `http://127.0.0.1:4000` and `/ws` → `ws://127.0.0.1:4000` with `changeOrigin: false`.
- **Production (Oracle VM + Caddy):**
  - Caddy terminates HTTPS (`gravelday.duckdns.org`), serves static files from `/var/www/gravelday` (`apps/web/dist`), and reverse-proxies `/api/*` and `/ws` to Fastify bound on loopback `127.0.0.1:4000`.
  - Fastify's `onRequest` hook (`apps/server/src/app.ts`) verifies that any `Origin` header matches `Host` (rejecting mismatched or malformed origins with `403`).
