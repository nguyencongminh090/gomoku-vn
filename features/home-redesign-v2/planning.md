# Home redesign v2 (desktop ≥861px): planning + HANDOFF

Links: [prompt](prompt.md) · [user_story](user_story.md) · mockups `c1-san-khau.html`, `c2-thu-mot-nuoc.html`, `c3-nam-chuong.html` · `shots/` · `shots/report.json`
Status 2026-12-11: **C2 round 2 APPROVED by owner ("Approve"); handed off. Next session: implement #623, then #622.** Nothing in `client/`, `client-v2/`, `server/`, `DESIGN.md` changed. No commit (folder untracked).

## Settled facts (do not re-check)
- Rooms route = `/#rooms` (`client-v2/src/nav.tsx`, home.tsx `rooms = !!user && hash==='#rooms'`). Signed out, `/#rooms` renders the landing again → "Vào chơi" must be `asGuest({ path: '/#rooms' })` (guest login, then navigate), not a plain link.
- `/api/home` (server/routes/home.js): `live` ≤3 (thumb 9×7 crop, `last` index only, no move order), `tournaments` ≤5 (name, format, status, playerCount, registered; no date/capacity), `stats {online, playing, searching}`, `news`, `learn {total, solved}`. Signed-out visitors get no socket (home.tsx returns early without user) → landing is poll-only (60 s).
- Teaser data: Học/Giải đấu = already in /api/home; Xếp hạng top 3 = client fetch `GET /api/rankings`; Hội nhóm = client fetch `GET /api/clubs`; C1 zero-live puzzle = needs a puzzle source (`/api/puzzles` exists; "puzzle of the day" pick not verified). No server change needed for any concept as drawn.
- `stats.searching`, `queue`, `queueEta` die with quick match: no concept shows them.
- `board.js` is already in the v2 entry chunk (`client-v2/dist/assets/index-*.js` contains `boardprefschange`) → a hero BoardRenderer adds ≈0 JS. Default board look for a first visit is **paper (X/O)**; mockups pin paper for signed-out shots, stone for signed-in (`?look=` overrides).
- Rejected earlier (don't repeat): C2-luxe stones-as-links, m6 3D ring, m7 page-as-playable-tile-grid, dark lamp hero. "Hero stays dark in light mode" is overturned by this prompt.
- No WebGL / three.js in any concept (not needed; LCP = server-rendered h1 text).

## Concepts (all light-first, Nunito only, site tokens, real nav CSS from the v2 bundle)
| | Idea | First screen | Scroll | Zero live games |
|---|---|---|---|---|
| C1 Sân khấu ván đấu | data-forward split hero | h1 + ink stroke, Vào chơi, counts left; stage card right: busiest live game large (MiniBoard), next two as rows, "Mở bàn của bạn" | "Ngoài bàn cờ": 4 cards (Học, Giải đấu, Xếp hạng, Hội nhóm) with Codex spot art + real-data teaser; signed-out intro (pitch + rule guides) | stage becomes "Thế cờ hôm nay": playable puzzle on the real BoardRenderer (answer I8 = x8,y7) |
| C2 Thử một nước | play-forward | h1, Vào chơi left; practice board (real BoardRenderer, 15×15) vs a ~2 KB local bot, centre ping hint; after 8 moves or game end Vào chơi rings twice (leads the eye) | live strip (3 cards) → "Sau ván đầu tiên": zig-zag path of 4 numbered stones with spot art, scroll-drawn line (`animation-timeline: view()`) | live strip becomes one dashed line + "Mở bàn" |
| C3 Năm chương | scroll storytelling | h1, Vào chơi, counts, 5-chapter chips left; pinned board card right playing a labelled sample game ("Ván mẫu") | 5 chapters (Phòng, Học, Xếp hạng, Giải đấu, Hội nhóm) advance the pinned board (moves 5/13/17/21/24), finale "Năm quân liền" win line + Vào chơi; board card shows Vào chơi once the hero's button is off screen | chapter 1 shows dashed empty line + "Mở bàn"; the story still carries the page |

## Measured so far (tools/shoot.js → shots/report.json)
- C1, C2 full run (1280/1440/1920 × in/out light, dark, live0, EN, reduced motion): horizontal overflow 0, h1 = 1 everywhere, console errors/404 0, min text contrast 4.9 (dark brand button) / 4.98 (light), Vào chơi in first screen in every unscrolled shot, reduced motion → 0 running animations.
- C3: same full run after the stage-CTA edit (18 runs, overflow 0, h1 1, errors 0, min 4.9). `c3-in-light-1440-ch3.png` shows the board card's Vào chơi; scrolled shots have no hero button by design.
- Added weight (gzip): kit common.css+common.js 7.7 KB; C1 5.7 KB, C2 7.1 KB, C3 5.7 KB (mockup code, string-built, production Preact would differ); spot art 4 × WebP lossless = 60 KB total, lazy, below the fold (not LCP).
- Contrast is measured on solid backgrounds only; text over images: none in these concepts.

## Review round 2026-12-11 (session 2): done
- Reviewed 1280/1920/EN/dark/live0/ch/end shots. Fixed: C3 chapter chips squeezed at 1920 (grid → flex-wrap, dot `flex:none`, tighter padding: one row at 1440); C2/C3 h1 broke to 3 lines at 1920 (`--hr-max` 1400px at ≥1600px); dark black side markers invisible (lit-stone gradient + edge ring, common.css). Reshot all three: 48 runs, overflow 0, h1 1, errors 0, min contrast 4.9.
- `index.html` = comparison page (numbers + side-by-side shots + recommendation C1). `c3-in-light-1440-end.png` has one filled button.
- Follow-up recorded: #622 `docs/todo/F622-retire-quick-match.md` (trap: `PRESETS` imported from MatchQueue by ChallengeService/ClubService).
- **Waiting on owner: pick C1/C2/C3.** Then: design-workflow next stage (ui/<style> branch off dev, Preact port in client-v2), #622 after.

## Round 2: owner picked C2 (2026-12-11)
- Owner: "Tôi nghiêng về hướng c2", then option B: first screen fits one viewport exactly, scroll down slide by slide with motion/morph; "chỉ replay + thay bàn cờ bằng bàn cờ 3D"; new friendly, natural slogan (Codex may generate options).
- Agreed points: hero board never empty; no hero "Đăng nhập" (nav has it), one filled button per screen; leave the eye on Vào chơi; h1 two lines at 1440; hide "0 ván đang chơi". Moot with replay: bot end card, bot strength, board keyboard play.
- Design: slide 1 = copy + CSS-3D wood slab (real BoardRenderer SVG on the face, 0 KB, no WebGL) replaying the sample game, pointer tilt; slide 2 = live strip, the board morphs (FLIP on scroll) into the first live card (zero live: into an empty "Mở bàn" slot); slide 3 = "Năm quân liền": Học, Xếp hạng, Giải đấu, Hội nhóm are stones 1-4 on one line, stone 5 = Vào chơi; slide 4 = about (signed out).
- Hero replay pins the stone (wood) look for everyone, though a first visit's room board defaults to paper X/O.
- Old C2 kept as `c2v1-thu-mot-nuoc.html` (bot version), not reshot.
- Copy from Codex (`codex exec`, 2026-12-11): h1 in "{name} ơi, làm một ván nhé?" (B1); lead in "Ghé Phòng xem hôm nay có ai muốn đánh cùng bạn." (C1, "phòng chờ" → Phòng); lead out "Có vài phút rảnh? Ghé vào làm một ván, miễn phí và chẳng cần cài gì." (A2 + A1).
- Measured (shoot.js c2, `?frame=17`): 26 runs, slide-1 fit 17/17 incl. 1366×650 and 1536×730, h1 2 lines (1 at 1280 in / EN), overflow 0, errors 0, min contrast 4.9, reduced motion 0 running; C2 8.5 KB gz + kit 7.9 KB. Bot-version shots moved to `shots/c2v1/`.
- Owner approved the design 2026-12-11 with two fixes, done: new Clubs spot (Codex, variant B); 3D board grid lines dropped out under tilt/morph (crispEdges 1px lines resampled) → `.c2-face` grid antialiased + no will-change on `.c2-fly` (mockup CSS only, board.js untouched; carry into the Preact port).
- HANDOFF 2026-12-11: implementation = #623 `docs/todo/F623-home-desktop-c2-slides.md` (branch ui/home-c2-slides off dev); quick-match removal = #622. Nothing committed: TODO.md (#622, #623 lines), docs/todo/F622 + F623, features/home-redesign-v2/ are uncommitted on dev.
- (was) Next: design-workflow implementation stage (ui/<style> branch off dev, Preact port in client-v2 home); #622 after.

## Implementation #623 (2026-12-11, branch ui/home-c2-slides, uncommitted)
- Code: `client-v2/src/pages/home-c2.{tsx,css}` (desktop only, `home.tsx` picks it by `matchMedia('(min-width: 861px)')`; no matchMedia = phone), spots in `client-v2/src/assets/home/` (Vite-hashed), strings `home2.*` in `texts.ts`, SSR slide 1 in `server/v2/shell.js landingHtml`. home-lamp.js/css no longer loaded (`.hl-*` phone nodes hidden in home.css).
- Deviations from the mockup: (1) nav: owner chose the mockup's sticky nav (2026-12-11). The real nav did not stick: main.css `body { overflow-x: hidden }` makes body a scroll container (#215, fixed for body.pl only). Desktop home now clips body overflow-x and makes `#pl-shell` sticky (home-c2.css, ≥861px); slides = 100svh-56, slide 2 lands under the nav; (2) compact "Ván của bạn" resume row (max 2) + latest news line in slide 1, only when present (owner OK); (4) ≤1100px compact slide 3 (owner OK); (3) SSR: the one h1 is slide 1's, the intro title is an h2 that the phone render turns into its h1 (below the fold); slide 4 (`C2About`) renders in the intro's place so Preact reuses that node (root-level leftovers are not removed by render).
- Real-app shots `shots/impl/` (tools/shoot-real.js, seed-live.js, extra.js; throwaway DB, 3 live games seeded per batch): after the sticky-nav change, live 3 = 22 runs (in/out × 1280, 1366×650, 1440, 1536×730, 1920, dark, EN, reduced motion, morph mid, slide 2, slide 3 dark), every run 3 cards; live 0 = 10 runs (`live0-*`). Unscrolled fit 20/20 (+6 mid-width, +3 resume), h1 = 1 and 2 lines (1 in EN signed in), overflow 0, console errors 0, min contrast 4.9, reduced motion 0 running animations (1 otherwise = the scroll-cue bob).
- extra.js: 861-1100px (900×800, 1024×768, 1100×700, in/out) fit + no overflow; slide 3 got a ≤1100px compact rule (fifth button wrapped at 900). Resume row + news with a seated room at 1366×650/1280/1440: fit (copy column 470px). Guest-login error line: contrast OK light/dark. Tab order: Vào chơi, news, scroll cue (board face `inert`, was focusable). Phone 390 unchanged (`phone-*.png`).

## Not checked
861–1279px widths, real phone (out of scope), keyboard order on C2 board / C3 chips, screen reader, Safari/Firefox, LCP on a real connection, Vietnamese vs English line breaks beyond the two EN shots, C2 bot strength (casual by design).

## Assets
`assets/clubs.webp` = `clubs-b.webp` (round 2 redraw, owner request; old one `clubs-v1.webp`, rejected variant `clubs-a.webp`). `assets/{learn,tournaments,rankings,clubs}.webp`: generated by Codex `image_gen` (built-in tool) from `prompts/spots.md`, 2026-12-11; ours to use, no third-party license.
`shots/current/`: today's v2 Home and sibling pages (empty scratch DB), style reference.
