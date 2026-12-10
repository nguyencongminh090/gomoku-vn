/** i18n.ts — v1's texts (virtual:i18n, cut at build time) + the few v2-only ones. One language is loaded at a time. */
import { signal } from '@preact/signals';
import { OWN, type Lang } from './texts';

export type { Lang };
const KEY = 'play3cr_lang';

export const lang = signal<Lang>('vi');
const dict = signal<Record<string, string>>({});
const extraDicts = signal<Record<string, string>>({});
const extraLoaders = new Set<(l: Lang) => Promise<Record<string, string>>>();

const load = async (l: Lang): Promise<Record<string, string>> => (l === 'en' ? await import('virtual:i18n/en') : await import('virtual:i18n/vi')).default;

/** Register a lazy page-scoped dictionary (e.g. admin.* keys) so language switches reload it automatically. */
export async function registerDictLoader(loader: (l: Lang) => Promise<Record<string, string>>): Promise<void> {
  extraLoaders.add(loader);
  const d = await loader(lang.value);
  extraDicts.value = { ...extraDicts.value, ...d };
}

/** URL first (/en/v2/…, #548), then the language saved by v1. */
export function initialLang(pathname = location.pathname): Lang {
  if (/^\/en(\/|$)/.test(pathname)) return 'en';
  try { return localStorage.getItem(KEY) === 'en' ? 'en' : 'vi'; } catch { return 'vi'; }
}

export async function setLang(l: Lang): Promise<void> {
  const [d, ...extras] = await Promise.all([load(l), ...[...extraLoaders].map((fn) => fn(l))]);
  dict.value = d;
  if (extras.length) extraDicts.value = Object.assign({}, ...extras);
  lang.value = l;
  document.documentElement.lang = l;
  try { localStorage.setItem(KEY, l); } catch { /* private mode */ }
  // #589: the server cannot read localStorage; the cookie lets it send the static shell in this language.
  document.cookie = `${KEY}=${l}; path=/; max-age=31536000; SameSite=Lax`;
  window.dispatchEvent(new Event('langchange')); // SocketClient's banner re-renders on it
}

export function t(key: string, vars?: Record<string, string | number>): string {
  let s = OWN[lang.value][key] ?? extraDicts.value[key] ?? dict.value[key] ?? key;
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
