# 2026-12-26 22:58 — #733 live-first: a URL ending in an extension was never refused
## Prompt
"okay, fix" (finding of the commit security review of 97ca2663)
## Root cause
`live-first.js` decided "static file" by `/\.\w+$/`, which any client can append to any URL (`/api/x.y`, `/u/a.b`, `/og/…png`). Those were never
refused, and no limit held the line down.
## Fix
- `STATIC` names the folders and root files `express.static` serves. A folder alone would not be enough (`/js/x.js` without end), so
  `MAX_WAITING_PER_CLIENT` = 300 applies to every path. No total cap: it would refuse the files of admitted visitors in a real crowd.
- Changed on purpose: avatars and club images under `/api` are now refused past the 3 s line, like other `/api` reads. `/og` and `sitemap.xml` too.
## Verification
- `live-first.test.js`: new cases failed on the old code (11), all 44 pass now; a case walks `public/` and `standalone/` so a new folder is not missed.
- Not verified: no load run against a running server; per-client cap value not measured.
