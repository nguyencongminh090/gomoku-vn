/** pwa.ts — #602: v1's service worker (installable + offline page; it caches nothing else), registered by v2 too. */
export function registerServiceWorker(win: Window = window): void {
  if (!('serviceWorker' in win.navigator)) return;
  win.addEventListener('load', () => { win.navigator.serviceWorker.register('/sw.js').catch(() => {}); }, { once: true });
}
