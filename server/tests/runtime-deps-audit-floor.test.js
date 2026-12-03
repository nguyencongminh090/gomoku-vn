'use strict';

/**
 * runtime-deps-audit-floor.test.js — regression for #533 (npm audit, 8 runtime vulns).
 *
 * `npm audit fix` raised these transitive runtime deps to patched versions in package-lock.json.
 * A later lockfile regeneration or a bad merge-conflict resolution could silently roll one back.
 * Every non-dev copy of each package in the lockfile must stay at or above its patched floor.
 */

const lock = require('../../package-lock.json');

const FLOORS = {
  'proxy-addr': '2.0.8',        // critical: IP spoofing via IPv4-mapped IPv6 trust subnet (trust proxy)
  ws: '8.23.1',                 // high: unbounded pong responses -> memory exhaustion
  'engine.io': '6.6.13',        // high: via ws
  'socket.io-adapter': '2.5.9', // high: via ws
  compression: '1.8.2',         // high: memory leak on premature close
  'body-parser': '1.20.9',      // high: DoS via trailing bytes after compressed body
  express: '4.22.3',            // via qs / body-parser
  qs: '6.16.2',                 // moderate: DoS
  'ip-address': '10.7.7',       // moderate
};

function cmp(a, b) {
  const pa = a.split('-')[0].split('.').map(Number);
  const pb = b.split('-')[0].split('.').map(Number);
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] - pb[i];
  return 0;
}

function runtimeCopies(name) {
  return Object.entries(lock.packages)
    .filter(([k, v]) => k.endsWith(`node_modules/${name}`) && !v.dev)
    .map(([k, v]) => ({ path: k, version: v.version }));
}

describe('#533 runtime dependency audit floors', () => {
  test.each(Object.entries(FLOORS))('%s >= %s in every runtime copy', (name, floor) => {
    const copies = runtimeCopies(name);
    expect(copies.length).toBeGreaterThan(0);
    const below = copies.filter((c) => cmp(c.version, floor) < 0);
    expect(below).toEqual([]);
  });
});
