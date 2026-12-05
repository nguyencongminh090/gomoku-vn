# U551 — Redesign the schedule-time picker (tournament modals)
**Status:** ✅ DONE 2026-12-05 — user approved; merged to dev
**Area:** `client/tournament.html` (modals report-time / reschedule / resolve), `client/js/schedule-picker.js` (new), `client/js/tournament-detail.js`, `client/css/components.css`, `client/js/i18n.js`
**From:** user request 2026-12-05 (direction A chosen: quick chips + split date/time)   **Depends:** —

## Problem
The three time modals are one bare `datetime-local` input: no quick picks, no read-back of the chosen
time, `alert()` on a missing time. No "set current time" shortcut.

## Scope
1. One shared picker block in all 3 modals: quick chips "Bây giờ", "+1 giờ", "Tối nay 20:00" (hidden after 20:00), "Mai 20:00".
2. Separate native `date` + `time` inputs (pair row), 44px targets.
3. Live preview line: weekday + date + time, plus "còn …" / "đã qua"; empty state text.
4. Missing time → inline error in the picker (no `alert`), focus the date field.
5. Payload unchanged: same ISO string to the same socket events.

## Don't
- No server change (server accepts any ISO time; past times stay allowed).
- No new dependency / custom calendar widget.

## Traps
- `new Date('YYYY-MM-DDTHH:MM')` is local time — keep it; never build the ISO from UTC parts.
- Preview text joins facts as separate spans, never `A · B` (project rule).

## Done when
- jsdom test for chips + value + inline error; cache-bust OK; real-browser pass desktop + phone; UI audit notes.

## Verification 2026-12-05 (uncommitted, branch ui/schedule-time-picker)
- jsdom `client/tests/schedule-picker.test.js` 9/9; full `npm test` 5951/5951; cache-bust OK.
- Real browser (own DB :3102, Chromium 1243): desktop 1280 + phone 390, light/dark, vi/en; console 0 errors, no h-overflow.
- Audit fixes applied: chips 2×2 grid; after 20:00 "+2 giờ" replaces "Tối nay" (always 4 chips); "now" chip neutral + brand icon (tint read as selected); date|time side by side down to 360px; one polite live region + aria-invalid (no nested role=alert); the 3 dialogs named (aria-labelledby, axe serious aria-dialog-name → 0).
- axe (3 modals, light desktop + dark phone, clock 21:10): 0 violations. Tab: chips → date → time → Huỷ → submit.
- Pre-existing, not fixed (shared modal code): no focus trap / focus not moved into dialog on open; other tournament modals still unnamed.
- Sizes: chips 211×40 desktop / 175×44 phone; inputs 44px high.
- Known: native date/time follow the BROWSER locale (headless en-US showed mm/dd + 12h); the read-back line is always dd/mm + 24h.
