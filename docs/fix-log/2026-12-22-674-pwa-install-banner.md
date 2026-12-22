# 2026-12-22 17:21 — #674 PWA install banner lost in the move to v2
## Prompt
"có vẻ banner install PWA đã mất khi chuyển qua v2 (tôi không bỏ)"
## Root cause
#602 ported only the manifest and sw.js registration; ba638961 deleted client/ including pwa-install.js, its CSS and test.
## Fix
Branch fix/pwa-banner-674 off dev. client-v2: pwa.ts (event capture from main.tsx, iOS/standalone/14-day checks),
pwa-banner.tsx + .css (v1 styles), rendered by pages/home.tsx; 'pwa.' added to I18N_PREFIXES (vite.config.ts);
icon URL has ?v= and pwa-banner.tsx is listed in scripts/cache-bust.js. v1's unused body.has-pwa-banner not ported.
## Verification
tests/pwa-banner (+ no preventDefault after a dismissal) + pwa-home (seen red without the banner in Home). v1's manifest,
offline and cache-name cases already live in standalone/tests/pwa-standalone.test.js. Phone CSS hides the banner while a
.v2-pills pill is up (same strip). Chromium, isolated server: phone guest, #rooms, signed out, 1280px, iOS UA (en), pill
(injected node), create-room modal above it, e2e/homepage.spec.ts 5/5. jest 5013, build, cache-bust OK.
Vitest is intermittent under full load: tests/quick-return failed 2 of 5 runs here (4/4 alone); unchanged dev failed
another test (home create-room) 1 of 5. NOT verified: the event from a real Chrome (synthetic), real Android, real iOS.
