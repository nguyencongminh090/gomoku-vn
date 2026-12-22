---
paths:
  - "server/**"
  - "client-v2/**"
  - "e2e/**"
---

# Fixing bugs, writing tests, calling a feature done

## Fix discipline
- **Scope = what was reported.** Speculative extra scenarios → a `TODO.md` item, not part of the fix.
- **Known trap first.** Match the area in `docs/knowledge/INDEX.md` (one `rg` on the keyword) and open that one note before
  editing: the same causes return under new symptoms. Cite it in the fix-log; a cause seen 3 times with no note gets one.
- **Root cause before patch.** `docs/fix-log` repeatedly shows fixes at the *visible* layer (UI,
  timing knob, config flag) that recur from the layer below (proxy/infra, wire payload shape, build
  artifact, module resolution). Precedents: chat XSS (3 rounds → escape on the wire, decode at
  render), room/IP quota (6 rounds → `socket.handshake.address` was always `127.0.0.1` behind the
  Cloudflare Tunnel; see `getClientIp()`), stale `dist/`, `?v=N` cross-imports. If a symptom recurs, or
  the fix touches only where the value is *observed*, trace it to its origin and verify under
  production-shaped conditions (real proxy, real build output).
- Security reports: **verify each finding against current code first**; check whether a prior
  `docs/todo/*` "Ngoài phạm vi" section already ruled it out; a documented tradeoff is closed, not filed.

## Tests
**Gate before a commit = what CI runs** (`.github/workflows/ci.yml`); `npm test` alone never touches client-v2:
`node scripts/cache-bust.js` · `npm run typecheck` · `npm test` (jest) · `npm --prefix client-v2 run build` (tsc over src **and** tests) ·
`npm --prefix client-v2 test` (vitest) · the e2e specs of the flow you changed. A server-only change may skip the client-v2 steps unless it touches
`server/contracts/` or `server/v2/`. Root `npm run build` is dead (v1's Vite config is gone).
- `server/tests/**` — node Jest; also pure DOM-free `client-v2/src/shared/js` modules (UMD-wrapped: `escape-utils`,
  `profanity-filter`, `timer-sync-core`). `client-v2/tests/**` (vitest) and `standalone/tests/**` (jsdom Jest) load real module source
- "Client code can't be unit-tested" is **false** here. Check `client-v2/tests/` for a suite that already
  loads your module and extend it. Only canvas pixels, real network timing and CSS layout resist both —
  say so explicitly instead of skipping silently.
- **UI markup, wire event or route changed → `rg` the old selector / event name in `e2e/` and `scripts/` too.** Stale specs broke CI or measured
  nothing in #441, #532, #534, #535, #639 and the chat avatar `<img>` (2026-12-22).
- **`waitFor` must wait for a value only the final state has.** One that matches the initial or a transient value passes on a fast PC and fails
  on 2 CPUs (#645 admin counts, #649, where the race was also a real bug). Passes alone, fails under load = suspect this first.
- jsdom has no layout, no paint, no real stylesheet load and no Vite output: for those use e2e, and check the build (`v2-spa-lifecycle` note).
- **Every fix keeps its test** — never write-run-delete. Deleting a layer deletes its guards: list the tests that go with it and port the
  ones whose rule still holds (#638 dropped ~156 jsdom files, among them the contrast, uppercase and text-floor guards; the shared CSS lived on). Iterate with `npx jest <file>` / `npx vitest run <file>`; run the
  gate above once before committing.
- Case space first: decision table for interacting conditions; valid *and* invalid transitions for
  state code; equivalence classes + boundaries (edge, ±1); basic group + edge group (null, empty,
  max-length, off-by-one, racing/near-simultaneous, disconnect mid-flow); parameterize near-twins;
  assert real output/state, not just "didn't throw".

## Feature is "done" only when
1. Backend tests (per above) **and** client: jsdom suite for the module logic **and** a real-browser
   pass from the entry point a user would use (Playwright per the `playwright-e2e-safety`
   skill). jsdom stubs socket/canvas/layout, so it can't see a script that never loaded, a
   production-build wrapper, a CSP refusal or an offscreen control. (B50 shipped 806 green backend
   tests and spawned four client bugs.)
2. Every control the design calls for exists in the DOM; settings configured elsewhere carry through.
3. Flow complexity checked (`ux-audit` skill or desktop+mobile walkthrough).
4. Only then mark its `docs/todo/<CODE>` ✅ when it has a UI surface.
