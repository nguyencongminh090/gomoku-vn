# 2026-12-09 19:00 — #593 v2 SPA: Social, Profile & Settings pages
## Prompt
"do #593" (after #592 landed on `feature/v2-spa`; code commit 87c8e594 in worktree `../gomoku-vn-wt-580`, not pushed).
## Root cause
Port, not a bug. Traps met on the way:
- `GET /api/dm` / `/api/dm/:username` returned `with` without `userId`, but the v2 DM drawer (`shell-store.openDm`) is keyed by id → `DmService.person()` now adds `userId`. `FriendService.person()` must NOT (friends-route test "no user ids"), so Social/Profile open a chat via `dm-open.ts` (history route → `with.userId`).
- A stylesheet imported by two lazy pages (`home.css` from the challenge dialog) became a CSS-only shared chunk that Vite deletes after `generateBundle`; `shell.json` still listed it → modulepreload 404 on every page. Modal rules moved to `modal.css`; `staticShell()` now skips chunks with no JS left.
- `presence-view.js` exports `describe`, not `describeStatus`; UMD files give no default import under vitest → fall back to `window.X`.
## Fix
`pages/settings.tsx` (tabs, v1 stores: ui-mode cookie/localStorage, BoardPrefs editor via v1 `SettingsBoard`, `gomoku_click_mode`, AudioManager, language + `play3cr_lang` cookie + URL prefix without reload, `?return=` room-only), `pages/profile.tsx` (CV sheet, chart, badges, opponent→day→game drill-down, friend/challenge/DM, `/profile` → own), `pages/social.tsx` (search, friend strip with presence, requests, challenges, conversations, notifications, `#notifs`/`#dm=`/`#challenge`), `challenge-dialog.tsx`, `countries.ts`, router `/u/<name>`, `server/v2/shell.js` `routeFor` + static headings, nav links.
Deviations from v1 (decided here): a conversation opens in the shell DM drawer, not v1's own HTTP-polled thread pane (one chat implementation); challenge dialog has no Swap2/wall/portal/Renju-opening/Elo stake (same cut as the lobby's quick challenge); v1 social has no block list, so none was ported.
## Verification
vitest 131/131 (new `social-profile-settings.test.tsx`, shell node-identity cases for settings/social), `npm test` 360 suites green, `tools/v2-social-check.js` chromium 29/29 with console clean (real server, two members: profile save + reload, skin/mode/language, board editor, challenge, friend request → accept, DM drawer, deep links). Not verified: Firefox/WebKit, phone layout, avatar upload (crop modal), Elo/stake challenges. `home.test` "online roster + DM handoff" failed once in 3 full runs (profile-card timing; passes alone, file untouched).
