# B708 — Club chat: an edit to a message past the first 200 loaded can be lost
**Status:** ✅ CLOSED 2026-12-24 — not a bug (owner agreed); see Finding below, no code changed
**Area:** client-v2/src/club-chat.tsx (`fetchChat`)
**From:** agent note on #702, 2026-12-24   **Depends:** —

## Problem
A tick asks about `list.slice(0, 200)`, the oldest loaded rows, but always stores the new `rev`. With 201+ rows loaded, an edit
to a newer row is not in the reply, and the next tick asks only for later revisions, so the old text stays until a reload.
A deleted newer row is only late: the server keeps 200 rows (`CHAT_KEEP`) and reports the trimmed oldest ones as removed, so
the list shrinks and the next tick covers it. Found by code reading (client and server); not reproduced.

## Scope
1. Reproduce: 201 rows, an edit to the last one, two ticks (client-v2/tests/club-guards.test.tsx).
2. Do not store the new `rev` when the tick did not ask about every loaded row.

## Don't
- Do not send the newest 200 instead: the trimmed oldest rows would then never be reported as removed.
- Do not raise the 200 cap: the ids travel in the query string and the server cuts at `CHAT_KEEP`.

## Done when
- The edit shows after the next tick; with 200 rows or fewer nothing changes.

## Finding 2026-12-24 (no code changed)
The client cannot hold more than 200 rows, so `list.slice(0, 200)` is always every loaded row. `insertMessage` (ClubService.js) is the
only insert and trims to `CHAT_KEEP` in the same transaction; each `after=` tick returns the new rows and `removed` together; `before=`
only adds rows the server still has. 201 rows need a fake server that returns more than the real one ever does.
