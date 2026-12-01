# Uppercase text refactor — planning

Related: [user_story](user_story.md) · [inventory](inventory.md) · knowledge [letter-case](../../docs/knowledge/ui-ux/letter-case.md) · [policy](diagram/case-policy.md) · [flow](diagram/uml_diagram/refactor-flow.md)
Status: **analysis done, not authorised to implement.** Size L (16 CSS files, 6 themes, visual policy).

## Findings (summary of [inventory](inventory.md))
- 56 `text-transform: uppercase` rules + 1 JS `toUpperCase()` on a display name.
- Keep 7 (codes, VS, CP, VI/EN, `::first-letter`).
- High 4: profile h1 shows the **user's name in caps**; rankings ticker uppercases names in JS;
  rankings page h1; `.btn-game` (all room action buttons).
- Phrase overuse 30: multi-word Vietnamese headings/labels, worst "HOẶC VÀO PHÒNG BẰNG MÃ",
  "ĐÃ GỬI LỜI MỜI", "TRẬN ĐANG DIỄN RA", `.pf-h2/.pf-h3` with .2em tracking.
- Table headers / stat labels 16: conventional "small caps label" pattern, still multi-word vi.
- i18n strings are already sentence case → fix is presentation-only, no copy rewrite.

## Decision 2026-12-02 (user)
"Chỉ sử dụng in hoa để nhấn mạnh nội dung, ngoài ra, không sử dụng in hoa (ít nhất là trong tiếng Việt)"
→ Q1 table headers: sentence case. Q2 rankings retro caps: removed (except emphasis tags). Q3 .btn-game: sentence case.
Uppercase survives only as **emphasis** (short deliberate tag, e.g. LÊN/XUỐNG) or where the content itself is
upper-case data (room code, coords, acronyms VS/CP/VI/EN, initials) — not a transform.

## Open questions (user decides)
1–3. Resolved above.
4. Scope one PR for all, or batches H → P → T with screenshots between?
5. English UI: same rule, or keep caps only under `:lang(en)`? ("ít nhất là trong tiếng Việt") — recommend same rule (one policy).
6. Add a guard test (CSS scan with selector allowlist) — recommended, confirm.

## Sequencing (after answers)
1. `docs/todo/<CODE>-uppercase-text.md` + TODO line; branch `ui/uppercase-text` off `dev`.
2. Guard test first (red), allowlist = group K.
3. Batch H (names never transformed) → P → T; drop letter-spacing with each removed caps.
4. cache-bust, `npm test`, real-browser before/after on home, login, room, profile, rankings,
   settings, social, tournament, puzzles × 6 themes.
