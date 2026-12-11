# B624 — Sticky nav dead on every page whose body is not `.pl`
**Status:** ✅ FIXED 2026-12-11 (branch fix/624-sticky-nav off dev, not committed/deployed)
**Result:** owner chose "nav sticks on every page"; phone home (transparent nav over the hero) and rooms keep their own nav.
**Area:** client/css/main.css (body overflow-x), client/css/platform.css, pages with body.zen-lobby / v1 bodies (Phòng `/#rooms`, phone home, …)
**From:** found while doing #623 (2026-12-11); owner approved recording   **Depends:** —

## Problem
`client/css/main.css` sets `body { overflow-x: hidden }`. With html also non-visible, body becomes a scroll container
that never scrolls, so every `position: sticky` inside it (`.pnav`, `#pl-shell`) scrolls away. #215 fixed it only for
`body.pl` (`overflow-x: clip` in platform.css). #623 patched just the desktop home (home-c2.css:
`body.zen-lobby:has(.c2-layout) { overflow-x: clip }` + sticky `#pl-shell`).

## Scope
1. Inventory pages whose body lacks `.pl` (zen-lobby home/Phòng, room, tournament-match, login, v1 pages) and which
   of them intend a sticky element (grep `position: sticky`).
2. Fix at the source: `overflow-x: clip` (keep `hidden` as the fallback line before it) in main.css body, then drop the
   per-page patches (platform.css #215 comment, home-c2.css #623 rule) if they become redundant.
3. Decide per page whether the nav itself should stick (`#pl-shell` sticky) — owner's call; list it, don't flip silently.

## Don't
- Don't change the room page layout (arena-room) behaviour without a real-browser pass on phone + desktop.

## Traps
- `.pnav` is sticky only inside its 56px `#pl-shell`; making the nav stick needs the shell sticky.
- `clip` vs `hidden`: `clip` makes no scroll container (wanted); old Safari < 16 ignores it → keep the fallback line.
- Pages that relied on body `overflow-x: hidden` to hide a horizontal overflow will now show it if `clip` is unsupported.

## Done when
- Sticky elements stick on every listed page (real-browser shots, scrolled); no new horizontal overflow at 360/390/1280.
- jsdom can't see this: state it; regression = a Playwright check of `getBoundingClientRect().top` after scroll.
