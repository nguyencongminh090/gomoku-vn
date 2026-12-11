# 2026-12-11 18:04 — untracked Stray "English" link on app pages
## Prompt
Link "English" is redundant on pages (screenshot: /clubs). Chosen: remove from inner pages, keep landing and guides.
## Root cause
#615 added a visible `.lang-alt` link for crawlers to the clubs, rankings and puzzles lists and the entity seed; with no
surrounding block it read as a leftover line under the content.
## Fix
Removed from `server/v2/shell.js`, `seed.tsx` SeedSummary and the three list pages. Signed-out landing keeps it.
/en pages stay discoverable by hreflang + sitemap.
## Verification
Updated `client-v2/tests/shell.test.tsx`, `server/tests/v2-root.test.js`.
