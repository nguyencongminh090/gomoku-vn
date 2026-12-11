/**
 * #615: what the server's shell shows beyond nav + heading, drawn again by the page so render() keeps it.
 * server/v2/shell.js seedHtml and langLink emit the same elements.
 */
import { lang } from './i18n';
import { appBase, route } from './router';

let seed: { at: string; path: string; title: string; text: string } | null = null;

/** Reads the shell's summary before the first render replaces #app. It belongs to the address the document opened on. */
export function captureSeed(): void {
  const el = document.querySelector<HTMLElement>('#app [data-seed]');
  seed = el && { at: location.pathname + location.search, path: el.dataset.seed!, title: el.querySelector('h1')!.textContent!, text: el.querySelector('p')!.textContent! };
}

/** A normal link (full load) to this page in the other language; `to` is the app path. */
export function LangLink({ to }: { to: string }) {
  const other = lang.value === 'en' ? 'vi' : 'en';
  // The saved choice would otherwise win over the unprefixed (vi) address.
  const keep = () => {
    try { localStorage.setItem('play3cr_lang', other); } catch { /* private mode */ }
    document.cookie = `play3cr_lang=${other}; path=/; max-age=31536000; SameSite=Lax`;
  };
  return (
    <p class="lang-alt"><a href={`${other === 'en' ? '/en' : ''}${appBase()}${to}`} hreflang={other} lang={other} onClick={keep}>{other === 'en' ? 'English' : 'Tiếng Việt'}</a></p>
  );
}

/** The entity summary while the page's data loads; nothing on any address but the opened one. */
export function SeedSummary() {
  void route.value; // re-check after a client navigation
  if (!seed || seed.at !== location.pathname + location.search) return null;
  return <div class="seed" data-seed={seed.path}><h1>{seed.title}</h1><p>{seed.text}</p><LangLink to={seed.path} /></div>;
}
