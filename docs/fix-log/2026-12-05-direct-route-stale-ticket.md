# 2026-12-05 14:59 — untracked Google login shows as guest (direct socket route)
## Prompt
"Tôi đăng nhập bằng Google, nhưng tài khoản hiện guest. (đang xảy ra ở chrome browser)"
## Root cause
Reproduced on prod in Chrome: guest1101 → "Đăng nhập với Google" → header briefly Bill Cypher, then
`gvn_user` rewritten to guest; every reload stays guest. A forceNew socket via play3cr.win got
`session:me` = Bill, the page's socket (direct.play3cr.win, #415) got the guest.
`direct-route.js engineMiddleware` used the HttpOnly `gvn_dt` cookie first and the page's fresh
`gvn_n` nonce only if the cookie's session was dead. Login does not revoke the previous guest
session, so the stale cookie (24 h) kept winning → socket authenticated as the old account →
`session:me` → `applyServerIdentity` overwrote the cache. Any account switch on the direct route (VN).
## Fix
Nonce first (it names the session the page was served under), cookie as fallback. A reconnect
re-sends the consumed nonce → fails → the cookie, reissued for the new session, carries it.
## Verification
4 new tests in `server/tests/direct-route.test.js` (nonce beats stale cookie: failed before fix;
reconnect, no-nonce, dead-nonce fallbacks). Full `npm test`: only `client/tests/pwa-install.test.js`
fails, same on origin/main without this change. Prod real-browser pass pending deploy.
