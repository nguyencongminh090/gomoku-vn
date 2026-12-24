# 2026-12-24 13:02 — #682 Online count drops to 0 on a non-numeric total
## Prompt
"Do #682"
## Root cause
pages/home.tsx `report` passed `total ?? 0` into Math.max; a non-number gives NaN, which rooms-h `setOnline` turns into 0.
## Fix
client-v2/src/pages/home.tsx: use `total` only when Number.isFinite. Server and rooms-h.js unchanged. Branch fix/682-online-count-nan (off dev).
## Verification
tests/home.test.tsx: the `test.fails` guard is now `test` (file 42/42), client-v2 build OK. No real-browser pass; the server does not send such a total today.
