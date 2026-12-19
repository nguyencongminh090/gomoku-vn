# Accuracy by request
2026-12-15 · Owner decision. **On production since 2026-12-15 (7e46acd9).** Supersedes member access in [P5](p5-access-release.md), client-only results and the public source offer.

## Decision
- Only the owner runs the engine. Members press a button to request a check. The finished result appears on their side.
- The owner's changes to Rapfi stay private. GPL-3.0 §0 and §2 allow private use. Only results leave the owner's browser. Never send the WASM to another person, including other admins, without its source.
- Phase 1: the owner runs checks on the site with their own account. The existing WASM Worker computes on the owner's computer, so the VPS does no search.
- Later, only if asked: a local runner that connects through an API.

## Access
`role = admin` is too wide: production has three admin accounts. Use an explicit list of user IDs, `ENGINE_OWNER_IDS`, for leases, engine files, the queue and saving results. Empty list = nobody. Owner decision 2026-12-15: list the production accounts that hold the Admin role at deploy. Later admins are not added automatically. This covers `accuracy` and `analysis` (Lab).

| Identity | Request, see own result | Run, queue, decline |
|---|---|---|
| Guest | No | No |
| Member, moderator, admin | Yes | No |
| Listed owner account | Yes | Yes |

## Flow
1. A member opens a public completed game and presses "Request Accuracy Check". Same eligibility as today: known rule, not Renju, valid replay.
2. One check per game and replay. Further requesters join the pending check, or get the finished result at once.
3. The owner sees the queue in the admin page, oldest first, and opens the replay to run it. The owner picks the preset.
4. `analyze()` already produces every reading on the server. Collect them on the lease and save after the last ply. The browser uploads nothing.
5. Requesters get a notification that links to the replay. The panel shows the saved result with the existing graphs and scoring.

## Storage (migration 036)
- `accuracy_checks`: game, source, replay ID, status (`pending`, `done`, `declined`), mode, preset, scoring version, build, readings JSON, times. Unique on game + source + replay ID.
- `accuracy_requests`: check, user, time. Unique on check + user. Deleted with the account.

## Limits
- Three pending requests per member. A cancelled or failed run leaves the check pending.
- Current v2 reports are advisory. A score alone cannot establish cheating or justify a rating change or sanction. The owner clarified the [cheating detection goal](accuracy-fair-play.md) on 2026-12-17.

## Removed
`/source/accuracy/`, its config and test, and the legal text and source link in the panel. Nothing is distributed, so no offer is needed.

## Verify
Other admins and members get 403 for leases and files. Request, dedupe, limit, run, save, notify and view work in a browser. Guests see no button. A failed run saves nothing.

Run 2026-12-15 with build 72b5777a56c7 in Chromium: `node tools/accuracy-request-check.js` (whole flow, 1280 and 390 px,
another admin refused, engine files reached the owner only) and the two `accuracy-browser-check.js` modes. Not checked:
Firefox, WebKit, a real phone.
