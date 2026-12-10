# B603 — v2 router: open redirect (V2_ROOT) and `$` expansion in renderShell
**Status:** ✅ FIXED 2026-12-10 (feature/v2-spa); details in docs/fix-log
**Area:** `server/v2/serve.js`, `server/v2/shell.js` (branch `feature/v2-spa`)
**From:** automated commit security review of #599 code, 2026-12-10   **Depends:** — (blocks #602 flip)

## Problem
1. Root mode redirects `/v2<p>` to `<p>` unchecked: `GET /v2///evil.example` → `302 //evil.example` (reproduced with
   `createV2Router({root:true})`); `/v2/\host` → `/\host` too (only non-browser clients keep a raw backslash).
2. `renderShell` passes strings to `String.replace` as the replacement, so `$&`, `` $` ``, `$'` expand. The SEO tags
   carry user text (profile/tournament names): corrupts the head (not reproduced; no script injection expected).

## Scope
1. Collapse leading `/` and `\` in the root-mode redirect (and the other `lang + p` redirects).
2. Replacer functions for every `.replace` in `renderShell`.
3. One kept test each.

## Don't
- Do not turn V2_ROOT on in production or on `dev.play3cr.win` (public) before this closes.

## Done when
- `/v2///x` redirects same-origin; a title containing `$'` renders literally.
