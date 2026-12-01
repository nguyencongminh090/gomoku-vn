---
name: letter-case
description: Project decision on letter case in UI text - sentence case everywhere, uppercase only for emphasis or upper-case data, never on user text; web research behind it incl. Vietnamese stacked diacritics
domain: visual-design
tags: typography,uppercase,all-caps,sentence-case,text-transform,letter-spacing,vietnamese,accessibility
apply_when: "adding or reviewing text-transform, letter-spacing on labels, headings, buttons, table headers, eyebrows; choosing a case style; showing user names"
sources: "Stanford UIT all caps; BOIA all-caps headings; CMS design system text-transform; Carleton web accessibility; Visa design typography accessibility; Google Fonts glossary all caps; practicaltypography.com all caps; Material Design 1 writing; Carbon writing style; vietnamesetypography.com design challenges; typedrawers Vietnamese threads (all searched 2026-12-02)"
last_reviewed: 2026-12-02
confidence: medium
---

# Letter case in UI text

**Project decision (user, 2026-12-02):** "Chỉ sử dụng in hoa để nhấn mạnh nội dung, ngoài ra, không sử dụng in hoa
(ít nhất là trong tiếng Việt)". Inventory + plan: `features/uppercase-text/`.

## Rules
1. Default: **sentence case** for headings, labels, buttons, table headers, eyebrows, menus.
   Hierarchy comes from size, weight, colour, spacing, not caps.
2. Uppercase only for (a) a short deliberate emphasis tag (1 word, e.g. LÊN/XUỐNG), (b) data that is
   upper-case by nature: room codes, coordinates, acronyms (VS, CP, VI/EN), avatar initials.
3. Never case-transform user text (display names, bios, chat).
4. Removing caps → remove its wide letter-spacing too (tracking is only needed for caps).
5. If caps are kept, apply via CSS `text-transform` (source stays readable), keep it ≤ 1 line,
   add tracking ≈ .05–.12em, and leave line-height room for Vietnamese stacked marks.

## Why (research)
- Caps remove word shape (uniform rectangles) → slower reading; penalty is large for continuous text,
  small for 1–2-word labels. Harder for dyslexic and low-vision readers. WCAG has no SC on caps; it is best practice.
- Screen readers may spell all-caps letter by letter; `text-transform` helps in some combos, not all.
- Design systems: Carbon, GOV.UK, Siemens iX, Material 1 (except buttons) use sentence case; Material's
  all-caps buttons were dropped later; Apple uses title case (n/a to Vietnamese).
- Vietnamese: capitals carry tone marks above cap height, often stacked (Ầ Ẫ Ỗ Ữ) → collide with the
  line above at tight leading; fonts shrink capital accents → lower legibility. Sentence case avoids most of it.

## Traps
- `text-transform` also changes what copy/paste and some AT output; sources in `i18n.js` are already sentence case.
- `::first-letter { text-transform: uppercase }` is sentence-case help, not overuse.
