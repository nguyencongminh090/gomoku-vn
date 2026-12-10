/**
 * tab-swipe.ts — phone swipe between the tab-bar pages (Sảnh ↔ Phòng ↔ Xếp hạng ↔ Giải đấu ↔ Tôi):
 * = client/js/platform-shell.js #421 (#604 (c)). The page follows the finger once the gesture locks horizontal; on
 * release it slides off and the next tab opens (past 30 % of the width, or a flick), or springs back. No wrap.
 * Gestures that belong to something else are left alone: inputs, the board, sideways scrollers, open dialogs, the OS
 * back-gesture edges, zoom. Unlike v1 there is no page load: the arrival slide waits for the new content to mount.
 */
const SWIPE = { lock: 10, commit: 0.3, flickMin: 40, flick: 0.4, edge: 24, resist: 0.25, wait: 4000 };
const NO_SWIPE = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], canvas, .gboard, [data-no-swipe], dialog, [role="dialog"], [aria-modal="true"]';

/** True when the touch starts inside something that scrolls sideways itself. */
function inHScroller(node: Element | null): boolean {
  for (let n = node; n && n !== document.body && n.nodeType === 1; n = n.parentElement) {
    if (n.scrollWidth > n.clientWidth + 1) {
      const ox = getComputedStyle(n).overflowX;
      if (ox === 'auto' || ox === 'scroll') return true;
    }
  }
  return false;
}

/** The tab link a swipe goes to, or null. dir = +1 (next, finger moved left) / -1 (previous). */
function swipeTarget(dir: number): HTMLAnchorElement | null {
  const bar = document.querySelector('.ptabbar');
  if (!bar || !bar.getClientRects().length) return null; // desktop: bar is display:none; room pages have no bar
  const tabs = [...bar.querySelectorAll('a')];
  const i = tabs.findIndex((a) => a.classList.contains('is-active'));
  if (i < 0) return null; // clubs/learn/social/settings: not a tab-bar page
  return tabs[i + dir] ?? null;
}

const reducedMotion = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function motion() {
  const cs = getComputedStyle(document.documentElement);
  return {
    dur: parseFloat(cs.getPropertyValue('--pswipe-dur')) || 240,
    ease: cs.getPropertyValue('--pswipe-ease').trim() || 'ease-out',
    inShift: parseFloat(cs.getPropertyValue('--pswipe-in')) || 0.3, // arrival starts this fraction of the width away
  };
}

/** The parts of the page that move: visible children of <main>, looking through `display: contents` wrappers. */
function panes(): HTMLElement[] {
  const out: HTMLElement[] = [];
  const add = (el: Element) => {
    for (const c of el.children as HTMLCollectionOf<HTMLElement>) {
      if (c.hidden) continue;
      if (c.style.display === 'contents') add(c);
      else if (c.getClientRects().length) out.push(c);
    }
  };
  const main = document.querySelector('main');
  if (main) add(main);
  return out;
}

const cancelSlides = (c: HTMLElement) => c.getAnimations?.().forEach((a) => { if (a.id === 'pswipe') a.cancel(); });

/** Drop every swipe offset/animation. */
function reset(list: HTMLElement[]): void {
  for (const c of list) { c.style.translate = ''; cancelSlides(c); }
}

/** Animate the panes from x0 to x1 px; fill forwards (the caller resets). Calls done() at the end. */
function movePanes(list: HTMLElement[], x0: number, x1: number, dur: number, ease: string, done: () => void): void {
  if (!list.length || typeof list[0]!.animate !== 'function' || reducedMotion() || dur <= 0) { done(); return; }
  let left = list.length;
  for (const c of list) {
    c.style.translate = '';
    const a = c.animate([{ translate: `${x0}px 0` }, { translate: `${x1}px 0` }], { duration: dur, easing: ease, fill: 'forwards' });
    a.id = 'pswipe';
    a.onfinish = a.oncancel = () => { if (--left === 0) done(); };
  }
}

/** Arrival: once the page behind the link has mounted, its content slides in from the side the finger pushed it from. */
function slideInWhenNew(dir: number, old: HTMLElement[]): void {
  if (reducedMotion()) return;
  const until = Date.now() + SWIPE.wait;
  const look = () => {
    const list = panes();
    if (!list.length || list.some((c) => old.includes(c))) { if (Date.now() < until) requestAnimationFrame(look); return; }
    const m = motion();
    movePanes(list, dir * window.innerWidth * m.inShift, 0, m.dur, m.ease, () => list.forEach(cancelSlides));
  };
  requestAnimationFrame(look);
}

/** Released past the threshold: slide the page off, then open the tab. */
function commit(to: HTMLAnchorElement, dir: number, x: number): void {
  const m = motion();
  const w = window.innerWidth;
  const rest = Math.max(0, 1 - Math.abs(x) / w); // remaining distance → shorter settle
  const old = panes();
  movePanes(old, x, -dir * w, Math.max(120, Math.round(m.dur * rest)), m.ease, () => {
    to.click(); // the Link routes it; a nav guard may refuse, so the old content always comes back
    reset(old);
    slideInWhenNew(dir, old);
  });
}

interface Gesture { x: number; y: number; lock: boolean; dx: number; lx: number; lt: number; v: number; next: HTMLAnchorElement | null; prev: HTMLAnchorElement | null; panes: HTMLElement[] }

/** One set of document listeners for the life of the app; returns the unbind (tests). */
export function bindTabSwipe(): () => void {
  let g: Gesture | null = null;
  const springBack = (s: Gesture, x: number) => {
    const m = motion();
    movePanes(s.panes, x, 0, m.dur, m.ease, () => reset(s.panes));
  };
  const start = (e: TouchEvent) => {
    g = null;
    if (e.touches.length !== 1) return;
    const p = e.touches[0]!;
    if (p.clientX < SWIPE.edge || p.clientX > window.innerWidth - SWIPE.edge) return;
    if (window.visualViewport && window.visualViewport.scale > 1.01) return;
    const tgt = e.target as Element;
    if (tgt.closest?.(NO_SWIPE)) return;
    // modals can stay in the DOM hidden by CSS: only a visible one blocks
    if ([...document.querySelectorAll('dialog[open], [aria-modal="true"]')].some((m) => m.getClientRects().length)) return;
    if (inHScroller(tgt)) return;
    g = { x: p.clientX, y: p.clientY, lock: false, dx: 0, lx: p.clientX, lt: Date.now(), v: 0, next: null, prev: null, panes: [] };
  };
  // Not passive: once the gesture is ours, preventDefault keeps the page from also scrolling.
  const move = (e: TouchEvent) => {
    if (!g) return;
    const p = e.touches[0]!;
    const dx = p.clientX - g.x, dy = p.clientY - g.y;
    if (!g.lock) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE.lock) return;
      const sel = window.getSelection?.();
      if (Math.abs(dy) >= Math.abs(dx) || e.cancelable === false || (sel && String(sel))) { g = null; return; } // a scroll
      g.next = swipeTarget(1);
      g.prev = swipeTarget(-1);
      if (!g.next && !g.prev) { g = null; return; } // not a tab page / desktop
      g.lock = true;
      g.panes = reducedMotion() ? [] : panes();
    }
    if (e.cancelable) e.preventDefault();
    const now = Date.now();
    if (now > g.lt) { g.v = 0.6 * ((p.clientX - g.lx) / (now - g.lt)) + 0.4 * g.v; g.lx = p.clientX; g.lt = now; }
    g.dx = dx;
    const x = (dx < 0 ? g.next : g.prev) ? dx : dx * SWIPE.resist; // no tab that way: rubber band
    for (const c of g.panes) c.style.translate = x ? `${x}px 0` : '';
  };
  const end = (e: TouchEvent) => {
    const s = g;
    g = null;
    if (!s || !s.lock) return;
    const x = e.changedTouches[0]!.clientX - s.x;
    const dir = x < 0 ? 1 : -1;
    const to = dir > 0 ? s.next : s.prev;
    const far = Math.abs(x) >= SWIPE.commit * window.innerWidth;
    const flick = Math.abs(x) >= SWIPE.flickMin && Math.abs(s.v) >= SWIPE.flick && Math.sign(s.v) === Math.sign(x);
    if (to && (far || flick)) commit(to, dir, x);
    else springBack(s, to ? x : x * SWIPE.resist);
  };
  const cancel = () => {
    const s = g;
    g = null;
    if (s && s.lock) springBack(s, s.dx);
  };
  document.addEventListener('touchstart', start, { passive: true });
  document.addEventListener('touchmove', move, { passive: false });
  document.addEventListener('touchend', end, { passive: true });
  document.addEventListener('touchcancel', cancel, { passive: true });
  return () => {
    document.removeEventListener('touchstart', start);
    document.removeEventListener('touchmove', move);
    document.removeEventListener('touchend', end);
    document.removeEventListener('touchcancel', cancel);
  };
}
