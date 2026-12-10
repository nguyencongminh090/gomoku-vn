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
