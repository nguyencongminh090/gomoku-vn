# 2026-12-11 00:01 — F606 Phone landing: hero photo preload
## Prompt
"do #606"
## Root cause
The LCP element is a CSS background, so its request could only start once `home-*.css` had arrived.
## Fix
`client-v2/vite.config.ts` writes the two hero URLs from the built home CSS into `shell.json` (`hero`), failing the
build if one is missing or ambiguous. `server/v2/shell.js` renderShell preloads them (`imagesrcset`, max-width 860px,
`fetchpriority=high`, no `crossorigin`) for the signed-out home only. The signed-out `/tournaments` list renders the
same landing and was left out (scope: `/` and `/en/`). Branch `fix/606-landing-hero-preload` off `dev`.
## Verification
Test in `server/tests/v2-root.test.js` (failed first); `npm test` 7068 pass, client-v2 vitest 299 pass.
Chromium, Pixel 7, 1.6 Mbps / 150 ms / CPU 4x, local HTTP/1.1, throwaway DB, 5 cold loads, before → after:
`/` LCP p50 2292 → 2301 ms (max 2301 → 2301); `/en/` 2224 → 2215 (2259 → 2218).
Hero request start 984 → 197 ms, but it still ends at ~2270 ms (shared bandwidth); home CSS ends ~35 ms later.
One hero request per load, no unused-preload warning; DPR 1 → 720, DPR 1.25/1.5/2/3 → 1280, desktop → none.
Nunito latin preload tried: p50 2299 vs 2297, not added.
Via `dev.play3cr.win` (Cloudflare tunnel, h2), same profile, 2×5 loads each, alternating: `/` p50 2436 → 2433 ms (max
2774 → 2660); `/en/` 2358 → 2339 (2662 → 2563). Hero priority Low → High, start ~1230 → ~315 ms, one request, no warning.
Render-blocking home CSS ends later: `/` p50 1219 → 1338 ms. Target (p50 and max < 2.5 s) not met; no LCP gain.
NOT verified: a really slow link (DevTools throttling runs in the browser, so server-side h2 prioritisation under a
slow pipe is not reproduced), real prod traffic. Not deployed.
