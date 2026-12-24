import { expect, test } from '@playwright/test';
import { authAsMember } from './helpers/auth';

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
  const home = bar.getByRole('tab', { name: 'Sảnh' });
  const profile = bar.getByRole('tab', { name: 'Tôi' });
  await expect(home).toHaveAttribute('aria-selected', 'true');
  await profile.click();
  await expect(profile).toHaveCSS('--lift', '1');
  await page.keyboard.press('ArrowRight');
  await expect(home).toBeFocused();
  await expect(home).toHaveAttribute('aria-selected', 'true');
  await expect(home).toHaveCSS('--lift', '1');
  await expect(profile).toHaveCSS('--lift', '0');
});

test('Mobile Flow navigation follows the route and keeps all five link labels', async ({ context, page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await authAsMember(context, page, 'flow');
  await page.goto('/');
  const nav = page.locator('.ptabbar--flow');
  const links = nav.getByRole('link');
  await expect(links).toHaveCount(5);
  const aligned = async (index: number) => {
    await expect(links.nth(index)).toHaveAttribute('aria-current', 'page');
    await expect.poll(() => nav.evaluate(el => {
      const active = el.querySelector<HTMLElement>('a[aria-current]');
      if (!active) return false;
      const center = el.querySelector('.flow-glass radialGradient')?.getAttribute('cx');
      return Math.abs(Number(center) - active.offsetLeft - active.offsetWidth / 2) < 1 &&
        Number(active.style.getPropertyValue('--lift')) > .99;
    })).toBe(true);
  };
  await aligned(0);
  await expect(nav.locator('a use[href$="-linear"]')).toHaveCount(4);
  await expect(nav.locator('a use[href$="-bold-duotone"]')).toHaveCount(1);
  await expect.poll(() => nav.locator('a use').evaluateAll(nodes =>
    nodes.every(node => (node as SVGUseElement).getBBox().width > 0))).toBe(true);
  for (const i of [1, 2, 3, 4]) {
    await links.nth(i).click();
    await aligned(i);
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page).toHaveURL(/\/u\//);
  await page.goBack();
  await aligned(3);
  await page.setViewportSize({ width: 320, height: 640 });
  await aligned(3);
  for (const label of await nav.locator('a span').all()) await expect(label).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(nav).toBeHidden();
  await expect(page.locator('.pnav__links')).toBeVisible();
  await page.goto('/lab');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(nav).toBeVisible();
  await expect(nav.locator('[aria-current], .flow-glass')).toHaveCount(0);
});

test('Flow surfaces follow the mode toggle and the mobile home palette', async ({ context, page }) => {
  await authAsMember(context, page, 'palette');
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const toggle = page.locator('.pnav__mode:not(.pbell__btn)');
  const nav = page.locator('.ptabbar--flow');
  const base = nav.locator('.flow-base');
  await expect(base).toBeVisible();
  if (await page.locator('html').getAttribute('data-mode') === 'light') await toggle.click();
  const dark = await base.evaluate(el => getComputedStyle(el).fill);
  await toggle.click();
  await expect(base).toHaveCSS('fill', 'rgba(250, 244, 234, 0.95)');
  await expect(nav.locator('a.is-active')).toHaveCSS('color', 'rgb(42, 33, 24)');
  await toggle.click();
  await expect(base).toHaveCSS('fill', dark);
  await toggle.click();

  await nav.getByRole('link').nth(1).click();
  await expect(base).toHaveCSS('fill', 'rgb(255, 255, 255)');
  for (const [skin, color] of Object.entries({
    arena: 'rgb(61, 100, 24)', zen: 'rgb(28, 28, 28)', bento: 'rgb(67, 56, 202)',
  })) {
    await page.evaluate(skin => document.documentElement.dataset.skin = skin, skin);
    await expect(nav.locator('a.is-active')).toHaveCSS('color', color);
  }

  await page.goto('/lab');
  const demo = page.getByRole('tablist', { name: 'Demo' });
  const track = demo.locator('.flow-base');
  await expect(track).toHaveCSS('fill', 'rgb(255, 255, 255)');
  await expect(nav).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await toggle.click();
  await expect(track).toHaveCSS('fill', 'rgba(17, 18, 29, 0.96)');
});

test('Lab controls fit at 320px and dialog focus stays inside until Escape', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/lab');
  const gallery = page.getByTestId('kit-gallery');
  const glass = gallery.getByRole('tablist', { name: 'Demo' });
  await expect(glass.getByRole('tab')).toHaveCount(5);
  expect(await glass.evaluate(row => row.scrollWidth <= row.clientWidth)).toBe(true);
  for (const label of await glass.locator('button span').all()) await expect(label).toHaveCSS('opacity', '1');
  const sound = gallery.getByRole('switch');
  await expect(sound).toHaveCSS('height', '44px');
  await expect(sound).toHaveCSS('width', '44px');
  await gallery.getByText('Âm thanh', { exact: true }).click();
  await expect(sound).not.toBeChecked();
  const values = gallery.locator('.pcard b');
  await expect(values).toHaveCount(2);
  expect(await values.evaluateAll(nodes => nodes[0].getBoundingClientRect().top === nodes[1].getBoundingClientRect().top)).toBe(true);
  const open = gallery.getByRole('button', { name: 'Tạo phòng' });
  await open.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Hủy')).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Đóng' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(dialog.getByText('Đồng ý')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(open).toBeFocused();
});
