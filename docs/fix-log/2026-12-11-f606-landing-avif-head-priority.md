# 2026-12-11 05:38 — #606 Phone landing LCP: AVIF hero + signed-out head JS deprioritisation
## Prompt
"do #606" (after `9e4907a7` preload-only attempt left LCP unchanged; user chose shell head priority fix + AVIF hero with WebP fallback, relaxing original `Don't` "no change to the photo")
## Root cause
On the 1.6 Mbps Pixel 7 profile, 380 KiB competed before LCP: 132 KiB of High-priority JS (`index.js` 70 kB placed before the hero preload + three `modulepreload` chunks 62 kB) even though `#app` already renders the static landing HTML, plus the 123 kB WebP hero finishing last. Express 4's bundled `send`/`mime@1.6` also maps `.avif` to `application/octet-stream`, which fails under Helmet `nosniff`.
Knowledge: `docs/knowledge/ui-ux/perf-core-web-vitals.md`, `perf-loading-critical-path.md`, `fe-media-assets.md`.
## Fix
- `client/assets/photos/home-hero-{720,1280}.avif` (libaom-av1 crf 33, cpu-used 4: 23 kB / 47 kB vs 46 / 121 kB WebP, SSIM 0.959); `client/css/home-hero.css` adds AVIF-first `image-set(..., type("image/avif"))` over WebP fallback on both `.hq-main::before` and `.pland__hero::before`; `cache-bust.js --write` refreshed `home-hero.css` and `client/index.html`.
- `client-v2/vite.config.ts` extracts AVIF hero URLs (+ asserts WebP fallback remains) into `shell.json` (`hero.type = 'image/avif'`).
- `server/v2/shell.js` `renderShell`: on signed-out `home`, inserts `<link rel="preload" as="image" type="image/avif" ...>` before the first `<head>` `<script>`, omits `<link rel="modulepreload">`, and adds `fetchpriority="low"` to `<script type="module">`. Signed-in home and all other routes are untouched.
- `server/v2/serve.js` + `server/config/staticCache.js`: register `image/avif` on `express.static.mime`. Branch `fix/606-landing-lcp` off `dev`.
## Verification
- Tests added in `server/tests/v2-root.test.js` (preload order/type, JS deprioritisation, `/v2/assets/*.avif` MIME) and `server/tests/static-cache-control.test.js` (`client/` AVIF MIME + immutable); `npm test` 363 suites / 7073 pass; `client-v2` vitest 21 files / 299 pass; `cache-bust.js` OK; `check-tracking-sync.js --full` OK.
- Local Chromium (Pixel 7, 1.6 Mbps / 150 ms / CPU 4x, throwaway DB, 5 cold loads), before → after:
  `/` FCP p50 1068 → 902 ms, LCP p50 2300 → 1233 ms (max 2302 → 1278 ms), load 2276 → 1609 ms;
  `/en/` FCP p50 1066 → 892 ms, LCP p50 2210 → 1183 ms (max 2212 → 1185 ms), load 2188 → 1522 ms.
- Chromium DPR 1 (720.avif), 1.5/2/3 (1280.avif), desktop 1x/2x (0 hero reqs), guest-login click hydration, plus Firefox & WebKit DPR 1/2/desktop: 1 AVIF fetch on phone, 0 on desktop, 0 unused-preload warnings.
- NOT verified: Cloudflare h2 / `play3cr.win` production deploy (not deployed yet).
