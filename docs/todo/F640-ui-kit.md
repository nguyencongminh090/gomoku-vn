# F640 — v2 component kit (Preact) and screen migration
**Status:** ✅ CLOSED 2026-12-16 (kit + migrated screens on dev and prod 6c93d241; login buttons 69e77966 on dev; client-v2 vitest 531/531; leftovers below left on purpose)
**Area:** client-v2/src/kit.tsx, ui.tsx, ui-base.tsx, pages/kit-gallery.tsx (on /lab), pages/settings.tsx
**From:** user, 2026-12-13   **Depends:** —

## Problem
Same UI role is written with different classes per screen (pbtn 94x, mtbtn, tm4-btn, btn, v2-dm__back; 6 hand-built dialogs).
## Scope
1. Done: kit wraps the existing shared CSS (components.css/platform.css) in typed components: Button, IconButton, Chip, Tag, Badge, Stat, Tile, Row, Notice, EmptyState, Switch, Field/TextField/SelectField/TextArea/Form, Tabs, Modal. Gallery on /lab. Tests: tests/kit.test.tsx.
2. Done: Settings uses Row/Tile/Switch/Button from the kit.
3. Done: Modal + DialogButton used by create-room (home), user card, create-tournament, time picker, reason modal. Open (own header/layout, would change look): QR (room-extras), invite (room), challenge-dialog, match-result overlay.
4. Done: mtbtn and tm4-btn call sites use Button (variants quiet, soft-danger, outline, outline-danger; large; iconOnly; CSS aliases in components.css/platform.css; old .mtbtn/.tm4-btn rules still in CSS, delete in a follow-up). Done: setting-row label+input/select rows of create-room and create-tournament use Field skin="setting" (SelectField/TextField). Done: raw pbtn/mbtn call sites and `btn btn-confirm` (DialogButton, also as link). Done: login.tsx magnetic buttons (Button magnetic + href; .pbtn--magnetic in components.css, pixel-identical to before). Open (own look, not folded in): bare btn-primary/btn-secondary (start modal, QR, swap2, tournament cards), `<label>/<a>` styled as pbtn; setting-row special cases (toggle rules, timer pair, starts-at pair, time-picker, room.tsx in-room panel) to `Button`; setting-row/setting-select forms to Field. One screen per commit.
## Don't
- No new CSS in the kit; add a variant to the shared CSS first if one is missing (IconButton has no square style yet).
## Traps
- tests/shell.test.tsx asserts no `[aria-busy]` on /lab: demo loading states only after a click.
- Modal focus/cleanup runs in effects: tests need vi.waitFor.
- Settings avatar-upload is a `<label class="pbtn">`, not a Button.
## Done when
- Each migrated screen keeps its tests green and gets a real-browser check.
## Left on purpose
- Match-result card, room panel QuickLook/volumes/settings-group, `<label>/<a>` styled as pbtn: own look, not folded into the kit.
