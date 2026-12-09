// @ts-check
'use strict';

/**
 * health.js — liveness/readiness probes + loopback-only metrics listener (#526).
 *
 *   GET /healthz → 200 {"status":"ok"}             process is up (public, no auth, no data)
 *   GET /readyz  → 200 {"status":"ok"} | 503        DB answers `SELECT 1`
 *
 * Probes must check the JSON body, not only the status: the SPA catch-all answers any unknown
 * path with login.html + 200, and Cloudflare error pages are HTML too.
 *
 * Metrics are NOT on the public app: behind cloudflared/Caddy every request arrives from loopback,
 * so an IP check would expose them. They get their own server bound to 127.0.0.1:METRICS_PORT,
 * a port the tunnel never routes to; read it over ssh (`curl -s localhost:<port>/metrics`).
 */

const express = require('express');
const http = require('http');

function noStore(res) { res.setHeader('Cache-Control', 'no-store'); }

/** @param {{db: {prepare: Function}}} deps */
function createHealthRouter({ db }) {
  const router = express.Router();
  router.get('/healthz', (req, res) => {
    noStore(res);
    res.json({ status: 'ok' });
  });
  router.get('/readyz', (req, res) => {
    noStore(res);
    try {
      db.prepare('SELECT 1').get();
      res.json({ status: 'ok' });
    } catch {
      res.status(503).json({ status: 'unavailable', check: 'db' });
    }
  });
  return router;
}

/** Plain http handler for the loopback metrics server. */
function metricsHandler({ metrics, liveStats = () => ({}) }) {
  return (req, res) => {
    const path = (req.url || '').split('?')[0];
    if (req.method !== 'GET' || path !== '/metrics') {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end('{"error":"not found"}');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(metrics.snapshot(liveStats())));
  };
}

/**
 * Start the metrics listener on 127.0.0.1 only. port 0/unset = off.
 * @returns {http.Server|null}
 */
function startMetricsServer({ port, metrics, liveStats, logger }) {
  if (!port) return null;
  const srv = http.createServer(metricsHandler({ metrics, liveStats }));
  srv.on('error', (err) => logger && logger.error('[Metrics] listener error:', err.message));
  srv.listen(port, '127.0.0.1', () => logger && logger.info(`[Metrics] http://127.0.0.1:${port}/metrics`));
  srv.unref();
  return srv;
}

module.exports = { createHealthRouter, metricsHandler, startMetricsServer };
