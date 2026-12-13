/**
 * F642 — session.js assignedMatchUrl, the one auto-queue redirect rule: straight to the match page, once per tab.
 */
import { describe, expect, test } from 'vitest';

const { GvnSession } = await import('../src/v1');
const url = (GvnSession as any).assignedMatchUrl as (a: unknown, loc?: { pathname: string; search: string }, store?: Storage) => string | null;

function memStore(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: (k) => (m.has(k) ? m.get(k)! : null),
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => { m.delete(k); },
    setItem: (k, v) => { m.set(k, String(v)); },
  };
}
const at = (pathname: string, search = '') => ({ pathname, search });
const A = { tournamentId: 'T 1', pairingId: 'P/1', opponentName: 'Bob' };

describe('assignedMatchUrl (F642)', () => {
  test('targets the match page, ids encoded', () => {
    expect(url(A, at('/'), memStore())).toBe('/tournament-match?tournamentId=T%201&pairingId=P%2F1');
  });

  test('the tournament page is redirected too (no ?ready= stopover any more)', () => {
    expect(url(A, at('/tournament', '?id=T+1'), memStore())).toBe('/tournament-match?tournamentId=T%201&pairingId=P%2F1');
  });

  test('already on that match page: null', () => {
    expect(url(A, at('/tournament-match', '?tournamentId=T+1&pairingId=P%2F1'), memStore())).toBeNull();
  });

  test('once per tab: the second call for the same pairing is null, another pairing is sent', () => {
    const s = memStore();
    expect(url(A, at('/'), s)).not.toBeNull();
    expect(url(A, at('/rankings'), s)).toBeNull();
    expect(url({ ...A, pairingId: 'P2' }, at('/'), s)).toBe('/tournament-match?tournamentId=T%201&pairingId=P2');
  });

  test('bad payloads: null', () => {
    expect(url(null, at('/'), memStore())).toBeNull();
    expect(url({ tournamentId: 'T' }, at('/'), memStore())).toBeNull();
  });
});
