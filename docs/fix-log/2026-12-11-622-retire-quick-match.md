# 2026-12-11 22:49 — #622 retire quick match
**Prompt:** "do #622"
**Why:** owner decision (features/home-redesign-v2): no matchmaking; primary action is "Vào chơi" → Phòng.
**Done:** server queue + `match:*` events, v2 and v1 UI, home "Thách đấu" picker, lamp, `/api/home` queue fields.
`PRESETS` → `server/managers/clock-presets.js`. Branch `feature/retire-quick-match`; `?v=` rewritten.
**Beyond the item's scope:** presence "searching" state (queue was its only source), Playfair fonts + oak photos
(lamp only), dead CSS/i18n keys, rules-guide "Quick Match" sentence, new v1 key `home.play`.
**Left on purpose:** matchmade room code, its comments and `err.match_*` strings (item says don't touch rooms;
restored rooms may carry the flag) → #629. `searching` in engine-manager is the engine's own state.
**Caught in browser pass:** v1 button showed the raw key `home2.play` (v2-only string); kept test added.
**Verification:** `npm test` 6981, client-v2 vitest 327; real browser 390/1440 on v2 and v1 (temp DB): no console
errors, no overflow, no quick-match nodes. NOT run: e2e suite, real phone, Safari/Firefox; cached old clients
covered only by the socket test.
