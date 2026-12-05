# 2026-12-05 — #548 keepEnPrefix open redirect via '/en//host'

**Reported by:** automated commit security review (post-merge to dev, before push/deploy).

**Symptom:** on a vi page, clicking a same-origin link `/en//evil.example/x` (passes lobby news
`SAFE_LINK`, which only rejects `//` at the start) navigated off-site.

**Root cause:** `client/js/i18n.js` `keepEnPrefix()` strips `/en` and assigns the remainder to
`a.href`. `'/en//evil.example/x'` → `'//evil.example/x'` = protocol-relative URL → other origin.
Same for `'/en/\evil…'` (browsers treat `\` as `/`).

**Fix:** skip the rewrite when the stripped path starts with `//` or `/\`, and only assign when the
resolved target's origin equals `location.origin`.

**Test:** `client/tests/en-prefix-link-rewrite.test.js` (off-site cases + normal rewrites kept).

**Not changed:** `SAFE_LINK` tightening (news links are staff-authored and server-validated); the
client guard closes the rewrite path for every link source.
