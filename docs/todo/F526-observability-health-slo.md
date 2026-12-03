# F526 — Observability: /healthz, RED metrics, move-latency SLO, alerts
**Status:** OPEN
**Area:** server/index.js, server/config.js, pm2/VPS, docs/knowledge
**From:** BigTech summary 2026-12-03   **Depends:** —

## Problem
No health endpoint found in server/ (grep "health": none); incidents are noticed via users. No request/error/latency metrics or alerts.
## Scope
1. `/healthz` (liveness) + `/readyz` (DB reachable); no auth, no data.
2. Cheap counters: socket connections, moves/min, errors, move handler p50/p99; expose at an authenticated or localhost-only endpoint.
3. One SLO (e.g. move broadcast p99) + one alert path (uptime probe from outside + pm2 restart count).
## Don't
- No heavy APM agent; no PII in logs/metrics; don't expose metrics publicly.
## Traps
- Cloudflare tunnel: probe the public URL, not only localhost. See scripts/latency-probe.sh, diag-namespace.
## Why this way
RED + one SLO is the minimum SRE baseline. Rejected: full Prometheus/Grafana stack for one node.
## Done when
- Endpoint tests; a forced outage triggers the alert; SLO number recorded.
