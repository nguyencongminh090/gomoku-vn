---
name: static-assets-caching-csp-build
description: Rules for how gomoku-vn serves static assets (v2 build, public/, standalone/, socket.io client, Cloudflare edge), the helmet CSP and its inline-handler fallout, and the ?v= hash rule.
domain: gomoku-vn
tags: express-static,cache-control,compression,csp,helmet,cloudflare,vite-dist,cache-busting
apply_when: "Changing server/index.js or server/v2/serve.js static serving, server/config/csp.js or staticCache.js, adding a script/inline handler/third-party host or an asset, or debugging a stale asset."
sources: "2026-08-08-todo-65-csp-third-party-script, 2026-08-08-todo-65-csp-production-build-gaps, 2026-08-08-todo-72-room-settings-csp-onchange-blocked, 2026-08-12-todo-105-compression-middleware, 2026-08-12-todo-106-static-cache-control, 2026-08-12-todo-106-verification-through-cloudflare, 2026-08-12-todo-107-socket-io-min-js, 2026-08-12-todo-109-remove-stale-dist-branch, 2026-08-12-todo-111-socket-io-client-cache-control, 2026-08-12-todo-112-csp-cloudflare-insights, 2026-08-21-todo-133-vong-4-quen-bump-v-sau-merge, 2026-08-21-todo-136-tab-activation-vs-drawer-toggle, 2026-11-22-437-vendor-socketio-cache-bust, 2026-11-25-468-bare-local-refs-guard, 2026-12-05-untracked-icon-cache-bust, 2026-12-10-b605-offline-retry-csp, 2026-12-19-653-slow-network, TODO #65 #72 #105 #106 #107 #109 #111 #112 #125 #136"
last_reviewed: 2026-12-22
confidence: high
---
# Static assets, caching, CSP and the build

## Why this note exists
A wrong cache header or CSP rule looks fine in dev and fails on the live site: strict CSP silently killed inline handlers (#72), and files served
`immutable` without a version kept old bytes for a year (#429, #437, #463, #468, icons 2026-12-05). Rewritten 2026-12-22 for v2: v1 `client/`, its
Vite config and the served root `dist/` are gone (#638).

## Who serves what
| Path | Source | Version in the URL | Cache-Control |
|---|---|---|---|
| pages (`/`, `/room`, `/u/<name>`…) | `server/v2/serve.js` + `shell.js` over `client-v2/dist/index.html` | — | `no-cache` |
| `/v2/assets/**` | `client-v2/dist/assets`; precompressed br/gzip from `dist/encoded` | Vite hash in the name | immutable |
| `/assets`, `/js`, `/css`, `/vendor` | `public/` | `?v=<content hash>` | immutable; `manifest.webmanifest` `no-cache` |
| `/shared/**` | `client-v2/src/shared` (for `standalone/` pages) | `?v=` | immutable |
| oauth-complete, offline, diagnostic, `sw.js` | `standalone/` | — | HTML and `sw.js` `no-cache` |
| `/vendor/socket.io/*` | `node_modules/socket.io/client-dist` | `?v=` | immutable only if `?v=` equals the served bytes, else 1 day |

## Facts and rules
1. No `client-v2/dist` = every page answers 503 "v2 is not built" (never an old page). It is git-ignored and built on the PC or in CI.
2. **Immutable means the URL must change with the bytes.** `cache-bust.js` only rewrites refs that already carry `?v=<hex>`; its bare-ref check
   (#468) catches a new tag, icon or manifest entry added without one. Never hand-edit a hash. After a merge: `--write`, then verify.
3. Files imported by `client-v2/src` (`shared/css`, `shared/js`) get Vite names, yet a `shared/` edit still needs `cache-bust.js --write`, because
   `standalone/` pages load the same files through `/shared/?v=`.
4. Two different URLs for one module run it twice (duplicate socket, false "logged in on another device"). One file, one hash, everywhere.
5. `/api` routers are mounted before the static roots (#653). `compression()` sits after `helmet()`; hashed v2 files skip it when a
   precompressed variant exists. Leave socket.io `perMessageDeflate` alone.
6. engine.io swallows every `/socket.io/*` request before Express, so the browser bundle needs its own mount. A socket.io bump: also
   `npm update engine.io engine.io-client`, then `--write`.
7. CSP lives in `server/config/csp.js`, no wildcards. `scriptSrc`: self, Cloudflare Insights script host, Turnstile. `connectSrc`: self + the Insights
   **report** host, a different host from the script's (#112). The WASM permission is only on the engine worker's own response (#405).
8. `scriptSrcAttr 'none'` blocks every inline `onclick=`; no inline `<script>` either. This also applies to `standalone/` (offline retry button, #605).
9. COOP/COEP go on every v2 response (`isolate()`): a cross-origin subresource without CORP is blocked, so self-host fonts, icons and images.
10. Express 4 does not know `.avif`: with `nosniff` it fails unless `express.static.mime.define` is called (#606). Check any new file type.
11. Cloudflare: HTML that is the same for everyone may be edge-cached 30 s (`setHtmlHeaders`); pages that depend on a cookie send plain `no-cache`.
    `cf-cache-status: DYNAMIC` on pages is by design. Rocket Loader stays off (#410).

## Symptom -> real cause -> fix
| Symptom | Real cause | Fix |
|---|---|---|
| Edit not visible locally | server serves `client-v2/dist` | rebuild |
| Edit not visible live, file in `public/` | stale or missing `?v=` | `cache-bust.js --write` |
| Edit not visible live, v2 | old build | compare the `X-V2-Build` header with the commit |
| Control does nothing, no error on the page | inline handler blocked by CSP | bind in JS; read the console |
| Analytics loads, no data | report host missing in `connect-src` | rule 7 |

## Verify before calling it fixed
- `node scripts/cache-bust.js` prints OK.
- `npx jest server/tests/static-cache-control server/tests/compression server/tests/csp.test.js server/tests/precompressed-assets server/tests/standalone-pages`.
- Compression/304 tests use raw `http`, not `fetch` (undici decompresses and strips `Content-Encoding`).
- Asserts on source text must strip comments first, else a comment satisfies them (#105/#109).
- Real browser: no CSP violation in the console. Live: `curl -I` twice through the domain; second asset request `cf-cache-status: HIT`.

## Do not use when
Pure game logic, auth cookies (`auth-session-oauth.md`), page mount/leave bugs (`v2-spa-lifecycle.md`).

## Related
`perf-http-caching-cdn.md`, `appsec-xss-csrf.md`, `.claude/rules/cache-busting.md`; TODO #65 #72 #105 #106 #107 #109 #111 #112 #437 #468 #605 #638 #653.
