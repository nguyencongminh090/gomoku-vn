---
name: observability-slo
description: gomoku-vn's minimum observability baseline — /healthz /readyz, loopback RED metrics, move-latency SLO, outside probe + ntfy alert (#526).
domain: gomoku-vn
tags: observability,sre,slo,healthcheck,metrics,alerting,pm2,ntfy
apply_when: "Adding a health/metrics endpoint, changing what is counted, setting or reading the move SLO, or debugging why an outage was (not) alerted."
sources: "docs/todo/F526-observability-health-slo.md; Google SRE book ch.4/6 (RED + one SLO, alert on symptoms); measurement 2026-12-03"
last_reviewed: 2026-12-26
confidence: medium
---
# Observability baseline (#526)

## Endpoints
| What | Where | Notes |
|---|---|---|
| liveness | `GET /healthz` → `{"status":"ok"}` | public, no data, `no-store`, mounted before `accessLog` |
| readiness | `GET /readyz` → 200 / 503 `{"status":"unavailable","check":"db"}` | `SELECT 1` |
| metrics | `http://127.0.0.1:9464/metrics` (JSON) | separate listener, loopback only; `METRICS_PORT=0` = off; off under Jest |

**Traps**
- Behind cloudflared / Caddy every request comes from loopback → an IP check cannot make a route "localhost-only".
  Metrics therefore live on their own port the tunnel never routes to; read via `ssh … curl localhost:9464/metrics`.
- Unknown paths get the SPA shell as HTML (404 since v2, `server/v2/serve.js`; 200 under v1), Cloudflare errors are HTML too:
  a probe must match the JSON body `"status":"ok"`, never the status code alone.

## Metrics (no PII: counters only)
`uptimeS, sockets, movesPerMin (last full minute), movesAccepted, movesRejected, socketHandlerErrors,
http5xx, readsRefused, uncaught, moveMs{n,p50,p99,max}, eventLoopMs{p50,p99,max}, slo{targetMs,moveDelayP99Ms,ok}`.
Counters reset on restart (`uptimeS` small = restarted).
- `moveMs` = onMove HANDLER time (entry → `game:moved2` broadcast + ack queued), last 2048 accepted moves.
  It CANNOT see a blocked loop: a packet waiting behind sync SQLite/GC waits in the socket buffer before onMove runs.
- `readsRefused` = page reads answered 503 because the line was too long (#730, `server/middleware/live-first.js`). Not part of `http5xx`
  and not in the alert script: `/healthz` stays ok while pages are refused, so look here when visitors report "server is busy".
- `eventLoopMs` = that wait: `perf_hooks.monitorEventLoopDelay` (10 ms resolution, excess only), reset on each read
  (window = since the previous probe, ~2 min).

## SLO
**Server move delay p99 = handler p99 + event-loop delay p99 ≤ 20 ms** (`MOVE_P99_SLO_MS`).
Measured 2026-12-03 on the PC (40 rooms, 8 load workers, ~820 moves/min, 1600 moves, 10 reads):
handler p50 0.15 / p99 0.27 / max 1.1 ms; loop delay p99 0.7–1.0 / max ≤ 10 ms; sum p99 ≈ 1.0–1.3 ms → ~15× headroom.
Client round trip on localhost (harness) p99 1 ms. A breach = the loop is blocked (sync SQLite, GC, CPU steal).
Origin-only: tunnel/network latency is not in it — the outside probe's total time (`slow` > 3 s) covers that.

## Alert path (PC, user choice 2026-12-03)
`ops/vps/gomoku-uptime-alert.sh` via user timer `gomoku-uptime.timer` (2 min) → ntfy.sh topic (secret, in
`~/.config/gomoku-vps.env`) + notify-send. Alerts: public `/healthz` down (urgent), slow, pm2 `restart_time` up
(high; deploys count too), pm2 not online, `uncaught`/`http5xx` grew, p99 over SLO. Edge-triggered, repeat 30 min,
recovery message. Silent while the PC sleeps — accepted; a free external monitor (keyword `"status":"ok"` on
`/healthz`) closes that gap if ever needed.
Forced outage verified 2026-12-03 on dev.play3cr.win (stop app → 502 → urgent alert; restart → recovered).

Rejected: Prometheus/Grafana or an APM agent for one node (cost > value); VPS-side cron alerting (blind when the VPS dies).
