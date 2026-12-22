/** #674: the banner was lost because nothing tied it to the home screen. */
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { expect, test, vi } from 'vitest';
import { installPrompt, type InstallPromptEvent } from '../src/pwa';
import { Home } from '../src/pages/home';

test('the home screen carries the install banner', async () => {
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('{}'))));
  const host = document.createElement('div');
  installPrompt.value = Object.assign(new Event('beforeinstallprompt'), { prompt: vi.fn(), userChoice: new Promise<never>(() => {}) }) as InstallPromptEvent;
  await act(() => render(<Home />, host));
  expect(host.querySelector('.pwa-banner')).not.toBeNull();
  await act(() => render(null, host));
  installPrompt.value = null;
  vi.unstubAllGlobals();
});
