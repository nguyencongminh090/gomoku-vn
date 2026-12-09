import { test, expect } from './helpers/fixtures';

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
    await expect(page).toHaveTitle('Chơi Cờ Caro Online miễn phí — Play3CR');
    await expect(page.locator('#public-landing')).toBeVisible();
    await expect(page.locator('#pland-guest')).toBeVisible();
    await expect(page.locator('#public-landing a[href="login.html"]')).toBeVisible();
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
