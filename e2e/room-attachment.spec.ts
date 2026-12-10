import { test, expect, Page } from './helpers/fixtures';
import { authAsGuest, authAsMember } from './helpers/auth';
import { ROOM_URL_WITH_ID, joinRoom, sit } from './helpers/room';
import { UI_V2 } from './helpers/fixtures';

/**
 * F572 — a player is present in a game only through a socket that shows that room. Casual (guests): the game
 * pauses; rated (members): it runs on and the player is marked disconnected. `RoomClient.detach()/enter()` is
 * what a client that changes route on a live socket calls; the multi-page client never does.
 */

const status = (page: Page) => page.evaluate(() => (window as any).RoomState?.gameState?.status);
const opponentPresence = (page: Page, userId: string) => page.evaluate(
  (id) => (window as any).RoomState.roomData.users.find((u: any) => u.userId === id)?.presence, userId);

for (const ranked of [false, true]) {
  test(`${ranked ? 'rated' : 'casual'}: detach, re-enter, transport drop, second tab`, async ({ browser }) => {
    test.setTimeout(90_000);
    const signIn = async (name: string) => {
      const ctx = await browser.newContext();
      const page = await ctx.newPage();
      const { user } = ranked ? await authAsMember(ctx, page, name) : await authAsGuest(ctx, page);
      return { ctx, page, userId: user.userId };
    };
    const A = await signIn('attacha');
    const B = await signIn('attachb');

    const settings = { ranked, ruleWall: false, rulePortal: false, timerMode: 'per_game', timerSeconds: 600 };
    if (UI_V2) {
      // v2 has no room intent: its lobby emits room:create on the shared socket.
      await A.page.goto('/index.html#rooms');
      await A.page.waitForFunction(() => (window as any).RoomClient?.socket?.connected);
      const id = await A.page.evaluate((st) => new Promise<string>((resolve) => {
        const c = (window as any).RoomClient;
        c.socket.once('room:joined', (d: any) => resolve(d.roomId));
        c.emit('room:create', { settings: st });
      }), settings);
      await A.page.goto(`/room?id=${encodeURIComponent(id)}`);
    } else {
      await A.page.goto('/login.html');
      await A.page.evaluate((st) => sessionStorage.setItem('gvn_room_intent', JSON.stringify({ action: 'create', settings: st })), settings);
      await A.page.goto('/room.html');
    }
    await A.page.waitForURL(ROOM_URL_WITH_ID);
    await joinRoom(B.page, A.page.url());
    await sit(A.page, 1);
    await sit(B.page, 2);
    await expect(A.page.locator('#start-modal')).toHaveClass(/visible/);
    await A.page.click('#start-modal-btn');
    await B.page.click('#start-modal-btn');
    await expect.poll(() => status(A.page)).toBe('ongoing');
    await expect.poll(() => status(B.page)).toBe('ongoing');

    await B.page.evaluate(() => {
      (window as any).__seen = [];
      (window as any).RoomClient.socket.onAny((ev: string) => (window as any).__seen.push(ev));
    });
    const absentEvent = ranked ? 'game:absent' : 'game:interrupted';
    const seen = (ev: string) => B.page.evaluate((e) => (window as any).__seen.filter((x: string) => x === e).length, ev);
    const absentStatus = ranked ? 'ongoing' : 'interrupted';

    // 1. The page leaves the board, its socket stays.
    const roomId = new URL(A.page.url()).searchParams.get('id');
    await A.page.evaluate(() => (window as any).RoomClient.detach());
    await expect.poll(() => seen(absentEvent)).toBe(1);
    await expect.poll(() => opponentPresence(B.page, A.userId)).toBe('disconnected');
    expect(await status(B.page)).toBe(absentStatus);
    expect(await A.page.evaluate(() => (window as any).RoomClient.socket.connected)).toBe(true);

    // 2. Back on the board, same socket.
    await A.page.evaluate((id) => (window as any).RoomClient.enter({ roomId: id }), roomId);
    await expect.poll(() => seen('game:resumed')).toBe(1);
    await expect.poll(() => opponentPresence(B.page, A.userId)).not.toBe('disconnected');
    expect(await status(B.page)).toBe('ongoing');
    await expect.poll(() => status(A.page)).toBe('ongoing');

    // 3. The re-entered page drops its transport and reconnects by itself: back at the same board.
    await A.page.evaluate(() => (window as any).RoomClient.socket.io.engine.close());
    await expect.poll(() => seen('game:resumed'), { timeout: 15_000 }).toBe(2);
    expect(await seen(absentEvent)).toBe(2);

    // 4. F573: opening the lobby in a second tab of the same session keeps A.page live (no kick, no absence).
    // Closing the room tab while only the lobby tab remains live → absent (F572: a lobby socket is not at the board).
    const roomUrl = A.page.url();
    const second = await A.ctx.newPage();
    await second.goto('/index.html');
    await second.waitForTimeout(800);
    expect(await seen(absentEvent)).toBe(2);
    expect(A.page.url()).toMatch(ROOM_URL_WITH_ID);

    await A.page.close();
    await expect.poll(() => seen(absentEvent), { timeout: 15_000 }).toBe(3);
    // Navigating the lobby tab to the board ends the absence.
    await second.goto(roomUrl);
    await expect.poll(() => seen('game:resumed'), { timeout: 15_000 }).toBe(3);
    expect(await seen(absentEvent)).toBe(3);
    await expect.poll(() => status(second)).toBe('ongoing');
    await expect.poll(() => status(B.page)).toBe('ongoing');
  });
}

test('tournament match: detach pauses the clock, re-enter resumes, the lobby in a second tab pauses it again', async ({ browser }) => {
  test.setTimeout(90_000);
  const signIn = async (name: string) => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    const { user } = await authAsMember(ctx, page, name);
    // tournament-match.js keeps its SocketClient module-local: note every instance as it binds its banner.
    await ctx.addInitScript(() => {
      let C: any;
      Object.defineProperty(window, 'SocketClient', {
        configurable: true, // else the page's global `class SocketClient` is a redeclaration error
        get: () => C,
        set: (v) => {
          C = v;
          const bind = v.prototype.bindStatusBanner;
          v.prototype.bindStatusBanner = function (el: any) {
            (window as any).__client = this;
            (window as any).__seen = [];
            this.socket.onAny((ev: string) => (window as any).__seen.push(ev));
            return bind.call(this, el);
          };
        },
      });
    });
    await page.goto('/index.html');
    await page.waitForFunction(() => (window as any).__gvnSharedClient?.socket?.connected);
    return { ctx, page, userId: user.userId };
  };
  /** Emit from a lobby page and wait for `reply`. */
  const ask = (page: Page, ev: string, payload: object, reply: string) => page.evaluate(([e, p, r]) => new Promise<any>((resolve, reject) => {
    const s = (window as any).__gvnSharedClient.socket;
    s.once(r, resolve);
    s.once('tournament:error', (x: any) => reject(new Error(JSON.stringify(x))));
    s.emit(e, p);
  }), [ev, payload, reply] as const);

  const A = await signIn('tmatcha');
  const B = await signIn('tmatchb');
  // Stay on the lobby page when the match is assigned; the match page is opened below.
  for (const p of [A.page, B.page]) await p.evaluate(() => { (window as any).SocketClient.assignmentHandler = () => true; });
  const { tournamentId } = await ask(A.page, 'tournament:create', {
    name: `F572 ${Date.now()}`, format: 'round_robin',
    ruleSet: { playMode: 'autoQueue', timerMode: 'per_game', timerSeconds: 600 },
  }, 'tournament:created');
  await ask(A.page, 'tournament:register', { tournamentId }, 'tournament:registered');
  await ask(B.page, 'tournament:register', { tournamentId }, 'tournament:registered');
  const { pairingId } = await ask(A.page, 'tournament:start', { tournamentId }, 'tournament:match_assigned');
  for (const p of [A.page, B.page]) {
    await p.evaluate((x) => (window as any).__gvnSharedClient.emit('tournament:ready', x), { tournamentId, pairingId });
  }
  const matchUrl = `/tournament-match.html?tournamentId=${tournamentId}&pairingId=${pairingId}`;
  const seen = (p: Page, ev: string) => p.evaluate((e) => ((window as any).__seen || []).filter((x: string) => x === e).length, ev);
  await B.page.goto(matchUrl);
  await expect.poll(() => seen(B.page, 'tmatch:init')).toBeGreaterThan(0);
  await A.page.goto(matchUrl);
  await expect.poll(() => seen(A.page, 'tmatch:init')).toBeGreaterThan(0);
  await B.page.waitForTimeout(300);
  const base = { out: await seen(B.page, 'tmatch:interrupted'), back: await seen(B.page, 'tmatch:resumed') };

  await A.page.evaluate(() => (window as any).__client.detach());
  await expect.poll(() => seen(B.page, 'tmatch:interrupted')).toBe(base.out + 1);
  await A.page.evaluate((x) => (window as any).__client.enter(x), { tournamentId, pairingId });
  await expect.poll(() => seen(B.page, 'tmatch:resumed')).toBe(base.back + 1);

  // F573: opening a second tab on the lobby keeps the match tab live; closing the match tab while
  // only the lobby tab stays open pauses the clock (F572), and entering the match on it resumes.
  const second = await A.ctx.newPage();
  await second.goto('/index.html');
  await second.waitForTimeout(800);
  expect(await seen(B.page, 'tmatch:interrupted')).toBe(base.out + 1);
  await A.page.close();
  await expect.poll(() => seen(B.page, 'tmatch:interrupted')).toBe(base.out + 2);
  await second.goto(matchUrl);
  await expect.poll(() => seen(B.page, 'tmatch:resumed')).toBe(base.back + 2);
});
