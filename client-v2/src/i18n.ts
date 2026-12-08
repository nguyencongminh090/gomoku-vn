/** i18n.ts — v1's texts (virtual:i18n, cut at build time) + the few v2-only ones. One language is loaded at a time. */
import { signal } from '@preact/signals';

export type Lang = 'vi' | 'en';
const KEY = 'play3cr_lang';

const OWN: Record<Lang, Record<string, string>> = {
  vi: {
    'v2.create': 'Tạo phòng', 'v2.create_rated': 'Tạo phòng xếp hạng', 'v2.join': 'Vào phòng', 'v2.room_code': 'Mã phòng', 'v2.lab': 'Đo máy', 'v2.sit': 'Ngồi vào',
    'v2.stand': 'Đứng dậy', 'v2.back_to_game': 'Ván của bạn đang chạy', 'v2.back': 'Quay lại ván', 'v2.analyze': 'Phân tích bằng engine',
    'v2.engine_stop': 'Tắt engine', 'v2.engine_elsewhere': 'Engine đang chạy ở tab khác', 'v2.engine_take': 'Chạy ở đây',
    'v2.engine_error': 'Engine không chạy được ({code})', 'v2.engine_loading': 'Đang tải engine…', 'v2.engine_searching': 'Đang tính…',
    'v2.engine_paused': 'Engine đã tắt khi tab bị ẩn', 'v2.not_ported': 'Bản v2 chưa có phần khai cuộc này.', 'v2.open_v1': 'Mở bằng bản hiện tại',
    'v2.not_found': 'Không có trang này', 'v2.presence_active': 'Đang ở bàn', 'v2.presence_away': 'Rời tab', 'v2.presence_disconnected': 'Mất kết nối',
    'v2.win': '{name} thắng', 'v2.copy': 'Chép kết quả', 'v2.copied': 'Đã chép', 'v2.draw': 'Hoà', 'v2.best': 'Nước tốt nhất', 'v2.depth': 'Độ sâu', 'v2.threads': 'Luồng', 'v2.speed': 'Tốc độ',
  },
  en: {
    'v2.create': 'Create room', 'v2.create_rated': 'Create rated room', 'v2.join': 'Join room', 'v2.room_code': 'Room code', 'v2.lab': 'Device check', 'v2.sit': 'Sit here',
    'v2.stand': 'Stand up', 'v2.back_to_game': 'Your game is still running', 'v2.back': 'Back to the game', 'v2.analyze': 'Analyse with the engine',
    'v2.engine_stop': 'Turn the engine off', 'v2.engine_elsewhere': 'The engine runs in another tab', 'v2.engine_take': 'Run it here',
    'v2.engine_error': 'The engine could not run ({code})', 'v2.engine_loading': 'Loading the engine…', 'v2.engine_searching': 'Searching…',
    'v2.engine_paused': 'The engine was turned off while the tab was hidden', 'v2.not_ported': 'v2 does not have this opening yet.', 'v2.open_v1': 'Open the current version',
    'v2.not_found': 'No such page', 'v2.presence_active': 'At the board', 'v2.presence_away': 'Tab in background', 'v2.presence_disconnected': 'Disconnected',
    'v2.win': '{name} wins', 'v2.copy': 'Copy results', 'v2.copied': 'Copied', 'v2.draw': 'Draw', 'v2.best': 'Best move', 'v2.depth': 'Depth', 'v2.threads': 'Threads', 'v2.speed': 'Speed',
  },
};

export const lang = signal<Lang>('vi');
const dict = signal<Record<string, string>>({});

const load = async (l: Lang): Promise<Record<string, string>> => (l === 'en' ? await import('virtual:i18n/en') : await import('virtual:i18n/vi')).default;

/** URL first (/en/v2/…, #548), then the language saved by v1. */
export function initialLang(pathname = location.pathname): Lang {
  if (/^\/en(\/|$)/.test(pathname)) return 'en';
  try { return localStorage.getItem(KEY) === 'en' ? 'en' : 'vi'; } catch { return 'vi'; }
}

export async function setLang(l: Lang): Promise<void> {
  const d = await load(l);
  dict.value = d;
  lang.value = l;
  document.documentElement.lang = l;
  try { localStorage.setItem(KEY, l); } catch { /* private mode */ }
  window.dispatchEvent(new Event('langchange')); // SocketClient's banner re-renders on it
}

export function t(key: string, vars?: Record<string, string | number>): string {
  let s = OWN[lang.value][key] ?? dict.value[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}
(window as any).t = t; // SocketClient reads the global

/** A server `{code, message}` in the reader's language. */
export function serverMessage(d: { code?: string; message?: string; error?: string; vars?: Record<string, string | number> } | null | undefined): string {
  const key = d?.code ? `err.${d.code.toLowerCase()}` : '';
  const s = key ? t(key, d!.vars) : '';
  return s && s !== key ? s : d?.message || d?.error || d?.code || '';
}
