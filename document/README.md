# GRAVELDAY — Architecture & Learning Guide

Welcome to the **`document/`** learning hub for **GRAVELDAY**. This folder explains how the entire project works end-to-end—from deterministic 120 Hz car physics and Three.js rendering to Bengaluru OpenStreetMap streaming, Web Audio synthesis, Fastify APIs, Prisma/SQLite storage, and WebSocket multiplayer.

---

## System Overview

```mermaid
graph LR
    subgraph Client
        UI[UI and HUD]
        Input[InputManager]
        Engine[GameEngine]
        Render[Renderer]
        Roam[FreeRoam]
        Audio[AudioEngine]
    end

    subgraph Shared
        Specs[VehicleSpecs]
        Physics[VehicleSolver]
        Track[TrackGenerator]
        Replay[ReplayVerifier]
    end

    subgraph Server
        Auth[AuthService]
        Laps[LapsAPI]
        Econ[EconomyAPI]
        WS[MultiplayerWS]
        DB[SQLiteDB]
    end

    Input --> Engine
    Engine --> Physics
    Engine --> Render
    Engine --> Roam
    Engine --> Audio
    UI --> Engine
    Roam --> Physics
    Physics --> Specs
    UI --> Auth
    UI --> Laps
    UI --> Econ
    Engine --> WS
    Laps --> Replay
    WS --> Replay
    Auth --> DB
    Laps --> DB
    Econ --> DB
    WS --> DB
```

---

## Recommended Reading Order

| # | Guide | What You Will Learn |
| --- | --- | --- |
| 1 | **[01-architecture.md](01-architecture.md)** | Monorepo layout, Vite/Caddy proxy setup, React + Zustand + Three.js boundary, and the complete frame lifecycle. |
| 2 | **[02-physics-and-replays.md](02-physics-and-replays.md)** | Fixed-timestep 120 Hz simcade physics, Pacejka tires, weight transfer, configurable top speed math, track generation, and server-side anti-cheat replay verification. |
| 3 | **[03-rendering-and-freeroam.md](03-rendering-and-freeroam.md)** | Three.js HDR/AgX pipeline, 3 moods, wet reflections, Hero Car & cabin occupants, Bengaluru OpenStreetMap tile streaming, GPS routing, traffic, Church Street nightlife, and procedural Web Audio. |
| 4 | **[04-backend-auth-and-multiplayer.md](04-backend-auth-and-multiplayer.md)** | Fastify server, SQLite/Prisma schema, scrypt passwords, HTTP-only sessions, email verification, daily streaks/shop/Nations Cup economy, and real-time WebSocket rooms. |
| 5 | **[05-testing-and-deployment.md](05-testing-and-deployment.md)** | Vitest unit tests, Playwright browser checks, PWA service worker, production build pipeline, Oracle VM deployment with Caddy + systemd, and how to extend the repo safely. |

---

## Companion Reference Docs

- **[README.md](../README.md)** — Quick start, controls, and top-level commands.
- **[DRIVING.md](DRIVING.md)** — Physics v5 tuning presets and benchmark measurements.
- **[GRAPHICS.md](GRAPHICS.md)** — Quality tiers (Ultra/High/Low/Potato), PBR assets, and hero car model specification.
