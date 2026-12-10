# 2026-12-10 20:56 — #599 v2: a kicked member lost the "other device" notice and landed in the lobby
## Prompt
"Tiếp tục #599 Playwright port trên feature/v2-e2e-port ... rồi sửa các lỗi v2 đã xác nhận." Found by the v1 specs run against v2 (`E2E_UI=v2`).
## Root cause
`main.tsx` calls `connect()` on every document, also login.html after a kick. The revoked cookie got `AUTH_INVALID` → SocketClient cleared the user and reloaded login.html; the first load had already consumed `gvn_kicked_notice`. v1's login page opens no socket.
## Fix
`socket.ts` `connect()` returns null while `gvn_kicked_notice` is pending; Login consumes it, and signing in connects as before.
## Verification
`room-store.test.tsx` kicked tab (failed before). `session-eviction` un-fixme'd; it now seeds `gvn_user` once (`seedOnce`), since re-seeding every load bounced the kicked tab to the lobby. Full chromium run, v2 64/64 and v1 64/64; client-v2 vitest 298/298; `npm test` 7067/7067. Firefox/WebKit not run.
