'use strict';

/**
 * auth.js — Authentication middleware.
 *
 * verifyToken(req, res, next)  — Express middleware: verifies a session cookie,
 *   attaches req.user on success.
 *
 * verifySocketToken(socket, next) — Socket.io middleware: checks Origin, then
 *   resolves the session cookie to an identity and attaches socket.user.
 *
 * Since TODO.md #68 identity comes from a row in the `sessions` table, not
 * from a signed token the client carries. That is what makes logout and
 * session:kicked actually end a session instead of merely closing a socket.
 */

const tickets = require('../socket/socket-ticket');
const logger = require('../utils/logger');
const { clientInfoFromSocket } = require('../utils/geo');
const sessionManager = require('../managers/SessionManager');
const { readSessionIdFromHeader } = require('../utils/session-cookie');
const directRoute = require('../socket/direct-route');

// ---------------------------------------------------------------------------
// Express middleware
// ---------------------------------------------------------------------------

/**
 * Verifies the session cookie and attaches the identity to req.user.
 * Responds 401 if there is no valid session.
 *
 * Mounted behind the /api Origin guard.
 */
function verifyToken(req, res, next) {
  const sessionId = readSessionIdFromHeader(req.headers.cookie);
  const session = sessionId ? sessionManager.getValidSession(sessionId) : null;

  if (!session) {
    return res.status(401).json({ error: 'Cần đăng nhập để thực hiện thao tác này.', code: 'AUTH_REQUIRED' });
  }

  req.user = session;
  next();
}

// ---------------------------------------------------------------------------
// Socket.io middleware
// ---------------------------------------------------------------------------

/**
 * Reject a handshake whose Origin is not ours — CSWSH defence.
 *
 * This became necessary the moment the credential moved into a cookie. While
 * the token lived in localStorage, a hostile page simply could not read it, so
 * it could not open a socket as the victim. A cookie, by contrast, the browser
 * attaches on its own.
 *
 * Socket.IO's `cors` option does NOT cover this: browsers do not apply CORS to
 * WebSocket connections at all, so a cors config that looks restrictive still
 * lets a cross-site WebSocket handshake through.
 *
 * Requests with no Origin header (native clients, curl, the load-test harness
 * in scripts/) are allowed: Origin is a browser-supplied header, and its
 * absence means no browser is being tricked into anything. The session cookie
 * still has to be valid regardless.
 */
function isAllowedOrigin(origin) {
  if (!origin) return true; // non-browser client — see comment above

  const configured = process.env.CORS_ORIGIN;
  if (configured) {
    return configured.split(',').map(o => o.trim()).filter(Boolean).includes(origin);
  }

  // No explicit allow-list configured. In production that is a
  // misconfiguration we refuse to paper over; in development the app is
  // served from localhost on an arbitrary port, so accept loopback only.
  if (process.env.NODE_ENV === 'production') return false;
  try {
    const { hostname } = new URL(origin);
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || hostname === '::1';
  } catch {
    return false; // unparseable Origin — not something a real browser sends
  }
}

/**
 * Resolves the session cookie sent with the handshake and attaches the
 * identity to socket.user. Calls next(new Error(...)) to reject.
 */
function verifySocketToken(socket, next) {
  const { ip, geo } = clientInfoFromSocket(socket);
  const origin = socket.handshake.headers && socket.handshake.headers.origin;
  if (!isAllowedOrigin(origin)) {
    logger.warn('[Auth] Socket handshake rejected: bad origin', { origin, ip, geo });
    return next(new Error('AUTH_ORIGIN'));
  }

  const cfg = directRoute.readConfig();
  const direct = cfg.enabled && directRoute.isDirectRequest(socket.request, cfg.port);
  const { headers, auth, query } = socket.handshake;
  // The engine already consumed the direct ticket. Claim the resolved
  // credential once, even if a client reopens "/" on the same transport.
  const credential = direct && socket.request.gvnDirect;
  if (direct) delete socket.request.gvnDirect;
  const id = direct ? credential?.sessionId : readSessionIdFromHeader(headers?.cookie);
  const session = id && sessionManager.getValidSession(id);
  if (!session) return next(new Error(direct ? 'AUTH_TICKET' : id ? 'AUTH_INVALID' : 'AUTH_REQUIRED'));
  if (!direct && !tickets.consume(query?.gvn_t, id, 'cf')) return next(new Error('AUTH_TICKET'));

  if (typeof auth?.roomPage !== 'boolean') logger.warn('[Auth] Missing roomPage', { ip });
  socket.user = session;
  socket.sessionId = session.sessionId;
  socket.ticketVerified = true;
  if (direct) {
    socket.data.route = 'direct';
    if (credential.country) headers['cf-ipcountry'] = credential.country;
  }
  sessionManager.touchSession(session.sessionId);
  if (!session.isGuest && session.userId) {
    const info = direct ? clientInfoFromSocket(socket) : { ip, geo };
    sessionManager.recordUserIp(session.userId, info.ip, info.geo);
  }
  next();
}

module.exports = { verifyToken, verifySocketToken, isAllowedOrigin };
