# F604 note — v1 vs v2 layout differences (step 1, 2026-12-10)

Source: `node tools/v2-layout-shots.js --out <dir>` (`feature/v2-spa`, build 1778a25d, temp DB, Chromium
1440x900 + 390x844). Writes screenshots, `report.json` (class/id diffs) and `index.html`.
**Status:** list A–D approved by owner 2026-12-10; E1–E4 default = match v1. No product code changed.

## A. Shared shell (every page)
- A1 Links: v1 `Trang chủ, Phòng, Giải đấu, Xếp hạng, Hội nhóm, Học`; v2 `Trang chủ, Xếp hạng, Học, Giải, Nhóm, Đo máy`.
- A2 Right side: v1 theme toggle, DM, bell, avatar menu; v2 EN, DM, bell, Quản trị, Bạn bè & tin nhắn, Cài đặt, name, Đăng xuất.
- A3 Phone: no bottom tab bar. Signed in, 17 pages are 629 px wide on a 390 px screen (tournament match 450).
- A4 Room and tournament match: v1 has its own top bar (code, mode, rule, leave, menu); v2 shows the site nav.

## B. Large differences (page body)
- B1 Home, signed in: v1 has two views, v2 stacks one mixed page. v1 `/index.html` (Trang chủ) = lamp-lit hero
  (Chơi ngay, Phòng chơi, chips; phone: hero + live games). v1 `/index.html#rooms` (Phòng) = room list + online list
  (phone: `Xem người online`). v2 `/v2/` = play form + room list + online list, no hero, no `Phòng` route.
  v2 room list adds search and Tất cả/Đang mở/Đang chơi filters; its online list prints `((bạn))` (v1 `(bạn)`).
- B2 Login: v1 light split page without nav; v2 dark narrow form under the nav.
- B3 Room: v1 three columns (seats/score/actions, board, chat card); v2 board + one rail with all of it. Phone: v2 button rows push the board down.
- B4 Tournament match: same one-rail problem; chat input unstyled in the middle of the rail; phone seats split apart.

## C. Smaller differences
- C1 Home signed out: v2 boxes the hero in a card, features 4 across (v1 2x2), extra eyebrow line.
- C2 Tournament list: title `Giải` (v1 `Giải đấu` + underline); count line and "no matches" line missing.
- C3 Tournament detail: title unstyled (tiny), spacing tighter, timeline lacks the step "Các vòng tiếp theo".
- C4 Rankings: ticker inside the board card (v1: under the nav); no `Bỏ qua` intro skip, no pager element.
- C5 Social: two header buttons (v1 one), online row lacks `@username`, different presence dot; signed out, v2
  shows a story row v1 does not.
- C6 Profile: club avatar round (v1 square). Admin: extra link row; tab `Nhóm` (v1 `Hội nhóm`).

## D. Body matches v1 on desktop (re-check phone after A3)
settings, clubs, club, puzzles, puzzle, puzzles-mine, puzzle editor.

## E. Behaviour / v2 extras (owner decides: keep or match v1)
- E1 Signed in `/login`: v1 goes to the lobby, v2 shows the form.
- E2 Signed out `/settings`: v1 goes to login, v2 shows guest settings.
- E3 Signed out tournament list: v1 shows the landing page, v2 shows the list.
- E4 Extras: nav `Đo máy`; replay `Xuất JSON` and `Phân tích bằng engine`.

## Baseline: body-only class names, v1-only / v2-only (desktop, shell classes removed)
| Page | in | out | Page | in | out |
|---|---|---|---|---|---|
| index (hero) | 40/30 | 11/7 | club | 1/0 | 1/0 |
| index-rooms | 40/29 | 11/7 | tournament list | 19/5 | 11/4 |
| login | 42/8 | 41/8 | tournament | 6/1 | 41/8 |
| room waiting | 69/26 | – | tournament match | 51/20 | – |
| room playing | 76/33 | – | admin | 1/3 | 3/0 |
| rankings | 2/1 | 3/1 | puzzles | 1/2 | 1/2 |
| social | 2/3 | 0/5 | puzzle | 1/1 | 0/1 |
| settings | 0/0 | 40/32 | puzzles mine | 1/1 | 1/1 |
| profile | 2/0 | n/a | puzzle editor | 1/1 | 0/1 |
| public profile | 0/0 | 0/0 | replay | 0/4 | 0/3 |
| clubs | 2/0 | 2/0 | | | |

Large "out" counts for settings and tournament are E2-type redirects (different page), not styling.

## Not compared
Light theme, EN, Zen/Bento styles, menus/popovers/modals, game-over overlay, pages with many rows,
CSS carry-over beyond home → page navigation (that path showed no pixel difference over 1%).

## Session 2 (2026-12-10)
Committed in 7057be40 (wt-580). Final shots: `../gomoku-vn-wt-580/test-results/f604-layout-2026-12-10/index.html` + `pixel-diff.txt`.
- In-app nav was 3–14% off on most pages. Root cause: Home opened fresh has no body `pl`, so leaving it never restored `pl`
  (`home.tsx`/`tournament.tsx` cleanup now always adds it). Plus Trap fix: `route-css.ts` + `#v2-route-css` map from `shell.js`
  switches off other routes' sheets (admin entry lists only its shared puzzle-board sheet, F598). Now v2nav = fresh load.
- Landing phone eyebrow hidden: Vite put lobby+shell.css in a chunk after home-hero.css; `home.css` now @imports v1's order.
- Signed out `/#rooms` and `/tournaments` = landing with Trang chủ lit (v1); the static shell of `/tournaments` (no ?id) is the
  landing too (`serve.js` `list`), checked: no jump when JS runs. Tournament draft path keeps empty `.tm4-path__sum`.
- Mimic (a) done: tmatch ⚙ `#btn-settings` opens v1 `settings-panel.js` (`gset.ts`); real browser: board → stone, sound off
  (shared `window.audioManager`), language → EN (`/en/v2/…`), match stays open. (b) Create room modal = v1 `#modal-create` (screenshots equal).
- Result: every page ≤ 1% except below (profile 1.5–4.3%: an 8 px height offset, layout same). Tests: Vitest 263 (+5),
  `npm test` 7057 (+2) green, tsc, 7 `v2-*-check` green
  (harness clicks v1's toggle slider), `v2-measure --db exports/vncaro-sim.db`: v2 room cold 1.53 s vs v1 2.53 s, moves faster.
- (b) challenge, same day: `pages/home-challenge.tsx` = v1 `home-challenge.js` (.hch popover in .hq-go / sheet, friends+online,
  "Tuỳ chọn khác"); `challenge-dialog.tsx` = v1 `challenge-modal.js` (.pcrop.pchal, picker → settings with opening, wall/portal,
  custom games, stake), portaled to <body> as v1 (inside .pf-acts profile.css moved its units). v1 vs v2 shots: 5 pairs 0%.
  Vitest 265, `npm test` 7057, tsc, lobby + social checks green. Vitest has 25 ms fixed waits: 2 tests failed once while jest ran in parallel, 3/3 green alone.
- Left: (b) home user card (`UserCardModal`, still `.v2-modal`); (c) swipe #421; (d) iOS lift #485; owner sign-off.
- Owner 2026-12-10: "giữ landing thống nhất": v2 keeps one landing; v1's darker desktop `/#rooms` + `?tab=tournaments` (8%) accepted.
  Also noted:
  `/profile` signed out: v1 shot used `/u/<me>` (tool artifact, v2 public profile matches); clubs empty `.ppager` (no pixel diff).

## Session 3 (2026-12-10)
Committed in 7057be40 (wt-580). The three items left over from session 2.
- (b) Home user card = v1 `renderCard` (`pages/home-user-card.tsx`; `modal.css` deleted, no user left). It stays inside
  `.lobby-layout`, not on <body>: v2 never sets `html.gvn-session`, so `home-hero.css` would hide a body-level overlay.
  v1 vs v2 shots: same box on desktop (360x324) and phone (390x305).
- (c) #421 tab swipe = `tab-swipe.ts`. Real CDP touch 390x844: next/prev, commit past 30 %, short drag springs back,
  rubber band on the first tab, no swipe on /clubs, arrival slide on rooms/rankings/tournaments.
  Also v1's stage swipe-up → sheet (`room-stage.js`), and the handle now opens on Chat when lines are unread.
- (d) #485/#218 = `room-keyboard.ts` (room only; v1 has none on the match page). Fake visualViewport: v1 and v2 give the
  same numbers (dock bottom 844 → 799 on the first event → 500 = keyboard top on the next).
- Tests: Vitest 288 (+23), tsc, 7 `v2-*-check`, `npm test` 7057. One `npm test` run had 3 failures in one suite
  (names not captured); the reruns were green. Removed the dead `.v2-home__stat` / `.v2-roster__name` rules.
- Layout re-shot: `../gomoku-vn-wt-580/test-results/f604-layout-s3/index.html` + `pixel-diff.txt`. 0 page errors; no
  page moved more than 0.5 pt from the session 2 set. Over 1%: profile 1.5–4.3% (8 px height); signed-out desktop
  `/#rooms` + tournaments 8.4% (accepted); signed-out `/profile` ~98% (v1 shot used `/u/<me>`); signed-out login and the
  pages that land on it 1.1–2.9% (session 2 left these out: card 1–3 px lower, v1 underlines the Google link, v2 not).
- Unverified: a real iPhone/Android (keyboard lift, swipe feel, OS back gesture).
- Found, not changed (owner decides):
  1. v1 stage swipe-up never opens the sheet in Chromium touch emulation: the browser takes the pan (`pointercancel`,
     no `touch-action` on `.stage`). v2 behaves the same.
  2. v1 `club.js` folds the club chrome while the keyboard is open (`#cb-app.is-kbd`); v2 `club-chat.tsx` does not.
     Not on the approved list.

## Next session (owner 2026-12-10: "continue fix", in a new session)
Not started. Work in wt-580 on top of 7057be40; do not edit `client/`.
1. Phone room: swipe up on the stage must open the sheet. Cause: no `touch-action` on `.rail > .stage`, so the browser
   takes the pan (`pointercancel`). Fix in v2 CSS only. `.room` is the phone scroller: check what scrolling is lost.
2. Club chat keyboard fold: v1 `client/js/club.js` `syncKeyboard` toggles `#cb-app.is-kbd` (and `fitHints`);
   port to `client-v2/src/club-chat.tsx` / `pages/club.tsx`, with teardown on leave.
3. Login Google link: v1 underlined, v2 not. Ask the owner before changing it.
- Not answered, ask: room menu "Cài đặt" → in-room tab; DM icon → v2 drawer. #604 sign-off: not given.
- Gates: Vitest (`cd client-v2`), tsc, `npm test`, 7 `v2-*-check` (`ENGINE_FILES_DIR` = main checkout), then
  `tools/v2-layout-shots.js --out <dir>` (> 10 min, run in background) and
  `node test-results/f604-pixdiff.js <dir> $PWD` from wt-580 (gitignored copy of the pixel-diff script).

## Session 4 (2026-12-10)
The "Next session" list above. Committed e834cf41; `feature/v2-spa` merged into `dev` as 516cb826 (not pushed).
- 1 Phone room swipe-up: one rule in `app.css` (`touch-action: pinch-zoom` on `.rail > .stage`, ≤ 768 px). Kept check in
  `v2-room-check.js` (CDP touch): failed without the rule, passes with it. No scrolling lost: `.room` overflow 0 px with the
  stage 68 px (375x667) / 245 px (390x844), and no overflow with a tall stage mid-game.
- 2 Club keyboard fold: v1 `syncKeyboard` = `kb` state in `pages/club.tsx` (every channel, as v1); `fitHints` (also missing
  in v2) in `club-chat.tsx`. Vitest +2. Browser, faked keyboard, 390x844: v1 and v2 same numbers (rail 63→0, channels
  132→0, stream 163→358, hint cap 242 px).
- Owner decided: login Google link stays not underlined; room menu "Cài đặt" stays the in-room tab; DM icon stays the v2
  drawer. All three are accepted differences.
- Gates: Vitest 290, tsc, `npm test` 7057, 7 `v2-*-check` (room also on WebKit 27.2, which accepts `pinch-zoom`; CDP touch step is Chromium only).
- Unverified: a real iPhone/Android (swipe, keyboard). #604 sign-off: not given.
- Layout re-shot: `../gomoku-vn-wt-580/test-results/f604-layout-s4/` (`index.html`, `pixel-diff.txt`): 0 page errors, no row
  moved more than 0.2 pt from session 3, so the pages over 1% are the session 3 list.
- 2026-12-10 owner approved closing #604.
