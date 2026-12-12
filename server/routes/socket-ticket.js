'use strict';

const router = require('express').Router();
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const { getClientIpFromReq } = require('../utils/get-client-ip');
const { baseCookieOptions, parseCookies } = require('../utils/session-cookie');
const { verifyToken } = require('../middleware/auth');
const tickets = require('../socket/socket-ticket');

const ACTION = 'socket_ticket';
const COOKIE = 'gvn_socket_grant';

function turnstileEnabled() {
  return process.env.TURNSTILE_ENABLED === '1' || process.env.TURNSTILE_ENABLED === 'true';
}

async function verify(response, secret, hostname) {
  if (typeof response !== 'string' || !response || response.length > 2048) return false;
  const result = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST', body: new URLSearchParams({ secret, response }),
    signal: AbortSignal.timeout(5000),
  });
  if (!result.ok) throw new Error('Siteverify unavailable');
  const data = await result.json();
  return data.success === true && data.hostname === hostname && data.action === ACTION;
}

router.post('/', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
}, rateLimit({
  windowMs: 60_000, limit: 600,
  keyGenerator: req => ipKeyGenerator(getClientIpFromReq(req) || ''),
}), verifyToken, rateLimit({
  windowMs: 60_000, limit: 60, keyGenerator: req => req.user.sessionId,
}), async (req, res) => {
  const { route, response } = req.body || {};
  if (route !== 'cf' && route !== 'direct') return res.sendStatus(400);
  const { sessionId } = req.user;
  if (turnstileEnabled()) {
    const grant = parseCookies(req.headers.cookie)[COOKIE];
    if (!tickets.hasGrant(grant, sessionId)) {
      const { TURNSTILE_SITE_KEY: sitekey, TURNSTILE_SECRET_KEY: secret, TURNSTILE_HOSTNAME: hostname } = process.env;
      if (!sitekey || !secret || !hostname) return res.sendStatus(503);
      if (response === undefined) return res.status(403).json({ sitekey, action: ACTION });
      try {
        if (!await verify(response, secret, hostname)) return res.sendStatus(403);
      } catch {
        return res.sendStatus(503);
      }
      res.cookie(COOKIE, tickets.issueGrant(sessionId), {
        ...baseCookieOptions(req, '/api/socket-ticket'), maxAge: tickets.GRANT_MS,
      });
    }
  }
  return res.json({ ticket: tickets.issueTicket(sessionId, route) });
});

module.exports = router;
