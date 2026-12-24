/** #604 (d): v1's keyboard handling of the room chat field (#218, #485) in the SPA. */
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { bindRoomKeyboard } from '../src/room-keyboard';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Mobile Safari';
let vv: EventTarget & { height: number; offsetTop: number; scale: number };
let unbind: () => void;
const root = document.documentElement;
const input = () => document.getElementById('chat-input') as HTMLInputElement;

beforeEach(() => {
  document.body.innerHTML = '<div id="rdock"><form class="chat-input"><input id="chat-input"></form></div>';
  vv = Object.assign(new EventTarget(), { height: 800, offsetTop: 0, scale: 1 });
  Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true });
  window.innerHeight = 800;
  window.matchMedia = ((q: string) => ({ matches: /max-width: 768px/.test(q) })) as any;
  document.getElementById('rdock')!.getBoundingClientRect = () => ({ bottom: 800 }) as DOMRect;
});
afterEach(() => { unbind(); vi.restoreAllMocks(); });

test('iOS: the dock is lifted by what the keyboard covers, and put back on blur', () => {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(IPHONE);
  unbind = bindRoomKeyboard();
  input().focus();
  vv.height = 500;
  vv.dispatchEvent(new Event('resize'));
  expect(document.body.classList.contains('kb-up')).toBe(true);
  expect(root.style.getPropertyValue('--kb')).toBe('300px');
  expect(root.style.getPropertyValue('--kb-vis')).toBe('500px');
  input().blur();
  expect(document.body.classList.contains('kb-up')).toBe(false);
  expect(root.style.getPropertyValue('--kb')).toBe('');
});

test('leaving the room drops the lift', () => {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(IPHONE);
  unbind = bindRoomKeyboard();
  input().focus();
  vv.height = 500;
  vv.dispatchEvent(new Event('resize'));
  unbind();
  expect(document.body.classList.contains('kb-up')).toBe(false);
  expect(root.style.getPropertyValue('--kb')).toBe('');
});

test('not iOS: no lift, the field is scrolled into view (#218)', () => {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Android Chrome');
  const bar = document.querySelector('.chat-input') as HTMLElement;
  bar.scrollIntoView = vi.fn();
  unbind = bindRoomKeyboard();
  input().focus();
  vv.height = 500;
  vv.dispatchEvent(new Event('resize'));
  expect(document.body.classList.contains('kb-up')).toBe(false);
  expect(bar.scrollIntoView).toHaveBeenCalled();
});

// #672, room-stage #485: the cases past the happy path.
const IOS26 = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) Version/26.0 Mobile/15E148 Safari';
let dockBase = 800;
function ios(ua = IOS26, clientHeight = 800) {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua);
  vi.spyOn(root, 'clientHeight', 'get').mockReturnValue(clientHeight);
  dockBase = 800;
  root.removeAttribute('style');
  // The dock sits at the bottom of the room, so it rises by exactly --kb.
  document.getElementById('rdock')!.getBoundingClientRect = () => ({ bottom: dockBase - (parseFloat(root.style.getPropertyValue('--kb')) || 0) }) as DOMRect;
  unbind = bindRoomKeyboard();
}
const lift = () => root.style.getPropertyValue('--kb');
function keyboard(height = 470, offsetTop = 0) {
  input().focus();
  Object.assign(vv, { height, offsetTop });
  vv.dispatchEvent(new Event('resize'));
}

test('iOS 26 clears the floating bar; a panned viewport counts and repeated events never stack', () => {
  ios();
  keyboard();
  expect(lift()).toBe('426px'); // 800 - (470 - 96)
  vv.offsetTop = 330;
  vv.dispatchEvent(new Event('scroll'));
  vv.dispatchEvent(new Event('resize'));
  expect(lift()).toBe('96px');
  vv.offsetTop = 0;
  vv.dispatchEvent(new Event('scroll'));
  expect(lift()).toBe('426px');
  vv.height = 800; // keyboard dismissed without a blur
  vv.dispatchEvent(new Event('resize'));
  expect(lift()).toBe('');
});

test('innerHeight shrinking with the keyboard is still detected from clientHeight', () => {
  ios();
  window.innerHeight = 470;
  keyboard();
  expect(lift()).toBe('426px');
});

test('iOS 18’s opaque bar is already outside the viewport', () => {
  ios(IOS26.replace('Version/26.0', 'Version/18.5'));
  keyboard();
  expect(lift()).toBe('330px');
});

test.each([
  ['pinch zoom', () => { vv.scale = 2; keyboard(400); }],
  ['a layout resized with the keyboard', () => { vi.spyOn(root, 'clientHeight', 'get').mockReturnValue(470); window.innerHeight = 470; dockBase = 470; keyboard(); }],
  ['a toolbar-sized change', () => keyboard(700)],
  ['the desktop layout', () => { window.matchMedia = (() => ({ matches: false })) as any; keyboard(); }],
])('no lift for %s', (_n, act) => {
  ios();
  act();
  expect(document.body.classList.contains('kb-up')).toBe(false);
  expect(lift()).toBe('');
});

test('a resize without the chat field focused scrolls nothing (rotation, toolbar)', () => {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Android Chrome');
  const bar = document.querySelector('.chat-input') as HTMLElement;
  bar.scrollIntoView = vi.fn();
  unbind = bindRoomKeyboard();
  vv.dispatchEvent(new Event('resize'));
  expect(bar.scrollIntoView).not.toHaveBeenCalled();
});
