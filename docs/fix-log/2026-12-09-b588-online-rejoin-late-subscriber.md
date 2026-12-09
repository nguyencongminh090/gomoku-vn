# 2026-12-09 10:58 — #588 correction: the flake was a real product race, fixed in state.js (test-only workaround reverted)
## Prompt
hmm... fix it?
## Root cause
`_diffOnlineUsers` diffs live vs the per-io baseline. A user who leaves and rejoins inside one debounce window is unchanged against the baseline, so a socket that subscribed in between (snapshot without them) never got `joined`.
## Fix
server/socket/state.js: `sendOnlineSnapshot` records baseline users absent from the sent page in `_onlineSnapshotMissing` (only while a flush is pending); the next diff re-sends them in `joined`, then clears the set. Idempotent for other clients. The earlier test-only sleep in multi-tab.test.js was reverted. Branch fix/588-online-rejoin-late-subscriber.
## Verification
New test in online-users-delta.test.js fails without the fix, passes with it. multi-tab.test.js 79/79 twice under 8 CPU burners, with no sleep workaround. Not verified: 5 full `npm test` runs, real browser.
