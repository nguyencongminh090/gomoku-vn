'use strict';

const { randomBytes } = require('node:crypto');

// Like the live rooms, these belong to one server process. A restart invalidates
// outstanding tickets and grants, including any previously consumed tokens.
const tickets = new Map();
const grants = new Map();
const GRANT_MS = 10 * 60_000;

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

function consume(token, sessionId, route) {
  return matches(tickets, token, sessionId, route) && tickets.delete(token);
}

module.exports = {
  issueTicket: (sessionId, route) => issue(tickets, sessionId, route, 30_000),
  consume,
  issueGrant: sessionId => issue(grants, sessionId, null, GRANT_MS),
  hasGrant: (token, sessionId) => matches(grants, token, sessionId, null),
  GRANT_MS,
};
