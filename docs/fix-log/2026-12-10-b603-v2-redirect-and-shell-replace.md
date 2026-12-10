# 2026-12-10 08:13 — #603 v2 router open redirect (V2_ROOT) and `$` expansion in renderShell
## Prompt
"Do #603"
## Root cause
- `createV2Router` root mode redirected to the request path as-is: `/v2///x` → `Location: //x` (another origin).
- `renderShell` passed strings to `String.replace`, so `$&`, `$\``, `$'` in names/titles expanded. Escaping does not help: `$&#39;` (an escaped quote) still holds `$&`.
## Fix
- `server/v2/serve.js`: leading `/` and `\` runs collapse to one `/` in the root redirect. The other redirects
  there use fixed targets or a regex-limited path: left alone.
- `server/v2/shell.js`: replacer functions in `renderShell`. v1 `injectHead` slices strings: not affected.
- Branch `feature/v2-spa` cb7a6ade (worktree `gomoku-vn-wt-580`). No `client/` edit.
## Verification
- `server/tests/v2-root.test.js`: 6 new cases, 5 red before the fix. `npm test` 7049/7049.
- Not done: real-browser pass, dev.play3cr.win (V2_ROOT stays off).
