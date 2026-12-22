/**
 * route-css.ts — v1's page sheets are global (lobby.css styles bare buttons, links, cards). In the SPA every sheet a
 * visited page loaded stays in the document, so after home → profile, home's rules restyle profile (#604 Trap).
 * server/v2/shell.js writes the route → CSS files map (dist/shell.json) into #v2-route-css; on each route this turns
 * off every route sheet the current route does not use. main.tsx's own sheets are in no route list: always on.
 * Off = media="not all", never link.disabled: a sheet disabled while it downloads fires `load` but stays unapplied after
 * disabled = false (Chromium, WebKit), so leaving a page before its CSS arrived left that page unstyled on return.
 * Dev server (no map, <style> tags) and jsdom: no-op.
 */
type CssMap = Record<string, string[]>;
let map: CssMap | null = null;
let current: string | null = null;
let observer: MutationObserver | null = null;

function readMap(): CssMap {
  if (map) return map;
  try { map = JSON.parse(document.getElementById('v2-route-css')?.textContent || '{}') as CssMap; } catch { map = {}; }
  return map;
}

/** '/v2/assets/x-123.css' → 'assets/x-123.css', the form shell.json uses. */
const fileOf = (href: string): string => { const i = href.indexOf('/assets/'); return i < 0 ? '' : href.slice(i + 1); };

function apply(): void {
  const m = readMap();
  if (!current) return;
  const all = new Set(Object.values(m).flat());
  if (!all.size) return;
  const own = new Set(m[current] ?? []);
  for (const l of document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')) {
    const f = fileOf(l.getAttribute('href') || '');
    if (!all.has(f)) continue;
    const media = own.has(f) ? '' : 'not all';
    if (l.media !== media) l.media = media;
  }
}

/** Tests only: forget the map read from the page. */
export function _resetRouteCssForTest(): void { map = null; current = null; observer?.disconnect(); observer = null; }

/** Route CSS name: shell.json keys are the page file names (tournament-match, puzzles_play, …). */
export function scopeRouteCss(route: string): void {
  current = route;
  apply();
  // Vite's preload helper adds a page's <link>s when its chunk is imported, possibly while another route shows.
  if (!observer && typeof MutationObserver !== 'undefined' && Object.keys(readMap()).length) {
    observer = new MutationObserver(apply);
    observer.observe(document.head, { childList: true });
  }
}
