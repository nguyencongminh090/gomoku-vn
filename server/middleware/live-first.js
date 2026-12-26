'use strict';

/**
 * live-first.js — #730: who gets the CPU when there is not enough of it.
 *
 * One thread runs everything. Every page read whose bytes had arrived used to run to the end before the next socket
 * packet was looked at, so a burst of page loads held up the moves of every live game, and one crawler held up every
 * other visitor. GET and HEAD now take turns:
 *   - SLICE_MS per turn of the event loop. The loop serves the sockets in between, so a move waits for a slice (or for
 *     one read, when that takes longer), not for the whole line. One read per turn would also do, but costs 8% capacity.
 *   - Clients (by IP) in rotation, so somebody asking for a hundred pages waits behind themselves, not in front of others.
 * An idle server adds nothing: the first read of a turn runs at once. Writes, tickets, logins and the health probes
 * (mounted earlier) never wait here.
 *
 * Reads that would wait too long are refused at the door with 503 + Retry-After; joining a line the server cannot clear
 * only makes it longer for everybody. How long is too long depends on the line: a burst may take BURST_MS to clear, but
 * a line that has not been empty for that long is no burst, and then STANDING_MS is the limit (otherwise every read of a
 * long overload would wait the full burst time). That shorter limit is for new pages only. What a page that was let in
 * still needs is work already begun: its data (/api) may always wait BURST_MS, its static files are never refused for
 * being late. Static means a folder or file named in STATIC, never "ends in an extension": any URL can do that (#733).
 * Whatever the path, one client may have at most MAX_WAITING_PER_CLIENT reads in the line, so it cannot grow it forever.
 *
 * Known solutions behind this, with sources and measurements: docs/knowledge/slow-links-and-overload.md.
 */

const { ipKeyGenerator } = require('express-rate-limit');
const { getClientIpFromReq } = require('../utils/get-client-ip');

const SLICE_MS = 2;
const BURST_MS = 3000;
const STANDING_MS = 500;
const RETRY_AFTER_S = 3;
// Several visitors behind one address loading a page from nothing stay below this; one client asking without end does not.
const MAX_WAITING_PER_CLIENT = 300;
const BUSY_PAGE = `<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<meta http-equiv="refresh" content="${RETRY_AFTER_S}"><title>Play3CR</title>
<p>Máy chủ đang bận. Trang sẽ tự tải lại sau ${RETRY_AFTER_S} giây.</p>
<p lang="en">The server is busy. This page reloads by itself in ${RETRY_AFTER_S} seconds.</p></html>`;

function refuse(req, res) {
  res.status(503).set({ 'Retry-After': String(RETRY_AFTER_S), 'Cache-Control': 'no-store' });
  if (req.path.startsWith('/api')) return res.json({ error: 'Máy chủ đang bận. Vui lòng thử lại sau vài giây.', code: 'SERVER_BUSY' });
  return res.type('html').send(BUSY_PAGE);
}

// What express.static serves: client-v2/dist/assets, public/, standalone/, shared/ and the engine files. Nothing under
// /api, /og (cards are drawn on demand) or a page URL. Case-sensitive on purpose: anything else is merely refusable.
const STATIC = /^\/(?:(?:v2\/assets|assets|css|js|vendor|shared|engine)\/.*\.\w+|(?:diagnostic|oauth-complete|offline)\.html|manifest\.webmanifest|sw\.js|robots\.txt)$/;
const DATA = /^\/api\//;
const clientOf = (req) => ipKeyGenerator(getClientIpFromReq(req) || '');

/** @param {{onRefuse?: () => void, now?: () => number}} [opts] */
function liveFirst({ onRefuse = () => {}, now = () => performance.now() } = {}) {
  /** client → its waiting reads, oldest first. A Map iterates in insertion order: the first client is served next. */
  const waiting = new Map();
  let total = 0;     // reads waiting
  let since = 0;     // when the line was last empty
  let ran = false;   // a read already ran in this turn of the loop; true whenever somebody is waiting
  let ranAt = 0;     // when it started
  let perRead = 0;   // smoothed ms from one read to the next while there is a line, socket work included

  function turn() {
    const start = now();
    ran = false;
    for (const [who, reads] of waiting) {
      waiting.delete(who);
      let read = null;
      while (reads.length && !read) {
        read = reads.shift();
        total -= 1;
        if (read.res.destroyed) read = null; // that visitor left while waiting
      }
      if (reads.length) waiting.set(who, reads); // to the back of the rotation
      if (!read) continue;
      const t = now();
      perRead += (Math.min(t - ranAt, 50) - perRead) / 8; // capped: one stall does not mean that every read is slow
      if (!ran) setImmediate(turn);
      ran = true;
      ranAt = t;
      read.next();
      if (now() - start >= SLICE_MS) return;
    }
  }

  return (req, res, next) => {
    if ((req.method !== 'GET' && req.method !== 'HEAD') || req.path.startsWith('/api/auth')) return next();
    const t = now();
    if (!ran) {
      ran = true;
      ranAt = t;
      setImmediate(turn);
      return next();
    }
    const who = clientOf(req);
    const mine = waiting.get(who);
    // Ahead of this read: everybody's reads up to its place in this client's own line, and never more than are waiting.
    const ahead = Math.min(((mine ? mine.length : 0) + 1) * waiting.size, total);
    if (!total) since = t;
    const limit = t - since > BURST_MS && !DATA.test(req.path) ? STANDING_MS : BURST_MS;
    const tooLate = (ahead + 1) * perRead > limit && !STATIC.test(req.path);
    if (tooLate || (mine && mine.length >= MAX_WAITING_PER_CLIENT)) {
      onRefuse();
      return refuse(req, res);
    }
    if (mine) mine.push({ res, next });
    else waiting.set(who, [{ res, next }]);
    total += 1;
  };
}

module.exports = { liveFirst, SLICE_MS, BURST_MS, STANDING_MS, MAX_WAITING_PER_CLIENT };
