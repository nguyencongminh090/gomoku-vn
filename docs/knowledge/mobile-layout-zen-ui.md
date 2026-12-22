---
name: mobile-layout-zen-ui
description: Recurring mobile and responsive layout traps in gomoku-vn (fixed centring, sticky vs overflow, grid tracks, dvh, iOS keyboard, touch order, hidden panels, fixed bars) with the fix that worked
domain: gomoku-vn
tags: css,mobile,layout,sticky,fixed,touch,ios-safari,accessibility
apply_when: "before editing layout CSS in client-v2/src (room-arena.css, room-dock.css, app.css, shared/css, pages/*.css), fixed or sticky elements, or touch/focus handlers"
sources: "2026-08-21-todo-139-mobile-start-modal-behind-sheet, 2026-08-22-todo-137-start-modal-overlay-respects-drawer, 2026-08-22-todo-142-grid-track-day-rail-ra-khoi-drawer, 2026-08-14-todo-118-mobile-board-resize-dvh, 2026-08-21-todo-133-mobile-grid-line-board-size, 2026-08-21-todo-133-vong-2-truc-ngang-tran-vien, 2026-08-11-todo-104-mobile-touch-scroll-chatbox, 2026-08-09-todo-90-tournament-match-resize-scroll-jump, 2026-08-23-todo-151-quick-chat-blur, 2026-08-21-todo-135-svg-icon-orphaned-selectors, 2026-08-22-todo-138-drawer-inert-when-collapsed, 2026-11-26-485-ios-keyboard-chat-bar, 2026-12-06-557-tournament-undo-toast-overflow, 2026-12-10-f604-v2-swipe-up-and-club-keyboard, 2026-12-11-b624-sticky-nav, 2026-12-12-633-turnstile-mobile-width, 2026-12-19-create-room-no-autofocus, 2026-12-20-656-review-header-roster-queries, 2026-12-21-room-dock-review, 2026-12-21-return-pills; TODO #90 #104 #118 #133 #135 #137 #138 #139 #142 #151"
last_reviewed: 2026-12-22
confidence: high
---
# Mobile and responsive layout traps

(File name kept for links. The zen drawer, sheet and quick-chat bar it was written for are gone since #216; their rules were removed 2026-12-22.)

## Why this note exists
Most layout bugs came from two individually correct rules colliding, or from an assumption that only fails on a phone. #133 took four rounds, #142 five;
the "centred box is half as wide as it should be" bug shipped three times in three different components.

## Facts and rules
1. Room and tournament match share `body.arena-room` (`shared/css/room-arena.css`; desktop dock in `pages/room-dock.css`). Breakpoints: 768 px room,
   860 px shell/home. Check both sides of each, not only 390 and 1440.
2. **`position: fixed; left: 50%` halves the box.** Shrink-to-fit only gets the space right of its left edge. Use `width: max-content` +
   `max-width: calc(100vw - 32px)`, or a full-width flex overlay (`pointer-events: none`, content `auto`). (#557, #633, status pill)
3. **`overflow-x: hidden` on `html`/`body` kills every `position: sticky`.** Use `overflow-x: clip` (#624). Sticky also never leaves its
   parent: a bar inside a wrapper of its own height does not stick.
4. Fixed-width grids need `minmax(0, 1fr)`, not `1fr` (= `minmax(auto, 1fr)`): a long name pushes the next column out (#142). A button
   that must keep its width gets an `auto` track; the text beside it gets the shrinkable one (#656).
5. Use `100dvh` after a `100vh` fallback line (#118). `dvh` does **not** follow the iOS keyboard: only `visualViewport` shrinks. The chat field is
   handled in `room-keyboard.ts` (#485); reuse it for a new bottom input.
6. A dialog that opens on a phone must not focus a text field by itself: `Modal noAutoFocus` (2026-12-19). Text
   fields are ≥ 16 px on phones, or iOS Safari zooms the page on focus.
7. Everything fixed at the bottom or top shares space: status pills live in one stack (`.v2-pills`), the tab bar needs `scroll-padding` and the safe
   inset, a new floating element joins the stack instead of getting its own offset. Test two at once, plus the DM drawer.
8. A side panel must keep its content clear of what grows: reserve a scrollable row, never anchor requests to the bottom over the clocks (#658).
   Test short windows (1366×650) with several requests open.
9. Touch: an element with its own gesture needs a `touch-action`, or the browser takes the pan and sends `pointercancel` (#604 swipe-up).
   Prefer `pointerdown` over `click` for dismissals; swipe opt-out is `data-no-swipe`.
10. A collapsed panel is only visually hidden: set `inert` with the class, from one writer (#138).
11. After a markup change, grep the CSS for selectors on the old tag or class (`i` → `.icon`, #135).
12. Never recompute layout or scroll per move (#90).
13. Content that mounts after first paint needs its space reserved in CSS, at **every** breakpoint whose size formula differs: the puzzle board
    was fixed ≤ 768 px (#617) and still jumped at 769–860 px (#618). Reserve the wrapped height, not one row (#271), and prefer an empty
    fixed-size host over un-hiding a block (#261). Measure CLS with the API delayed ~2.5 s; a fast local server hides it.

## Verify before calling it fixed
- Widths 320, 390, 768/769, 860/861, 1366×650, 1440. Long names, both languages, light and dark, 0 and many rows.
- Playwright `devices['Pixel 5']` with real `page.click()` / `tap()` (it hit-tests; `el.click()` gives false passes).
- Assert geometry (`getBoundingClientRect` overlap, width ≥ N), not only screenshots; existing examples: `e2e/room-right-dock.spec.ts`,
  `e2e/rooms-mobile-header.spec.ts`, `e2e/slot-card-stand-inline-touch-target.spec.ts` (≥ 100 px name; broke CI on 2026-12-21).
- iOS keyboard and `dvh` cannot be reproduced in emulation: report them as unverified on device.

## Do not use when
Board lines, board size or taps on cells (`board-svg-pixel-grid.md`).

## Related
`board-svg-pixel-grid.md`, `v2-spa-lifecycle.md`, `ui-ux/ux-responsive-mobile-first.md`, `engineering-method-lessons.md`; TODO #90 #118 #135 #138 #142 #485 #557 #624 #633 #656 #658.
