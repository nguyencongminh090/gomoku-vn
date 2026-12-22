---
name: theme-contrast-cascade
description: Why text turned invisible in one skin or mode in gomoku-vn - token pairs, surfaces that do not follow the mode, tinted backdrops, and link or button resets that outrank a component's colour
domain: gomoku-vn
tags: css,contrast,dark-mode,theme,tokens,specificity,cascade,wcag
apply_when: "Before adding or changing a text or fill colour, a button variant, an <a> styled as a button, a dark or photo surface, or when text is unreadable in one skin or mode"
sources: "fix-log 2026-10-17-contrast-270, 2026-10-22-toast-dark-mode-on-ink, 2026-11-18 ui-audit F1, 2026-11-25-469, 2026-12-01-512/513/514, 2026-12-11-b608, 2026-12-11-untracked-qm-cancel-contrast, 2026-12-13-ui-contrast; tokens.css, platform.css, components.css read 2026-12-22"
last_reviewed: 2026-12-22
confidence: high
---
# Theme contrast and the cascade

## Why this note exists
Ten contrast bugs (as low as 1.00:1) shared four causes. All looked right in the skin and mode they were built in.

## Facts and rules
1. **Six themes, not two:** `data-skin` arena / zen / bento × `data-mode` dark / light. In zen `--c-brand` is ink grey, so "brand on something" fails there first.
2. **Use the pair that belongs to the fill.** They are not interchangeable:

   | Fill | Text |
   |---|---|
   | `--c-brand` | `--c-on-brand` (dark in zen dark) |
   | `--c-ink` (toast, inverted column) | `--c-on-ink` (dark in all three dark themes) |
   | `--c-surface`, `--c-surface-2`, `--c-bg` | `--c-ink`, `--c-ink-2`, `--c-brand-text`, `--c-error` |

3. **A tint is a new background.** `--c-error` is tuned for the plain surface; on a tinted tile it fell to 3.65:1 (#514). Measure against the composited
   colour, or mix the text towards `--c-ink`.
4. **A surface that ignores the mode needs text that ignores it too.** On the phone hero, a cream pill or a photo, use that surface's own tokens (`--hh-*`),
   including for links and children that inherit from a shared sheet (cancel link 1.06:1, account menu white on white).
5. **`.pl a { color: inherit }` is (0,1,1) and beats any one-class variant (0,1,0)** on an `<a>`. A new button variant used on links needs its own
   `.pl a.<variant>` rule plus `:hover`, beside the existing ones in `components.css` and `platform.css` (#270, #513). Club links need `.cl-hq` in front.
6. **Resets carry zero specificity:** `:where(.pl) :where(button, …)`. `.pl :where(…)` still counts `.pl` and wins by file order (#512).
7. **Moving a rule to another sheet changes who wins** at equal specificity. Order: main → tokens → components → platform-shell → platform →
   flow-tabs → app (`client-v2/src/main.tsx`), then the page sheet.
8. **A page style that depends on a class someone else sets** (`html.gvn-session`, `body.zen-lobby`) breaks when that setter is replaced (#608). Set it
   in the server shell and in the client.
9. Dots and stones filled with a fixed dark colour need an edge in dark mode (≥ 3:1, #469).

## Verify before calling it fixed
- Computed `color` against the real composited background in all 6 themes, at rest **and** hover: text ≥ 4.5:1, icons and control edges ≥ 3:1.
- Check both `<button>` and `<a>` forms of a variant. `/lab` shows the kit.
- **Guarded in vitest (#670):** token pairs in all 6 themes (`css-skin-contrast`), the `.pl a.<variant>` and zero-specificity reset rules
  (`css-widget-regressions`). Composited tints, hover colours and page-sheet overrides still need the browser check above; a new pair or
  variant adds its case there. Read sheets with `tests/css-sheets.ts`: CSS imports are empty under Vitest.

## Do not use when
Choosing a palette from scratch (`vbase-color.md`) or general CSS organisation (`fe-css-architecture.md`).

## Related
`vbase-color.md`, `vstyle-dark-mode.md`, `a11y-wcag-essentials.md`, `primary-buttons.md`, `DESIGN.md` § Tokens.
