---
name: ui-brief
description: "Choose a visual style for a website and write DESIGN.md before any code. Use for 'design a site', 'pick a style', 'restyle', 'make a design brief', 'ui brief'."
argument-hint: "[free text describing the site and audience]"
---

# UI Brief

Turn a request into a decision, not code. Output is `DESIGN.md` in the project root, laid out as in `references/design-md-template.md`. Notes are in `knowledge/visual-design/items/`; read them, do not copy them.

Note paths in this skill are under `${SKILLS_TREE:-/run/media/ngmint/Data/Programming/Programming/SKILLS/SKILLS_TREE}/knowledge/...` (set `SKILLS_TREE` when the tree lives elsewhere).

## Steps

1. **Facts.** Fill the five facts of `vpick-choosing-style` "Procedure" (site type and goal, audience, 3-5 brand words, constraints incl. content density, longevity). Ask at most one question per message; propose brand words if the user has none. Use existing site or brand material before asking.
2. **Shortlist.** Use `vpick-style-by-site-type` (matrix) and `vpick-brand-attributes` (words to levers). Apply the hard filters from `vpick-choosing-style` first (accessibility, task-critical, audience, language coverage, performance) and record which applied on the `Hard filters applied:` line under `## Facts`. Check `vpick-trends-longevity` against the longevity fact.
3. **Read candidates.** For each candidate `vstyle-*` read "Fits" and "Do not use when". Match headings by prefix; some notes add a citation suffix. Drop a candidate whose "Do not use when" matches a fact.
4. **Directions.** Present 2-3 (safe, on-brand, optional bold), each with style note, page structure (from `vpick-page-structure` "Structure catalog"), why and risk with its mitigation. The bold direction differs in structure, not only in color and type; task-critical sites keep the conventional structure (that note's "Do not use when"). The user picks; do not choose silently. Note the cheap validation from `vpick-brand-attributes` Step 3.
5. **Tokens.** Fill color roles from `vbase-color`, giving each fill its text color (`primary` with `on-primary`) and values per theme when there are several (`fe-css-theme-cascade` "Tokens come in pairs"), the type scale from `vbase-typography` (body at least 16px), spacing unit and radius from `vbase-layout-spacing`, motion from `vbase-depth-motion` with timing from `fe-web-animation` "Timing and easing" (include reduced-motion); set the motion level (`immersive` only with `vstyle-motion-immersive`). Fill `- Imagery:` from the brand words and `fe-stock-images` "Picking images that fit". Fill `- Icons:` (one set, one weight, sizes, where icon-only is allowed) from `vbase-iconography`. The `fe-*` and `ux-*` notes are in `knowledge/web-development/items/`. Check text contrast pairs meet WCAG AA. Fill `- Copy:` (locale, sentence or title case, tone) from `ux-ui-copy` "Case style", and the few roles that may be uppercase (default none) from `vbase-letter-case`; ask the locale if the content language is unclear.
6. **Layout and Forbidden.** Write `Structure:` (the chosen direction's structure) and check it against the guardrails in `vpick-page-structure`. Sketch sections and an eye-flow note (`vbase-eye-flow-scanning`); check the hierarchy with `vbase-visual-principles` (one primary action, at most three type sizes per section). Go through `vpick-page-structure` "Defaults to justify": list each default you keep with its reason under `Defaults kept:` (or `none`). Forbidden: bullets from the chosen style's "Do not use when" plus the user's anti-goals.
7. **Write `DESIGN.md`** with the six sections in template order; `Style:` under `## Chosen` is the exact `vstyle-*` note name. If a `DESIGN.md` exists, show a diff-style summary and ask before overwriting; if the user declines, write `DESIGN.new.md` instead.
8. **Hand off.** Suggest `frontend-design` for code, and `ui-ux-pro-max` for code or for palette and font catalogs, if present, `ui-images` for stock photos that match `Imagery:`, `ui-motion` for animation and 3D within the `Motion:` level, and `ui-audit` later to check the result against this file.
