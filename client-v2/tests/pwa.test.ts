/** #602: v2 registers v1's service worker. The manifest links are checked in server/tests/v2-root.test.js. */
import { expect, test, vi } from 'vitest';
import { registerServiceWorker } from '../src/pwa';

test('registers /sw.js on load; does nothing without service worker support', () => {
  const register = vi.fn(() => Promise.reject(new Error('insecure origin')));
  const win = Object.assign(new EventTarget(), { navigator: { serviceWorker: { register } } });
  registerServiceWorker(win as unknown as Window);
  expect(register).not.toHaveBeenCalled();
  win.dispatchEvent(new Event('load'));
  expect(register).toHaveBeenCalledWith('/sw.js');
  expect(() => registerServiceWorker(Object.assign(new EventTarget(), { navigator: {} }) as unknown as Window)).not.toThrow();
});
