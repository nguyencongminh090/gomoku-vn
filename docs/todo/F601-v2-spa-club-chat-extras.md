# F601 — v2 SPA: club page extras left out of #596
**Status:** ✅ DONE 2026-12-10 (code 716e4908 on feature/v2-spa, not pushed)
**Area:** `client-v2/src/pages/club.tsx`, `client-v2/tests/clubs.test.tsx` (branch `feature/v2-spa`)
**From:** #596 (cut for size)   **Depends:** F596

## Problem
v1 `club.js` has features the v2 club page lacks.

## Scope
1. Month-grid calendar (v2 has the agenda list only).
2. Message edit (PATCH, `rev`/`edited` poll cursor) and report dialog.
3. `@mention` highlight + "/" command hints popup.
4. Poll sheet live preview, named voters.
5. Avatar/banner crop dialog before upload (server re-crops today).
6. Unread dot on the chat channel (`gvn_club_seen_<slug>`; the key is already written).

## Don't
- Do NOT change club REST payloads.

## Traps
- v1 poll/edit races: guard repaint with a per-row version, as club.js `bumpV`.

## Done when
- Parity with club.js for the items above; Vitest + real-browser pass.
