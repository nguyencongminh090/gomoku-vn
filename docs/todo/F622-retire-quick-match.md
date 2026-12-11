# F622 — Retire quick match (client, phone, guest flow, server queue)
**Status:** ✅ DONE 2026-12-11 (branch feature/retire-quick-match, not committed/deployed)
**Result:** server queue, v2 + v1 UI, lamp, presence "searching", dead strings/CSS removed; PRESETS → `server/managers/clock-presets.js`; cached clients' `match:*` events are ignored (kept test). Kept: matchmade room code (→ #629); `searching` in engine-manager is the engine's own state. npm test 6980 + v2 327 green; real browser 390/1440 on both clients (temp DB).
**Area:** client-v2/src/pages/{home-screen.tsx,home.tsx,home.css,home-challenge.tsx}, client/js/{home-lamp.js,lobby-home.js,lobby-entry.js}, client/css/home-lamp.css, server/managers/MatchQueue.js, server/socket/handlers/MatchHandler.js, server/contracts/match.js, server/routes/home.js, server/v2/shell.js, tests
**From:** features/home-redesign-v2 (prompt.md product decision, 2026-12-11)   **Depends:** the chosen home-redesign-v2 concept (desktop home is rebuilt there)

## Problem
Owner decision: matchmaking is removed; the primary action is "Vào chơi" → Phòng (`/#rooms`). Quick match still lives in the phone home, the signed-out guest flow, the lamp script, `/api/home`, `home:stats` and the server queue.

## Scope
1. Client v2: drop the quick-match chips / `QmPick` / queue UI from `home-screen.tsx` (phone layout included), `startQuickMatch` from `home.tsx`; "Thách đấu" leaves the home.
2. Guest flow: `asGuest('play')` → `asGuest({ path: '/#rooms' })` (signed out, `/#rooms` renders the landing, so guest login must come first).
3. Remove `home-lamp.js` + `home-lamp.css` from the home (lamp targets the quick-match button).
4. Server: `/api/home` drops `queue`/`queueEta`; `home:stats` drops `searching`; retire `MatchHandler` socket events and `MatchQueue`.
5. `server/v2/shell.js landingHtml`: mirror the new landing first screen (one h1, crawlable intro, no quick-match markup).
6. Tests: update/remove lobby-home, home-lamp, public-landing, `MatchQueue.test.js`, contracts-lobby-room-match, v2-root, SocketHandler cases that hit the queue.
7. `node scripts/cache-bust.js --write` for any `client/` edit.

## Don't
- Don't touch board/stone rendering, rooms, challenges-by-link inside rooms, or tournament auto-queue (#561) beyond what imports the queue.
- Don't change the phone layout beyond removing quick-match pieces.

## Traps
- `PRESETS` is exported from `MatchQueue.js` and imported by `ChallengeService.js:25` and `ClubService.js:21`: move it to its own module first, or deleting the queue breaks challenges and clubs.
- `routes/home.js:180-183` lazy-requires `MatchHandler` for counts/ETA; remove the call, not only the handler.
- Old clients cached on phones may still emit queue events after deploy: server must ignore them quietly (no crash, no error toast).

## Why this way
One removal item instead of hiding the UI: dead server paths and stale tests cost every later change. Keeping the queue "just in case" was rejected by the owner.

## Done when
- No `quickMatch`/`MatchQueue`/`MatchHandler`/`searching` references left outside fix-log/archives (`rg`).
- Signed-out "Vào chơi" → guest login → `/#rooms` (jsdom test + real-browser pass); phone home has no quick-match UI.
- `npm test` green; cache-bust check OK.
