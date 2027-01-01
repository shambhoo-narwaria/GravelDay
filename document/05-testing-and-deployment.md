# 05 — Testing, Build Pipeline & Deployment

This guide covers how GRAVELDAY is verified, bundled, and deployed to production.

---

## 1. Testing Strategy

### Automated Unit & Integration Tests (`pnpm test`)
Runs Vitest across all 4 packages:

| Package | Test Files | What They Verify |
| --- | --- | --- |
| `packages/shared` | `vehicle.test.ts`, `core.test.ts`, `challenge.test.ts`, `bengaluru.test.ts` | Bit-exact determinism, `80–320 km/h` top speed accuracy, 100–0 braking + reverse, 60 vs 144 Hz frame independence, high-speed steering, replay tampering rejection, and all 30 daily rally tracks. |
| `apps/web` | `freeRoam.test.ts`, `navigation.test.ts`, `traffic.test.ts`, `churchStreet.test.ts`, `mobile.test.ts`, `moods.test.ts`, `clips.test.ts`, `mobileBudget.test.ts`, `visibility.test.ts` | Free Roam bounds & wall sliding, A* reachability across all 17×16 hub pairs, traffic & mobile draw budgets, touch input replay compatibility, and 12-clip IndexedDB FIFO. |
| `apps/server` | `api.test.ts`, `economy.test.ts`, `ws.test.ts` | Uses a disposable SQLite test DB (`scripts/test.ts`) to test auth hardening, email verification, session revocation, replay verification, streaks/crates/payouts, and 3-client + bot WebSocket races. |
| `scripts/track-importer` | `import.test.ts` | GeoJSON closed-loop spline fitting and grade/clearance rejection. |

### End-to-End Browser Checks (`tests/`)
With `pnpm dev` running in another terminal, you can run Playwright scripts:
- `pnpm smoke` (`tests/smoke.mjs`) — Registers a temp account and submits a verified lap.
- `node tests/simcade.mjs` and `node tests/simcade.mjs --mobile` — Tests live top-speed/drivetrain/manual shifting, reload persistence, Daily Rally ranked lock, and zero HUD overlaps on desktop and mobile (`390×844` / `844×390`).
- `node tests/hero-car.mjs` / `tests/realism.mjs` / `tests/mobile.mjs` — Visual, WebGL, and touch-control checks.

---

## 2. Build & Offline PWA Pipeline (`pnpm build`)

1. **`packages/shared`**: Compiles TypeScript + `.d.ts` declarations to `dist/`.
2. **`apps/server`**: Ensures the Prisma client matches `schema.prisma` (`scripts/client.mjs` avoids overwriting the Windows DLL unnecessarily) and compiles to `dist/`.
3. **`apps/web`**:
   - Runs `tsc` and `vite build` (outputs static assets to `apps/web/dist/`).
   - Runs `apps/web/scripts/sw.mjs`, which generates the offline Service Worker caching the app shell, fonts, and core assets.

---

## 3. Production Deployment Architecture (Oracle VM + Caddy)

```mermaid
graph LR
    User[Browser] --> Caddy[Caddy HTTPS]
    Caddy --> Static[Static Web Dist]
    Caddy --> API[Fastify Port 4000]
    API --> SQLite[SQLite DB]
```

Key production principles:
- **Never expose port 4000 publicly:** Fastify binds to `127.0.0.1:4000` when `NODE_ENV=production`; Caddy handles ports `80`/`443` with automatic HTTPS.
- **Always back up SQLite before schema updates:** Copy `apps/server/prisma/dev.db` outside the repo before running `git pull` / `prisma db push`.
- **GitHub Pages Smart Launcher (`docs/index.html`):** Hosted at `https://shambhoo-narwaria.github.io/GravelDay/`, automatically probes the live Oracle VM URL and shows either a direct **Play Live Now** button or a **Clone & Run Locally** fallback when the VM is offline.

---

## 4. Safe Ways to Extend the Codebase

- **Adding a new car spec or tuning top speed:** Edit `packages/shared/src/physics/vehicleSpecs.ts`. If you change the `official` rally spec or solver math in `vehicle.ts`, bump `PHYSICS_VERSION` so older replays are cleanly flagged instead of failing silently.
- **Adding a new API route:** Register it in `apps/server/src/app.ts`, validate request bodies with Zod `.strict()`, and use `auth(req)` for authenticated routes.
- **Adding a new Free Roam landmark or prop:** Add meshes via `CityTileBuilder.ts` / `HeroLandmarkManager.ts` and keep mobile triangle budgets covered by `apps/web/test/mobileBudget.test.ts` and `visibility.test.ts`.
