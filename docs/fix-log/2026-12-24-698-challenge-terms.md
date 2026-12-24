# 2026-12-24 15:41 — #698 A challenge does not show the Elo stake or its other terms
## Prompt
"Work through the open TODO items" (#698)
## Root cause
The v2 port (#593) dropped most of v1's `describeParts`: `Challenge` typed only board, rule and ranked out of
`settings`, never read `stake`, and `NotifPayload` had neither. The server sends both (`view()` and the
notification payload); `time` is null for dialog challenges, so the clock exists only in `settings`.
## Fix
- `pages/social.tsx` `describeChallenge`: v1 facts as separate spans, stake first; stake rows get `sc-ci--stake`.
  The facts wrap (new `PersonRow.facts`), because the `sub` line is nowrap and would cut off the terms.
- `shell-store.ts` `challengeSummary`: adds the stake to the toast; separator " · " replaced by ", ".
- `shell-ui.tsx` bell row: stake line, only when the stake is Swap Elo.
- Left alone: server, CSS, i18n (keys exist), the `#notifs` page rows.
- Branch `fix/698-challenge-terms`. No `?v=` bump.
## Verification
- `social-profile-settings.test.tsx` (guard now `test`, plus rule, clock and no-extras cases) and
  `shell-social.test.tsx` (toast + bell, stake and none): 11 new cases failed before, pass after.
- `npm --prefix client-v2 run build` OK. No full gate, no real-browser pass (wrapping not checked visually).
