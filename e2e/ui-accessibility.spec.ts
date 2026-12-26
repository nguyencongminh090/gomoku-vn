import { test, expect } from '@playwright/test';

test('phone Home links stay above Flow in both tab directions', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  await page.locator('.ptabbar--flow').waitFor();
  await page.evaluate(() => document.fonts.ready);
  // WebKit reserves a scrollbar gutter inside the 320px viewport.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  for (const copy of await page.locator('.lp-pitch, .lp-features p').all()) {
    await expect(copy).toHaveCSS('font-size', '16px');
  }
  for (const link of await page.locator('.pnav__brand, .pnav__login, .lp-guides a').all()) {
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  const features = page.locator('.lp-features a');
  await expect(features).toHaveCount(4);
  for (const link of await features.all()) {
    await expect(link).toHaveCSS('text-decoration-line', 'underline');
    await link.scrollIntoViewIfNeeded();
    expect(await link.evaluate(a => {
      const r = a.closest('li')!.querySelector('p')!.getBoundingClientRect();
      return document.elementFromPoint(r.x + 10, r.y + 10) === a;
    })).toBe(true);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator('.hq-play').focus();
  // The SVG canvas has transparent space above the crest. Measure the painted
  // surface and raised icon, including their actual transforms and safe inset.
  const crest = await page.locator('.ptabbar--flow .flow-base').boundingBox();
  const active = await page.locator('.ptabbar--flow a.is-active .icon').boundingBox();
  const barTop = Math.min(crest!.y, active!.y);
  expect(barTop).toBeLessThan(640);
  for (const key of ['Tab', 'Shift+Tab']) {
    const end = key === 'Tab' ? '.lp-guides a:last-child' : '.hq-play';
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press(key);
      const focused = page.locator(':focus');
      const r = (await focused.boundingBox())!;
      expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.y + r.height).toBeLessThanOrEqual(barTop);
      if (await focused.evaluate((el, selector) => el.matches(selector), end)) break;
    }
    await expect(page.locator(end)).toBeFocused();
  }
});

test('Flow uses the dark glass surface and the light house clears 3:1', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  const mode = page.locator('.pnav__mode');
  await mode.waitFor();
  if (await page.locator('html[data-mode=light]').count()) await mode.click();
  await expect(page.locator('.ptabbar .flow-base')).toHaveCSS('fill', /rgba.*39, 45, 46, 0[.]9(88|9)/);
  await mode.click();
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'light');
  const icon = page.locator('.ptabbar a.is-active .icon');
  const box = (await icon.boundingBox())!;
  // boundingBox is in CSS pixels, including on the 2x Desktop Safari project.
  const shot = await page.screenshot({ animations: 'disabled', scale: 'css' });
  const contrast = await page.evaluate(async ({ png, x, y }) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + png;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    const luminance = (dy: number) => {
      const [r, g, b] = Array.from(ctx.getImageData(x, y + dy, 1, 1).data, v => v / 255)
        .map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
      return .2126 * r + .7152 * g + .0722 * b;
    };
    return (luminance(13) + .05) / (luminance(0) + .05);
  }, { png: shot.toString('base64'), x: box.x + box.width / 2 - 5, y: box.y + box.height / 2 });
  expect(contrast).toBeGreaterThanOrEqual(3);
});

test('#724 desktop Home changes its picture with the theme and respects reduced motion', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const picture = page.locator('.hs-pic');
  const image = () => picture.evaluate(el => getComputedStyle(el).backgroundImage);
  const initial = await image();
  expect(initial).toMatch(/still-(light|dark)/);
  await expect(picture).toHaveCSS('animation-name', 'none');
  await page.locator('.pnav__mode').click();
  await expect.poll(image).not.toBe(initial);
  await expect(page.getByTestId('home-play')).toHaveCSS('transition-duration', '0s');
});

test('tap centers a point in a scaled crop and dragging does not trigger a second move', async ({ page }) => {
  await page.addScriptTag({ path: 'client-v2/src/shared/js/avatar-crop.js' });
  await page.addStyleTag({ content: '.pcrop__view {width:140px} canvas {width:100%}' });
  await page.evaluate(() => {
    const source = document.createElement('canvas');
    source.width = 560;
    source.height = 280;
    const ctx = source.getContext('2d')!;
    ctx.fillStyle = 'red';
    ctx.fillRect(345, 0, 10, 280);
    void (window as any).AvatarCrop.open(null, { decode: () => ({ source, width: 560, height: 280 }) });
  });
  const view = page.locator('.pcrop__view');
  const red = (x: number) => view.locator('canvas').evaluate((c: HTMLCanvasElement, x) =>
    c.getContext('2d')!.getImageData(x, 140, 1, 1).data[0], x);
  expect(await red(210)).toBe(255);
  await view.click({ position: { x: 105, y: 70 } });
  expect(await red(140)).toBe(255);
  await view.evaluate(el => { el.style.width = '280px'; });
  await view.dragTo(view, { sourcePosition: { x: 20, y: 70 }, targetPosition: { x: 40, y: 70 } });
  expect(await red(160)).toBe(255);
});
