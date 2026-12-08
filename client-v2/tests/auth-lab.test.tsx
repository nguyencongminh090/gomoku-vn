import { render } from 'preact';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { User } from '../src/types';

const h = vi.hoisted(() => {
  let handlers = new Map<string, Array<(...a: any[]) => void>>();
  let storedUser: User | null = null;
  let believed = true;
  const makeClient = () => {
    const map = new Map<string, Array<(...a: any[]) => void>>();
    const c = {
      socket: null as any,
      emit: vi.fn(),
      acks: [] as Array<{ ev: string; data: any; cb: (e: Error | null, r?: any) => void }>,
      on(ev: string, cb: (...a: any[]) => void) { map.set(ev, [...(map.get(ev) ?? []), cb]); return c; },
      emitAck(ev: string, data: any, _ms: number, cb: any) { c.acks.push({ ev, data, cb }); },
      enter: vi.fn(), detach: vi.fn(), destroy: vi.fn(), bindStatusBanner() {}, _reportPresence: vi.fn(),
    };
    c.socket = { on: c.on, auth: {} };
    handlers = map;
    return c;
  };
  let client = makeClient();
  return {
    get client() { return client; },
    setStoredUser(u: User | null) { storedUser = u; },
    getStoredUser() { return storedUser; },
    setBelieved(b: boolean) { believed = b; },
    getBelieved() { return believed; },
    shared() { client = makeClient(); return client; },
    fire(ev: string, d?: unknown) { (handlers.get(ev) ?? []).forEach((f) => f(d)); },
  };
});

vi.mock('../src/v1', async (orig) => {
  const real = await orig<typeof import('../src/v1')>();
  return {
    ...real,
    GvnSession: {
      getUser: () => h.getStoredUser(),
      setUser: () => {},
      hasBelievedSession: () => h.getBelieved(),
      logout: async () => true,
    },
    SocketClient: { shared: () => h.shared() },
  };
});

const { connect, disconnect, me, online } = await import('../src/socket');
const { App } = await import('../src/app');
const { engine, LAB, runEngine } = await import('../src/engine');
const { Login } = await import('../src/pages/login');
const { default: Lab } = await import('../src/pages/lab');

const flush = () => new Promise((r) => setTimeout(r, 20));

beforeEach(() => {
  document.body.innerHTML = '<div id="app"></div>';
  disconnect();
  me.value = null;
  h.setStoredUser(null);
  h.setBelieved(true);
});

afterEach(() => {
  render(null, document.getElementById('app')!);
  disconnect();
  vi.restoreAllMocks();
});

test('Login renders safely when sessionStorage throws SecurityError', async () => {
  const getSpy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new DOMException('blocked', 'SecurityError');
  });
  const remSpy = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
    throw new DOMException('blocked', 'SecurityError');
  });

  expect(() => render(<Login />, document.getElementById('app')!)).not.toThrow();
  await flush();
  expect(document.querySelector('form button[type=submit]')).not.toBeNull();
  expect(document.querySelector('.v2-error')).toBeNull();

  getSpy.mockRestore();
  remSpy.mockRestore();
});

test('session:me falls back to server payload when GvnSession.getUser() returns null (blocked localStorage)', () => {
  h.setStoredUser(null);
  h.setBelieved(false);
  const initial: User = { userId: 'u42', displayName: 'BlockedStorageUser', isGuest: false };
  me.value = initial;
  // Even if GvnSession.hasBelievedSession() is false, connect() must open the socket once me.value is set.
  expect(connect()).not.toBeNull();
  const payload: User = { userId: 'u42', displayName: 'RefreshedName', isGuest: false };
  h.fire('session:me', payload);

  expect(me.value).toEqual(payload);
  expect(online.value).toBe(true);
});

test('wrapped real GvnSession keeps in-memory user and believed session when localStorage throws SecurityError', async () => {
  const realSession = (window as any).GvnSession;
  const getSpy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new DOMException('blocked', 'SecurityError');
  });
  const setSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('blocked', 'SecurityError');
  });
  const remSpy = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
    throw new DOMException('blocked', 'SecurityError');
  });
  try {
    realSession.clearUser();
    expect(realSession.hasBelievedSession()).toBe(false);
    expect(realSession.getUser()).toBeNull();

    const u: User = { userId: 'u99', displayName: 'PrivateTab', isGuest: false, expiresAt: new Date(Date.now() + 60_000).toISOString() };
    realSession.setUser(u);
    expect(realSession.hasBelievedSession()).toBe(true);
    expect(realSession.getUser()).toEqual(u);

    realSession.applyServerIdentity({ userId: 'u99', displayName: 'PrivateTab2', isGuest: false });
    expect(realSession.getUser()).toMatchObject({ userId: 'u99', displayName: 'PrivateTab2', expiresAt: u.expiresAt });

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({ ok: true } as any);
    expect(await realSession.logout()).toBe(true);
    fetchSpy.mockRestore();
    expect(realSession.hasBelievedSession()).toBe(false);
    expect(realSession.getUser()).toBeNull();
  } finally {
    getSpy.mockRestore();
    setSpy.mockRestore();
    remSpy.mockRestore();
  }
});

test('Login clears stale gvn_sock and refreshes /v2/direct-route before opening the new socket', async () => {
  document.cookie = 'gvn_sock=stale-account-a; Path=/';
  const events: string[] = [];
  const origShared = h.shared.bind(h);
  const sharedSpy = vi.spyOn(h, 'shared').mockImplementation(() => {
    events.push(`connect:cookie=${document.cookie.includes('gvn_sock=stale-account-a')}`);
    return origShared();
  });
  const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url: any) => {
    const s = String(url);
    events.push(`fetch:${s}`);
    if (s === '/api/auth/guest') {
      return { ok: true, json: async () => ({ user: { userId: 'uB', displayName: 'User B', isGuest: true } }) } as any;
    }
    return { ok: true, status: 204 } as any;
  });

  render(<Login />, document.getElementById('app')!);
  await flush();
  (document.querySelector('[data-testid=guest]') as HTMLButtonElement).click();
  await flush();

  sharedSpy.mockRestore();
  fetchSpy.mockRestore();
  expect(events).toEqual(['fetch:/api/auth/guest', 'fetch:/v2/direct-route', 'connect:cookie=false']);
});

test('engine fails cleanly when signed out (no socket) instead of throwing TypeError', async () => {
  await expect(runEngine(LAB)).resolves.toBeUndefined();
  expect(engine.state.value).toBe('idle');
  expect(engine.error.value).toBe('ENGINE_LOAD_FAILED');
});

test('/v2/lab hides Ping and EnginePanel when signed out, and prevents overlapping Ping loops or post-unmount updates', async () => {
  // Signed out: hides EnginePanel and Ping, shows login link.
  me.value = null;
  render(<Lab />, document.getElementById('app')!);
  await flush();
  expect(document.querySelector('[data-testid=engine]')).toBeNull();
  expect(document.querySelector('[data-testid=ping]')).toBeNull();
  expect(document.querySelector('[data-testid=lab-login] a')).not.toBeNull();

  // Signed in: clicking Ping ×20 disables the button (no overlapping loops) and aborts on unmount.
  const u: User = { userId: 'u1', displayName: 'Tester', isGuest: true };
  h.setStoredUser(u);
  me.value = u;
  connect();
  render(<Lab />, document.getElementById('app')!);
  await flush();

  const pingBtn = document.querySelector('[data-testid=ping]') as HTMLButtonElement;
  expect(pingBtn).not.toBeNull();
  expect(document.querySelector('[data-testid=engine]')).not.toBeNull();

  pingBtn.click();
  await flush();
  expect(pingBtn.disabled).toBe(true);
  // Second click while running must not start a parallel ping loop.
  pingBtn.click();
  expect(h.client.acks.filter((a) => a.ev === 'net:ping')).toHaveLength(1);

  // Unmount while the first ping is still pending, then resolve it: must NOT issue a 2nd ping.
  render(null, document.getElementById('app')!);
  await flush();
  h.client.acks[0]!.cb(null, { ok: true });
  await flush();
  expect(h.client.acks.filter((a) => a.ev === 'net:ping')).toHaveLength(1);
});

test('disconnect clears #status-banner and neutralizes destroyed SocketClient langchange listener', async () => {
  const realProto = (window as any).SocketClient.prototype;
  const u: User = { userId: 'u1', displayName: 'Alice', isGuest: true };
  h.setStoredUser(u);
  me.value = u;
  const c = connect() as any;
  // Attach real v1 bindStatusBanner / _renderBanner / _setStatus onto the fake client.
  c.bindStatusBanner = realProto.bindStatusBanner.bind(c);
  c._renderBanner = realProto._renderBanner.bind(c);
  c._setStatus = realProto._setStatus.bind(c);
  c._tabLimit = 5;

  render(<App />, document.getElementById('app')!);
  await flush();

  const banner = document.getElementById('status-banner')!;
  expect(banner.classList.contains('visible')).toBe(true);
  expect(banner.textContent).not.toBe('');

  // Disconnecting (logout / account switch) must hide & clear the banner and stop stale langchange updates.
  disconnect();
  expect(banner.classList.contains('visible')).toBe(false);
  expect(banner.textContent).toBe('');

  window.dispatchEvent(new Event('langchange'));
  expect(banner.classList.contains('visible')).toBe(false);
  expect(banner.textContent).toBe('');
});
