# Architecture Overview

This document explains the internal architecture, security boundaries, and design choices behind `lametric-time-dashboard`.

## Design Goals

1. **Zero external runtime dependencies**: Every server route, cryptographic operation, PNG icon generator, SQLite reader, and test runs exclusively on Node.js built-in modules.
2. **Safe out-of-the-box evaluation**: Demo Mode (`src/services/demoState.js`) replicates the pre-2022 `LM 37X8` REST schema so the entire dashboard and API test suite can run without physical hardware or network access.
3. **Strict local trust boundary**: The dashboard binds to the local network for `My Data DIY` device polling while blocking public internet callers and encrypting stored credentials on disk.

---

## Component Breakdown

### 1. HTTP Control Plane (`server.js`)
A single `http.createServer` handler routes:
- **Static assets** (`/`, `/css/*`, `/js/*`) with path-traversal protection (`path.normalize` prefix check against `PUBLIC_DIR`) and `X-Content-Type-Options: nosniff`.
- **LaMetric Local API v2 proxy** (`/api/device/*`, `/api/notifications/*`, `/api/apps/*`), routing calls either to the physical device or to `demoState.js` depending on `demoMode`.
- **My Data DIY feed** (`GET /api/mydata/feed.json`), consumed periodically by the LaMetric device over LAN HTTP Poll.
- **Telemetry & integration endpoints** (`/api/integrations/antigravity/*`, `/api/integrations/etf/*`, `/api/integrations/todo/*`, `/api/integrations/zapier/*`, `/api/integrations/ha/*`).

### 2. LAN Isolation Middleware (`src/middleware/localNetworkOnly.js`)
Every incoming request passes through `checkLocalNetworkAccess(pathname, remoteAddress)`:
- Normalizes IPv4-mapped IPv6 addresses (`::ffff:192.168.x.x`).
- Permits loopback (`127.0.0.0/8`, `::1`).
- Permits private LAN ranges (RFC1918 `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, link-local `169.254.0.0/16`, IPv6 `fe80::/10` / `fc00::/7`).
- When `ALLOW_LAN_DASHBOARD=false`, restricts the control UI to localhost while keeping `GET /api/mydata/feed.json` reachable by the LaMetric device on the LAN.
- Rejects all non-local / public IPs with HTTP `403`.

In addition, `isValidLocalIp()` in `src/services/lametricClient.js` validates outbound device targets so the server cannot be pointed at arbitrary public IP addresses.

### 3. Encrypted Credential Vault (`src/config/storage.js`)
- Loads `.env` without overriding explicit process environment variables.
- Derives or persists a 256-bit key (`LOCAL_ENCRYPTION_SECRET` via SHA-256, or randomly generated `data/secret.key` with mode `0600`).
- Encrypts secrets with **AES-256-GCM** (`12`-byte random IV + `16`-byte authentication tag) in `data/secrets.enc.json`.
- Supports `persistSecrets: false` to hold credentials strictly in memory and unlink any persisted vault file.
- `getPublicConfig()` only returns masked previews (`••••••••1234`)—raw secrets never leave the server in API responses.

### 4. Secret-Redacting Logger (`src/services/logger.js`)
- Automatically registers every secret loaded or updated in `ConfigStorage`.
- Recursively sanitizes log messages and metadata objects:
  - Redacts `Basic ...` and `Bearer ...` authorization strings.
  - Redacts `dev:<apiKey>` credentials.
  - Replaces any known secret substring or sensitive key (`apiKey`, `password`, `token`, `secret`, `authorization`, `x-access-token`).

### 5. Pure-Node 8×8 PNG Encoder (`src/utils/png8x8.js`)
LaMetric TIME notifications and `My Data DIY` frames accept inline `data:image/png;base64,...` 8×8 icons. Instead of pulling in native imaging libraries, `encodeRgbaPng8x8(grid)`:
1. Validates an `8×8` pixel matrix of `[r, g, b]` or `[r, g, b, a]` tuples.
2. Prepends PNG scanline filter byte `0` to each 8-pixel row (`8 × 33 = 264` raw bytes).
3. Compresses scanlines using `zlib.deflateSync()`.
4. Emits a W3C-compliant PNG binary (`89 50 4E 47 0D 0A 1A 0A` signature + `IHDR` + `IDAT` + `IEND`), computing each chunk's checksum with an IEEE 802.3 CRC-32 table.

### 6. My Data DIY Dynamic Feed (`src/services/myDataDiyService.js`)
- Validates frame arrays (`1–20` frames, `text`, `goalData`, `chartData`, `duration` `500–30000` ms).
- Resolves dynamic placeholders at poll time (`{{antigravity_ring_icon}}`, `{{antigravity_remaining_num}}`, `{{antigravity_today}}`, `{{antigravity_total}}`, `{{vnga60_icon}}`, `{{vnga60_full}}`, `{{todo_today}}`, `{{ha_state}}`, `{{ora}}`, `{{data}}`, etc.).
- Tracks poll counts and timestamps from the physical device without inflating stats during internal UI previews (`?preview=1`).

### 7. Background Watchers & Schedulers
Started in `server.js` only when launched as the main entrypoint (`require.main === module`), with `.unref()` timers so tests and clean shutdowns never hang:
- **Antigravity Completion Watcher (`src/integrations/antigravity.js`)**: Polls the most recently modified `transcript.jsonl` every 3.5s and triggers a LaMetric notification when an active turn transitions to a final `PLANNER_RESPONSE` (`status === 'DONE'` with no pending `tool_calls`).
- **ETF Auto-Refresh (`src/integrations/etfService.js`)**: Refreshes market quotes every 5 minutes using `AbortSignal.timeout(5000)` and preserves cached fallback data when offline.
- **Microsoft To Do Scheduler (`src/integrations/microsoftTodo.js`)**: Reads Windows `todosqlite.db` in `readOnly` mode (gracefully guarded if `node:sqlite` is unavailable on Node `< 22.5`) and dispatches hourly today summaries and configurable morning/evening upcoming reminders.
