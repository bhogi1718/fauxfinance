# Development log

## 2026-12-31 — production readiness pass

**Fixed**
- npm scripts failed on Windows when the project path contains `&`.
- Open redirect after login via `/\\host`.
- Orders could fill against an arbitrarily old cached price during a provider outage.
- Performance chart used the newest value as the window baseline; y-axis labels repeated.
- History pagination could skip trades sharing a timestamp.
- Hydration errors on the dashboard and stock pages; quantity typed before hydration was discarded.
- Origin check compared against the internal bind address (would reject orders behind some proxies).
- Docker deployment had no way to apply migrations.

**Security and operations**
- Patched dependencies; no critical or high advisories remain. Four moderate ones are in `drizzle-kit`'s bundled esbuild (development tool only).
- CSP, HSTS, password-confirmed account deletion, server-side name validation, signed-in-only leaderboard API, no session cookie cache (revocation is immediate).
- Migrate-on-startup, production compose stack, CI image build and audit gate.

## Open items

| Item | Why it's open |
|---|---|
| Real Finnhub quotes never exercised | No API key. The provider is unit-tested against mocked responses only. |
| Password reset and email verification | Needs an email provider (account and credentials). |
| Not deployed | Needs a host, domain and budget decision. |
| Shared cache and rate limiter | Only needed with more than one instance (Redis). |
| Market hours | With real quotes, orders fill at the last trade while the market is closed. |
| Chart vs. simulated price | The TradingView chart shows real data, so it differs from simulated prices until a key is set. |
