/** #604 (c): v1's phone tab swipe (#421, client/tests/tab-swipe.test.js) in the SPA. */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { bindTabSwipe } from '../src/tab-swipe';

let unbind: () => void;
let clicked: string[];
let now: number;
let barHidden: boolean;
const TABS = ['lobby', 'rooms', 'rankings', 'tournaments', 'me'];

function boot(active: string, extra = '') {
  document.body.innerHTML = '<nav class="ptabbar">'
    + TABS.map((id) => `<a href="#${id}" data-id="${id}" class="${id === active ? 'is-active' : ''}">${id}</a>`).join('')
    + `</nav><main>${extra}</main>`;
  clicked = [];
  document.querySelectorAll<HTMLAnchorElement>('.ptabbar a').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); clicked.push(a.dataset.id!); }));
}
const main = () => document.querySelector('main')!;
const $ = (id: string) => document.getElementById(id)!;

function touch(type: string, target: Element, x: number, y: number) {
  const ev = new Event(type, { bubbles: true, cancelable: type === 'touchmove' });
  const p = { clientX: x, clientY: y };
  Object.defineProperty(ev, 'touches', { value: type === 'touchend' ? [] : [p] });
  Object.defineProperty(ev, 'changedTouches', { value: [p] });
  target.dispatchEvent(ev);
  return ev;
}
/** Finger from (x0,y) to (x1,y+dy) in 10 steps over ms; end = false leaves it down. */
function swipe(target: Element, x0: number, x1: number, { dy = 0, ms = 200, y = 300, end = true } = {}) {
  touch('touchstart', target, x0, y);
  let last!: Event;
  for (let i = 1; i <= 10; i++) { now += ms / 10; last = touch('touchmove', target, x0 + (x1 - x0) * i / 10, y + dy * i / 10); }
  if (end) touch('touchend', target, x1, y + dy);
  return last;
}

beforeEach(() => {
  now = 1_000_000;
  barHidden = false;
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  window.innerWidth = 390;
  // jsdom has no layout: everything is "shown" unless a test hides it.
  Element.prototype.getClientRects = function () {
    const gone = this.hasAttribute('data-gone') || (barHidden && this.classList.contains('ptabbar'));
    return (gone ? [] : [{}]) as unknown as DOMRectList;
  };
  unbind = bindTabSwipe();
});
afterEach(() => { unbind(); vi.restoreAllMocks(); delete (window as any).matchMedia; delete (HTMLElement.prototype as any).animate; });

describe('tab swipe', () => {
  test('left = next tab, right = previous', () => {
    boot('rankings');
    swipe(main(), 300, 150);
    swipe(main(), 100, 250);
    expect(clicked).toEqual(['tournaments', 'rooms']);
  });

  test.each([
    ['short and slow', 200, 150, 0, 600],
    ['mostly vertical (a scroll)', 300, 200, 160, 200],
    ['from the left OS back-gesture edge', 10, 200, 0, 200],
    ['from the right edge', 380, 200, 0, 200],
  ])('ignored: %s', (_, x0, x1, dy, ms) => {
    boot('rankings');
    swipe(main(), x0, x1, { dy, ms });
    expect(clicked).toEqual([]);
  });

  test('a short fast flick counts', () => {
    boot('rankings');
    swipe(main(), 250, 200, { ms: 80 });
    expect(clicked).toEqual(['tournaments']);
  });

  test('the page follows the finger, through a display:contents wrapper (the rooms view), and blocks scrolling', () => {
    boot('rankings', '<div style="display: contents"><section id="a">a</section></div><section id="b" hidden>b</section>');
    const ev = swipe(main(), 300, 220, { end: false });
    expect($('a').style.translate).toBe('-80px');
    expect($('b').style.translate || '').toBe('');
    expect(ev.defaultPrevented).toBe(true);
    touch('touchend', main(), 220, 300);
    expect(clicked).toEqual([]);
    expect($('a').style.translate || '').toBe('');
  });

  test('no tab that way: rubber band, no navigation', () => {
    boot('lobby', '<section id="a">a</section>');
    swipe(main(), 100, 300, { end: false });
    expect($('a').style.translate).toBe('50px');
    touch('touchend', main(), 300, 300);
    expect(clicked).toEqual([]);
  });

  test.each([
    ['an input', '<input id="x">'],
    ['the board', '<div class="gboard"><span id="x"></span></div>'],
    ['a dialog', '<div role="dialog"><p id="x"></p></div>'],
    ['an opt-out', '<div data-no-swipe><p id="x"></p></div>'],
  ])('ignored when it starts on %s', (_, html) => {
    boot('rankings', html);
    swipe($('x'), 300, 100);
    expect(clicked).toEqual([]);
  });

  test('a visible modal blocks, one hidden by CSS does not', () => {
    boot('lobby', '<div role="dialog" aria-modal="true" data-gone></div><p id="x">a</p>');
    swipe($('x'), 300, 100);
    expect(clicked).toEqual(['rooms']);
    document.querySelector('[aria-modal]')!.removeAttribute('data-gone');
    swipe($('x'), 300, 100);
    expect(clicked).toEqual(['rooms']);
  });

  test('ignored inside a sideways scroller', () => {
    boot('rankings', '<ul id="strip" style="overflow-x:auto"><li id="x">a</li></ul>');
    Object.defineProperty($('strip'), 'scrollWidth', { value: 800 });
    Object.defineProperty($('strip'), 'clientWidth', { value: 390 });
    swipe($('x'), 300, 100);
    expect(clicked).toEqual([]);
  });

  test('ignored on a page that is not a tab, and on desktop (tab bar hidden)', () => {
    boot('clubs');
    swipe(main(), 300, 100);
    boot('rankings');
    barHidden = true;
    swipe(main(), 300, 100);
    expect(clicked).toEqual([]);
  });

  test('arrival: only the new content slides in, from the side it was pushed from, and the old one is not left off screen', async () => {
    const calls: Array<{ el: Element; from: string }> = [];
    (HTMLElement.prototype as any).animate = function (this: Element, frames: Array<{ translate: string }>) {
      calls.push({ el: this, from: frames[0]!.translate });
      const a: any = {};
      queueMicrotask(() => a.onfinish?.());
      return a;
    };
    boot('rankings', '<section id="a">a</section>');
    const old = $('a');
    // The route renders a moment after the click, as Preact does.
    document.querySelector('.ptabbar a[data-id=tournaments]')!.addEventListener('click', () => {
      setTimeout(() => { main().innerHTML = '<section id="n">n</section>'; }, 20);
    });
    swipe(main(), 300, 100);
    await vi.waitFor(() => expect(clicked).toEqual(['tournaments']));
    expect(old.style.translate || '').toBe('');
    await vi.waitFor(() => expect(calls.some((c) => c.el.id === 'n')).toBe(true));
    expect(calls.filter((c) => c.el.id === 'n')).toEqual([{ el: $('n'), from: `${390 * 0.3}px 0` }]);
  });

  test('reduced motion: no follow, still navigates', () => {
    (window as any).matchMedia = (q: string) => ({ matches: /reduce/.test(q) });
    boot('rankings', '<section id="a">a</section>');
    swipe(main(), 300, 100, { end: false });
    expect($('a').style.translate || '').toBe('');
    touch('touchend', main(), 100, 300);
    expect(clicked).toEqual(['tournaments']);
  });
});
