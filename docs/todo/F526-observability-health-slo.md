# F526 — Observability: /healthz, RED metrics, move-latency SLO, alerts
**Status:** ✅ VERIFIED 2026-12-03 on prod (1305e7ef): /healthz + /readyz 200 via public URL; PC uptime timer running with NTFY_TOPIC set (16:11 probe: code=200, delay_p99 6.18 ms, 5xx=0).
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

## Result (2026-12-03, branch feature/526-observability)
- `server/routes/health.js`: `/healthz`, `/readyz` (503 on DB throw), loopback metrics server `127.0.0.1:METRICS_PORT` (default 9464, 0 = off, off in Jest).
  Not an IP-gated route: behind the tunnel every request is loopback.
- `server/utils/metrics.js`: counters + 2048-move ring; hooks in GameHandler.onMove, SocketHandler wrap, errorHandler 500, uncaught handlers.
- SLO: move handler p99 + event-loop delay p99 (perf_hooks.monitorEventLoopDelay) ≤ 20 ms; handler time alone
  can't see a blocked loop. Measured 40 rooms / ~820 moves/min: handler p99 0.27 ms, loop p99 ≤ 1 ms, sum ≈ 1.1 ms. → `docs/knowledge/observability-slo.md`.
- Alert (user choice: PC timer + ntfy): `ops/vps/gomoku-uptime-alert.sh` + `scripts/systemd/gomoku-uptime.{service,timer}`.
  Forced outage on dev.play3cr.win → urgent alert, recovery alert; SPA 200-HTML fallback counted as down; pm2 restart/errored via fake ssh/pm2.
- Tests: `server/tests/health-metrics.test.js`, `game-move-ack-resync.test.js` (#526 block).
- Deviation: the measurement used a scratch copy of the capacity harness — the repo one waits for `game:moved`, gone since #522 (→ #532).
- Pending items done 2026-12-03: deployed, PC timer active, NTFY_TOPIC set. Not checked by agent: the ntfy app subscription on the phone.
