# 2026-12-08 23:31 — #579 /api/rankings must not 400 on queries it accepted before Zod
## Prompt
Review of Neon's #579 (`325eac84`): "okay, fix" (option 1: restore old fallback, per F579 Don't).
## Root cause
`rankingsQuerySchema` used `z.coerce.number().finite()` / `z.string()` fields, so `page=abc`, `page=2abc`, `Infinity` and duplicate keys (`?page=1&page=2`, arrays) failed validation → 400 `BODY_INVALID`. The route before #579 used `parseInt(raw,10) || default` and `includes`/`===` checks, which accept all of these. F579 Don't: "a rejected payload that is accepted today is a behaviour change → list it, don't ship it".
## Fix
- `server/contracts/rankings.js` `rankingsQuerySchema`: every field is `z.unknown().optional().transform(…)` reproducing the old arithmetic exactly (`max(1, parseInt||1)`, `min(100, max(1, parseInt||50))`, enum-or-default, string-or-''). Schema never fails; `validateQuery` stays wired.
- Trap: Zod 4 fails an absent key on a bare `z.unknown()` field (`nonoptional`) → `.optional()` needed.
- Left alone: helpers in `contracts/http.js` / `socket.js`, room contracts, everything else in the commit.
- Branch `feature/579-zod-boundaries`, not committed yet. No `client/` edit → no `?v=` bump.
## Verification
- Replaced the "invalid → 400" tables with regression tables asserting the pre-#579 values: `server/tests/contracts-validation.test.js` (10 cases) and `server/tests/rankings-route.test.js` (8 HTTP cases, 200 + fallback). Slice suites 95/95; `npm run typecheck` 0 errors; full `npm test` 6415/6415 (351 suites).
- Not verified: real browser (no client change).
