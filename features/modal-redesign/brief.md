# Modal redesign brief (#543, 2026-12-04)

Goal (user): redesign the create-tournament modal, then every modal, so all modals share one style that fits the M4 UI ("Đồng bộ style modals").
Grounding: DESIGN.md › Tournaments (tokens, Forbidden), features/widget-system/SPEC.md §3.11, `dialog.cb-sheet` (club.css: the repo's working phone sheet), knowledge `vbase-depth-motion`, `a11y-aria-keyboard-focus`, `letter-case`.

## Inventory (scope: all, incl. room)
| Mechanism | Modals |
|---|---|
| `.modal-overlay.visible` toggle | index: Tạo phòng, Tạo giải, Online users; tournament.html: báo giờ, tranh chấp, đổi lịch, giải quyết, điều chỉnh, huỷ giải |
| JS-built overlay | QR phòng (room-ui), mời vào phòng (room-invite), thẻ người dùng (private-chat), thách đấu (challenge-modal), cắt ảnh (avatar-crop), settings-panel |
| native `dialog.cb-sheet` | club ×5 (poll editor, actions, delete, report, event editor) |
| existing sheet / card | `.vsheet` rooms-sheet; start-modal (room.html, tournament-match.html) |
| out | `rules-pop` (popover, not a modal) |

## Shared shell (both directions)
- Desktop: centred, 480px forms / 400px confirm+list, radius 24, hairline border, soft shadow, scrim; no header divider; title 20px w800; close = 40px round soft button.
- Phone ≤860px: bottom sheet (full width, top radius 22, grip, max 92dvh, safe-area); footer one 48px row, primary fills the rest (stacked cost 120px).
- Footer sticky at the bottom of the scrolling body (`position: sticky`) with a hairline; one filled pill primary; secondary = outline pill; destructive confirm = outline danger, never filled.
- Labels 13px w700 `--c-ink-2`, sentence case, no tracking. Inputs 44px, `--soft` fill, radius 12.
- Choice groups: wrapping 999px chips (no two-line labels); selected = `--brand-soft` + brand edge (keeps one filled button per view).
- Motion: rise+fade 240ms desktop, slide-up phone; reduced motion → fade only.
- Start-modal: same card look, stays a NON-blocking card over the board (exception; board rules untouched).
- Club CL4 sheets: tokens/buttons harmonised to the shell, structure kept.
- CSS + class additions only; ids, `.visible`, `.modal__actions`, open/close JS unchanged.

## Directions (differ on the long forms: Tạo giải, Tạo phòng nâng cao, club editors)
- **A. Một cột phẳng** — single column of fields as today, chips instead of segmented bars, rare fields (team, series) disclosed when relevant. Lowest change, fastest scan for 3–6 fields.
- **B. Nhóm mục** — fields grouped under small headings (Cơ bản / Luật chơi / Thời gian / Lịch và số người) on `--soft` panels, label-left value-right rows like settings; desktop 560px. Scales better for the 15-field tournament form; costs more height on phones.

Mockups: per direction → Tạo giải, Huỷ giải (destructive), Online users (list), start-modal; 375 + 1440, dark + light, + one Zen pass.
