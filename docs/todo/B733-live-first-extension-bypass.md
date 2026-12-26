# B733 — Any URL ending in `.something` was never refused under overload
**Status:** ✅ FIXED 2026-12-26 on `fix/733-live-first-static-exempt`, merged to `dev`
**Area:** `server/middleware/live-first.js`
**From:** commit security review of 97ca2663, 2026-12-26   **Depends:** #730

## Problem
The "files are never refused" rule looked at the extension only, so `/api/x.y` or `/u/a.b` skipped the refusal and the line had no upper limit.

## Scope
1. Exempt only what `express.static` serves (named folders and root files).
2. At most 300 waiting reads per client, on every path.

## Don't
- No total cap: in a real crowd it would refuse the files of visitors who were already let in.

## Done when
- `live-first.test.js`: file-looking URLs get 503 under overload, static files do not, one client is stopped at the cap.
