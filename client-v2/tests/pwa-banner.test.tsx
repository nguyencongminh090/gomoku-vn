/** #674: the install banner v1 had on the home screen (port of v1's pwa-install.test.js). */
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { setLang } from '../src/i18n';
import { captureInstallPrompt, installPrompt, isIosBrowser, wasDismissed } from '../src/pwa';
import { InstallBanner } from '../src/pwa-banner';

const IOS_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const IOS_CHROME = IOS_SAFARI.replace('Version/17.0', 'CriOS/120.0');
const host = document.createElement('div');
const q = (s: string) => host.querySelector<HTMLElement>(s);
const show = () => act(() => render(<InstallBanner />, host));
const offer = async (outcome: 'accepted' | 'dismissed' = 'accepted') => {
  const e = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: vi.fn(), userChoice: Promise.resolve({ outcome }) });
  await act(() => { window.dispatchEvent(e); });
  return e;
};
const click = async (s: string) => { await act(async () => { q(s)!.click(); await Promise.resolve(); }); };

beforeAll(async () => { await setLang('vi'); captureInstallPrompt(); });
beforeEach(() => { localStorage.clear(); installPrompt.value = null; });
afterEach(() => { render(null, host); vi.restoreAllMocks(); });

test('isIosBrowser: Safari and iOS Chrome yes; in-app webview and desktop no', () => {
  expect(isIosBrowser(IOS_SAFARI, 5)).toBe(true);
  expect(isIosBrowser(IOS_CHROME, 5)).toBe(true);
  expect(isIosBrowser(`${IOS_SAFARI} Instagram 300.0`, 5)).toBe(false);
  expect(isIosBrowser('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', 0)).toBe(false);
  expect(isIosBrowser('Mozilla/5.0 (X11; Linux x86_64) Chrome/120 Safari/537.36', 0)).toBe(false);
});

test('a dismissal holds for 14 days', () => {
  const now = Date.now();
  localStorage.setItem('play3cr_pwa_dismissed', String(now - 2 * 86400000));
  expect(wasDismissed(now)).toBe(true);
  localStorage.setItem('play3cr_pwa_dismissed', String(now - 15 * 86400000));
  expect(wasDismissed(now)).toBe(false);
});

describe('banner', () => {
  test('nothing until the browser offers an install; an offer made before it mounts is kept', async () => {
    await show();
    expect(q('.pwa-banner')).toBeNull();
    render(null, host);
    const e = await offer();
    expect(e.defaultPrevented).toBe(true);
    await show();
    expect(q('.pwa-banner__title')!.textContent).toBe('Cài ứng dụng Play3CR');
  });

  test('Install opens the native prompt; accepted removes the banner without a dismissal', async () => {
    await show();
    const e = await offer();
    await click('.pwa-banner__cta');
    expect(e.prompt).toHaveBeenCalledTimes(1);
    expect(q('.pwa-banner')).toBeNull();
    expect(wasDismissed()).toBe(false);
  });

  test('declining the native prompt counts as a dismissal', async () => {
    await show();
    await offer('dismissed');
    await click('.pwa-banner__cta');
    expect(q('.pwa-banner')).toBeNull();
    expect(wasDismissed()).toBe(true);
  });

  test('appinstalled removes it', async () => {
    await show();
    await offer();
    await act(() => { window.dispatchEvent(new Event('appinstalled')); });
    expect(q('.pwa-banner')).toBeNull();
  });

  test('close remembers: the next visit shows nothing', async () => {
    await show();
    await offer();
    await click('.pwa-banner__close');
    expect(q('.pwa-banner')).toBeNull();
    render(null, host);
    await show();
    expect(q('.pwa-banner')).toBeNull();
  });

  test('after a dismissal the browser keeps its own install UI', async () => {
    localStorage.setItem('play3cr_pwa_dismissed', String(Date.now()));
    expect((await offer()).defaultPrevented).toBe(false);
  });

  test('iOS: no event needed, the button shows the Share steps', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(IOS_SAFARI);
    await show();
    await click('.pwa-banner__cta');
    expect(q('.pwa-banner__sub')!.textContent).toContain('Thêm vào MH chính');
    expect(q('.pwa-banner__cta')).toBeNull();
  });

  test('not shown inside the installed app', async () => {
    window.matchMedia = vi.fn(() => ({ matches: true })) as never;
    try {
      await offer();
      await show();
      expect(q('.pwa-banner')).toBeNull();
    } finally { delete (window as { matchMedia?: unknown }).matchMedia; }
  });
});
