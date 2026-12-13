import { test, expect, Page } from './helpers/fixtures';
import { authAsMember } from './helpers/auth';

/**
 * F642 — auto-queue: assigned players go straight from any page to the match room, 0 clicks.
 * A waits on the match page (its waiting card is the check-in); B comes online later, is sent there on
 * connect (pending assignment re-sent), and the game starts for both.
 */
test('auto-queue: from any page straight into the match room, waiting card, then live with 0 clicks', async ({ browser }) => {
  test.setTimeout(90_000);
  const shots = process.env.F642_SHOTS || '';
  const signIn = async (name: string) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
    const page = await ctx.newPage();
    const { user } = await authAsMember(ctx, page, name);
    return { ctx, page, userId: user.userId };
  };
  const connected = (p: Page) => p.waitForFunction(() => (window as any).__gvnSharedClient?.socket?.connected);
  const ask = (page: Page, ev: string, payload: object, reply: string) => page.evaluate(([e, p, r]) => new Promise<any>((resolve, reject) => {
    const s = (window as any).__gvnSharedClient.socket;
    s.once(r, resolve);
    s.once('tournament:error', (x: any) => reject(new Error(JSON.stringify(x))));
    s.emit(e, p);
  }), [ev, payload, reply] as const);
  const status = (p: Page) => p.locator('[data-testid="tournament-match-page"]').getAttribute('data-status');

  const A = await signIn('aqdira');
  const B = await signIn('aqdirb');
  await A.page.goto('/rankings');
  await connected(A.page);
  await B.page.goto('/');
  await connected(B.page);
  const { tournamentId } = await ask(A.page, 'tournament:create', {
    name: `F642 ${Date.now()}`, format: 'round_robin',
    ruleSet: { playMode: 'autoQueue', timerMode: 'per_game', timerSeconds: 600 },
  }, 'tournament:created');
  await ask(A.page, 'tournament:register', { tournamentId }, 'tournament:registered');
  await ask(B.page, 'tournament:register', { tournamentId }, 'tournament:registered');
  await B.page.goto('about:blank'); // B goes offline before the match is assigned

  await A.page.evaluate((id) => (window as any).__gvnSharedClient.emit('tournament:start', { tournamentId: id }), tournamentId);
  await A.page.waitForURL(/\/tournament-match\?tournamentId=.+&pairingId=.+/);
  const waiting = A.page.getByTestId('tmatch-waiting');
  await expect(waiting).toBeVisible();
  await expect(A.page.getByTestId('tmatch-waiting-countdown')).toHaveText(/\d+:\d\d/);
  if (shots) await A.page.screenshot({ path: `${shots}/f642-waiting.png` });
  const matchUrl = A.page.url();

  // B opens any page: the pending assignment is re-sent on connect and B lands in the same room.
  await B.page.goto('/tournaments');
  await B.page.waitForURL(matchUrl);
  await expect.poll(() => status(B.page)).toBe('ongoing');
  await expect.poll(() => status(A.page)).toBe('ongoing');
  await expect(waiting).toBeHidden();
  if (shots) {
    await A.page.screenshot({ path: `${shots}/f642-live-a.png` });
    await B.page.screenshot({ path: `${shots}/f642-live-b.png` });
  }
});

/**
 * F642 decisions 1 + 4, 3 players: A (phone) starts on the tournament detail page, B on rankings, C is seated in a
 * live casual game with D. A-B are sent into the match; when it ends, A is paired with C: A's result overlay moves on
 * by itself after 10 s, C keeps the casual game and gets the "Join match" banner instead.
 */
test('auto-queue: result overlay auto-moves on, a player in a casual game gets the banner', async ({ browser }) => {
  test.setTimeout(120_000);
  const shots = process.env.F642_SHOTS || '';
  const signIn = async (name: string, viewport = { width: 1280, height: 860 }) => {
    const ctx = await browser.newContext({ viewport, isMobile: viewport.width < 500, hasTouch: viewport.width < 500 });
    const page = await ctx.newPage();
    const { user } = await authAsMember(ctx, page, name);
    return { ctx, page, userId: user.userId };
  };
  const shared = (p: Page) => p.waitForFunction(() => (window as any).__gvnSharedClient?.socket?.connected);
  const ask = (page: Page, ev: string, payload: object, reply: string) => page.evaluate(([e, p, r]) => new Promise<any>((resolve, reject) => {
    const s = (window as any).__gvnSharedClient.socket;
    s.once(r, resolve);
    s.once('tournament:error', (x: any) => reject(new Error(JSON.stringify(x))));
    s.emit(e, p);
  }), [ev, payload, reply] as const);
  const tstatus = (p: Page) => p.locator('[data-testid="tournament-match-page"]').getAttribute('data-status');
  const rstatus = (p: Page) => p.locator('main.v2-room').getAttribute('data-status');
  const MATCH = /\/tournament-match\?tournamentId=.+&pairingId=.+/;
  const pairingOf = (p: Page) => new URL(p.url()).searchParams.get('pairingId');

  const A = await signIn('aqova', { width: 390, height: 844 });
  const B = await signIn('aqovb');
  const C = await signIn('aqovc');
  const D = await signIn('aqovd');

  // C and D: a live casual game.
  await C.page.goto('/');
  await shared(C.page);
  const roomId = await C.page.evaluate(() => new Promise<string>((resolve) => {
    const s = (window as any).__gvnSharedClient.socket;
    s.once('room:joined', (d: any) => resolve(d.roomId));
    s.emit('room:create', { settings: { ranked: false, ruleWall: false, rulePortal: false, timerMode: 'per_game', timerSeconds: 600 } });
  }));
  await C.page.goto(`/room?id=${encodeURIComponent(roomId)}`);
  await D.page.goto(`/room?id=${encodeURIComponent(roomId)}`);
  for (const [p, slot] of [[C.page, 1], [D.page, 2]] as const) await p.locator(`[data-slot="${slot}"] .seatcard__sit`).click();
  await C.page.click('#start-modal-btn');
  await D.page.click('#start-modal-btn');
  await expect.poll(() => rstatus(C.page)).toBe('ongoing');

  // Tournament: A on its detail page, B on rankings.
  await A.page.goto('/');
  await shared(A.page);
  const { tournamentId } = await ask(A.page, 'tournament:create', {
    name: `F642b ${Date.now()}`, format: 'round_robin',
    ruleSet: { playMode: 'autoQueue', timerMode: 'per_game', timerSeconds: 600 },
  }, 'tournament:created');
  await B.page.goto('/rankings');
  await shared(B.page);
  for (const u of [A, B, C]) await ask(u.page, 'tournament:register', { tournamentId }, 'tournament:registered');
  await A.page.goto(`/tournament?id=${encodeURIComponent(tournamentId)}`);
  await shared(A.page);
  await A.page.evaluate((id) => (window as any).__gvnSharedClient.emit('tournament:start', { tournamentId: id }), tournamentId);

  // Seeds 1-2 first: A (from the detail page) and B, 0 clicks.
  await A.page.waitForURL(MATCH);
  await B.page.waitForURL(MATCH);
  await expect.poll(() => tstatus(A.page)).toBe('ongoing');
  await expect.poll(() => tstatus(B.page)).toBe('ongoing');
  const first = pairingOf(A.page);
  expect(C.page.url()).toContain('/room?id='); // C is not in this match and stays in the casual game

  await B.page.evaluate(([t, p]) => (window as any).__gvnSharedClient.emit('tmatch:resign', { tournamentId: t, pairingId: p }), [tournamentId, first] as const);
  // A's next match (vs C) lands on the result overlay, which moves on by itself.
  await expect(A.page.getByTestId('tmatch-auto-next')).toBeVisible();
  if (shots) await A.page.screenshot({ path: `${shots}/f642-auto-next-phone.png` });
  // C: banner, still in the casual game.
  await expect(C.page.getByTestId('tmatch-pending')).toBeVisible();
  await expect(C.page.getByTestId('tmatch-pending-countdown')).toHaveText(/\d+:\d\d/);
  expect(await rstatus(C.page)).toBe('ongoing');
  if (shots) await C.page.screenshot({ path: `${shots}/f642-casual-banner.png` });

  await A.page.waitForURL((u) => MATCH.test(u.href) && u.searchParams.get('pairingId') !== first, { timeout: 15_000 });
  await expect(A.page.getByTestId('tmatch-waiting')).toBeVisible();
  if (shots) await A.page.screenshot({ path: `${shots}/f642-waiting-phone.png` });

  // C joins from the banner: the game starts for both.
  await C.page.getByTestId('tmatch-pending-join').click();
  await C.page.waitForURL(A.page.url());
  await expect.poll(() => tstatus(C.page)).toBe('ongoing');
  await expect.poll(() => tstatus(A.page)).toBe('ongoing');
  if (shots) await A.page.screenshot({ path: `${shots}/f642-live-phone.png` });
});
