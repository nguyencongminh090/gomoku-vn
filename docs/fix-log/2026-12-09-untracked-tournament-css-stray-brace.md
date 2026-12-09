# 2026-12-09 15:30 — untracked tournament.css stray } breaks `vite build`
## Prompt
find selector (why `vite build` fails with "lightningcss minify: Invalid empty selector") → "okay, fix"
## Root cause
`client/css/tournament.css:55` had an extra `}` after the `@media (max-width: 600px)` block (left by #569, 4311fb29). Browsers and the dev server ignore a stray `}`; jsdom ignores CSS structure; only `vite build` (lightningcss minify) rejects it, so `dev` could not produce `dist/` and nothing in `npm test` noticed. Not caused by the npm audit lockfile change (same failure on the old lock, vite 8.2.0).
## Fix
Removed the stray `}`. `?v=` bumped (tournament.html, tournament-match.html). Regression: `client/tests/css-rule-structure.test.js` checks every `client/css/*.css` for balanced braces, unmatched `}` and nested style rules, with line numbers (generalizes B306 shell-css-braces, shell.css only).
## Verification
New test red on tournament.css ("line 55: unmatched }") before the fix, green after. `vite build` → built OK (was failing). `cache-bust.js` OK. `npm test` 359 suites / 6891 pass. Not verified: `dist/` served in a browser; whether prod was deployed from a build made after 4311fb29.
