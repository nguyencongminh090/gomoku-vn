'use strict';

// F521: binary moves codec + side table (expand step).
const { encodeMoves, decodeMoves } = require('../db/moves-codec');

const mk = (n, base = 1785810479147) => Array.from({ length: n }, (_, i) => ({ x: (i * 7) % 20, y: (i * 3) % 20, color: i % 2 ? 'WHITE' : 'BLACK', timestamp: base + i * 4321 }));

describe('moves-codec', () => {
  test.each([0, 1, 2, 31, 225, 400])('roundtrip %i moves is byte-identical as JSON', (n) => {
    const m = mk(n);
    const bin = encodeMoves(m);
    expect(JSON.stringify(decodeMoves(bin))).toBe(JSON.stringify(m));
  });

  test('colour is stored, not inferred from parity (two blacks in a row survive)', () => {
    const m = [{ x: 1, y: 2, color: 'BLACK', timestamp: 10 }, { x: 3, y: 4, color: 'BLACK', timestamp: 11 }, { x: 5, y: 6, color: 'WHITE', timestamp: 11 }];
    expect(decodeMoves(encodeMoves(m))).toEqual(m);
  });

  test('is much smaller than JSON', () => {
    const m = mk(31);
    expect(encodeMoves(m).length * 8).toBeLessThan(JSON.stringify(m).length);
  });

  test('random corpus roundtrip', () => {
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let t = 0; t < 200; t++) {
      let ts = Math.floor(rnd() * 2e12);
      const m = Array.from({ length: Math.floor(rnd() * 120) }, () => ({ x: Math.floor(rnd() * 127), y: Math.floor(rnd() * 256), color: rnd() < 0.5 ? 'BLACK' : 'WHITE', timestamp: (ts += Math.floor(rnd() * 90000)) }));
      expect(JSON.stringify(decodeMoves(encodeMoves(m)))).toBe(JSON.stringify(m));
    }
  });

  test.each([
    ['extra key', [{ x: 1, y: 1, color: 'BLACK', timestamp: 1, extra: 1 }]],
    ['reordered keys', [{ y: 1, x: 1, color: 'BLACK', timestamp: 1 }]],
    ['missing timestamp', [{ x: 1, y: 1, color: 'BLACK' }]],
    ['null timestamp', [{ x: 1, y: 1, color: 'BLACK', timestamp: null }]],
    ['float x', [{ x: 1.5, y: 1, color: 'BLACK', timestamp: 1 }]],
    ['x too large', [{ x: 127, y: 1, color: 'BLACK', timestamp: 1 }]],
    ['negative y', [{ x: 1, y: -1, color: 'BLACK', timestamp: 1 }]],
    ['unknown colour', [{ x: 1, y: 1, color: 'RED', timestamp: 1 }]],
    ['decreasing timestamp', [{ x: 1, y: 1, color: 'BLACK', timestamp: 5 }, { x: 2, y: 2, color: 'WHITE', timestamp: 4 }]],
    ['not an array', { x: 1 }],
  ])('cannot represent exactly -> null (%s)', (_n, m) => { expect(encodeMoves(m)).toBeNull(); });

  test('malformed buffers throw', () => {
    const ok = encodeMoves(mk(3));
    expect(() => decodeMoves(Buffer.from([9]))).toThrow(/unknown format/);
    expect(() => decodeMoves(ok.subarray(0, ok.length - 1))).toThrow(/truncated/);
    expect(() => decodeMoves(Buffer.concat([ok, Buffer.from([0])]))).toThrow(/trailing/);
  });
});

describe('moves-codec v2 (alternating colours, packed cells)', () => {
  const { VERSION, VERSION_ALT } = require('../db/moves-codec');

  test.each([0, 1, 2, 3, 7, 8, 31, 225, 400])('uses v2 and roundtrips %i moves byte-identically', (n) => {
    const m = mk(n);
    const bin = encodeMoves(m);
    expect(bin[0]).toBe(VERSION_ALT);
    expect(JSON.stringify(decodeMoves(bin))).toBe(JSON.stringify(m));
  });

  test('is smaller than v1 for the same alternating game', () => {
    const m = mk(31);
    const v2 = encodeMoves(m);
    // force v1 by making one colour break parity at the very end? compare against a v1-only game of the same length
    const v1 = encodeMoves(m.map((x, i) => (i === 30 ? { ...x, color: x.color === 'BLACK' ? 'WHITE' : 'BLACK' } : x)));
    expect(v1[0]).toBe(VERSION);
    expect(v2.length).toBeLessThan(v1.length);
  });

  test.each([
    ['colour breaks parity', [{ x: 1, y: 1, color: 'WHITE', timestamp: 1 }]],
    ['x = 32', [{ x: 32, y: 1, color: 'BLACK', timestamp: 1 }]],
    ['y = 40', [{ x: 1, y: 40, color: 'BLACK', timestamp: 1 }]],
  ])('falls back to v1 (%s)', (_n, m) => {
    const bin = encodeMoves(m);
    expect(bin[0]).toBe(VERSION);
    expect(decodeMoves(bin)).toEqual(m);
  });

  test('v2 random corpus roundtrip and v2 malformed buffers throw', () => {
    let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let t = 0; t < 200; t++) {
      let ts = Math.floor(rnd() * 2e12);
      const m = Array.from({ length: Math.floor(rnd() * 120) }, (_, i) => ({ x: Math.floor(rnd() * 32), y: Math.floor(rnd() * 32), color: i % 2 ? 'WHITE' : 'BLACK', timestamp: (ts += Math.floor(rnd() * 90000)) }));
      const bin = encodeMoves(m);
      expect(bin[0]).toBe(VERSION_ALT);
      expect(JSON.stringify(decodeMoves(bin))).toBe(JSON.stringify(m));
    }
    const ok = encodeMoves(mk(5));
    expect(() => decodeMoves(ok.subarray(0, 3))).toThrow(/truncated/);
    expect(() => decodeMoves(Buffer.concat([ok, Buffer.from([0])]))).toThrow(/trailing/);
  });
});
