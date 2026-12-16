# Contributing to LaMetric TIME Local Dashboard

Contributions, bug reports, and UI/integration improvements are welcome!

## Core Principle: Zero Runtime Dependencies

This repository intentionally avoids external npm packages (`node_modules`). Please implement new server utilities, parsers, and UI features using only Node.js built-in APIs and standard browser web APIs.

## Local Development

1. Fork and clone the repository:
   ```bash
   git clone https://github.com/RickPalumbo/lametric-time-dashboard.git
   cd lametric-time-dashboard
   ```
2. Start the server in Demo Mode (no physical hardware needed):
   ```bash
   npm start
   ```
3. Before opening a pull request, run both the syntax check and the test suite:
   ```bash
   npm run check
   npm test
   ```

## Guidelines

- **Follow `.editorconfig`**: 2-space indentation, UTF-8, LF line endings (CRLF for `.bat`).
- **Keep tests hermetic**: Never leave personal data, real API keys, or persistent test artifacts in `data/`.
- **Respect the pre-2022 capability boundary**: New device endpoints should align with the official LaMetric Local Device API v2 or My Data DIY specifications documented in `src/config/capabilities.js`.
- **Use Conventional Commits** where practical (e.g., `feat(...)`, `fix(...)`, `refactor(...)`, `test(...)`, `docs(...)`).
