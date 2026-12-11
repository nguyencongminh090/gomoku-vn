# 2026-12-10 — V2 Front-end UI Frameworks & Post-Cutover Ideas
**Related:** #571, #599, `features/v2-architecture/planning.md`, `client-v2/package.json`

Status: **Idea note for later owner review** (nothing scheduled or implemented; candidates after F599 cutover).

## Lightweight UI Libraries (fit Preact v2 + mobile bundle budget)
- **Avoid heavy full UI kits** (MUI, Ant Design, Chakra) — they bloat the ~50 KB gzip shell and clash with the custom board aesthetic.
- **Styling:** Keep existing CSS design tokens (or add **Tailwind CSS v4** on top of tokens if faster screen iteration is wanted).
- **Icons:** `lucide-preact` (native Preact, per-icon tree-shaking).
- **Popovers / Tooltips / Menus:** `@floating-ui/dom` (auto flip/shift near viewport edges on mobile & desktop).
- **Accessible complex widgets:** **Zag.js** (framework-agnostic state machines) or **Radix UI** via `preact/compat` (~2 KB alias) for dialogs, comboboxes, selects, and club calendar pickers.
- **Long lists:** `@tanstack/virtual-core` for heavy club chat, rankings, and move/game histories.
- **Transitions:** Native **View Transitions API** + CSS `@starting-style` (or `motion` ~3 KB) for SPA route transitions and bottom sheets.

## UI/UX Ideas Leveraging V2 SPA + Persistent Socket
1. **Global Live Match Bar:** While waiting on an opponent's turn or tournament pairing, browse Rankings/Profile/Clubs with a persistent mini-bar showing clock, turn, and 1-tap return to the board.
2. **Unified Profile Hover/Tap Card:** Clicking/hovering any player name across Lobby, Chat, Clubs, Rankings, and Tournaments opens one shared popover (Elo, presence, Challenge / DM / Spectate).
3. **Persistent DM Dock:** Collapsible corner chat dock on desktop / swipe-up drawer on mobile that survives route changes without losing draft text.
4. **Global Quick Search (`Ctrl+K` / mobile search):** Instant jump (~200 ms) to players, live rooms, clubs, tournaments, or puzzles from any screen.
5. **Native PWA Mobile Polish:** Fixed bottom nav, layout-matched skeletons (`CLS = 0`), View Transitions between tabs, and bottom sheets for rule/time/challenge modals.
6. **Live Tournament Hub:** Fast (~200 ms) board-to-board switching with a mini live-board strip for spectators.
7. **Instant Theme / Board Presets:** Live Light / Dark / Wood Classic / High-contrast switching across the App Shell via CSS variables with zero reload.

## When Picking Up
- Screen redesigns → `design-workflow` skill.
- Promote chosen items to `features/<slug>/` (size L) or `docs/todo/` + `TODO.md` (size M).
