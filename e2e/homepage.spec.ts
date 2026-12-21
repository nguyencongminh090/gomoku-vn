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

test('K1 starts at 861px and the only play action signs in a guest', async ({ page }) => {
  await page.setViewportSize({ width: 860, height: 720 });
  await page.goto('/');
  await expect(page.locator('#screen-home')).toBeVisible();
  await expect(page.locator('.k1')).toHaveCount(0);
  await page.setViewportSize({ width: 861, height: 720 });
  await expect(page.locator('.k1 .sheet svg')).toBeVisible();
  await expect(page.locator('.k1 .broadcast')).toBeVisible();
  await page.getByTestId('home-play').click();
  await expect(page.locator('#btn-create')).toBeVisible();
  await expect(page).toHaveURL(/#rooms$/);
});

test('K1 spectators can open a live game and the player can return', async ({ browser, page }) => {
  const a = await browser.newContext();
  const b = await browser.newContext();
  const first = await a.newPage();
  const second = await b.newPage();
  const player = await authAsMember(a, first, 'first');
  await authAsMember(b, second, 'second');
  await first.goto('/');
  await expect(first.getByTestId('me')).toContainText(player.displayName);
  await first.getByTestId('me').click();
  await expect(first.getByTestId('nav-logout')).toBeVisible();
  const room = await createRoom(first);
  await joinRoom(second, room);
  await sitBoth(first, second);
  await first.click('#start-modal-btn');
  await second.click('#start-modal-btn');
  await expect.poll(async () => (await (await page.request.get('/api/home')).json()).live.length).toBeGreaterThan(0);
  await page.goto('/');
  await expect(page.locator('.featured')).toContainText(player.displayName);
  const toggle = page.locator('.k1 .toggle');
  await toggle.press('Enter');
  await expect(page.locator('#k1-games .game').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(toggle).toBeFocused();
  await page.locator('.featured').click();
  await expect(page).toHaveURL(room);
  await expect(page.locator('#room-id-nav')).not.toHaveText('');
  await first.goto('/');
  await first.getByTestId('resume-my-game').click();
  await expect(first).toHaveURL(room);
  await expect(first.locator('#room-id-nav')).not.toHaveText('');
});

test('K1 keeps tournament and room returns accessible together on a narrow desktop', async ({ page, context }) => {
  await authAsMember(context, page, 'player');
  await page.setViewportSize({ width: 861, height: 640 });
  await page.route('**/api/home', route => route.fulfill({ json: {
    myGame: { roomId: '#ABC', state: 'playing', opponent: 'Alice' },
    myMatches: [{ tournamentId: 't1', pairingId: 'p1', tournamentName: 'Cup', opponent: 'Bob', state: 'InProgress' }],
    live: [], stats: { online: 1, playing: 0 },
  } }));
  await page.goto('/');
  const room = page.getByTestId('resume-my-game');
  const match = page.locator('.k1 aside a').last();
  await expect(room).toHaveAttribute('href', '/room?id=%23ABC');
  await expect(match).toHaveAttribute('href', '/tournament-match?tournamentId=t1&pairingId=p1');
  await room.click({ trial: true });
  await match.click({ trial: true });
  await expect(page.locator('.k1 .broadcast')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(861);
});
