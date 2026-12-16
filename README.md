# LaMetric TIME Local Dashboard & Telemetry Hub

[![CI](https://github.com/RickPalumbo/lametric-time-dashboard/actions/workflows/ci.yml/badge.svg)](https://github.com/RickPalumbo/lametric-time-dashboard/actions/workflows/ci.yml)
![Node.js >= 18](https://img.shields.io/badge/node-%3E%3D18.0.0-339933?logo=node.js&logoColor=white)
![Zero Dependencies](https://img.shields.io/badge/dependencies-0-0ea5e9)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**A zero-dependency Node.js control plane, real-time 37×8 LED matrix simulator, and developer telemetry hub for pre-2022 LaMetric TIME (`LM 37X8`) hardware.**

![LaMetric TIME Local Dashboard Preview](docs/screenshots/dashboard-preview.png)

---

## Why I Built This

LaMetric TIME units manufactured from **2022 onward** ship with an onboard Web Configurator. Earlier hardware revisions (**pre-2022 `LM 37X8`**, firmware `2.x`) do **not** expose any web UI—visiting the device IP in a browser returns only `Authorization is required`. However, the firmware still exposes a documented **Local Device API v2** over LAN (`8080`/`4343`) and supports the official **My Data DIY** HTTP-polling protocol.

Rather than retiring a perfectly capable desk display or relying on fragile cloud-only round-trips, I built a self-contained local control plane that turns a pre-2022 LaMetric TIME into an always-on **engineering telemetry display**—complete with a browser-based 37×8 LED previewer, encrypted local secret storage, and an in-memory hardware simulator so anyone can test the full system without physical hardware.

---

## Engineering Highlights

- **Zero Runtime Dependencies (`package.json` has no `dependencies`)**: Built entirely on the Node.js standard library (`http`, `https`, `crypto`, `zlib`, `fs`, `net`, `node:test`, and optional `node:sqlite`), keeping the attack surface minimal and startup instantaneous (`npm start`).
- **Pure-Node 8×8 RGBA PNG Encoder ([`src/utils/png8x8.js`](src/utils/png8x8.js))**: Generates crisp `data:image/png;base64,...` icons on the fly (circular progress ring + financial sparkline trend icons) by constructing valid `IHDR`, `IDAT`, and `IEND` chunks with `zlib.deflateSync` and a standard IEEE 802.3 CRC-32 table—no `canvas` or `sharp` binaries needed.
- **Defense-in-Depth Local Security ([`SECURITY.md`](SECURITY.md))**:
  - **LAN-Only Firewall ([`src/middleware/localNetworkOnly.js`](src/middleware/localNetworkOnly.js))**: Restricts access to loopback and private RFC1918/ULA subnets, blocking public IPs by default.
  - **AES-256-GCM Encrypted Credential Vault ([`src/config/storage.js`](src/config/storage.js))**: Encrypts the LaMetric Device API key and integration tokens at rest in `data/secrets.enc.json` (gitignored), with an optional RAM-only mode.
  - **Automatic Secret Redaction ([`src/services/logger.js`](src/services/logger.js))**: Sanitizes `Basic`/`Bearer` headers, key-like object fields, and registered secret values before any log entry is persisted.
  - **Opt-In Bridges with Explicit Data Disclosure**: Zapier and Home Assistant modules are disabled by default and expose machine-readable payload disclosures (`GET /api/integrations/info`).
- **Hardware-Free Demo Mode & 37×8 LED Simulator**: [`src/services/demoState.js`](src/services/demoState.js) models the exact JSON payloads of a pre-2022 `LM 37X8` (`os_version: 2.2.2`), paired with a live HTML5 `<canvas>` 37×8 pixel matrix in [`public/`](public/).
- **Developer & Desk Telemetry**:
  - **AI Agent Token & Completion Watcher ([`src/integrations/antigravity.js`](src/integrations/antigravity.js))**: Parses local agent `transcript.jsonl` logs to display remaining quota, daily/total token usage, and pushes an audible *"check your PC"* notification when an agent turn finishes.
  - **Configurable Market / ETF Ticker ([`src/integrations/etfService.js`](src/integrations/etfService.js))**: Fetches live quotes from Yahoo Finance with a dynamic 8×8 green/red trend icon (defaults to `VNGA60.MI`, configurable via env vars).
  - **Windows Microsoft To Do Scheduler ([`src/integrations/microsoftTodo.js`](src/integrations/microsoftTodo.js))**: Reads local tasks via `node:sqlite` (read-only, guarded gracefully on Node `< 22.5`) and schedules hourly today summaries + morning/evening upcoming reminders.

---

## Architecture Overview

```mermaid
flowchart LR
  UI["Browser Dashboard & 37x8 Canvas\n(public/index.html + app.js)"] <-->|REST JSON| API["Local Control Plane\n(server.js + LAN Firewall)"]
  API -->|Encrypted Vault\nAES-256-GCM| STORE["ConfigStorage\n(data/secrets.enc.json)"]
  API -->|Demo Mode = true| DEMO["LM 37X8 State Simulator\n(demoState.js)"]
  API -->|Demo Mode = false\nLocal API v2| DEVICE["Physical LaMetric TIME\n(Pre-2022 LM 37X8)"]
  DEVICE -->|HTTP Poll\nGET /api/mydata/feed.json| MYDATA["My Data DIY Engine\n(Dynamic Placeholders + PNG 8x8)"]
  AGY["Local AI Transcripts\n(transcript.jsonl)"] --> MYDATA
  ETF["Market Quote Service\n(Yahoo Finance)"] --> MYDATA
  TODO["Microsoft To Do\n(Read-Only SQLite)"] --> API
  HA["Home Assistant / Zapier\n(Opt-In Only)"] <--> API
```

For a deeper breakdown of module boundaries, the LAN threat model, PNG chunk encoding, and placeholder resolution, see [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

---

## 60-Second Quickstart (No Hardware Required)

The dashboard boots into **Demo Mode** (`DEMO_MODE=true`) by default, so you can explore the UI, 37×8 LED simulator, My Data DIY feed, and API routes immediately:

```bash
git clone https://github.com/RickPalumbo/lametric-time-dashboard.git
cd lametric-time-dashboard
npm start
```

Then open **`http://localhost:3000`** in your browser. (On Windows, you can also double-click [`scripts/start-windows.bat`](scripts/start-windows.bat).)

### Verification & Tests

```bash
npm run check   # Syntax-checks all 18 JavaScript files with `node --check`
npm test        # Runs unit + end-to-end API tests via `node:test`
```

---

## Pre-2022 `LM 37X8` Capability Matrix

Every control-plane feature was verified against LaMetric's official Local Device API v2, Notification Model, and My Data DIY specifications ([`src/config/capabilities.js`](src/config/capabilities.js)).

| Capability | Status | Official Endpoint / Mechanism | Notes |
| :--- | :--- | :--- | :--- |
| Device state & firmware info | Supported | `GET /api/v2/device` | Reads model (`LM 37X8`), serial, OS version, subsystems |
| Display brightness & mode | Supported | `GET / PUT /api/v2/device/display` | `brightness` (`0–100`), `brightness_mode` (`auto` / `manual`) |
| Speaker volume | Supported | `GET / PUT /api/v2/device/audio` | `volume` (`0–100`) |
| Bluetooth toggle & rename | Supported | `GET / PUT /api/v2/device/bluetooth` | Reads MAC/pairing; updates `active` & `name` |
| Wi-Fi status (read-only) | Supported | `GET /api/v2/device/wifi` | SSID, IPv4, MAC, signal strength, encryption |
| Local notifications & queue | Supported | `POST / GET / DELETE /api/v2/device/notifications` | Supports `text`, `icon`, `goalData`, `chartData`, official sounds |
| App & widget navigation | Supported | `GET / PUT /api/v2/device/apps/*` | Next/prev app switching & widget activation |
| Built-in app actions | Supported | `POST /api/v2/device/apps/:pkg/widgets/:id/actions` | Radio, Countdown, Stopwatch, Clock/Alarm, Weather |
| Custom JSON feed (`My Data DIY`) | Requires Setup | `GET /api/mydata/feed.json` | Configure LAN URL once in the LaMetric mobile app |
| Private Indicator App push | Requires Setup | `POST /api/v1/dev/widget/update/:pkg/:id` | Requires app registration & `X-Access-Token` |
| Onboard Web Configurator / Wi-Fi edit | Not Available | — | Hardware/firmware limitation on pre-2022 units |
| Live framebuffer streaming | Not Available | — | Simulated locally on the 37×8 HTML5 Canvas |

---

## Connecting a Physical LaMetric TIME

1. **Find the device IP**: In the **LaMetric Time** mobile app, open your device → **Settings** → **Wi-Fi** → **IP Address** (assigning a static DHCP lease on your router is recommended).
2. **Retrieve your Device API Key**: Sign in at [developer.lametric.com](https://developer.lametric.com) → **My Devices** → copy the device **API Key**.
3. **Configure credentials** (either method works):
   - **Via Web UI**: Open the *Dispositivo & Altro* tab, enter the IP + API Key, and disable Demo Mode. Keys are encrypted with AES-256-GCM in `data/secrets.enc.json` (or kept in RAM only).
   - **Via `.env`**: Copy [`.env.example`](.env.example) to `.env` and populate `LAMETRIC_IP`, `LAMETRIC_API_KEY`, and `DEMO_MODE=false`.
4. **Enable My Data DIY polling**: In the mobile app, add **My Data DIY** → **HTTP Poll** → paste the LAN feed URL shown in the dashboard (`http://<YOUR_PC_LAN_IP>:3000/api/mydata/feed.json`). Allow Node.js through your private-network firewall if prompted.

---

## Environment Configuration

All settings are optional in Demo Mode. See [`.env.example`](.env.example) for the complete reference:

| Variable | Default | Description |
| :--- | :--- | :--- |
| `DASHBOARD_HOST` / `DASHBOARD_PORT` | `0.0.0.0` / `3000` | Server bind host and port (`0.0.0.0` allows LAN polling from LaMetric) |
| `ALLOW_LAN_DASHBOARD` | `true` | Allow dashboard UI from private LAN IPs (`false` restricts UI to localhost) |
| `DEMO_MODE` | `true` | Runs against the in-memory `LM 37X8` simulator when `true` |
| `LAMETRIC_IP` / `LAMETRIC_API_KEY` | `""` | Physical device LAN IP and developer API key |
| `LOCAL_ENCRYPTION_SECRET` | `""` | Optional passphrase for `data/secrets.enc.json` (auto-generates `data/secret.key` if empty) |
| `ANTIGRAVITY_BRAIN_DIR` | `~/.gemini/antigravity/brain` | Override directory for AI agent `transcript.jsonl` monitoring |
| `ETF_SYMBOL` / `ETF_ISIN` / `ETF_NAME` | `VNGA60.MI` / `IE00BMVB5P51` | Configurable ticker queried from Yahoo Finance |
| `MS_TODO_DB_PATH` | Auto-detected on Windows | Path to `todosqlite.db` (requires Node.js `>= 22.5.0` for `node:sqlite`) |
| `ZAPIER_ENABLED` / `HA_ENABLED` | `false` | Opt-in third-party webhook and Home Assistant bridges |

---

## Project Structure

```text
lametric-time-dashboard/
├── .github/workflows/ci.yml        # GitHub Actions matrix (Ubuntu + Windows, Node 20/22)
├── docs/
│   ├── ARCHITECTURE.md             # System architecture, security boundaries & PNG internals
│   └── screenshots/
│       └── dashboard-preview.png   # Clean Demo Mode UI & 37x8 LED simulator capture
├── public/                         # Vanilla HTML/CSS/JS frontend & 37x8 Canvas simulator
├── scripts/
│   ├── start-windows.bat           # One-click Windows launcher
│   └── syntax-check.js             # Zero-dependency syntax verification across all .js files
├── src/
│   ├── config/                     # Pre-2022 capability matrix & AES-256-GCM config vault
│   ├── integrations/               # Antigravity monitor, ETF ticker, MS To Do, HA, Zapier
│   ├── middleware/                 # RFC1918 / loopback LAN isolation middleware
│   ├── services/                   # LaMetric API v2 client, Demo simulator, My Data DIY, Logger
│   └── utils/png8x8.js             # Pure-Node 8x8 RGBA PNG encoder (CRC-32 + zlib)
├── test/
│   ├── api.test.js                 # LAN firewall, redaction, schema validation & mock device E2E
│   └── unit.test.js                # PNG encoder, integrations & AES-256-GCM tamper tests
├── .env.example                    # Documented environment template
├── CONTRIBUTING.md                 # Contribution & testing guide
├── LICENSE                         # MIT License
├── SECURITY.md                     # Threat model & secret-handling guarantees
└── server.js                       # HTTP server & REST API entrypoint
```

> **Note on UI Language**: The web frontend (`public/`) is currently written in Italian (reflecting the author's daily desk setup), while the documentation, architecture notes, tests, environment configuration, and API layers are English-first.

---

## License

Released under the [MIT License](LICENSE).
