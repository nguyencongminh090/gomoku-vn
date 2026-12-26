# DESIGN

Site-wide rules first, then one section per screen. A screen section wins over the site-wide part only where it says so.
Client = `client-v2/` (Preact). Shared sheets are in `client-v2/src/shared/css/`, page sheets in `client-v2/src/pages/`.
Mockup folders under `features/` are history: when a mockup and the code differ, check the screen's `docs/todo/` file.

## Facts
- Site type and main goal: online Caro/Gomoku game platform (Play3CR); home goal = get to a table fast ("Vào chơi" → Phòng).
- Audience: Vietnamese players, casual to club level; ~half on phones; returning users.
- Brand words: nhanh, rõ ràng, thân thiện, bàn cờ giấy (paper-board), tự tin.
- Constraints: green brand, 3 skins (`data-skin` arena/zen/bento) × 2 modes (`data-mode` dark/light), WCAG AA, Nunito self-hosted (CSP blocks external fonts), Vietnamese diacritics, BoardRenderer and stones locked.
- Longevity: product (years).
- Hard filters applied: task-critical (the main action visible in the first screen at 375×812), language coverage (Nunito covers vi), performance (no WebGL).

## Chosen
Style: vstyle-minimalism-swiss
Reason: user picked M4 (2026-11-12); screens with their own style name it in their section.

## Tokens
- Color roles: `client-v2/src/shared/css/tokens.css` only (dark default / light): background --c-bg, surface --c-surface, text --c-ink, muted --c-ink-2, primary --c-brand with --c-on-brand text, brand text --c-brand-text, blank fill --c-brand-light, inverted fill --c-ink with --c-on-ink text, danger --c-error. Pairs and cascade traps: `docs/knowledge/ui-ux/theme-contrast-cascade.md`.
- Skins: zen sets `--c-brand` to neutral ink (deliberate, ui-audit F7), bento to indigo; success/playing stay green.
- Type scale: Nunito 200–1000 (titles of desktop Home: Source Serif 4); body 16px; labels 12–14px, sentence case. Max three sizes per section.
- Spacing unit: 4px base; scale 8/12/16/24/32/44.
- Radius: cards 16px, buttons and pills 999px, dialogs `--ctl-r-modal`.
- Controls: kit components (`client-v2/src/kit.tsx`, live at `/lab`), heights `--ctl-h-*`; see Widgets below.
- Motion: subtle; fast 140ms / base 240ms / slow 600ms, ease cubic-bezier(.2,.7,.2,1); movement uses transform and opacity only, state feedback may fade colour or shadow; prefers-reduced-motion → no movement.
- Imagery: only where a section below names it (phone Home photo #418, desktop Home render #724, club banners). Decorative stones and boards never imitate a live position.
- Copy: Vietnamese first, every string also in English; sentence case; product terms as in `client-v2/src/shared/js/i18n.js`.

## Layout
- No site-wide `Structure:`; each screen section below names its own order and primary action.
- Breakpoints: 860px shell and Home, 768px room.

## Forbidden
- Facts joined with a middle dot ("A · B · C") or commas in one line: use label/value pairs, two-sided rows, pills or separate lines (user 2026-11-16).
- Uppercase labels or headings, and wide letter-spacing (`docs/knowledge/ui-ux/letter-case.md`, user 2026-12-02). Uppercase in a mockup is not an exception.
- More than one filled button per view; a ghost button as the primary action; filled destructive buttons.
- Names on two lines: one line, ellipsis, full name in `title`, `min-width: 0` on every flex/grid ancestor.
- Emoji as icons; status by colour alone; a literal colour inside a rule: declare it in `tokens.css`, or in a token block at the top of the page sheet (`--hh-*`, `--led-*`, `--hs-*`).
- Animating stones or the board; animation that delays data; sample players, counts or positions from a mockup in the live page (one exception: the desktop Home drawing of a position, captioned "Thế cờ mẫu", #724).

## Home desktop (#724, "Tĩnh vật", ≥861px)
Picked by the owner 2026-12-26. Code: `client-v2/src/pages/home-still.{tsx,css}` + the same markup in `server/v2/shell.js`; detail: `docs/todo/U724-home-desktop-still.md`. It replaced K1 (#665).
- Formal and minimalist: one ground, one ink, one accent. Order: banner → four crossed panels → About band in the accent.
- Colour: token block at the top of the sheet, set on `body:has(.hs)` so the nav follows; the same in all three skins. Ground PANTONE 11-4201 Cloud Dancer `#f0eee9`, accent 19-5230 Forest Biome `#194b46` (screen approximations); dark `#101b19` / `#8fcabd`.
- Type: Source Serif 4 (420) for titles, on this page only; Nunito for everything else.
- Picture: own render of nine stones on a plane that has the ground colour, so it has no frame; the fifth stone of the row has the colour of Vào chơi. A new ground colour needs a new render.
- Online figure: from 3 people the count leads (owner, 2026-12-26); below it the finished games do. Nothing is drawn until known, and no zero is printed.
- Resume lines above the banner only when they apply. Sign-in is a text link: "Vào chơi" is the only filled button.
- About band = the footer (#725): About + finished games, then Platform, Rules, Support and legal (3 pages, mail, Facebook); bottom row "© year Play3CR, operated by" and the language link. Formal wording. `HomeAbout` only, not in `shell.js`.
- Motion: the picture fades in once (600ms), arrows move 4px on hover; reduced motion → none.
- Forbidden: a second filled action; casual wording; sample players or counts; showing the sample position as a puzzle from the database.

## Home phone (#418, ≤860px)
Code: `client-v2/src/pages/home-screen.tsx` + `shared/css/home-hero.css` (`--hh-*`).
- Imagery: one self-hosted hero photo with a dark scrim, white text ≥ 4.5:1. The hero looks the same in both modes, so everything on it uses `--hh-*`, never `--c-*`.
- Order: greeting + online → news → my games → title + slogan → **Vào chơi** (amber, largest) → **Tạo phòng** (secondary glass button) → tiles → counts.
- Forbidden: amber or brand fill on Tạo phòng (two primaries); a text-only link on the photo.
- Quick match, its chips and the sentence composer are retired (#622).

## Phòng tab (#440, direction H; phone list #656)
Code: `client-v2/src/pages/home-rooms.ts`, `shared/js/rooms-h.js`, `shared/css/rooms-h.css`. It replaced the photo hall with mini boards (#364). Style: vstyle-flat-material, no photo.
- Desktop: sticky bar (online, playing, "Mở bàn") → left rail with the online roster (search, groups, collapses to faces) → rule tabs with table counts → filters → compact table cards. No sort control (removed 2026-12-20).
- Card: #ID, state, viewers and action; two seat lines avatar + name + Elo; one footer line. No board, no "vs", no coloured side stripe, never wraps.
- Phone: "Mở bàn" beside the heading and counts; up to five overlapping online avatars + "Xem tất cả" (roster sheet); one compact list. Action label by state: "Vào bàn", "Xem bàn", "Xem ván".
- Forbidden: BoardRenderer in the lobby, per-move lobby traffic, hiding who is online behind a button only.

## Room desktop (#658, right dock)
Code: `client-v2/src/pages/room.tsx`, `room-dock.css`; detail: `docs/todo/U658-room-right-dock.md`.
- The board is centred in the space left of the dock and uses all the height below the nav; both gutters take the board background.
- Dock flush right, `--dock-w` about 30vw within 240–460px: score, seats with clocks, actions, Chat/Moves tabs, settings. Requests never cover the clocks.
- The player collapses it with › and restores it with ‹ or Esc. In a live game a 112px strip keeps the two clocks (Focus Mode); in a waiting room the whole dock hides.
- Forbidden: unmounting the clocks or the board on toggle; changing the phone layout from here.

## Bạn bè page (#370, S3 "Trò chuyện")
- Chosen 2026-11-13 from 8 mockups (`features/social-redesign/`). Style: vstyle-flat-material, messenger layout; no photo.
- Layout (desktop): one card, 3 panes — left 320px (title + search/add, online story strip 48px avatars with presence dot/ring, conversation list with challenges + requests pinned on a warning tint), centre thread (header with status + Xem ván / Thách đấu primary; bubbles; challenge + result cards inline; composer with sword icon + Gửi), right 280px profile (72px avatar, Elo / Đối đầu / Thắng tiles, last-5 chips). ≤1100px drops the profile pane; ≤860px list only, thread full screen above the tab bar.
- Presence colours: free --on #43a047, playing --busy #e08a1e (+ ring on the story avatar), watching --watch #3b82c4, offline = no dot.
- Names: one line, ellipsis, full name in `title`; every flex/grid ancestor `min-width:0`. Applies to every name on the page.
- Eye-flow: pinned items (what needs me) top-left → open thread centre → profile right (secondary).
- Forbidden: names wrapping to 2 lines, equal-weight boxes, emoji as icons, a separate challenge list outside the conversation list.

## Xếp hạng (#374, RK17 "Bục + Bảng điện tử")
- Style: vstyle-maximalism-expressive (one loud zone: the LED arena) + vstyle-motion-immersive (opening only). Picked 2026-11-14 from 13 mockups (RK1–8, RK10–13, merged RK17) in `features/rankings-redesign/`.
- Tokens: own `--led-*` / `--flap-*` / medal tokens in `client-v2/src/pages/rankings.css` (`.rk-page`), following Light/Dark (user 2026-11-14). Dark: night LED #0b0d0a, rank green #8bc34a (≥ 9:1), flaps #f4ffe0 on dark. Light: cream board #f3efe4/#fbf8f1, rank green #3d6418, white flaps with ink #1d2116.
- Type: Nunito 1000 digits (tabular), step numerals 48px (30px phone), row names 18px (16px phone).
- Motion: level `immersive` on first load only — 5 s choreography of ≤ 420 ms transform/opacity steps; 1×/session, skip on any input or "Bỏ qua", prefers-reduced-motion → final state; ticker marquee stops under reduced-motion.
- Layout: ticker → h1 + skip → chips/scope/search → arena (podium 2·1·3, then table rank ≥ 4) → pager → fixed "your rank" dock above the tab bar. Phone keeps # · name · rating (#330).
- Forbidden: delaying data for the animation; re-playing the intro on tab/page switches; motion on the board/stones.

## Hồ sơ (#403, PF7 "Sơ yếu kỳ thủ")
- Chosen 2026-11-16 from 7 mockups (`features/profile-redesign/`; the PF7 mockup file is gone, so the code is the reference: `client-v2/src/pages/profile.tsx`, `shared/css/profile.css`). Style: vstyle-minimalism-swiss (editorial CV sheet); no photo.
- Layout (desktop): one sheet max 1040px, 2 columns. Side 300px inverted (`--c-ink` bg, `--c-on-ink` text): avatar 148px, Liên hệ (@user, place, joined), Rating (3 variants: name left, number right, level bar, rank left + games right), Giải đố, Hội nhóm (name, role below, member count right). Main: name h1 uppercase, fact strip (Thể loại chính / Hạng / Rating / 7 ngày qua, labels above values, vertical rules), actions, 3px ink rule, then sections Giới thiệu → Số liệu (5 numbers + W/D/L bar) → Quá trình thi đấu → Thành tích → Ván gần đây (table).
- Phone (≤860px): side column becomes the top block (avatar 76px + name + rank tag, Liên hệ, 3 ratings in a row); Giải đố/Hội nhóm move below or hide per todo; table keeps Ngày, Đối thủ, Kết quả, ±.
- Tokens: reuse tokens.css; section headings 12–13px w900, sentence case (#519), with a hairline to the right; numbers Nunito 1000 tabular.
- Motion: subtle; sheet rise 600ms, level bars wipe 600ms (80ms stagger), W/D/L bar wipe; reduced motion → end state.
- Forbidden: the "A · B · C" pattern (middle-dot joined facts) anywhere on the page (user 2026-11-16) — use label/value pairs, two-sided rows, pills or separate lines; colour-only win/loss; more than one filled button; game history as tiles.

## Cài đặt › Hồ sơ (ui/settings-profile-bento)
- Chosen 2026-11-16 from 3 mockups (`features/settings-profile-redesign/`): SB "Ô xếp". Style: vstyle-bento-modular (tiles hold different kinds of settings; same-kind rows stay lists).
- Layout: avatar tile (span 4, brand tint) + Giới thiệu + Nơi ở; Riêng tư (3 switch rows) + Ai được liên hệ (3 radio groups: everyone/friends/nobody; friend = everyone/nobody); sticky save bar. Panel max 1040px; ≤860px single column, save bar above the tab bar.
- Rules from the user: no `A · B · C` strings; every button/div fill opaque (tints via color-mix on a solid surface).
- Motion: subtle; tile rise 240ms staggered 70ms, switch knob 240ms, segment colour 140ms; reduced motion → none.

## Bàn chơi phone clocks (#413, K1 "Bảng tỉ số trên")
- Chosen 2026-11-17 from 4 mockups (`features/room-clock-mobile/`, K0 = current). Problem: on phones my clock sat bottom-right under the thumb (user report: the hand covers the clock).
- Layout (≤768px): one scoreboard row right under the nav, 2 equal cells: opponent left (avatar 32px, name, "Đối thủ", time), me right mirrored (time, name, "Bạn", avatar). Bottom seat card removed on phones; board gains its height. Nothing time-critical below the board.
- Turn: the running cell is filled `--c-brand` + white text (not colour alone: also the filled shape); low time → `--c-error` fill, as now. Time 26px Nunito 800+ tabular.
- Spectators: same row, seat #2 left, seat #1 right (same order as the old top/bottom cards).
- Forbidden: any clock in the lower half on phones; names wrapping (ellipsis, `min-width:0`); the `A · B` pattern in cell labels.

## Hội nhóm (#446, CL4 "Hội quán")
- Chosen 2026-11-24 from 6 mockups (`features/club-redesign/`, source of truth `mockups/cl4-hoi-quan.html`). Style: vstyle-flat-material, messenger/server layout; one photo slot = the club's own banner (generated stone pattern on the club colour when none).
- Layout (desktop, both `pages/club.tsx` and `pages/clubs.tsx`): app shell under the nav, full height. Rail 76px (my clubs as 48px crests from `/api/clubs/mine`, active = squircle + left bar; then Khám phá and Tạo nhóm) → channel pane 250px (banner 120px with name + member count on a dark scrim, channel list, staff group: đơn-xin-vào with count, cài-đặt-nhóm, nhật-ký; my row at the bottom) → centre (header: channel name + short purpose + the one primary; stream; composer) → members pane 270px grouped Đang chơi / Online / Ngoại tuyến (staff: Chờ duyệt with approve/reject on top). ≤1180px drops the members pane; ≤860px: rail and channels become horizontal scrollers above the stream, composer above the tab bar.
- Channels map today's tabs: trò-chuyện (chat, members), sự-kiện, giải-đấu, xếp-hạng (weekly + rating board), thành-viên (table + role actions), staff channels = the old Quản lý panel split in three. Default channel: trò-chuyện for members, the join gate for visitors.
- Stream: pinned announcement first (club tint + megaphone), day separators, messages (40px avatar, name + role in club colour + time), system cards (icon tile + title + one action) between messages.
- Visitors: the centre shows a skeleton (never real messages: chat API is members-only) blurred behind a join card (crest 96px, name, description, 3 numbers, Tham gia / Xin vào).
- Discover (`pages/clubs.tsx`): same rail with Khám phá active; centre = title, search, filter chips, 3 featured banner cards, then one-line club rows (crest, name + description, members, action).
- Club colour: `--cc` from `club.color` (`--club-*`) for crest, tint and role text; role text uses the lightened `--cc-text` in dark mode (AA).
- Motion: subtle; message rise 240ms on arrival, crest corner morph 240ms on hover/active, hover lift on featured cards behind `(hover:hover)`; reduced motion → none.
- Controls (#474, CL4 shapes, softened 2026-11-25 "giao diện vẫn cứng"; scoped `.cl-hq` in club.css): buttons are tonal pills (ink 8% fill, 14% on hover, no ring), w700, press scale .96, 40px (`--sm` 36px, table row actions 32px, 44px ≤860px and beside fields); primary = brand fill + soft shadow; toggled = `aria-pressed` club tint; danger = error tint. Chips tonal pills, ink fill when selected. Fields filled, 12px radius, 44px, `--c-border-strong` edge (3:1), solid 2px brand ring on focus; a label sits 6px above its field, groups 14px apart; filter rows share one bottom edge (labels stacked above). A second text action in a row becomes an icon (event delete = trash). Composer tools are 40px icon buttons right of the input (Bình chọn = check-square), never text pills.
- Motion (#474): state changes 160ms, entrances 240ms, ease-out; channel panel fade + rise 6px, dialog fade + scale .97 via `@starting-style`, poll bar glides from the old share (registered `--pct`, WAAPI in renderPoll, 480ms), command hints pop; reduced motion → none.
- Copy: sentence case everywhere on the club pages (channel groups, form labels, table heads); no uppercase or letter-spacing on Vietnamese labels (user 2026-11-25).
- Forbidden: the "A · B · C" pattern, also as comma-joined facts in one line; names wrapping (ellipsis, `min-width:0` on every ancestor); real chat content shown to non-members; more than one filled button per screen; emoji as icons; all-caps labels.

## Widgets (shared across all pages)
- Specification: [features/widget-system/SPEC.md](features/widget-system/SPEC.md) · Living 6-theme gallery: [features/widget-system/gallery.html](features/widget-system/gallery.html) · Phase 1 inventory: [features/widget-system/INVENTORY.md](features/widget-system/INVENTORY.md).
- Shared control height scale: **32 / 40 / 48 px** (`--ctl-h-sm` / `--ctl-h-md` / `--ctl-h-lg`, rising to `44px` minimum touch target at `≤860px`) shared by buttons, inputs, selects, and segmented controls so controls in the same row align to the exact pixel.
- Shared stylesheet `client-v2/src/shared/css/components.css` (built strictly from `client-v2/src/shared/css/tokens.css`, no literal colours or radii) defines all 11 widget roles (`primary` / `secondary` / `ghost` / `danger` / `icon` variants) and all states (`default`, `hover`, `active`, `focus-visible`, `disabled`, `loading`, `error/invalid`) across all 6 themes (Arena, Zen, Bento × dark, light).
- Locked designs remain untouched: `BoardRenderer` / board canvas / stones, phone Home `#418` hero CTA & glass Tạo phòng, Rankings LED arena, and mobile room top scoreboard `#413`.

## Tournaments (Giải đấu, brief 2026-12-03, M4 Hành trình chosen 2026-12-03)
Code: `client-v2/src/pages/tournament.tsx` + `tournament.css`, `shared/css/tournaments-m4.css`. Out: `pages/tournament-match.tsx` (BoardRenderer locked). Work folder `features/tournaments-redesign/` (5 mockups, comparison `index.html`, audit `audit/audit.md`, open questions `planning.md`).

### Facts
- Site type and goal: game platform; on these screens: find a tournament worth joining, register in one step, see my next match and where I stand, follow the bracket.
- Audience: Vietnamese Caro players, casual to club level, about half on phones, mostly returning users.
- Brand words: fluid, light, airy, minimal, UX first (user), plus the site's nhanh, rõ ràng.
- Constraints: Arena tokens, green brand, dark and light, Nunito, Vietnamese diacritics, WCAG AA, no server change (data gaps listed in `planning.md`), no "A · B · C" joined facts and no comma-joined facts in one line, sentence case (`docs/knowledge/ui-ux/letter-case.md`).
- Content density: many records of one kind (list), heterogeneous facts (detail), tree data (bracket).
- Longevity: product (years).
- Hard filters applied: task-critical (the state's primary action inside the first screen at 375×812, below the 56px nav and above the 64px tab bar); accessibility (text 4.5:1, filled button vs its background 3:1, targets 44px at ≤860px and 24px elsewhere); language (Nunito covers vi, line-height ≥ 1.22 on headings for stacked marks); no colour-only status (`vpick-choosing-style` step 2); performance (no photos, no WebGL).

### The user's words made checkable
| Word | Check | Measured by |
|---|---|---|
| Fluid | reflow 360 to 1440, no horizontal scroll; gutter `clamp(16px, 1.2rem + 1.2vw, 40px)`, h1 `clamp(26px, 1.1rem + 1.6vw, 40px)` | `shoot.js` h-scroll at 360, 375, 1440 |
| Light and airy | one accent per view (brand green only; status by label + icon + position, never a second hue); flat surfaces, separation by `--soft` fills and hairlines, no card shadows | review |
| Minimal | one filled button per view (table in `diagram/state-primary-action.md`); rules, entrants, past rounds disclosed on demand | `shoot.js` primary detection |
| UX first | primary inside the first screen at 375×812; status readable in one glance | `shoot.js` `inFirstScreen` |

### Information hierarchy
- List: (1) my next match if any; (2) tournaments open for registration with start date, time control, seats left and Đăng ký; (3) running ones with live count; (4) finished, collapsed. Status is the grouping or a labelled pill, not a chip among equals (audit U5).
- Detail, not registered: name and status, then Đăng ký with seats left and the closing date, then the rules as label/value pairs (format, rounds, rule, time, board, scheduling window, tie-break, organizer), then description and entrants (collapsed).
- Detail, playing: my next match (opponent, agreed time, time left, round) with Sẵn sàng; then the bracket (DE) or standings (Swiss, RR); then rules. Spectators get Xem nhánh đấu as the primary and the bracket first.
- Organizer tools: one "Quản lý" control, never filled.
- Standings per direction (not drawn, Swiss/RR): M1 full table with tabular figures; M2 top-3 cards then list; M3 top-5 tile then sheet; M4 "quanh bạn" (2 above, 2 below) then the full table on demand; M5 table in the right pane beside the round list.

### Tokens
- Reuse: `--c-bg`, `--c-surface`, `--c-ink`, `--c-ink-2`, `--c-brand` (filled button: 4.9:1 white text dark, 4.98:1 light), `--c-brand-text`, `--c-border`, `--c-border-light`, `--c-border-strong` (control edges ≥ 3:1), `--c-focus` (3px ring), `--ctl-h-*` (40, 44 at ≤860px), `--dur-fast` 140ms, `--dur-base` 240ms, `--ease-out`.
- Add (page-scoped, opaque): `--soft` = `color-mix(--c-ink 6%, --c-surface)`, `--soft-2` = 10%, `--brand-soft` = `color-mix(--c-brand 16%, --c-surface)`; `--dur-step` 320ms and `--ease-in-out` cubic-bezier(.65, 0, .35, 1) for bracket advance only. Grounded in `vbase-color` (semantic roles, one accent) and `fe-web-animation` "Timing and easing".
- Never a filled brand button on `--brand-soft` (measured 2.9:1 in dark mode, M3 draft); use an outline tint instead.
- Type: Nunito; h1 clamp above w900; section h2 18 to 22px w800; labels 13px w700 `--c-ink-2`, sentence case, no tracking; numbers `tabular-nums`. At most three sizes per section (`vbase-typography`).
- Radius: buttons and pills 999px, tiles 20 to 24px, rows 14px.

### Motion (level: subtle)
| Moment | Trigger | Animation | Duration, easing | Reduced motion |
|---|---|---|---|---|
| List item enter | first render of the list only (not on filter change) | rise 8px + fade, stagger 40ms, max 8 items | `--dur-base`, `--ease-out` | no movement, items shown at once |
| Tab or view switch | segmented tab, filter chip, round pager | panel fade | `--dur-fast`, `--ease-out` | instant swap |
| Bracket advance | a result arrives (`pairings_patch`) or the round pager moves | winner name slides 12px into the next slot; connector to it turns brand | `--dur-step` 320ms, `--ease-in-out` | no slide, connector colour changes at once |
| Registration success | Đăng ký pressed and acked | button becomes "Đã đăng ký" with a scale .95 to 1 pop; seats meter grows from old to new value | pop `--dur-base`; meter 480ms `--ease-out` | text swap only, meter at final width |
| Sheet or dialog open (M3) | tile click | rise + fade | `--dur-base`, `--ease-out` | fade only |
- Transform and opacity only, never `transition: all`, nothing on the board or stones, no animation delays data (`fe-web-animation`, `vbase-depth-motion`). Hover effects behind `(hover: hover)`.

### Directions (5 mockups, `features/tournaments-redesign/mockups/`)
| | Style note | Structure | Why it fits | Main risk |
|---|---|---|---|---|
| M1 Sổ cái | vstyle-minimalism-swiss | Ledger | returning users compare many same-kind records; labelled columns scan fastest | can read as dry, Excel-like (the old Rankings complaint) |
| M2 Thẻ mời | vstyle-flat-material | Stacked sections | friendly date-block cards; primary in a thumb-reach sticky bar | cards compare worse than rows (`vstyle-bento-modular` "Do not use when"); sticky bar costs 76px |
| M3 Bảng điều khiển | vstyle-bento-modular | Bento | detail facts are heterogeneous; everything in one screen | eye jumps between tiles; full bracket is one more tap |
| M4 Hành trình | vstyle-handmade-organic (accent only: one inline SVG ink stroke) | Single column | me first: next match and check-in at the top, timeline of my path | spectators see the full bracket late; the hand-drawn accent must stay a single stroke |
| M5 Hai ngăn | vpick-page-structure "Sticky split" over vstyle-flat-material | Sticky split | best bracket following; desktop switches tournaments without losing context | phones lose the split; 64-player trees need zoom (not drawn) |

### Chosen
Style: vstyle-handmade-organic as an accent only (one inline SVG ink stroke), over a flat single column (max 760px).
Structure: Single column, me first (M4 Hành trình, `features/tournaments-redesign/mockups/m4-hanh-trinh.html`). Chosen by the user 2026-12-03.
Decided 2026-12-04 (#539 slice 3): "Toàn bộ nhánh đấu" uses M5's bracket canvas on desktop (≥ 1100px breaks out to ≤ 1240px; zoom/pan only when it overflows); phones keep one round behind a pager.

### Forbidden
- A second accent hue for status (orange "đã báo giờ", blue "ready"); status = label + icon + position.
- Filled organizer or destructive buttons; text-link-sized primary actions (audit U1).
- "A · B · C" or comma-joined facts; uppercase labels; names wrapping (ellipsis, `min-width: 0`).
- Card in card in card (audit U8); every past round expanded by default on phones (audit U7).
- Horizontal page scroll; a bracket in a horizontal scroller on phones without a visible round pager.

## Modals (#543, chosen 2026-12-04: direction A "Một cột phẳng")
Scope: every dialog/sheet (index, tournament, room, tournament-match, club, settings, social/profile). Brief + inventory + mockups: `features/modal-redesign/`. Spec: `features/widget-system/SPEC.md` §3.11; one source `client-v2/src/shared/css/components.css` §10, token `--ctl-r-modal`.
- One surface, flat (hairline + one shadow), no header divider; title 20px w800; sticky footer; one filled button per dialog; destructive = tonal error.
- Phone ≤860px: bottom sheet with a grip; footer = one 48px row, primary fills it.
- Choices = shared chips (tint + brand ring + ✓), wrapping, single-line labels; labels sentence case, no tracking.
- Start card over the board stays non-blocking. Club CL4 sheets keep their structure (surface, title, buttons harmonised).
- Forbidden: page CSS repainting a dialog surface; filled destructive buttons; inline colour styles on dialog buttons; two filled buttons in one dialog (create-room Lite: "Tạo nhanh" turns tonal once Advanced is open).
