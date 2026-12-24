/** dm-notify.ts — desktop notification for a private message while the page is in the background (v1 private-chat.js, B159). */
import { t } from './i18n';

/** Ask once, on a user gesture that starts a conversation. Never on load, never again after an answer. */
export function askDmNotifyPermission(): void {
  if (typeof Notification === 'undefined' || Notification.permission !== 'default') return;
  try { void Notification.requestPermission()?.catch(() => {}); } catch { /* legacy browsers */ }
}

export function showDmNotification(peerId: string, name: string, text: string, open: () => void): void {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  if (!document.hidden && document.hasFocus()) return;
  try {
    const n = new Notification(`${t('private_chat.notif_from')} ${name}`, { body: text, tag: `pm-${peerId}` });
    n.onclick = () => { window.focus(); open(); n.close(); };
  } catch { /* Android Chrome: the constructor throws */ }
}
