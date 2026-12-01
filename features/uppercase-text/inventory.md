# Uppercase inventory — 2026-12-02 (branch ui/widget-system)

Scan: `rg 'text-transform:\s*uppercase' client` (tests excluded) = **56 rules / 16 CSS files**;
JS `toUpperCase()` on display text; all-caps string literals in `client/*.html` + `client/js/**`
(scanner: ≥2 words, ≥60 % all-caps) → only `rankings.js:178`. So the problem is **CSS-driven**:
the Vietnamese source strings are sentence case and CSS shouts them.
Related: [user_story](user_story.md) · [planning](planning.md) · [policy](diagram/case-policy.md) · [flow](diagram/uml_diagram/refactor-flow.md)

Why it hurts here: Vietnamese caps stack tone marks above the cap height (Ầ Ẫ Ỗ Ữ) → clipping
risk at tight line-height, lower word-shape legibility; plus letter-spacing .08–.2em on many rules.
Knowledge: `docs/knowledge/ui-ux/webx-i18n-l10n.md` (test all-caps, stacked marks);
SKILLS_TREE `ux-ui-copy` (pick ONE case style per site; sentence case = fewest edge cases).

## K — keep (not prose) · 7
| file:line | selector | text |
|---|---|---|
| shell.css:282 | `.join-code__input` | room code |
| shell.css:428 | `.hq-code__box` | room code cells |
| profile.css:38 | `.pprov::first-letter` | capitalises 1st letter only (sentence case helper) |
| main.css:389 | `.lang-switch` | VI / EN |
| room.css:144 | `.players-vs` | VS |
| room.css:273 | `.slot-card__role` | CP |
| main.css:314 | `.topnav__badge` | short badge (settings-panel.js:303) — verify text |

## H — high severity: names, page titles, buttons · 3 CSS + 1 JS
| file:line | selector | text / why |
|---|---|---|
| profile.css:59 | `.pf-top h1` | **player's display name** forced caps, 36–60px w1000 — alters user data |
| rankings.js:178 | `displayName.toUpperCase()` | ticker names — same data issue, JS-side |
| rankings.css:38 | `.rk-page .pintro h1` | page title, up to 48px |
| game.css:209 | `.btn-game` | every in-room action button |

## P — multi-word Vietnamese headings / eyebrows / labels (core overuse) · 30
| file:line | selector | sample text |
|---|---|---|
| shell.css:424 | `.hq-or` | "hoặc vào phòng bằng mã" (5 words) |
| shell.css:383 | `.hch__title` | `home.ch_title` |
| shell.css:447 | `.hq-board__top` | "Bảng quán cờ" |
| lobby-zen.css:115 | `.zen-hero__eyebrow` | "Sảnh chờ" |
| login.css:102 | `.brand-eyebrow` | "Phiên bản Web" |
| login.css:428 | `.divider span` | "hoặc" (1 word — low) |
| lobby.css:497 | `.setting-label` | "Kích thước bàn", "Giờ thi đấu" |
| lobby.css:1041 | `.live-matches-panel__header` | "Trận đang diễn ra" |
| lobby.css:347 | `.rule-tag` | rule name tag (short — verify) |
| room.css:180 | `.slot-card__label` | slot label |
| room.css:346 | `.score-panel__title` | "Các cặp trước", "Bảng điểm" |
| room.css:410 | `.settings-panel .setting-label` | settings labels |
| room-arena.css:115 | `.rmenu__head` | "Đi tới" |
| room-arena.css:746 | `.scorecard__title` | "Bảng điểm", "Tỉ số" |
| settings-panel.css:77 | `.gset-group__title` | settings group titles |
| platform.css:141 | `.pform label, .pform__label` | every platform form label |
| platform.css:262 | `.pcrop__zoomrow` | avatar crop zoom row |
| platform.css:292 | `.pboard__label` | board settings labels |
| platform.css:331 | `.pchal__label` | challenge modal labels, "Luật đặc biệt" |
| platform.css:422 | `.ptile__h` | settings tile headings (h2) |
| profile.css:28 | `.pf-h3` | "Giải đố", "Hội nhóm", "Liên hệ" (ls .2em) |
| profile.css:76 | `.pf-h2` | "Biểu đồ rating", "Đối đầu" (ls .2em) |
| social.css:66 | `.sc-h3` | "Đã gửi lời mời" |
| rooms-h.css:70 | `.vgroup` | "Chưa có hạng {rule}" |
| tournament.css:43 | `.manage-menu__title` | "Loại người chơi" |
| tournament.css:160 | `.round-group__title` | "Chung kết tổng" |
| tournament.css:194 | `.organizer-tools__label` | organizer tools |
| puzzles.css:304 | `.pz-eyebrow` | "Học" |
| puzzles.css:61 | `.pz-filter__label` | filter labels |
| rankings.css:111 | `.rk-dock__lbl` | LED dock labels (retro style — maybe intentional) |

## T — table headers / stat & small labels · 16
| file:line | selector |
|---|---|
| platform.css:57 / 80 / 112 / 277 | `.pstats dt` · `.ptbl th` · `.pcard span` · `.ptable th` |
| profile.css:64 / 84 / 99 | `.pf-facts dt` · `.pf-nums dt` · `.pf-tbl th` |
| room.css:363 | `.score-table th` |
| tournament.css:97 / 139 / 204 / 285 / 301 / 362 | standings th · cross-table th · `.bracket-round__label` · `.bracket__col-title` ("Vòng 1") · `.podium__label` · `.team-builder__field label` |
| puzzles.css:156 / 172 | admin `#us-detail h3` · `.ri-sec__h` |

Total: K 7 + H 3 + P 30 + T 16 = 56 CSS rules, + 1 JS. P includes 3 low/verify rows (divider, rule-tag, rk-dock).
