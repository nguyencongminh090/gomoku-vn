'use strict';

const { randomBytes } = require('node:crypto');

// Like the live rooms, these belong to one server process. A restart invalidates
// outstanding tickets and grants, including any previously consumed tokens.
const tickets = new Map();
const grants = new Map();
const GRANT_MS = 10 * 60_000;
const RESUME_MS = 2 * 60_000;
const RESUME_PER_MIN = 20;
const RESUME_MAX_AGE_MS = 60 * 60_000; // #734: how long one Turnstile pass lasts a chain of resumed connections
const resumes = new Map(); // sessionId → resume tickets issued in the open minute
const resumeUntil = new Map(); // sessionId → RESUME_MAX_AGE_MS after its last Turnstile pass

function turnstileEnabled() {
  return process.env.TURNSTILE_ENABLED === '1' || process.env.TURNSTILE_ENABLED === 'true';
}

function issue(store, sessionId, route, ttl) {
  const token = randomBytes(32).toString('base64url');
  store.set(token, { sessionId, route, expires: Date.now() + ttl });
  setTimeout(() => store.delete(token), ttl).unref();
  return token;
}

function matches(store, token, sessionId, route) {
  const entry = store.get(token);
  return !!entry && entry.sessionId === sessionId && entry.route === route && Date.now() < entry.expires;
}

/** The route calls this only after a passed challenge. Reusing the grant does not come here, so it extends nothing. */
function issueGrant(sessionId) {
  const until = Date.now() + RESUME_MAX_AGE_MS;
  resumeUntil.set(sessionId, until);
  setTimeout(() => { if (resumeUntil.get(sessionId) === until) resumeUntil.delete(sessionId); }, RESUME_MAX_AGE_MS).unref();
  return issue(grants, sessionId, null, GRANT_MS);
}

function consume(token, sessionId, route) {
  return matches(tickets, token, sessionId, route) && tickets.delete(token);
}

/**
 * #728: a ticket handed over the live, admitted socket, so the first reconnect after a drop needs no HTTP request.
 * Same single use and session + route binding. It has no expiry while its socket lives (the client may notice a dead
 * path before the server does) and RESUME_MS after `expireResume`, called when that socket closes: long enough for a
 * phone that looked at another app.
 * null = this session reconnects too often, or (#734, Turnstile on) passed its last challenge RESUME_MAX_AGE_MS ago or
 * more: its client goes back to POST /api/socket-ticket and that route's limits and challenge. The age is checked here
 * only, never in `consume`: a ticket its socket already holds still opens one connection.
 */
function issueResume(sessionId, route) {
  if (turnstileEnabled() && Date.now() >= (resumeUntil.get(sessionId) || 0)) return null;
  const n = resumes.get(sessionId) || 0;
  if (n >= RESUME_PER_MIN) return null;
  if (!n) setTimeout(() => resumes.delete(sessionId), 60_000).unref();
  resumes.set(sessionId, n + 1);
  const token = randomBytes(32).toString('base64url');
  tickets.set(token, { sessionId, route, expires: Infinity });
  return token;
}

function expireResume(token) {
  const entry = tickets.get(token);
  if (!entry) return; // already used, or none was issued
  entry.expires = Date.now() + RESUME_MS;
  setTimeout(() => tickets.delete(token), RESUME_MS).unref();
}

module.exports = {
  issueTicket: (sessionId, route) => issue(tickets, sessionId, route, 30_000),
  issueResume,
  expireResume,
  consume,
  issueGrant,
  turnstileEnabled,
  hasGrant: (token, sessionId) => matches(grants, token, sessionId, null),
  GRANT_MS,
  RESUME_MS,
  RESUME_PER_MIN,
  RESUME_MAX_AGE_MS,
};
