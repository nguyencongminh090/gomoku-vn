import { expect, test } from '@playwright/test';

for (const width of [375, 1280]) {
  test(`Flow Tabs keeps the indicator on the selected tab at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/lab');
    const row = page.getByRole('tablist', { name: 'Demo' });
    const tabs = row.getByRole('tab');
    await tabs.last().click();
    const aligned = () => row.evaluate(el => {
      const tab = el.querySelector<HTMLElement>('[aria-selected="true"]')!;
      const bar = getComputedStyle(el, '::before');
      return bar.content !== 'none' &&
        Math.abs(new DOMMatrix(bar.transform).m41 - tab.offsetLeft) < 1 &&
        Math.abs(parseFloat(bar.width) - tab.offsetWidth) < 1 &&
        Math.abs(parseFloat(bar.height) - tab.offsetHeight) < 1 &&
        parseFloat(bar.top) === tab.offsetTop;
    });
    await expect.poll(aligned).toBe(true);

    // Change only child geometry. Long labels must scroll on a phone.
    await tabs.first().evaluate(el => { el.style.minWidth = '260px'; });
    if (width === 375) {
      expect(await row.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);
    }
    await expect.poll(aligned).toBe(true);
    await tabs.last().evaluate(el => { el.style.minWidth = '160px'; });
    await expect.poll(aligned).toBe(true);
  });
}

test('Glass demo keeps keyboard focus and the raised icon together with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/lab');
  const bar = page.getByRole('tablist', { name: 'Demo' });
  const home = bar.getByRole('tab', { name: 'Home' });
  const profile = bar.getByRole('tab', { name: 'Profile' });
  await expect(home).toHaveAttribute('aria-selected', 'true');
  await profile.click();
  await expect(profile).toHaveCSS('--lift', '1');
  await page.keyboard.press('ArrowRight');
  await expect(home).toBeFocused();
  await expect(home).toHaveAttribute('aria-selected', 'true');
  await expect(home).toHaveCSS('--lift', '1');
  await expect(profile).toHaveCSS('--lift', '0');
});
