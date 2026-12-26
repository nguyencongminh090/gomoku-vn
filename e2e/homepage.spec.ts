import { test, expect } from './helpers/fixtures';
import { authAsMember } from './helpers/auth';
import { createRoom, joinRoom, sitBoth } from './helpers/room';

/**
 * Smoke test: an anonymous visitor hitting the site root.
 *
 * #549: `/` serves client/index.html and, with no believed session, shows the public landing
 * (`#public-landing`, static, crawler-visible) at the SAME URL — no redirect to login.html.
 * The lobby stays hidden until a session exists.
 */
test.describe('homepage', () => {
  test('root shows the public landing for a logged-out visitor, without redirecting', async ({ page }) => {
    const response = await page.goto('/');
    expect(response?.status()).toBe(200);

    await expect(page).toHaveURL(/\/$/);
    await expect(page).toHaveTitle(/ — Play3CR$/);
    await expect(page.locator('#public-landing')).toBeVisible();
    // v2 home (#622/#623): the play CTA enters as guest, the header carries the sign-in link.
    await expect(page.getByTestId('home-play')).toBeVisible();
    await expect(page.locator('header a[href="/login"]').first()).toBeVisible();
  });

  test('login page renders its form without console errors', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('/login.html');

    await expect(page.locator('#form-login')).toBeVisible();
    expect(consoleErrors).toEqual([]);
  });
});

test('#724 desktop Home starts at 861px; phones get none of its picture, font or colours', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', r => { if (/still-(light|dark)|source-serif/.test(r.url())) asked.push(r.url()); });
  await page.setViewportSize({ width: 860, height: 720 });
  await page.goto('/');
  await expect(page.locator('#screen-home')).toBeVisible();
  await expect(page.locator('.hs')).toHaveCount(0);
  await page.waitForLoadState('networkidle');
  expect(asked).toEqual([]);
  await page.setViewportSize({ width: 861, height: 720 });
  await expect(page.locator('.hs h1')).toBeVisible();
  await expect.poll(() => asked.filter(u => /still-/.test(u)).length).toBe(1);
  await page.getByTestId('home-play').click();
  await expect(page.locator('#btn-create')).toBeVisible();
  await expect(page).toHaveURL(/#rooms$/);
});

test('#724 signed out, the Tournaments panel reaches the tournament list', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await page.locator('.hs-tour a').click();
  await expect(page).toHaveURL(/\/tournaments$/);
  await expect(page.locator('.hs')).toHaveCount(0);
  await expect(page.locator('#panel-tournaments')).toBeVisible();
});

test('#724 a player returns to a running game from Home', async ({ browser }) => {
  const a = await browser.newContext();
  const b = await browser.newContext();
  const first = await a.newPage();
  const second = await b.newPage();
  await authAsMember(a, first, 'first');
  const rival = await authAsMember(b, second, 'second');
  await first.goto('/');
  await first.getByTestId('me').click();
  await expect(first.getByTestId('nav-logout')).toBeVisible();
  const room = await createRoom(first);
  await joinRoom(second, room);
  await sitBoth(first, second);
  await first.click('#start-modal-btn');
  await second.click('#start-modal-btn');
  await expect.poll(async () => (await (await first.request.get('/api/home')).json()).myGame?.state).toBe('playing');
  await first.goto('/');
  await expect(first.getByTestId('active-game-banner')).toContainText(rival.displayName);
  await first.getByTestId('resume-my-game').click();
  await expect(first).toHaveURL(room);
  await expect(first.locator('#room-id-nav')).not.toHaveText('');
  await a.close();
  await b.close();
});

test('#724 room and tournament returns stay usable together on a narrow desktop', async ({ page, context }) => {
  await authAsMember(context, page, 'player');
  await page.setViewportSize({ width: 861, height: 640 });
  await page.route('**/api/home', route => route.fulfill({ json: {
    myGame: { roomId: '#ABC', state: 'playing', opponent: 'Alice' },
    myMatches: [{ tournamentId: 't1', pairingId: 'p1', tournamentName: 'Cup', opponent: 'Bob', state: 'InProgress' }],
    live: [], stats: { online: 1, playing: 0 },
  } }));
  await page.goto('/');
  const room = page.getByTestId('resume-my-game');
  const match = page.locator('.hs-resume a').last();
  await expect(room).toHaveAttribute('href', '/room?id=%23ABC');
  await expect(match).toHaveAttribute('href', '/tournament-match?tournamentId=t1&pairingId=p1');
  await room.click({ trial: true });
  await match.click({ trial: true });
  await page.getByTestId('home-play').click({ trial: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(861);
});
