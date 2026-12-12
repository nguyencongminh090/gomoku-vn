# Anti auto-play bot — research (size L, design only, NOT authorized to implement)
Status: research 2026-12-12. Nothing built. Next step = owner picks layers (see §4), then `planning.md`.

## 0. Core limit
The client is attacker-controlled: the server can never *prove* a human clicked. Goal = raise cost + detect statistically + route to staff review.
Constraints: `FairPlayPresence` posture = "signal to read, never an automatic penalty"; Rapfi story = bot games never feed the integrity graph; store per-game summaries only (privacy), like `game_presence`.

## 1. Attack surface (how a bot connects)
| Class | How | Seen in repo | Server sees |
|---|---|---|---|
| a. Headless socket client | login `/api/auth/*` (or `/guest`), reuse session, `socket.io-client`, listen `game:moved2`, emit `game:move2` | `scripts/bot-tournament.js`, `bot-swiss-auto.js` do exactly this (greedy/random pick, `--delay`) | valid session only |
| b. Userscript / extension in the real page | reads board / hooks socket, drives the real client | — | identical to human on the wire |
| c. Human relays engine moves | 2nd device/tab runs Rapfi etc. | — | nothing technical |
| d. Screen-read + mouse automation | OCR + synthetic clicks | — | nothing at protocol/DOM level |

Gates today (all passed by a human-speed bot): session check in `SocketHandler` io.use; flood cap 50 ev/s; `event-rate-limit.js` bucket `move` 10 burst / 4 per s; `authLimiter` on `/api/auth`; `GameEngine.makeMove` validates legality only. `payload.crtt` is client-supplied → never a trust input.

## 2. Evidence already available
- Move `timestamp` is **server-set** (`GameEngine.js:257` `Date.now()`), stored per move (`moves-codec.js`, delta varint). So **think-time per move already exists for every saved game** — trustworthy, retroactive, no client change.
- `FairPlayPresence` (`game_presence`, 90 d): away count/ms, `awayOwnTurnMs`, disconnects — weak evidence for (c).
- `RatingIntegrityService` = collusion graph (different problem; do not mix).

## 3. Defences by class
| Layer | Stops | Cost / risk |
|---|---|---|
| L1 Turnstile at register / guest / ranked-queue join (skill `cloudflare-api:turnstile-spin`) | a (mass accounts) | low; guests need it most |
| L2 Socket provenance: real page sends `auth.roomPage`, presence/visibility, `net:ping`, transport-stats; missing = signal | a (lazy bots) | forgeable by a careful bot; signal only |
| L3 Per-move input evidence (pointer down→up, dwell, jitter summary sent with move) | a, some b | forgeable; privacy; client work |
| L4 Think-time statistics on stored timestamps: variance, near-constant delay (`--delay` bots), no speed-up in forced/obvious moves, no tilt, fast-move streaks | a, b, partly c/d | needs baseline from human games; false positives (premoves, tutorials) |
| L5 Away-on-own-turn + focus patterns (`awayOwnTurnMs`) | c | tab focus spoofable; already weak-signal |
| L6 Engine-agreement rate vs Rapfi (server-side analysis) | b, c, d (only real defence) | **depends on #407 (Rapfi, deferred, flag off)**; CPU |
| L7 Staff review queue + soft actions (unrated flag, rating hold) — no auto-ban | all | needs admin tab (extend integrity tab) |

## 4. Recommendation (to confirm with owner)
Phase 1 (cheap, no deps): L4 offline report from existing `moves` timestamps + L2 counters → admin review list; L1 Turnstile on guest/register.
Phase 2: L3 only if Phase 1 shows (a)/(b) abuse. Phase 3: L6 after Rapfi lands.
First measurable step: run L4 on prod DB read-only (as in integrity diagnosis) to see the human baseline before choosing thresholds.

## 5. Open questions
1. Are guests allowed in rated games? (biggest hole for a)
2. Accept soft action (unrated hold) pending review?
3. Outside grounding (lichess/chess.com statistical methods) not yet fetched — ask `agy` before writing thresholds.

## 6. Scope narrowed by owner (2026-12-12): wire-level only
Only block (a) headless socket emit of `game:move2`/`tmatch:move2` and (a') reading the board from `game:moved2`/`game:init` etc. Behavioural layers (L4-L7) are later, out of scope here.
Honest limit: stops (a) only. A userscript in the real page (b) and screen-reading (d) see/produce the same traffic as a human.

| Option | Idea | Stops | Cost | Weakness |
|---|---|---|---|---|
| W1 Page-bound socket ticket | handshake must present a one-time ticket minted only by the real page load (after Turnstile); reuse `direct-route.js` ticket machinery if it fits | raw `socket.io-client` that only has a cookie | low-med | bot can fetch the ticket by solving/farming Turnstile or driving a real browser |
| W2 Per-move proof | server sends a per-turn nonce in the state frame; move must return `proof=f(nonce,x,y,moveId)` computed by obfuscated JS/WASM that rotates each deploy | bots that don't run the client code | med | Node bot can run/reverse the blob once; rotation forces rework (arms race) |
| W3 Keyed wire encoding | permute/mask coords in `MovedCodec` frames with a per-session key delivered inside the rotating client blob | casual readers of the socket | low | not secrecy; any client that holds the key decodes |
| W4 Provenance signals | require/score `auth.roomPage`, `net:ping`, visibility events; Origin/UA checks | lazy bots | very low | all spoofable; use as signal, not block |

Cheapest first cut: W4 (signal only) + W1. Add W2 if raw bots persist. W3 only as a bonus on top of W2. Don't claim secrecy of board data: the client must render it.
Open: is the `direct` route (non-CF) a bypass for W1? Check `direct-route.js` before designing.

## 7. Outside review of §6 (agy = Gemini 4 Neon High; codex = gpt-6.2-astra, 6.3-astra rejected by this ChatGPT account on first try)
Agree (both): W3 poor ROI (resync/room:joined/spectator paths send full plaintext boards; per-session keys also break the single `io.to(room)` fan-out); W4 signal only; W1 is the best first move **if Turnstile gates ticket minting**.
Repo holes to close first (agy, to be verified against code before acting):
- `direct-route.js`: `routeCookieMiddleware` mints `gvn_sock` on any `Accept: text/html` GET; `gvn_dt` is a 24 h sliding cookie; direct host bypasses Cloudflare → a W1 check must cover BOTH listeners and direct-cookie reconnects; `_usedNonces` resets on restart.
- Legacy move events still accepted: `game:move` (GameHandler:83), `tmatch:move` (TournamentMatchHandler:~887), `swap2_place` → any check goes inside each shared `onMove`.
- `isAllowedOrigin` permits a missing `Origin`; `verifySocketToken` still accepts legacy `auth.token` JWT (sessionId null → skips tab-cap/revocation).
- Board reads outside `game:moved2`: `game:init`, `tmatch:init`, `game:resync`, `room:joined`, `game:swap2_state`, spectator join → admission must gate these too.
Differences: agy ranks W2 (rotating WASM HMAC, bound to socketId|moveCount|x|y|moveId) as step 4, only if bots farm Turnstile; codex says W2 only as replay protection (opaque per-turn token consumed atomically with the move; retry returns cached ack), rotating JS/WASM adds upkeep while the proof stays executable by any client.
JA3/JA4: Cloudflare exposes it only with Enterprise Bot Management; shared fingerprints make hard blocks unreliable → use only as a signal at ticket issuance; WAF stops inspecting after the WS upgrade succeeds. Rate-limit ticket issuance.
Merged order: (1) close repo holes (legacy events, missing Origin, legacy JWT) (2) Turnstile single-use socket ticket on CF + direct, fresh ticket per reconnect (3) per-turn token for replay protection (4) rotating WASM proof only if raw bots persist. Skip W3.

## 8. Verified against code (2026-12-12)
| Claim | Verdict | Evidence |
|---|---|---|
| Missing `Origin` allowed | TRUE, intentional | `middleware/auth.js:76` `if (!origin) return true` (non-browser clients; session cookie still required). Spoofable anyway → closing it blocks only lazy clients; low value. |
| Legacy JWT `auth.token` accepted | TRUE but narrow | `auth.js:161-183`, only when NO session cookie; needs a JWT signed with `JWT_SECRET`. No `jwt.sign` for sessions found in `server/` (only engine LeaseManager) → only pre-#68 tokens still valid. Remove when the migration window is over; not a bot path today. |
| Legacy `game:move` / `tmatch:move` accepted | TRUE | `GameHandler.js:83`, `TournamentMatchHandler.js:893`; both call the same `onMove` as `*2`, all in the `move` rate bucket (`event-rate-limit.js:38-39`). One check in `onMove` covers both. |
| `game:swap2_place` bypasses `*2` checks | TRUE (separate handler) | `GameHandler.js:272`, own `onValidated` handler; also needs the gate. |
| `gvn_sock` nonce minted on "any" GET | PARTLY | `direct-route.js:219-232`: only document-like GET (`isDocumentRequest`) **with a valid session cookie AND CF country in `cfg.countries`**, via CF. So a bot that logged in over `/api/auth` can fetch it with one GET + `Accept: text/html`. The nonce proves a session, not a browser. |
| `gvn_dt` 24 h sliding | TRUE | `directCookieHeaders` reissues on every direct handshake (ttl `cfg.ttlMs`); nonce store `_usedNonces` is in-memory (resets on restart, bounded by 60 s TTL). |
| Turnstile exists in repo | FALSE | no hit in `server/` or `client/` → W1 needs Turnstile built from scratch (skill `cloudflare-api:turnstile-spin`). |
| Board reads beyond `game:moved2` | TRUE | `game:resync` (GameHandler:258), `game:swap2_state` (:303/346/535/829), plus init/room:joined (not re-read here). |

Conclusion: the repo has NO page-bound proof today; the only "ticket" (`gvn_sock` nonce) is obtainable with HTTP + a session cookie. W1 therefore needs a new Turnstile-verified `POST /api/socket-ticket`, consumed in the shared auth path for BOTH CF (`verifySocketToken` cookie branch) and direct (`engineMiddleware`), and re-issued on reconnect. Closing Origin/legacy-JWT is hygiene, not defence. Gate points for any per-move check: `GameHandler.onMove`, `TournamentMatchHandler.onMove`, `game:swap2_place`.
