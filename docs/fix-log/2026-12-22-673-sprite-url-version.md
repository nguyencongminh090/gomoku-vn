# 2026-12-22 17:34 — #673 sprite URL without ?v= in v2
## Prompt
"do #673 #671"
## Root cause
v2 sources named `phosphor-sprite.svg` bare; `/assets/*` is immutable for a year and the v1 guard was deleted with v1.
## Fix
One constant `client-v2/src/sprite.ts` (listed in `cache-bust.js`) used by the four files. Deviation: also the two refs in
`server/v2/shell.js`, whose markup must match the client. `server/seo/guides.js` left → #675. Same branch as #671.
## Verification
New `sprite-url-versioned.test.ts` (compares the content hash) red on the bare URLs, then green. Gate: cache-bust OK, typecheck,
jest 5013, client-v2 build, vitest 825 pass + 2 skipped on rerun; first full run failed `quick-return.test.tsx` once (passes alone
3/3 and on rerun). Not run: e2e, real browser.
