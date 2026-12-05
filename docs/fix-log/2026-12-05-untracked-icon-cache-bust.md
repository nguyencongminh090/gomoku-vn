# 2026-12-05 15:10 — untracked Icons served stale after the Play3CR icon swap (no ?v= on icon URLs)
## Prompt
"you can setup ?v=" — after deploying the new favicon/PWA icons, Cloudflare still served the old
icon-192.png / apple-touch-icon.png (age ~18 days) until a manual purge.
## Root cause
`/assets/**` is served `max-age=31536000, immutable`, but favicon, apple-touch-icon and the manifest
icon srcs had no `?v=`: cache-bust.js only rewrote refs in html/js/css and its bare-ref check (#468)
covered only script/stylesheet tags. Leaves were also hashed from a utf8 read, which folds binary
(png/mp3) differences that are only in invalid-UTF-8 bytes.
## Fix
- `scripts/cache-bust.js`: `client/manifest.webmanifest` is a source; leaves hashed from raw bytes
  (text hashes unchanged; png/audio refs in home-hero/home-lamp css and audio-manager re-versioned once);
  bare-ref check also flags `<link rel=icon|apple-touch-icon>` without `?v=`.
- 19 pages + manifest carry `?v=<hash>` on icon URLs. Manifest itself stays no-cache, unversioned.
## Verification
- `server/tests/cache-bust.test.js`: new manifest/binary-leaf case + icon bare refs (both failed before).
- `client/tests/pwa-install.test.js` strips the query before the file-exists check.
