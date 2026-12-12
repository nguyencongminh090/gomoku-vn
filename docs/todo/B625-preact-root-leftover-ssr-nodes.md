# B625 — First render leaves the server's extra root-level nodes in `#app`
**Status:** ✅ FIXED 2026-12-12
**Area:** client-v2/src/main.tsx (render over the static shell), server/v2/shell.js shellHtml, client-v2/tests/shell.test.tsx
**From:** found while doing #623 (2026-12-11): desktop home showed the SSR intro under the slides (2 × `#public-landing`)   **Depends:** —

## Problem
main.tsx `render(<App />, #app)` reuses the static shell's nodes (#589). Inside an element Preact drops unmatched
excess children, but extra nodes directly under `#app` (after the App's last root child) stay in the DOM. #623 fixed
its own case by rendering slide 4 in the intro's place; any other route whose shell has more root-level nodes than
App renders (or a different element type at the end) keeps stale content.

## Scope
1. Reproduce in shell.test.tsx: shell with an extra trailing root node → after render it is still there (red test).
2. Audit every `shellHtml` case vs the App tree for that route (signed in/out, phone/desktop branches).
3. Fix generally: e.g. after the first render remove `#app` children not owned by Preact, or make shell root nodes
   match App's root structure by contract (test-enforced). Pick one, note why.

## Don't
- Don't switch to hydrate() or drop node reuse: LCP depends on the h1 being the same node (#589, #602, #623 tests).

## Traps
- Preact 11 behaviour; verify against the installed version, not Preact 10 docs.
- The phone landing relies on reuse of `.hq-main` (#606 hero photo); keep `shell.test.tsx` node-for-node tests green.

## Done when
- Kept regression test in shell.test.tsx; audit table in the fix-log entry; `npm test` + client-v2 vitest green.
