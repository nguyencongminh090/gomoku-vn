# B670 — Restore the CSS guard tests deleted with v1
**Status:** ✅ DONE 2026-12-22 (branch fix/css-guards-670; 4 files + tests/css-sheets.ts; each guard seen red; deleted-test verdicts: B670-deleted-tests.md; follow-ups #671, #672)
**Area:** client-v2/tests (new files only)
**From:** harness review 2026-12-22, owner said ok   **Depends:** —

## Problem
#638 stage 4c (ba638961) deleted ~156 jsdom files under `client/tests`. Some guarded the CSS that lives on in `client-v2/src/shared/css`; vitest now
has only `css-syntax.test.ts` there. A contrast, uppercase or small-text regression passes CI.

## Scope
Port to vitest, reading sheets the way `css-syntax.test.ts` does. Old source: `git show ba638961^:client/tests/<name>.test.js`.
1. `skin-contrast`: every text/fill pair in 3 skins × 2 modes, and the full token set per skin.
2. `no-uppercase-text`: allowlist of selectors. Cover `src/pages/*.css` and `src/*.css` too.
3. `lobby-text-floor`: no literal under 12px in the six platform sheets, same exemptions.
4. `widget-system-css-regressions`: only cases about sheets that still exist, first the `.pl a.<variant>` and zero-specificity reset ones (#512–#514).
5. List the other deleted files by name in the PR or commit body with keep / covered / obsolete, so the rest is a decision, not an accident.

## Don't
- No CSS or colour changes. If a guard fails on current code, record it as its own item.
- Don't extend the text floor to `room.css` / `room-arena.css`: they have ~25 literals under 12px, a separate design decision.

## Traps
- Trial 2026-12-22, old files run unchanged on today's CSS: 196 pass, 14 fail, all 14 from v1 leftovers (deleted HTML and `rankings.js`, and the
  removed `.mtbtn--sm` class). So there is no hidden regression today, and a red result after porting is probably the port.
- A test that reads a glob matching nothing passes: assert the sheet count.

## Why this way
Static checks over the token file are fast and cover all six themes; a browser pass sees one at a time. Rules: docs/knowledge/ui-ux/theme-contrast-cascade.md,
docs/knowledge/ui-ux/letter-case.md.

## Done when
- Each ported guard is seen red once (break a token, add an uppercase rule, set 11px), then green on current code.
- `npm --prefix client-v2 test` and `npm --prefix client-v2 run build` pass; the "No automated guard" line in the contrast note is updated.
