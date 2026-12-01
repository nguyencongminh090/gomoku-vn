# B512 — Primary button text loses --c-on-brand on .pl pages (ui/widget-system regression)
**Status:** ✅ FIXED 2026-12-01 (uncommitted on ui/widget-system) — [fix-log](../fix-log/2026-12-01-512-pl-primary-button-text.md)
**Area:** client/css/components.css (button variants), client/css/platform.css:19 (`.pl :where(button…){color:inherit}`)
**From:** found while building #511 candidates, 2026-12-01   **Depends:** ui/widget-system branch (not merged to dev)

## Problem
On `body.pl` pages a `<button class="mbtn mbtn--primary">` (puzzle.html `#pz-submit`) gets `color: inherit`
(page ink) instead of `--c-on-brand`. Measured in Chromium on ui/widget-system: text rgb(232,230,225) on
brand in every theme; Zen light = dark/near-black text on #1c1c1c (unreadable), Arena light 2.9:1.
Cause: the variant moved from platform.css (after line 19, wins) to components.css (loaded BEFORE
platform.css); `.pl :where(button)` is (0,1,0) = `.mbtn--primary` (0,1,0), later file wins.
dev is fine (`.mbtn--primary` colour still lives in platform.css:409).

## Scope
1. Make the `.pl` reset lose to every component class (e.g. `:where(.pl) :where(button, …)`), or
   re-assert `color` for button variants; check all `.ui-btn--*`, `.mbtn--*`, `.mtbtn--*`, `.pbtn--*`.
2. Regression test in client/tests/widget-system-css-regressions.test.js (specificity/order assertion).

## Don't
- Don't fix inside #511's restyle commit; separate `fix` commit on ui/widget-system.

## Traps
- `.pl :where(x)` keeps `.pl`'s (0,1,0) — ties with component classes (B192 precedent).

## Done when
- Primary/danger buttons on puzzle.html show `--c-on-brand` text in all 6 themes (Chromium check).
- npm test passes.
