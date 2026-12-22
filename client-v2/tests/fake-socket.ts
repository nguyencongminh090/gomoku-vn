/**
 * A socket.io socket stand-in for tests of the real shared/js/socket-client.js (B672). Keeps every listener of an
 * event (the client registers several on `connect`/`disconnect`), records probes, and never touches the network.
 */
import { vi } from 'vitest';

const w = window as any;

export function fakeSocket() {
  const handlers = new Map<string, Array<(...a: any[]) => void>>();
  const s: any = {
    connected: false,
    auth: {} as Record<string, unknown>,
    on: vi.fn((ev: string, fn: (...a: any[]) => void) => { handlers.set(ev, [...(handlers.get(ev) ?? []), fn]); }),
    off: vi.fn((ev: string, fn: (...a: any[]) => void) => { handlers.set(ev, (handlers.get(ev) ?? []).filter((f) => f !== fn)); }),
    emit: vi.fn(),
    connect: vi.fn(),
    disconnect: vi.fn(() => { s.connected = false; }),
    /** Every `timeout(ms).emit(...)`; `autoAck` answers at once, else the test calls `cb`. */
    pings: [] as Array<{ ev: string; ms: number; data: unknown; cb: (e: Error | null) => void }>,
    autoAck: false,
    timeout: vi.fn((ms: number) => ({ emit: (ev: string, data: unknown, cb: (e: Error | null) => void) => {
      if (s.autoAck) cb(null); else s.pings.push({ ev, ms, data, cb });
    } })),
    io: { on: vi.fn(), opts: {} as Record<string, any>, uri: null as string | null, timeout: vi.fn(), engine: undefined as any },
    fire: (ev: string, ...a: unknown[]) => (handlers.get(ev) ?? []).slice().forEach((fn) => fn(...a)),
  };
  return s;
}
export type FakeSocket = ReturnType<typeof fakeSocket>;

/** A new tab: fresh evaluations of session.js (it notes when the tab opened) and socket-client.js (fresh statics). */
export async function loadShared(): Promise<{ SocketClient: any; GvnSession: any }> {
  vi.resetModules();
  // @ts-expect-error a side-effect script, not a module
  await import('../src/shared/js/session.js');
  // @ts-expect-error a side-effect script, not a module
  await import('../src/shared/js/socket-client.js');
  return { SocketClient: w.SocketClient, GvnSession: w.GvnSession };
}

/** jsdom's location cannot be navigated or spied on: stand in for it. */
export function stubLocation(url = '/') {
  const u = new URL(url, 'http://localhost');
  const loc = { pathname: u.pathname, search: u.search, origin: u.origin, protocol: u.protocol, replace: vi.fn(), assign: vi.fn() };
  vi.stubGlobal('location', loc);
  return loc;
}
