# F606 — Phone landing: hero photo (LCP element) starts loading late
**Status:** ✅ DONE 2026-12-11 — AVIF hero + signed-out head JS deprioritisation; local LCP ~1.2 s (not yet on prod)
**Area:** `server/v2/shell.js`, `server/v2/serve.js`, `server/config/staticCache.js`, `client-v2/vite.config.ts`, `client/css/home-hero.css`, `client/assets/photos/home-hero-*.avif`
**From:** prod performance measurement, 2026-12-10   **Depends:** —

## Problem
`/` and `/en/` on an emulated Pixel 7 (1.6 Mbps, 150 ms, CPU 4x), 5 cold loads: LCP p50 2442 / 2360 ms,
max 2505 / 2591 (limit 2500). LCP element = `.zen-hero` background `home-hero-1280-*.webp` (121 kB); its request
starts at ~1300 ms, only after `home-*.css` arrives. Nunito latin woff2 starts at ~1302 ms too. Desktop LCP ~500 ms.

## Scope
1. In the `/` + `/en/` landing head only, preload the hero with `fetchpriority="high"`, phone-only
   (`media="(max-width:860px)"`), mirroring the CSS `image-set` (1x = 720, 2x = 1280) with `imagesrcset`.
2. Measure again; add the Nunito woff2 preload only if it still helps (it competes with the hero for bandwidth).

## Don't
- No preload on desktop or on other routes (the shell template is shared); no change to the photo or layout.

## Traps
- The preload URL must be byte-identical to the one CSS requests, or the photo downloads twice. On prod it is
  Vite's hashed `/v2/assets/home-hero-1280-<hash>.webp?v=ce4cbf18`: resolve it from the build, never hard-code.
- Checking only DPR 2+ hides a wrong 1x candidate (720 file).
- `server/config/earlyHints.js`: a preload that does not match the real fetch warns "preloaded but not used".

## Why this way
Preload is the smallest change. Rejected: inline critical CSS (v1 sheets are shared), a smaller photo (visual change).
Knowledge: `docs/knowledge/perf-http-caching-cdn.md`.

## Done when
- Shell jsdom/server test: link present on `/` and `/en/`, absent elsewhere.
- Real browser, phone profile: hero requested once, before the CSS finishes; no unused-preload warning.
- Cold LCP p50 and max of 5 runs below 2.5 s, recorded here with before/after.

## Result (2026-12-11, details in fix-log)
Round 1 (preload only, `9e4907a7`): dev.play3cr.win (h2), 10 loads each: p50 `/` 2436 → 2433, `/en/` 2358 → 2339 ms; max > 2.5 s.
Round 2 (AVIF 720/1280 23/47 kB + WebP fallback + signed-out head JS deprioritisation, user-approved deviation from "no photo change"):
local Chromium Pixel 7 (1.6 Mbps / 150 ms / CPU 4x), 5 cold loads: `/` LCP p50 2300 → 1233 ms (max 1278), `/en/` 2210 → 1183 (max 1185).
DPR 1/1.5/2/3, desktop, Firefox & WebKit verified (1 AVIF fetch on phone, 0 on desktop). Not yet re-measured on prod/Cloudflare h2.
