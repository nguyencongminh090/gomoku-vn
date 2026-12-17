# 2026-12-17 13:01 — #650 npm audit: ws (high) in client-v2, semver (moderate) in the server
## Prompt
"okay" to running `npm audit fix` for client-v2 and the server, after the first audit workflow run failed.
## Root cause
Lockfiles pinned versions with new advisories. Low exposure: browsers use the native WebSocket, not `ws`; the server's own `ws` was already 8.23.1.
## Fix
Lockfiles only, no `package.json` change: client-v2 ws 8.21.3 -> 8.23.3, engine.io-client 6.6.8 -> 6.6.9; root semver 7.8.5 -> 7.8.6. Left alone: dev-only `ws` 8.21.3 under jest/socket.io-client in the root.
## Verification
Clean `npm ci` of both, `npm audit --omit=dev` 0 findings, server 4906 and client-v2 534 tests, typecheck and build. No new test: a version bump, guarded by the weekly audit.
