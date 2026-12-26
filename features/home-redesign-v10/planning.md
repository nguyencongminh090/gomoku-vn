# Home X plan

[Stories](user_story.md) / [Compare](index.html) / [State](diagram/state.md) / [Sequence](diagram/uml_diagram/entry.md)

Status 2026-12-26: **the owner picked A.** Built as [#724](../../docs/todo/U724-home-desktop-still.md). Read as a new direction: rounds VIII and IX told stories, this brief asks for restraint. Round VI showed that a wordmark and a button alone hide the features, so all of them stay visible here.
**Sample data:** all names, games, ratings, clubs, tournaments, and 37 online. Read from production: 5,392 games, 83 ranked players, 0 online at the time.

| | A. Tĩnh vật (`still.html`) | B. Kỳ phổ (`kifu.html`) |
|---|---|---|
| h1 | Cộng đồng cờ Caro trực tuyến / The online Gomoku community | Nền tảng thi đấu cờ Caro trực tuyến / The online platform for competitive Gomoku |
| Signature | a rendered board that shares the page ground; the fifth stone has the colour of Vào chơi | the latest game as a printed record, winning five in green |
| Online count | beside Vào chơi | first of three figures under the banner |
| Features | four crossed panels | register of five rows, with the rule sets explained |
| About | band in the accent colour | plain, under a strong rule |
| Type | Source Serif 4 titles, Nunito text | Nunito only |
| Structure (`vpick-page-structure`) | stacked sections | ledger |
| Added weight | picture 22 to 56 KB, font 63 KB | none |

**Relation to round VIII.** A is the restrained form of "Bốn quân trên bàn", which the owner picked then: words left, tilted board right, the fifth stone in the accent. Its scroll story is gone.
**Online count.** Production is often empty and a member counts as one. From 10 people the count leads; from 1 to 9 the completed games lead and the count is secondary; at 0 only the games are shown (`hero-writing-and-staging.md`). The threshold is `D.crowd`. **As built (#724): 3 people, the owner's figure; the mockup keeps 10.**

## Colour
| Role | Pantone name | Screen value |
|---|---|---|
| A ground | 11-4201 Cloud Dancer | `#F0EEE9` |
| A accent | 19-5230 Forest Biome, close to the logo's `#09554F` | `#194B46` |
| B accent | 18-0135 Treetop, close to the site green | `#476A30` |

Names: pantone.com colour finder. Hex: hextoral.com and others, screen approximations, not official values. All other tones are mixed from these, not Pantone colours.

## Picture (A)
Own render, `tools/render.cjs` then `tools/pack.cjs` (20 s, no outside asset, no licence). Five in a row (four black, one jade), four ivory. The plane's bare colour equals the page ground, so it needs no frame. Changing the ground colour means rendering again.

## Checks
`node tools/check.cjs`: 120 pages (6 sizes from 861 to 1920, light/dark, 5 states), contrast measured on real pixels, keyboard, console. `node tools/shots.cjs`: pictures. Chromium only, on files; not Firefox, Safari or the real app. Skins zen and bento not drawn.

## Before building
1. Needs the owner's OK in `DESIGN.md`: for A a second typeface, a page palette that also tints the nav, a new desktop Home picture; for B stones drawn as a diagram, not by BoardRenderer.
2. `/api/home` has no rankings, clubs or totals. They exist as separate public endpoints: three to four more requests, or one small aggregate (backend, own item).
3. B shows the latest finished game: only one that ended in five, skip players with `hide_history`, allow 19x19 and walls or portals.
4. h1, intro and links also live in `server/v2/shell.js` (#549, #613, #614). The h1 keeps the Caro/Gomoku phrase.
5. Today the About part is shown to signed-out visitors only. The mockups show it to members too.
6. Zero tournaments or clubs: leave that part's sample out and keep its text and link.

Known: B at 861 x 700 with both resume lines puts the figures just below the first screen; clear from 1024 x 768. If B is picked, move the online count beside Vào chơi there.
