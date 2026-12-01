# B514 — Settings "Xoá ảnh" red text below 4.5:1 on the avatar tile
**Status:** ✅ FIXED 2026-12-01 (uncommitted, ui/widget-system)
**Area:** client/css/platform.css:433 (`.ptile--avatar #st-avatar-remove { color: var(--c-error) }`), tile fill `--soft`
**From:** #511 real-browser pass, 2026-12-01   **Depends:** —

## Problem
`--c-error` text on the avatar tile (`--soft`): Zen dark 3.65:1, Zen light 4.06, Bento light 4.40 (need 4.5).
Pre-existing: before #511 the button's fill was the same `--soft` as the tile, so the ratio is unchanged by #511.

## Scope
1. Use the tonal danger look (`.pbtn--danger`) or a darker/lighter error text token that reaches 4.5:1 on `--soft` in all 6 themes.

## Done when
- features/widget-system/real511.js reports no text failure on /settings.html in 6 themes; npm test passes.
