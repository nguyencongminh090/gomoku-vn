import { test, expect, Page } from './helpers/fixtures';
import { authAsMember } from './helpers/auth';

/**
 * #426 — on phones the match page's board was wider than the viewport (390px: #board-wrap 420px at left -15):
 * room.css full-bleeds .board-area-shell by 16px per side, and a page whose .room has no padding must cancel it.
 */
test('match: on a phone the board shell and wrap stay inside the viewport', async ({ browser }) => {
  const signIn = async (name: string) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true });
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

  const A = await signIn('pw426a');
  const B = await signIn('pw426b');
  const { tournamentId } = await ask(A, 'tournament:create', {
    name: `PW426 ${Date.now()}`, format: 'round_robin',
    ruleSet: { playMode: 'autoQueue', timerMode: 'per_move', timerSeconds: 60, boardSize: 15 },
  }, 'tournament:created');
  await ask(A, 'tournament:register', { tournamentId }, 'tournament:registered');
  await ask(B, 'tournament:register', { tournamentId }, 'tournament:registered');
  await A.evaluate((id) => (window as any).__gvnSharedClient.emit('tournament:start', { tournamentId: id }), tournamentId);
  await A.waitForURL(/\/tournament-match\?tournamentId=.+&pairingId=.+/);
  await A.locator('#match-canvas').waitFor();

  for (const width of [360, 375, 390]) {
    await A.setViewportSize({ width, height: 800 });
    await expect.poll(() => A.evaluate(() => {
      const vw = document.documentElement.clientWidth;
      const out = ['#board-area-shell', '#board-wrap', '#seatcard-top'].filter((sel) => {
        const r = document.querySelector(sel)!.getBoundingClientRect();
        return r.left < 0 || r.right > vw;
      });
      const wrap = document.querySelector('#board-wrap')!.getBoundingClientRect();
      const cs = getComputedStyle(document.querySelector('#board-area')!);
      return { out, wrapGap: vw - wrap.width, frame: [cs.borderLeftWidth, cs.borderTopLeftRadius, cs.boxShadow], overflow: document.documentElement.scrollWidth > vw };
    }), { message: `${width}px` }).toEqual({ out: [], wrapGap: 0, frame: ['0px', '0px', 'none'], overflow: false });
  }
});
