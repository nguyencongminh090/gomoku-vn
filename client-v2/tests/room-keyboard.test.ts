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
