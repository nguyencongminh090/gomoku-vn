# 2026-12-02 — #519 B: sentence case for headings, labels, eyebrows, menus
## Prompt
"Chỉ sử dụng in hoa để nhấn mạnh nội dung, ngoài ra, không sử dụng in hoa" (features/uppercase-text)
## Root cause
31 CSS rules (platform/profile/tournament/room/shell/puzzles/lobby/login/social/… — group P of the inventory,
plus `.topnav__badge`) uppercased multi-word Vietnamese phrases with .04–.2em tracking.
## Fix
Removed `text-transform: uppercase` and the matching `letter-spacing` from those rules (CSS only, hierarchy kept by
size/weight/colour). Allowlist unchanged (codes, VS, CP, VI/EN, ::first-letter). `.topnav__badge` (guest badge) and
`.rule-tag` moved out of the keep-list. cache-bust --write.
## Verification
no-uppercase-text test: PENDING shrank by 31; full npm test green. NOT verified in a real browser yet (screenshots
pending after group T).
