# P5 access and source distribution

2026-12-14 · Owner decisions and implementation proposals against P4 `7d2896ca`. [Planning](planning.md) · [Stories](user_story.md) · [Lease states](diagram/state.md) · [Job sequence](diagram/uml_diagram/sequence-engine-job.md)

## Owner constraints

Keep client WASM and Express behind the existing Tunnel. Keep leases disabled. No release, server search or #407. The server decides who can download, which jobs it issues, their inputs and deadlines. Results remain advisory. A modified browser can ignore stop, run different positions or keep a copy. Protocol secrecy cannot make offline execution revocable.

## P4 observations

- `server/index.js` wires analysis at startup. `EngineHandler` checks the flag on grant and denies unregistered purposes. `server/v2/engine-access.js` checks live play, lab or saved game and job ownership. It has no engine permission check. The live-game sweep runs every second.
- `LeaseManager` binds a socket to a lease. Download token expiry (10 min), ready timeout (90 s) and idle timeout (30 min) are distinct. Activity can extend idle time. Disconnect, release and replacement end the lease.
- `server/routes/engine-files.js` checks HMAC and live lease. The route accepts any file in either variant of the current build without verifying the session. A browser can reuse a private immutable response for a year without contacting Express.
- `server/utils/roles.js` has no engine permissions. Missing users and unknown roles resolve to member. Reject guests and require an existing unlocked account with a recognized role.

## Approved access and product scope

[Accuracy Check](planning.md) is a Normal feature available to all signed-in account holders for every public completed game once released. This supersedes the restricted pilot for Accuracy. Keep Lab internal. #1 and #3 remain Pro placeholders. Hint and puzzle verification stay disabled.

| Identity | Accuracy Check | Internal lab | Deferred features |
|---|---|---|---|
| Valid guest session | Deny | Deny | Deny |
| Member or moderator | Allow | Explicit lab grant only | Deny |
| Admin | Allow | Allow | Deny |
| Invalid session or missing, locked or unrecognized account | Deny | Deny | Deny |

A guest session cannot authorize a lease, download or job. Preserve the live human game restriction across tabs, rooms and tournaments. Normal access to Accuracy does not grant unrestricted engine access.

Proposed policy keys are `engine.accuracy` and `engine.lab`. Validate public visibility and completion server-side. Scope Accuracy to the selected game, budget mode and preset. The server sets the selected time or node limit for each analyzed move. Reject arbitrary positions, raw analysis and Lab requests under this lease.

## Approved download policy

Use `Cache-Control: private, no-store` and fetch with `cache: 'no-store'`. Bypass shared caches and service workers. Use a fresh URL for the whole build because previously cached immutable responses may survive. Keep modules and bytes in memory only for the active lease, including Worker recovery. On lease end abort downloads, ignore late callbacks, terminate Workers, revoke object URLs and release references. Require a fresh download for a new lease.

## Proposed lifecycle

1. Use one server policy for HTTP and sockets. Check flag, valid session, valid non-guest account, workflow permission, live play and resource eligibility. Reject on lookup failure. Check cheap limits before game reads. Recheck after asynchronous work before granting.
2. Bind the lease to user, server-side session, socket, purpose, target, build and selected variant. Require the same live session cookie plus header token on every file request, including HEAD and range requests. Allow shared dependencies only through the issued manifest. Keep tokens out of URLs and logs.
3. Apply the approved download policy above.
4. Recheck at ready, job start and before returning results. Match events to the active socket, lease and job. Reject stale output. Check expiry at use time. Propose a 30 min absolute cap with fresh authorization on renewal. Check the cap against long Accuracy runs.
5. Revoke on logout, replacement session, lock, permission loss, live play, shutdown of access, disconnect, takeover or expiry. Invalidate first, cancel work, send engine:end and discard late results. Keep a sweep as backup. Reconnect requires a new grant. Already delivered bytes cannot be recalled.

## Proposed abuse controls and verification

Measure whole Accuracy runs separately from internal searches. The P4 analysis preset and proposed 30 job starts/minute are unsuitable as fixed Accuracy defaults. Test one active run per viewer, bounded server-issued batches and the selected preset. Meter starts and download bytes across reconnects. Account for mobile retries and shared networks before setting limits. Avoid per-event DB polling.

Before activation test each matrix cell via direct socket and HTTP requests. Cover guest denial, members checking other players’ public games, private or unfinished targets, logout to guest with a saved local result, different sessions of one user, wrong variant, warm cache after logout, revoked token, simultaneous takeover, role change mid-job, tournament start, late completion, reconnect quota, slow loads and both builds. Confirm no shared cache hits through the Tunnel in an authorized test environment. Log reason codes and counts without credentials.

## Approved GPLv3 distribution plan

Treat browser delivery as conveyance. Under [GPLv3 §§1, 4–6, 10](https://gcc.gnu.org/onlinedocs/libstdc%2B%2B/manual/appendix_gpl.html), offer equivalent source access alongside the download at no extra charge (§6d). Preserve notices, include the license and mark changes and dates. Service permissions must not impose extra restrictions on recipients' GPL rights to run, modify or redistribute copies.

Provide a public, versioned corresponding source archive linked beside the WASM download, independent of lease expiry. Verify access and matching versions before release. Publication and activation remain separate steps.

- Archive exact MINT-P inputs for both builds, changes, build/install scripts, flags, toolchain versions, required interfaces, configuration and dependencies. Match [#406](../../docs/todo/F406-engine-wasm-rebuild.md) and [libgomo hashes](../../tools/libgomo-spike/SOURCE.md). Record artifact hashes and test a clean rebuild.
- PyGomo root LICENSE at 151bf43 is MIT. Preserve copyright and permission notices. Verify dependency licenses and redistribution rights for the embedded model and data separately.
- Review whether the Worker, glue, profile, libgomo and other client code form a combined work with Rapfi. The old separate-process analysis does not settle this. Confirm corresponding source scope and license compatibility before distribution. Keep release blocked if unresolved.

Basis — [project sessions](../../docs/knowledge/auth-session-oauth.md), [session lifecycle](../../docs/knowledge/authn-sessions-cookies.md), [OWASP authorization](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html).
