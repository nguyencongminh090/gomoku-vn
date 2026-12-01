# 2026-12-02 — #519 A: no forced caps on names, page titles, game buttons
## Prompt
"Chỉ sử dụng in hoa để nhấn mạnh nội dung, ngoài ra, không sử dụng in hoa" (features/uppercase-text)
## Root cause
CSS `text-transform: uppercase` on `.pf-top h1` (player's name), `.rk-page .pintro h1`, `.btn-game`, and JS
`String(displayName).toUpperCase()` in the rankings ticker — presentation changed user data / shouted phrases.
## Fix
profile.css, rankings.css, game.css: removed uppercase (+ rankings h1 / btn-game letter-spacing). rankings.js: no
toUpperCase on displayName. Branch ui/uppercase-text. cache-bust --write.
## Verification
New `client/tests/no-uppercase-text.test.js` (allowlist + shrinking PENDING list; JS name guard). rankings-page test
updated (`<b>One</b>`). Full `npm test` green. NOT verified in a real browser yet (screenshots pending after groups P/T).
