const { chromium } = require('/run/media/ngmint/Data/Programming/Programming/HTML/gomoku-vn/node_modules/playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/run/media/ngmint/Data/Application/playwright/ms-playwright/chromium-1255/chrome-linux64/chrome' });
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'vi-VN' });
  const p = await ctx.newPage();
  const errs = [];
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:3123/', { waitUntil: 'networkidle' });
  await p.click('#c2-play');
  await p.waitForTimeout(2000);
  console.log('after play:', p.url(), await p.evaluate(() => ({ rooms: !!document.querySelector('[data-testid=rooms-section]'), c2: !!document.querySelector('.c2-root'), user: localStorage.getItem('gvn_user') })));
  await p.click('.pnav__links a[href="/"]');
  await p.waitForTimeout(1200);
  console.log('home again:', await p.evaluate(() => ({ c2: !!document.querySelector('.c2-root'), h1: document.querySelector('h1')?.textContent, board: !!document.querySelector('.c2-face svg') })));
  await p.setViewportSize({ width: 800, height: 900 });
  await p.waitForTimeout(600);
  console.log('800px:', await p.evaluate(() => ({ c2: !!document.querySelector('.c2-root'), phone: !!document.querySelector('#screen-home') })));
  await p.setViewportSize({ width: 1440, height: 900 });
  await p.waitForTimeout(600);
  console.log('back 1440:', await p.evaluate(() => ({ c2: !!document.querySelector('.c2-root'), board: !!document.querySelector('.c2-face svg') })));
  // scroll to land slide 2, check the target card fully shown and the flying board faded
  await p.evaluate(() => scrollTo(0, document.querySelector('.c2-s2').getBoundingClientRect().top + scrollY - 56));
  await p.waitForTimeout(500);
  console.log('landed:', await p.evaluate(() => ({ navTop: Math.round(document.querySelector('.pnav').getBoundingClientRect().top), s2top: Math.round(document.querySelector('.c2-s2').getBoundingClientRect().top), ghost: getComputedStyle(document.querySelector('.c2-target')).opacity, fly: getComputedStyle(document.querySelector('.c2-fly')).opacity })));
  await p.screenshot({ path: 'shots/flow-landed.png' });
  console.log('errors', errs);
  await b.close();
})();
