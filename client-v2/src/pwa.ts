/** pwa.ts — #602: v1's service worker (installable + offline page; it caches nothing else), registered by v2 too. */
import { signal } from '@preact/signals';
export function registerServiceWorker(win: Window = window): void {
  if (!('serviceWorker' in win.navigator)) return;
  win.addEventListener('load', () => { win.navigator.serviceWorker.register('/sw.js').catch(() => {}); }, { once: true });
}

/*
 * Install banner (#674, v1's pwa-install.js). Chrome/Edge/Android hand us `beforeinstallprompt`; iOS has no such
 * event, so the banner there only explains "Share → Add to Home Screen". The event fires once, early: main.tsx
 * captures it before the lazy home chunk that draws the banner (pwa-banner.tsx) exists.
 */
const DISMISS_KEY = 'play3cr_pwa_dismissed';
const DISMISS_DAYS = 14;

export interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown> | void;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export const installPrompt = signal<InstallPromptEvent | null>(null);

export function captureInstallPrompt(win: Window = window): void {
  win.addEventListener('beforeinstallprompt', (e) => {
    if (isStandalone(win) || wasDismissed()) return; // no banner to offer: leave the browser its own install UI
    e.preventDefault();
    installPrompt.value = e as InstallPromptEvent;
  });
  win.addEventListener('appinstalled', () => { installPrompt.value = null; });
}

export function isStandalone(win: Window = window): boolean {
  return !!(win.matchMedia?.('(display-mode: standalone)').matches || (win.navigator as { standalone?: boolean }).standalone);
}

/** iPhone/iPad browser that can "Add to Home Screen". In-app webviews (Facebook, Zalo…) have no such entry. */
export function isIosBrowser(ua: string = navigator.userAgent, maxTouch: number = navigator.maxTouchPoints): boolean {
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && maxTouch > 1); // iPadOS reports as Mac
  return ios && /Safari/.test(ua) && !/FBAN|FBAV|Instagram|Line\/|Zalo|OPiOS/.test(ua);
}

export function wasDismissed(now: number = Date.now()): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY));
    return !!at && now - at < DISMISS_DAYS * 86400000;
  } catch { return false; }
}

export function rememberDismissed(): void {
  try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch { /* private mode: the banner returns next visit */ }
}
