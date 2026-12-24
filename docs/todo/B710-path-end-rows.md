# B710 — My path lost its closing rows (withdrawn, final rank, eliminated, grand final)
**Status:** ✅ FIXED 2026-12-24 (jsdom + build; grand final, withdrawn and champion rows checked in Chromium at 1280 and 375 px after the merge)
**Area:** client-v2/src/pages/tournament.tsx (`#path`)
**From:** agent note on #691, 2026-12-24   **Depends:** —

## Problem
v1 ended the path with "withdrawn", the final rank or champion of a completed event, and for double elimination "eliminated"
(two losses) or the grand final still ahead. v2 has only the two active-event steps restored in #691.

## Scope
1. Add the end rows with the conditions of v1; the keys still exist: `tdetail.withdrawn_self`, `final_rank`, `cross_table_champion`, `eliminated`, `bracket_grand_final`.

## Don't
- Do not change the two #691 steps.

## Traps
- v1 code: `git show ba638961^:client/js/tournament-detail.js` ("The end of the road"). The #691 tests assert that withdrawn, completed and double elimination get no `li.is-end`: update them on purpose.

## Done when
- One test per end row, plus "no end row twice".
