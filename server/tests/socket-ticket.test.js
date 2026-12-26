'use strict';

jest.mock('../managers/SessionManager', () => ({
  getValidSession: id => id === 'dead' ? null : { sessionId: id, isGuest: true },
}));
const express = require('express');
const tickets = require('../socket/socket-ticket');
const router = require('../routes/socket-ticket');
const realFetch = global.fetch;
const env = process.env;
let server, url;
const success = { success: true, hostname: 'play.example', action: 'socket_ticket' };

beforeAll(async () => {
  process.env = {
    ...env,
    TURNSTILE_ENABLED: 'true',
    TURNSTILE_SITE_KEY: 'public',
    TURNSTILE_SECRET_KEY: 'secret',
    TURNSTILE_HOSTNAME: success.hostname,
  };
  const app = express();
  app.use(express.json(), router);
  server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  url = 'http://127.0.0.1:' + server.address().port;
});
beforeEach(() => {
  global.fetch = jest.fn(async () => Response.json(success));
});
afterAll(() => {
  process.env = env;
  global.fetch = realFetch;
  server.close();
});

const post = (body, session = 'guest', cookie = '') => realFetch(url, {
  method: 'POST', headers: { 'content-type': 'application/json', cookie: `gvn_session=${session}; ${cookie}` },
  body: JSON.stringify(body),
});

test('live session and supported route required before challenge or issuance', async () => {
  expect((await post({ route: 'cf' }, 'dead')).status).toBe(401);
  expect((await post({ route: 'other' })).status).toBe(400);
  const r = await post({ route: 'direct' });
  expect(r.status).toBe(403);
  expect(await r.json()).toEqual({ sitekey: 'public', action: 'socket_ticket' });
  expect(global.fetch).not.toHaveBeenCalled();
});

test.each([{ success: false }, { action: 'login' }, { hostname: 'other.example' }, { hostname: null }])(
  'rejects incorrect Siteverify result %j', async patch => {
    global.fetch.mockResolvedValueOnce(Response.json({ ...success, ...patch }));
    const r = await post({ route: 'cf', response: 'proof' });
    expect(r.status).toBe(403);
    expect(r.headers.has('set-cookie')).toBe(false);
  });

test('fails closed during provider outage or missing configuration', async () => {
  global.fetch.mockRejectedValueOnce(new Error('offline'));
  expect((await post({ route: 'cf', response: 'proof' })).status).toBe(503);
  delete process.env.TURNSTILE_SECRET_KEY;
  try { expect((await post({ route: 'cf' })).status).toBe(503); }
  finally { process.env.TURNSTILE_SECRET_KEY = 'secret'; }
});

test('grant supports reconnect and fallback only for this session, tickets are single-use', async () => {
  const first = await post({ route: 'direct', response: 'proof' });
  expect(first.headers.get('cache-control')).toBe('no-store');
  const cookie = first.headers.get('set-cookie');
  expect(cookie).toMatch(/HttpOnly/);
  const grant = cookie.split(';')[0];
  const { ticket } = await first.json();
  expect(tickets.consume(ticket, 'other', 'direct')).toBe(false);
  expect(tickets.consume(ticket, 'guest', 'cf')).toBe(false);
  expect(tickets.consume(ticket, 'guest', 'direct')).toBe(true);
  expect(tickets.consume(ticket, 'guest', 'direct')).toBe(false);
  expect((await post({ route: 'cf' }, 'other', grant)).status).toBe(403);
  const second = await post({ route: 'cf' }, 'guest', grant);
  const fresh = (await second.json()).ticket;
  expect(tickets.consume(fresh, 'guest', 'cf')).toBe(true);
  expect(global.fetch).toHaveBeenCalledTimes(1);
  expect(global.fetch.mock.calls[0][1].body.get('secret')).toBe('secret');
});

test('grant and unused ticket expire at their respective deadlines', () => {
  const now = jest.spyOn(Date, 'now').mockReturnValue(0);
  try {
    const ticket = tickets.issueTicket('a', 'cf');
    const grant = tickets.issueGrant('a');
    now.mockReturnValue(30000);
    expect(tickets.consume(ticket, 'a', 'cf')).toBe(false);
    expect(tickets.hasGrant(grant, 'a')).toBe(true);
    now.mockReturnValue(tickets.GRANT_MS);
    expect(tickets.hasGrant(grant, 'a')).toBe(false);
  } finally { now.mockRestore(); }
});

describe('#728 resume ticket', () => {
  let now;
  beforeEach(() => { now = jest.spyOn(Date, 'now').mockReturnValue(0); });
  afterEach(() => { now.mockRestore(); });

  test('good for as long as its socket lives, then RESUME_MS after the close', () => {
    const [kept, late] = [tickets.issueResume('r1', 'cf'), tickets.issueResume('r1', 'cf')];
    now.mockReturnValue(6 * 3600_000); // a socket open for hours
    tickets.expireResume(kept);
    tickets.expireResume(late);
    now.mockReturnValue(6 * 3600_000 + tickets.RESUME_MS - 1);
    expect(tickets.consume(kept, 'r1', 'cf')).toBe(true);
    now.mockReturnValue(6 * 3600_000 + tickets.RESUME_MS);
    expect(tickets.consume(late, 'r1', 'cf')).toBe(false);
  });

  test('single use, bound to its session and route; closing the old socket does not revive a used one', () => {
    const ticket = tickets.issueResume('r2', 'direct');
    expect(tickets.consume(ticket, 'other', 'direct')).toBe(false);
    expect(tickets.consume(ticket, 'r2', 'cf')).toBe(false);
    expect(tickets.consume(ticket, 'r2', 'direct')).toBe(true);
    tickets.expireResume(ticket);
    expect(tickets.consume(ticket, 'r2', 'direct')).toBe(false);
  });

  test('capped per session and minute; another session is not affected', () => {
    jest.useFakeTimers({ doNotFake: ['Date'] });
    try {
      for (let i = 0; i < tickets.RESUME_PER_MIN; i++) expect(tickets.issueResume('r3', 'cf')).toEqual(expect.any(String));
      expect(tickets.issueResume('r3', 'cf')).toBeNull();
      expect(tickets.issueResume('r4', 'cf')).toEqual(expect.any(String));
      jest.advanceTimersByTime(60_000);
      expect(tickets.issueResume('r3', 'cf')).toEqual(expect.any(String));
    } finally { jest.useRealTimers(); }
  });
});

test('rate limit applies before Siteverify, separately per session', async () => {
  for (let i = 0; i < 60; i++) expect((await post({ route: 'cf' }, 'busy')).status).toBe(403);
  expect((await post({ route: 'cf', response: 'proof' }, 'busy')).status).toBe(429);
  expect(global.fetch).not.toHaveBeenCalled();
  expect((await post({ route: 'cf' }, 'other')).status).toBe(403);
});

test('issues ticket without Turnstile when TURNSTILE_ENABLED is off (default)', async () => {
  const prevEnv = { ...process.env };
  delete process.env.TURNSTILE_ENABLED;
  try {
    // Works with TURNSTILE_* keys still set (just toggle off)
    expect((await post({ route: 'cf' }, 'dead')).status).toBe(401);
    expect((await post({ route: 'other' }, 'off-sess')).status).toBe(400);
    const r1 = await post({ route: 'cf' }, 'off-sess');
    expect(r1.status).toBe(200);
    expect(r1.headers.has('set-cookie')).toBe(false);
    const { ticket: t1 } = await r1.json();
    expect(tickets.consume(t1, 'off-sess', 'cf')).toBe(true);
    expect(tickets.consume(t1, 'off-sess', 'cf')).toBe(false);

    // Works with TURNSTILE_ENABLED=false and TURNSTILE_* keys absent
    process.env.TURNSTILE_ENABLED = 'false';
    delete process.env.TURNSTILE_SITE_KEY;
    delete process.env.TURNSTILE_SECRET_KEY;
    delete process.env.TURNSTILE_HOSTNAME;
    const r2 = await post({ route: 'direct' }, 'off-sess');
    expect(r2.status).toBe(200);
    const { ticket: t2 } = await r2.json();
    expect(tickets.consume(t2, 'off-sess', 'direct')).toBe(true);
    expect(global.fetch).not.toHaveBeenCalled();
  } finally {
    process.env = prevEnv;
  }
});
