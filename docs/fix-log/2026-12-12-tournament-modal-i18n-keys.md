# Tournament-create modal showed raw i18n keys (v2)

**Reported:** v2 Giải đấu → "Tạo giải đấu" modal printed `tournaments.name_ph`, `rule.timer_per_move`, `modal.timer_seconds`, `modal.timer_increment`, `tournaments.btn_create_confirm`.

**Root cause:** #597 wrote `client-v2/src/tournament-modals.tsx` with 12 invented keys that exist in neither v1 `i18n.js` nor v2 `texts.ts`; `t()` falls back to the key itself.

**Fix:** remapped to the keys v1's create modal already uses (`modal.per_move/per_game/blitz`, `modal.time_label`, `modal.time_plus`, `modal.opening_renju_hint`, `tournaments.btn_create`, `tournaments.name_placeholder`, `tournaments.board_count_label`, `tournaments.series_fixed/series_race`, `tournaments.reg_closes_label`). No new strings.

**Test:** `client-v2/tests/i18n-keys.test.ts` — every literal `t('…')` in tournament-modals.tsx must be defined; fails on the old file (12 keys), passes now.

**Not verified:** real-browser pass of the modal (vitest only).

## Follow-up: component design synced with v1
Controls rendered as bare browser defaults (screenshot after the i18n fix). Root cause: the v2 modal omitted the v1 classes the shared `components.css` styles. Now: `select.setting-select`; text/number/date inputs wrapped in `.timer-input` (`--block`), seconds/increment/hours with a `.unit` span; start date+time in `.setting-row--pair`; wall/portal as `.toggle-row` + `.toggle-switch` under a "Luật đặc biệt" label. No CSS change. Not verified in a real browser.
