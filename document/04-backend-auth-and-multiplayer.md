# 04 — Backend API, Auth, Database & WebSocket Multiplayer

The backend lives in `apps/server` and runs on **Fastify 5**, **Prisma 6 + SQLite**, and **`@fastify/websocket`**.

---

## 1. Server Bootstrap & Security (`apps/server/src/app.ts`, `index.ts`)

- **Same-Origin CSRF Protection:** An `onRequest` hook parses `req.headers.origin` inside a `try/catch` and rejects any mismatched or malformed origin (such as `Origin: null`) with `403 Origin rejected`.
- **Rate Limiting:** Global limit of `180 req/min`, plus stricter `12 req/min` on auth endpoints (`/api/auth/register`, `/login`, `/verify-email`, `/resend-verification`).
- **Centralized Error Handling:** Converts Zod validation failures to `400`, Prisma unique conflicts (`P2002`) to clear `409` messages (`"That username is already taken"` / `"An account with that email already exists"`), and missing records (`P2025`) to `404`.
- **Background Jobs (`index.ts`):**
  - Runs `payout()` every minute (idempotent IST daily/weekly leaderboard settlement).
  - Runs `cleanupExpiredAuth()` on startup and hourly to prune expired sessions and email verification tokens.

---

## 2. Database Schema (`apps/server/prisma/schema.prisma`)

```mermaid
erDiagram
    User ||--o{ Session : has
    User ||--o{ EmailVerification : has
    User ||--o{ UserItem : owns
    User ||--o{ UserCrate : owns
    User ||--o{ StreakClaim : claims
    User ||--o{ LapRecord : submits
    User ||--o{ NationsScore : scores
    User ||--o{ RewardPayout : receives
```

Key tables:
- **`User`**: `id`, `username`, `usernameLower` (unique case-insensitive enforcement), `email` (normalized lowercase), `emailVerified`, `emailVerifiedAt`, `passwordHash` (`salt.scryptHex`), `countryCode`, `coins`, `activeCarId`, `activePaintId`, streak counters, and `supporterPack`.
- **`Session`**: Stores `tokenHash` (SHA-256 of the raw cookie token), `userAgent`, and 30-day `expiresAt`. Never stores raw session tokens in the database.
- **`EmailVerification`**: Stores `tokenHash` (SHA-256) and 24-hour `expiresAt` for email verification links/codes.
- **`LapRecord`**: Stores verified lap time, `platform` (`desktop` / `mobile`), `stateHash`, version-tagged `replayBase64` (`v3.<base64>`), and `isBestForUserStage`.
- **`NationsScore` & `RewardPayout`**: Track weekly country points and guarantee **exactly-once** reward payouts via unique `(kind, periodKey, userId)` keys.

---

## 3. Authentication & Email Verification (`apps/server/src/auth/`)

- **Password Storage (`auth/index.ts`):** 16-byte random salt + 64-byte `scrypt` key derivation, compared using `crypto.timingSafeEqual`.
- **Session Cookies:** Random 32-byte `base64url` token set in an `httpOnly`, `sameSite: "lax"` cookie named `gd` (`secure: true` in production). Logout and account deletion clear the cookie with matching attributes.
- **Expired Session Pruning:** `current(req)` deletes expired session rows immediately on lookup; `session()` prunes stale sessions for the user on login.
- **Email Verification (`auth/email.ts`):**
  - On registration, generates a 24-hour token and sends a verification link (`/?verifyToken=...`).
  - Uses the **Resend HTTPS API** when `RESEND_API_KEY` is configured, or logs the link/token to the server console in local development.
  - Endpoints: `POST /api/auth/verify-email` and `POST /api/auth/resend-verification`.
  - Setting `REQUIRE_EMAIL_VERIFICATION=true` enforces verified emails before login; by default, users can play immediately and see their verification status in the Account modal.

---

## 4. Leaderboards & Economy (`routes/laps.ts`, `routes/economy.ts`, `jobs/rewards.ts`)

- **`POST /api/laps`**: Validates payload with Zod, runs `verifyReplay(r)` from `@gravelday/shared`, updates the user's personal best in a Prisma transaction, awards lap coins, advances daily streak, and increments weekly `NationsScore`.
- **`GET /api/leaderboard/:date`**: Scoped to the current `PHYSICS_VERSION` (`replayBase64` starts with `v3.`) so physics updates never mix incompatible times.
- **`GET /api/laps/:id/replay`**: Returns the replay for ghost racing or playback, or `410` if the replay belongs to an older physics version.
- **`routes/economy.ts`**: Deterministic daily shop stock (seeded from IST date), garage equip, streak claims, and crate opening with automatic duplicate-to-coin conversion.

---

## 5. WebSocket Multiplayer (`apps/server/src/ws/index.ts`)

Single-process real-time multiplayer over `/ws`:
- **Handshake Auth:** Reads the same `gd` HTTP-only cookie via `current(req)` (guests are assigned a `Guest ####` identity).
- **Rate Guard:** Closes sockets exceeding `45 messages/sec` (`1008`).
- **Quick Match (`queue_1v1`):** Pairs two players immediately; if no opponent joins within **8 seconds**, spawns an identified server-side AI bot (`PIPER · BOT`) whose skill scales to the player's daily best.
- **Private Rooms (`room_create`, `room_join`, `room_config`, `room_start`):** 6-character room codes (up to 5 drivers), host-controlled stage/lap count, synchronized 3-second countdown, live `state_update` → `peer_state` relays, and server-verified `lap_finish` replays before awarding podium coins.
