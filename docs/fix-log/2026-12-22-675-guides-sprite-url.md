# 2026-12-22 17:59 — #675 sprite URL without ?v= in the SEO guides
## Prompt
"Do #675"
## Root cause
`server/seo/guides.js` `icon()` named `phosphor-sprite.svg` bare; `/assets/*` is immutable for a year and neither
`cache-bust.js` nor the #673 guard read the file.
## Fix
Added `?v=<hash>` and listed the file in `cache-bust.js` `sourceFiles()` and the #673 guard's `files`.
## Verification
Guard red on the bare URL, then green; `cache-bust.js` OK; `npx jest guide cache-bust` 13 passed.
Not run: full gate, e2e, real browser.
