# B734 — Resume tickets let a session reconnect forever on one Turnstile pass
**Status:** ✅ FIXED 2026-12-26 — `fix/734-resume-challenge-age` off `dev`; maximum age 1 hour (`RESUME_MAX_AGE_MS`), no per-IP limit
**Area:** `server/socket/socket-ticket.js` `issueResume`, `server/routes/socket-ticket.js`, `server/socket/SocketHandler.js`
**From:** commit security review of 97ca2663, 2026-12-26   **Depends:** #728

## Problem
Each admitted socket gets a ticket for its next connection, and that connection gets another. A signed-in client that passed Turnstile once is not
asked again after the 10-minute grant. Bounded today by single use, session + route binding, 20 per session and minute, and the tab cap.

## Scope
1. Remember when the session last passed Turnstile and carry that time unchanged through resumed connections.
2. Past a maximum age `issueResume` returns null, so the client goes back to `POST /api/socket-ticket`.
3. Decide whether resume tickets also count against a per-IP limit.

## Don't
- Do not put an expiry on a ticket while its socket lives: the client may notice a dead path before the server does (#728).

## Traps
- Turnstile is off on production on purpose (owner, temporary): nothing is bypassed there now.

## Done when
- A test: with Turnstile on, a chain of resumes older than the maximum age gets no new ticket; with it off, nothing changes.
