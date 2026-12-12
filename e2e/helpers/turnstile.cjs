// Preload only on an isolated local e2e server. Exercise the real ticket
// endpoint, grant cookie, transport, and reconnect logic without live keys.
if (process.env.NODE_ENV !== 'test' || !process.env.GOMOKU_DB_PATH || !process.env.PORT) {
  throw new Error('Turnstile fixture requires an isolated test server');
}
process.env.TURNSTILE_ENABLED = 'true';
process.env.TURNSTILE_SITE_KEY = 'local-fixture';
process.env.TURNSTILE_SECRET_KEY = 'local-secret';
process.env.TURNSTILE_HOSTNAME = 'localhost';
const realFetch = global.fetch;
global.fetch = (url, opts) => {
  if (url !== 'https://challenges.cloudflare.com/turnstile/v0/siteverify') return realFetch(url, opts);
  return Promise.resolve(Response.json({
    success: opts.body.get('response') === 'local-response' && opts.body.get('secret') === 'local-secret',
    hostname: 'localhost', action: 'socket_ticket',
  }));
};
