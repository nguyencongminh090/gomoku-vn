# F641 — Restyle v2 components from uberdesigner free library
**Status:** ✅ DONE 2026-12-13 on ui/button-glow, pending visual review. [Primary buttons](../knowledge/ui-ux/primary-buttons.md)

[Flow Tabs](../knowledge/ui-ux/flow-tabs.md) selected for mobile navigation with Solar icons. See design/641/mobile-site.png locally.

Verified build, cache hashes, npm test, kit jsdom and Chrome /lab at 375px and 1280px. Local captures in design/641/.
**Area:** client-v2/src (UI kit from #640: buttons, nav/tabs, login card, widgets); client-v2 styles/tokens
**From:** user 2026-12-13: "search UI component to decorate for webpage (update component design)", ref https://uberdesigner.ai/library?tier=free; handed to GPT Astra 6.3   **Depends:** F640

## Problem
v2 components (#640 kit) look plain. The free tier of uberdesigner (371 templates; each = prompt + Vite/React project + Figma) has candidates. Library is logged-in only (account "Thanh" in the user's Chrome); nothing downloaded yet.

## Scope
1. Read `design-workflow` skill, `docs/knowledge/ui-ux/INDEX.md`, F640; branch `ui/<style>` off `dev`.
2. Pick ONE component family first (ask owner if unclear): buttons / tabs+nav / login card / widgets / theme toggle.
3. Open candidates in the library (names as listed on the page), check licence + free-tier terms, note tokens (radius, shadow, glow, motion) not code.
   - buttons: ai glow button, ferrofluid button
   - tabs/nav: flow tab bar, plated tab bar (7 themes), spotlight tabs (7 themes), glass dock
   - login: pip login
   - widgets: paper widgets (6 themes), six widgets (7 themes)
   - toggle: pull cord (7 themes); cards: runloom flip pricing (7 themes)
4. Reimplement in the Preact kit with existing tokens; no copied assets/code unless the licence allows.
5. Screenshots before/after on phone + desktop; record choice in a `docs/knowledge/ui-ux/` note.

## Don't
- Don't touch board/stones rendering or room clock code.
- Don't download or sign up to anything without asking the owner; don't paste the library's prompts/code verbatim into the repo.
- Don't restyle more than the chosen family in one branch.

## Traps
- Templates are React; v2 is Preact (#640) — check the compat layer before pulling any dependency.
- Heavy effects (WebGL/blur/glow) must have a `prefers-reduced-motion` and low-end phone fallback.
- Edits under `client-v2/src/shared/` need `node scripts/cache-bust.js --write`.

## Why this way
Reference-only approach keeps licence risk and bundle size low. Rejected: importing template projects wholesale. Knowledge: none yet (add the note in step 5).

## Done when
- One component family restyled, tokens in the kit, `npm test` green, real-browser pass at 375px and 1280px with screenshots, knowledge note written.
