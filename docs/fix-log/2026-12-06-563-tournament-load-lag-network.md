# 2026-12-06 20:38 — #563 Tournament pages lag on load (no app bug: dev tunnel network)
## Prompt
"Giải đấu ổn, nhưng có lag khi load trang." — then "fix #563"
## Root cause
Not the app. Initial data on detail/match/lobby pages arrives only after WS upgrade + engine open + socket.io CONNECT + one emit/reply, all through the Cloudflare tunnel to the PC dev server on the home ISP (known #131/#415 packet-loss ladder). Server `tournament:get` takes 0–2 ms; no long tasks or patch storm during a live 4-bot Swiss run. Node socket.io and plain curl through dev.play3cr.win show the same 0.24–3.5 s spread.
## Fix
None in code. Numbers in docs/todo/B563-tournament-page-load-lag.md. Idea recorded as #564 (HTTP-first detail render), not built.
## Verification
Headless Chromium on dev.play3cr.win: finished + live Swiss tournament, detail / match / lobby pages, long-task observer, frame counts. Node handshake + curl baselines. NOT verified: production (play3cr.win on VPS) — not measured.
