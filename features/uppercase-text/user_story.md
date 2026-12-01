# Uppercase text refactor — user story

Related: [inventory](inventory.md) · [planning](planning.md) · [policy](diagram/case-policy.md) · [flow](diagram/uml_diagram/refactor-flow.md)

User request (2026-12-01): "Big refactor: Tránh lạm dụng chữ in hoa (uppercase) cho cả cụm từ.
Phân tích các text trong website và kiểm tra lỗi lạm dụng uppercase."

## Actors
- Player (vi/en) reading headings, labels, buttons, tables on every page.
- Player whose display name is shown on profile / rankings.
- Agent maintaining CSS across 6 themes.

## Stories
- As a player, I read headings and labels in sentence case, so Vietnamese words keep their shape
  and tone marks are not cramped or clipped.
- As a player, my display name shows exactly as I typed it (no forced caps).
- As a maintainer, one written case policy + a test stops new full-phrase uppercase from creeping back.

## Rules
- Default for all prose (headings, labels, buttons, table headers, eyebrows): **sentence case**,
  hierarchy via size / weight / colour, not caps.
- Uppercase only for **emphasis** (user decision 2026-12-02): "Chỉ sử dụng in hoa để nhấn mạnh nội dung, ngoài ra, không sử dụng in hoa (ít nhất là trong tiếng Việt)". Data that is itself upper-case stays: room/join codes, coordinates, acronyms/initials (≤ 4 chars,
  e.g. VS, CP, VI/EN, avatar initials), single-word status tags (e.g. LÊN) — see [policy](diagram/case-policy.md).
- User-generated text (names, bios, chat) is never case-transformed.
- When caps are removed, drop the matching wide `letter-spacing` (.06–.2em) too.

## Hard constraints
- Source strings in `i18n.js` stay as authored (already sentence case); fix is CSS/JS presentation.
- Every `client/` edit → `node scripts/cache-bust.js --write` (rule 4).
- All 6 themes keep visual hierarchy (no label becomes indistinguishable from body text).
- Branch `ui/*` off `dev`; visual change → real-browser screenshots before/after.
