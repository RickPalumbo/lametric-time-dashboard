# Security Policy

## Threat Model & Local-First Guarantees

`lametric-time-dashboard` is designed to run on a trusted personal workstation and local area network (LAN). Because pre-2022 LaMetric TIME devices authenticate local API requests using HTTP Basic Auth (`dev:<API_KEY>`), the dashboard enforces strict boundaries around network exposure, credential storage, and outbound integrations:

1. **LAN-Only Access Control** (`src/middleware/localNetworkOnly.js`):
   - Requests from non-private / public IP addresses are rejected with HTTP `403`.
   - Setting `ALLOW_LAN_DASHBOARD=false` restricts the interactive web UI and write APIs strictly to `127.0.0.1` / `::1` while allowing `GET /api/mydata/feed.json` to remain readable by the LaMetric device on the LAN.
2. **Outbound Target Validation** (`src/services/lametricClient.js`):
   - Outbound LaMetric device calls are restricted to RFC1918 private IPs, loopback addresses, link-local addresses, or `.local` mDNS hostnames.
3. **Encrypted Credential Storage** (`src/config/storage.js`):
   - Stored secrets (`LAMETRIC_API_KEY`, Home Assistant tokens, Zapier webhook URLs/tokens, Indicator App tokens) are encrypted using **AES-256-GCM** in `data/secrets.enc.json` (gitignored).
   - Disabling persistence (`persistSecrets: false`) removes `data/secrets.enc.json` and keeps secrets solely in process memory.
   - Public config responses (`GET /api/config`) return only masked secret previews.
4. **Automatic Log Redaction** (`src/services/logger.js`):
   - Sensitive field names, `Basic` / `Bearer` headers, `dev:<key>` strings, and all registered runtime secrets are scrubbed to `[REDATTO]` before being written to `data/logs.json`.
5. **Opt-In External Integrations**:
   - Zapier and Home Assistant bridges are disabled by default (`enabled: false`) and never transmit `LAMETRIC_API_KEY`.

## Supported Versions

| Version | Supported |
| :--- | :--- |
| `1.x` (`main`) | Yes |

## Reporting a Vulnerability

If you discover a security issue (such as credential leakage, path traversal, or LAN bypass), please **do not** open a public issue with exploit details. Instead, open a private security advisory on GitHub (`Security -> Advisories -> Report a vulnerability`) or contact the maintainer directly via GitHub.
