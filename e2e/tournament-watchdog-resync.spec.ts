import { test, expect, Page } from './helpers/fixtures';
import { authAsMember } from './helpers/auth';

/**
 * #669 — the match twin of turn-watchdog-resync.spec.ts: one lost `tmatch:moved2` while the socket stays up,
 * then nobody does anything. The waiting player's page must recover before their own clock runs out.
 */
test('match: a player who misses the opponent\'s move recovers without touching anything', async ({ browser }) => {
  test.setTimeout(150_000);
  const signIn = async (name: string) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
    const page = await ctx.newPage();
    await authAsMember(ctx, page, name);
    await page.goto('/rankings');
    await page.waitForFunction(() => (window as any).__gvnSharedClient?.socket?.connected);
    return page;
  };
  const ask = (page: Page, ev: string, payload: object, reply: string) => page.evaluate(([e, p, r]) => new Promise<any>((resolve, reject) => {
    const s = (window as any).__gvnSharedClient.socket;
    s.once(r, resolve);
    s.once('tournament:error', (x: any) => reject(new Error(JSON.stringify(x))));
    s.emit(e, p);
  }), [ev, payload, reply] as const);
  const move = (page: Page, x: number, y: number) => page.evaluate(([cx, cy]) => new Promise<any>((resolve) => {
    const pairingId = new URL(location.href).searchParams.get('pairingId');
    (window as any).__gvnSharedClient.socket.emit('tmatch:move2', [cx, cy, `e2e${cx}x${cy}`, pairingId], resolve);
  }), [x, y] as const);
  const status = (p: Page) => p.getByTestId('tournament-match-page').getAttribute('data-status');
  const moves = (p: Page) => p.getByTestId('tmatch-moves').locator('#moves-list');

  const A = await signIn('wd669a');
  const B = await signIn('wd669b');
  const { tournamentId } = await ask(A, 'tournament:create', {
    name: `WD669 ${Date.now()}`, format: 'round_robin',
    ruleSet: { playMode: 'autoQueue', timerMode: 'per_move', timerSeconds: 30, boardSize: 15 },
  }, 'tournament:created');
  await ask(A, 'tournament:register', { tournamentId }, 'tournament:registered');
  await ask(B, 'tournament:register', { tournamentId }, 'tournament:registered');
  await A.evaluate((id) => (window as any).__gvnSharedClient.emit('tournament:start', { tournamentId: id }), tournamentId);
  for (const p of [A, B]) {
    await p.waitForURL(/\/tournament-match\?tournamentId=.+&pairingId=.+/);
    await expect.poll(() => status(p)).toBe('ongoing');
  }

  // Which side is black is the server's choice: the other one gets a refusal.
  const first = await move(A, 7, 7);
  const [black, white] = first.ok ? [A, B] : [B, A];
  if (!first.ok) expect((await move(B, 7, 7)).ok).toBe(true);
  await expect(moves(white)).toContainText('H8');
  expect((await move(white, 7, 8)).ok).toBe(true);
  await expect(moves(black)).toContainText('H7');

  // White swallows Black's next move and counts what it asks for afterwards.
  await white.evaluate(() => {
    const s: any = (window as any).__gvnSharedClient.socket;
    const real = s.listeners('tmatch:moved2').slice();
    s.off('tmatch:moved2');
    let left = 1;
    s.on('tmatch:moved2', (d: unknown) => { if (left > 0) { left--; return; } for (const fn of real) fn(d); });
    const emit = s.emit.bind(s);
    (window as any).__subscribes = 0;
    s.emit = (...args: unknown[]) => { if (args[0] === 'tmatch:subscribe') (window as any).__subscribes++; return emit(...args); };
  });
  const subscribes = () => white.evaluate(() => (window as any).__subscribes as number);
  expect((await move(black, 9, 9)).ok).toBe(true);

  await white.waitForTimeout(2000);
  await expect(moves(white)).not.toContainText('J6');
  expect(await subscribes(), 'nothing has fired yet: this is the deadlock').toBe(0);

  await expect(moves(white)).toContainText('J6', { timeout: 40_000 });
  expect(await subscribes()).toBeGreaterThan(0);
  expect(await status(white), 'recovered mid-game, not after flagging').toBe('ongoing');

  expect((await move(white, 9, 10)).ok).toBe(true);
  await expect(moves(black)).toContainText('J5');
});
