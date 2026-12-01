/**
 * #368 — phone "live stage" under the board (room-stage.js): player chat → speech bubble on the seat card,
 * spectator chat → pill in the stage, audience avatar stack + popover, 👏 reactions, tabs in a bottom sheet.
 * Replaces the #217 minimize/expand suite (that mode is gone); its #218 keyboard tests are kept below.
 * @jest-environment jsdom
 * @jest-environment-options {"url": "http://localhost/room.html?id=%23ABC"}
 */
'use strict';
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', 'room.html'), 'utf8');
const BODY_HTML = html.match(/<body[^>]*>([\s\S]*)<\/body>/i)[1];
const CSS = fs.readFileSync(path.join(__dirname, '..', 'css', 'room-arena.css'), 'utf8');
const evalJs = (f) => window.eval(fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8'));

const ME = { userId: 'u-me', displayName: 'Minh', isGuest: false };
const OPP = { userId: 'u-opp', displayName: 'Hoàng Long', slot: 2, avatarUrl: null };
const guest = (i, extra = {}) => ({ userId: 'g' + i, displayName: 'Khách ' + i, slot: null, avatarUrl: null, ...extra });

function load({ phone = true, users } = {}) {
  jest.resetModules();
  document.body.innerHTML = BODY_HTML;
  document.body.className = 'arena-room';
  for (const k of ['roomPanelToggleBound', 'roomTabsBound', 'roomStageBound', 'roomKeyboardBound', 'roomRailDockBound']) delete document.body.dataset[k];
  window.GvnSession = { requireAuth: jest.fn(), getUser: jest.fn(() => ME) };
  window.t = jest.fn((k, v) => (v && v.n != null ? `${k}:${v.n}` : k));
  window.requestAnimationFrame = jest.fn((cb) => cb());
  window.SocketClient = class { emit() {} on() {} bindStatusBanner() {} static shared() { return new this(); } };
  window.matchMedia = jest.fn(() => ({ matches: phone, addEventListener: jest.fn(), removeEventListener: jest.fn() }));
  window.EscapeUtils = { decodeChatText: (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>') };
  delete window.RoomStage;
  delete window.RoomUI;
  require('../js/room.js'); // publishes RoomState/RoomClient/RoomTabs — the stubs below replace the first two
  Object.assign(window.RoomState, { myRole: 'host', mySlot: 1, roomData: { state: 'waiting', users: users || [{ ...ME, slot: 1 }, OPP] } });
  window.RoomClient = { emit: jest.fn() };
  evalJs('chat-ui.js');
  evalJs('room-stage.js');
  // Seat cards as room-ui renders them: opponent on top (slot 2), me at the bottom (slot 1).
  document.getElementById('seatcard-top').dataset.slot = '2';
  document.getElementById('seatcard-bottom').dataset.slot = '1';
  Object.defineProperty(document.getElementById('stage'), 'clientHeight', { configurable: true, value: 160 });
}
const $ = (id) => document.getElementById(id);
const chat = (from, text, fromId) => window.ChatUI.appendChatMessage({ from, fromId, text, timestamp: 1 });

beforeEach(() => localStorage.clear());
afterEach(() => jest.useRealTimers());

describe('layout wiring', () => {
  test('phone: the chat input moves into the dock, before 👏 and the sheet button', () => {
    load();
    const wrap = $('chat-input-wrapper');
    expect(wrap.parentElement.id).toBe('rdock');
    expect(wrap.nextElementSibling.id).toBe('btn-react');
    expect($('btn-sheet').getAttribute('aria-expanded')).toBe('false');
    expect($('rsheet').hasAttribute('inert')).toBe(true);
  });
  test('#369 desktop: the input sits in the dock too, the sheet stays open (no inert), players get bubbles', () => {
    load({ phone: false });
    expect($('chat-input-wrapper').parentElement.id).toBe('rdock');
    expect($('rsheet').hasAttribute('inert')).toBe(false);
    chat('Hoàng Long', 'hi', 'u-opp');
    expect($('speech-layer').children).toHaveLength(1);
    expect($('float-messages').children).toHaveLength(0); // the old dark toast is gone at every width
  });
  test('the #217 toggle is gone from the page', () => {
    load();
    expect($('rpanel-toggle')).toBeNull();
    expect(document.querySelector('.rsheet .sidebar-tabs')).not.toBeNull();
  });
});

describe('chat routing', () => {
  test('a seated player → speech bubble at their card (top card = opponent), no float toast; full log still gets it', () => {
    load();
    chat('Hoàng Long', 'Ván này căng đấy', 'u-opp');
    const b = $('speech-layer').querySelector('.speech');
    expect(b.textContent).toBe('Ván này căng đấy');
    expect(b.dataset.slot).toBe('2');
    expect(b.classList.contains('speech--top')).toBe(true);
    expect($('float-messages').children).toHaveLength(0);
    expect($('chat-messages').textContent).toContain('Ván này căng đấy');
  });
  test('my own message → bubble under my card (#413: top-right of the seat row), right-aligned; a newer line replaces the old one', () => {
    load();
    chat('Minh', 'một', 'u-me');
    chat('Minh', 'hai', 'u-me');
    const bubbles = $('speech-layer').querySelectorAll('.speech');
    expect(bubbles).toHaveLength(1);
    expect(bubbles[0].textContent).toBe('hai');
    expect([...bubbles[0].classList]).toEqual(expect.arrayContaining(['speech--top', 'speech--right', 'speech--mine']));
    expect(bubbles[0].style.top).not.toBe('');
    expect(bubbles[0].style.right).not.toBe('');
    expect(bubbles[0].style.bottom).toBe('');
  });
  test('bubbles fade after 4 s and leave the DOM', () => {
    jest.useFakeTimers();
    load();
    chat('Hoàng Long', 'x', 'u-opp');
    jest.advanceTimersByTime(4000);
    expect($('speech-layer').querySelector('.speech--out')).not.toBeNull();
    jest.advanceTimersByTime(400);
    expect($('speech-layer').children).toHaveLength(0);
  });
  test('a spectator → pill in the stage, at most 3, text never parsed as markup', () => {
    load({ users: [{ ...ME, slot: 1 }, OPP, guest(1), guest(2)] });
    chat('Khách 1', '&lt;img src=x onerror=alert(1)&gt;', 'g1');
    for (let i = 0; i < 4; i++) chat('Khách 2', 'n' + i, 'g2');
    const pills = $('stage-fly').querySelectorAll('.fly');
    expect(pills).toHaveLength(3);
    expect(pills[2].querySelector('.fly__text').textContent).toBe('Khách 2 n3');
    expect($('stage-fly').querySelector('img')).toBeNull();
    expect($('float-messages').children).toHaveLength(0);
  });
  test('an unknown sender (already left) counts as audience', () => {
    load();
    chat('Ai đó', 'chào', 'gone');
    expect($('stage-fly').textContent).toContain('chào');
  });
  test('stage squeezed (short phone) → only the newest pill shows, never the old dark toast', () => {
    load({ users: [{ ...ME, slot: 1 }, OPP, guest(1)] });
    Object.defineProperty($('stage'), 'clientHeight', { configurable: true, value: 18 });
    chat('Khách 1', 'một', 'g1');
    chat('Khách 1', 'hai', 'g1');
    expect($('stage-fly').children).toHaveLength(1);
    expect($('stage-fly').textContent).toContain('hai');
    expect($('float-messages').children).toHaveLength(0);
  });
  test('CSS: open sheet hides bubbles/pills; tab icons out-specify .tab-btn > .icon; fades are not overridden by a held keyframe', () => {
    expect(CSS).toMatch(/body\.arena-room\.stage-sheet-open \.speech-layer, body\.arena-room\.stage-sheet-open \.stage__fly \{ display: none; \}/);
    expect(CSS).toMatch(/body\.arena-room \.tab-btn > \.tab-btn__icon--phone \{ display: none; \}/);
    expect(CSS).toMatch(/body\.arena-room \.tab-btn > \.tab-btn__icon--desk/);
    expect(CSS).not.toMatch(/stage-rise .32s var\(--ease-out\) both|stage-pop .3s var\(--ease-out\) both/);
  });
  test('system lines stay in the log only', () => {
    load();
    window.ChatUI.appendChatMessage({ isSystem: true, text: 'Ván mới', timestamp: 1 });
    expect($('speech-layer').children).toHaveLength(0);
    expect($('stage-fly').children).toHaveLength(0);
    expect($('sheet-badge').hidden).toBe(true);
  });
});

describe('sheet + unread badge', () => {
  test('messages while the sheet is closed count up; opening jumps to Chat and clears', () => {
    load();
    window.RoomTabs.activate('tab-moves');
    chat('Hoàng Long', 'a', 'u-opp');
    chat('Hoàng Long', 'b', 'u-opp');
    expect($('sheet-badge').hidden).toBe(false);
    expect($('sheet-badge').textContent).toBe('2');
    $('btn-sheet').click();
    expect(document.body.classList.contains('stage-sheet-open')).toBe(true);
    expect($('btn-sheet').getAttribute('aria-expanded')).toBe('true');
    expect($('rsheet').hasAttribute('inert')).toBe(false);
    expect($('tab-chat').classList.contains('tab-content--active')).toBe(true);
    expect($('sheet-badge').hidden).toBe(true);
  });
  test('reading Chat in the open sheet does not count; another tab does', () => {
    load();
    $('btn-sheet').click();
    chat('Hoàng Long', 'a', 'u-opp');
    expect($('sheet-badge').hidden).toBe(true);
    document.querySelector('.tab-btn[data-tab="tab-users"]').click();
    chat('Hoàng Long', 'b', 'u-opp');
    expect($('sheet-badge').textContent).toBe('1');
    document.querySelector('.tab-btn[data-tab="tab-chat"]').click();
    expect($('sheet-badge').hidden).toBe(true);
  });
  test('scrim, grab, sheet button and Escape close it', () => {
    load();
    for (const close of [() => $('rsheet-scrim').click(), () => $('rsheet-grab').click(), () => $('btn-sheet').click(),
      () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))]) {
      $('btn-sheet').click();
      expect(document.body.classList.contains('stage-sheet-open')).toBe(true);
      close();
      expect(document.body.classList.contains('stage-sheet-open')).toBe(false);
      expect($('rsheet').hasAttribute('inert')).toBe(true);
      expect($('rsheet-scrim').hidden).toBe(true);
    }
  });
  test('9+ cap on the badge', () => {
    load();
    window.RoomStage._setUnread(12);
    expect($('sheet-badge').textContent).toBe('9+');
  });
});

describe('reactions', () => {
  test('👏 plays a local burst (mockup C: 👏🔥❤️👏😮, staggered) and emits room:react once per 250 ms', () => {
    jest.useFakeTimers();
    load();
    $('btn-react').click();
    $('btn-react').click();
    expect(window.RoomClient.emit).toHaveBeenCalledTimes(1);
    expect(window.RoomClient.emit).toHaveBeenCalledWith('room:react', { kind: 'clap' });
    expect($('stage-reacts').textContent).toBe('👏🔥❤️👏😮');
    expect([...$('stage-reacts').children].map((e) => e.style.animationDelay)).toEqual(['0ms', '150ms', '300ms', '500ms', '700ms']);
    jest.advanceTimersByTime(300);
    $('btn-react').click();
    expect(window.RoomClient.emit).toHaveBeenCalledTimes(2);
  });
  test('incoming: a known kind leads its burst, unknown ones are ignored; capped at 25 on screen', () => {
    load();
    window.RoomStage.onReact({ kind: 'heart', fromId: 'g1' });
    window.RoomStage.onReact({ kind: '<script>', fromId: 'g1' });
    window.RoomStage.onReact(null);
    expect($('stage-reacts').children).toHaveLength(5);
    expect($('stage-reacts').firstElementChild.textContent).toBe('❤️');
    for (let i = 0; i < 30; i++) window.RoomStage.onReact({ kind: 'fire' });
    expect($('stage-reacts').children).toHaveLength(25);
  });
  test('#369 desktop plays incoming reactions too', () => {
    load({ phone: false });
    window.RoomStage.onReact({ kind: 'clap' });
    expect($('stage-reacts').children).toHaveLength(5);
  });
});

describe('audience stack', () => {
  test('hidden with no spectators', () => {
    load();
    window.RoomStage.renderAudience([]);
    expect($('aud-stack').hidden).toBe(true);
  });
  test('3 faces + "+N", count in the label; tap opens the names; Escape / outside tap closes', () => {
    load();
    const list = [1, 2, 3, 4, 5].map((i) => guest(i));
    window.RoomStage.renderAudience(list);
    const btn = $('aud-stack');
    expect(btn.hidden).toBe(false);
    expect(btn.querySelectorAll('.aud__av')).toHaveLength(3);
    expect(btn.querySelector('.aud__more').textContent).toBe('+2');
    expect(btn.getAttribute('aria-label')).toBe('room.audience_count:5');
    btn.click();
    expect($('aud-pop').hidden).toBe(false);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    expect($('aud-pop').querySelectorAll('li')).toHaveLength(5);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect($('aud-pop').hidden).toBe(true);
    btn.click();
    document.getElementById('board-area-shell').dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect($('aud-pop').hidden).toBe(true);
  });
  test('host can still remove a spectator from the popover (not during a game, never themself)', () => {
    load();
    window.RoomStage.renderAudience([guest(1), guest(2)]);
    expect($('aud-pop').querySelectorAll('[data-action="kickUser"]')).toHaveLength(2);
    window.RoomState.roomData.state = 'playing';
    window.RoomStage.renderAudience([guest(1)]);
    expect($('aud-pop').querySelectorAll('[data-action="kickUser"]')).toHaveLength(0);
    window.RoomState.roomData.state = 'waiting';
    window.RoomState.myRole = 'guest';
    window.RoomStage.renderAudience([guest(1)]);
    expect($('aud-pop').querySelectorAll('[data-action="kickUser"]')).toHaveLength(0);
  });
  test('faces come from RoomUI.avatarInner (same as the seat cards); names are escaped', () => {
    load();
    window.RoomUI = { avatarInner: jest.fn((u) => (u.avatarUrl ? `<img class="seatcard__img" src="${u.avatarUrl}" data-ini="K">` : 'K')) };
    window.RoomStage.renderAudience([guest(1, { avatarUrl: '/api/profile/avatar/g1.webp?v=3', displayName: '<b>x</b>' })]);
    expect(window.RoomUI.avatarInner).toHaveBeenCalled();
    expect($('aud-stack').querySelector('img').getAttribute('src')).toBe('/api/profile/avatar/g1.webp?v=3');
    expect($('aud-pop').querySelector('b')).toBeNull();
    expect($('aud-pop').textContent).toContain('<b>x</b>');
  });
});

describe('#218 keyboard: keep the chat field in view when the viewport shrinks', () => {
  function loadWithViewport() {
    const vv = new EventTarget();
    window.visualViewport = vv;
    load();
    const bar = $('chat-input-wrapper');
    bar.scrollIntoView = jest.fn();
    return { vv, bar };
  }
  afterEach(() => { delete window.visualViewport; });
  test('resize while the chat field is focused scrolls the input bar into view (bottom edge)', () => {
    const { vv, bar } = loadWithViewport();
    $('chat-input').focus();
    vv.dispatchEvent(new Event('resize'));
    expect(bar.scrollIntoView).toHaveBeenCalledWith({ block: 'end', inline: 'nearest' });
  });
  test('resize without focus (rotation, toolbar) does nothing', () => {
    const { vv, bar } = loadWithViewport();
    vv.dispatchEvent(new Event('resize'));
    expect(bar.scrollIntoView).not.toHaveBeenCalled();
  });
});

describe('#485 iOS: the keyboard only shrinks the visual viewport and a floating bar covers the dock', () => {
  const IOS26 = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
  const IOS18 = IOS26.replace('Version/26.0', 'Version/18.5');
  const ANDROID = 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36';
  const root = document.documentElement;
  let vv, dockBase;
  function setup({ ua = IOS26, phone = true } = {}) {
    vv = Object.assign(new EventTarget(), { height: 800, offsetTop: 0, scale: 1 });
    window.visualViewport = vv;
    Object.defineProperty(window.navigator, 'userAgent', { configurable: true, value: ua });
    Object.defineProperty(root, 'clientHeight', { configurable: true, value: 800 });
    window.innerHeight = 800;
    load({ phone });
    dockBase = 800;
    // the dock sits at the bottom of .room, so it rises by exactly --kb
    $('rdock').getBoundingClientRect = () => ({ bottom: dockBase - (parseFloat(root.style.getPropertyValue('--kb')) || 0) });
    $('chat-input-wrapper').scrollIntoView = jest.fn();
  }
  const kb = () => root.style.getPropertyValue('--kb');
  const openKeyboard = (height = 470, offsetTop = 0) => {
    $('chat-input').focus();
    Object.assign(vv, { height, offsetTop });
    vv.dispatchEvent(new Event('resize'));
  };
  afterEach(() => {
    $('chat-input').blur();
    delete window.visualViewport;
    delete window.navigator.userAgent;
    delete root.clientHeight;
    window.innerHeight = 768;
    document.body.className = '';
    root.removeAttribute('style');
  });

  test('iOS 26: the dock is lifted above the keyboard and the floating bar, without scrolling it', () => {
    setup();
    openKeyboard();
    expect(document.body.classList.contains('kb-up')).toBe(true);
    expect(kb()).toBe('426px'); // 800 - (470 - 96)
    expect(root.style.getPropertyValue('--kb-vis')).toBe('374px');
    expect($('chat-input-wrapper').scrollIntoView).not.toHaveBeenCalled();
  });
  test('a panned viewport counts, and repeated events do not stack the lift', () => {
    setup();
    openKeyboard(470, 330); // iOS panned to the layout bottom: only the floating bar is left to clear
    expect(kb()).toBe('96px');
    vv.dispatchEvent(new Event('scroll'));
    vv.dispatchEvent(new Event('resize'));
    expect(kb()).toBe('96px');
    vv.offsetTop = 0; // pan undone
    vv.dispatchEvent(new Event('scroll'));
    expect(kb()).toBe('426px');
  });
  test('detected from clientHeight when iOS shrinks innerHeight with the keyboard', () => {
    setup();
    window.innerHeight = 470;
    openKeyboard();
    expect(kb()).toBe('426px');
  });
  test('iOS 18 (opaque bar, already outside the viewport): no extra clearance', () => {
    setup({ ua: IOS18 });
    openKeyboard();
    expect(kb()).toBe('330px');
  });
  test('Android visual-only resize: untouched, still the #218 scrollIntoView', () => {
    setup({ ua: ANDROID });
    openKeyboard();
    expect(kb()).toBe('');
    expect($('chat-input-wrapper').scrollIntoView).toHaveBeenCalled();
  });
  test('blur and keyboard dismissal both release the lift', () => {
    setup();
    openKeyboard();
    $('chat-input').blur();
    expect(document.body.classList.contains('kb-up')).toBe(false);
    expect(kb()).toBe('');
    openKeyboard();
    vv.height = 800;
    vv.dispatchEvent(new Event('resize'));
    expect(kb()).toBe('');
  });
  test.each([
    ['pinch zoom', {}, () => { vv.scale = 2; openKeyboard(400); }],
    ['layout resized with the keyboard', {}, () => { Object.defineProperty(root, 'clientHeight', { configurable: true, value: 470 }); window.innerHeight = 470; dockBase = 470; openKeyboard(); }],
    ['toolbar-sized change', {}, () => openKeyboard(700)],
    ['not the phone layout', { phone: false }, () => openKeyboard()],
  ])('%s: no lift', (_n, opts, act) => {
    setup(opts);
    act();
    expect(document.body.classList.contains('kb-up')).toBe(false);
    expect(kb()).toBe('');
  });
  test('CSS: room, sheet, scrim and spectator pills all follow the lift', () => {
    expect(CSS).toMatch(/body\.arena-room\.kb-up \.room \{ height: calc\(100dvh - var\(--nav-h\) - var\(--kb\)\); \}/);
    expect(CSS).toMatch(/\.kb-up \.rail > \.rdock \{ padding-bottom: 6px; \}/);
    expect(CSS).toMatch(/\.kb-up \.rsheet \{ bottom: calc\(var\(--rdock-h\) \+ var\(--kb\)\);/);
    expect(CSS).toContain('height: min(62dvh, calc(var(--kb-vis) - var(--nav-h) - var(--rdock-h) - 8px));'); // clear of the nav
    expect(CSS).toMatch(/\.kb-up \.rsheet-scrim \{ bottom: calc\(var\(--rdock-h\) \+ var\(--kb\)\); \}/);
    expect(CSS).toMatch(/\.kb-up \.stage__fly \{ bottom: calc\(var\(--rdock-h\) \+ 6px \+ var\(--kb\)\); \}/);
  });
});

test('#327 CSS: phone touch targets stay 44px (leave, input, send, dock buttons, audience)', () => {
  expect(CSS).toMatch(/#btn-leave \{ min-width: 44px; min-height: 44px; \}/);
  expect(CSS).toMatch(/\.chat-input input, body\.arena-room \.chat-input button \{ min-height: 44px; \}/);
  expect(CSS).toMatch(/\.rdock__btn \{[^}]*width: 44px; height: 44px;/);
  expect(CSS).toMatch(/body\.arena-room \.aud \{[^}]*min-height: 44px;/);
});

test('reduced motion: no floating/rising, the sheet just appears', () => {
  const rm = CSS.slice(CSS.lastIndexOf('@media (prefers-reduced-motion: reduce)'));
  expect(rm).toMatch(/\.fly, body\.arena-room \.speech, body\.arena-room \.aud-pop, body\.arena-room \.rsheet-scrim \{ animation: none; \}/);
  expect(rm).toMatch(/\.rsheet, body\.arena-room\.stage-sheet-open \.rsheet \{ transition: none; \}/);
});

describe('mockup C details', () => {
  test('dock placeholder is "Bình luận…" at every width (#369: the desktop dock is the same one)', () => {
    load();
    expect($('chat-input').placeholder).toBe('room.ph_comment');
    expect($('chat-input').getAttribute('data-i18n-placeholder')).toBe('room.ph_comment'); // survives applyTranslations()
    load({ phone: false });
    expect($('chat-input').placeholder).toBe('room.ph_comment');
  });
  test('CSS: send button only while typing; sheet tabs are text folder tabs (#516); the stage handle exists', () => {
    expect(CSS).toMatch(/\.rdock \.chat-input:has\(#chat-input:placeholder-shown\) #btn-send \{ display: none; \}/);
    expect(CSS).toMatch(/\.rsheet \.tab-btn > \.icon \{ display: none; \}/);
    expect(CSS).not.toMatch(/\.rsheet \.tab-btn--active \{/);   // #516: the shared .ui-tabs--folder look, no brand pill
    expect($('stage-handle') || (load(), $('stage-handle'))).not.toBeNull();
  });
  test('handle tap and a swipe up on the stage open the sheet; a short drag does not', () => {
    load();
    $('stage-handle').click();
    expect(document.body.classList.contains('stage-sheet-open')).toBe(true);
    window.RoomStage.setSheetOpen(false);
    const ev = (type, y) => { const e = new Event(type, { bubbles: true }); e.clientY = y; return e; };
    $('stage').dispatchEvent(ev('pointerdown', 300)); $('stage').dispatchEvent(ev('pointerup', 290));
    expect(document.body.classList.contains('stage-sheet-open')).toBe(false);
    $('stage').dispatchEvent(ev('pointerdown', 300)); $('stage').dispatchEvent(ev('pointerup', 250));
    expect(document.body.classList.contains('stage-sheet-open')).toBe(true);
  });
  test('chat lines carry a face and a "người chơi" pill for seated players (shown only in the phone sheet)', () => {
    load({ users: [{ ...ME, slot: 1 }, OPP, guest(1)] });
    window.RoomUI = { avatarInner: (u) => 'AV:' + u.displayName };
    chat('Hoàng Long', 'a', 'u-opp');
    chat('Khách 1', 'b', 'g1');
    chat('Minh', 'c', 'u-me');
    const [opp, g, me] = [...$('chat-messages').querySelectorAll('.chat-msg')];
    expect(opp.classList.contains('chat-msg--player')).toBe(true);
    expect(opp.querySelector('.chat-msg__av').textContent).toBe('AV:Hoàng Long');
    expect(opp.querySelector('.chat-msg__tag').textContent).toBe('room.player_tag'); // #414: pill, no '·'
    expect(g.querySelector('.chat-msg__tag')).toBeNull();
    expect(me.querySelector('.chat-msg__av')).toBeNull(); // mine: green bubble on the right, no face
    expect(CSS).toMatch(/body\.arena-room \.chat-msg__av, body\.arena-room \.chat-msg__tag, body\.arena-room \.scorecard/); // hidden outside .rsheet
  });
});

describe('Tỉ số tab (score hero)', () => {
  const g = (n, winnerId, moves = 41, durationMs = 492000) => ({ n, winnerId, reason: 'win', moves, durationMs,
    players: [{ userId: 'u-me', name: 'Minh', color: 'BLACK' }, { userId: 'u-opp', name: 'Hoàng Long', color: 'WHITE' }] });
  test('empty without games → the empty line shows (hero empty)', () => {
    load();
    window.RoomStage.renderScores();
    expect($('score-hero').innerHTML).toBe('');
  });
  const pl = (id, name, win, loss, draw = 0) => ({ userId: id, name, win, loss, draw });
  test('scorecard = seated pair head-to-head (opponent left, me right); dots from the log; crosstable sorted by points', () => {
    load();
    Object.assign(window.RoomState.roomData, {
      scoreTable: { 'u-me': { name: 'Minh', win: 2, loss: 1, draw: 1 }, 'u-opp': { name: 'Hoàng Long', win: 1, loss: 2, draw: 1 } },
      gameLog: [g(1, 'u-me'), g(2, 'u-opp', 27, 340000), g(3, 'draw', 55, 663000)],
    });
    window.RoomStage.renderScores();
    const box = $('score-hero');
    expect([...box.querySelectorAll('.score-hero__name')].map((e) => e.textContent)).toEqual(['Hoàng Long', 'Minh']);
    expect(box.querySelector('.score-hero__num').textContent).toBe('1–2');
    expect([...box.querySelectorAll('.score-dot')].map((d) => d.className.replace('score-dot ', ''))).toEqual(['score-dot--r', 'score-dot--l', 'score-dot--d']);
    const rows = [...box.querySelectorAll('tbody tr')].map((tr) => [...tr.children].map((td) => td.textContent));
    expect(rows).toEqual([['1', 'Minh', '—', '2–1', '2.5'], ['2', 'Hoàng Long', '1–2', '—', '1.5']]);
  });
  test('one player left → 0–0, no duplicated name; the crosstable keeps both', () => {
    load({ users: [{ ...ME, slot: 1 }] });
    window.RoomState.roomData.scoreTable = { 'u-me': pl('u-me', 'Minh', 5, 6), 'u-opp': pl('u-opp', 'Hoàng Long', 6, 5) };
    window.RoomState.roomData.gameLog = [g(1, 'u-me')];
    window.RoomStage.renderScores();
    const box = $('score-hero');
    expect(box.querySelector('.score-hero__num').textContent).toBe('0–0');
    expect([...box.querySelectorAll('.score-hero__name')].map((e) => e.textContent)).toEqual(['—', 'Minh']);
    expect(box.querySelectorAll('tbody tr')).toHaveLength(2);
  });
  test('nobody seated → scorecard still shows 0–0 with empty seats and the crosstable stays', () => {
    load({ users: [{ ...ME, slot: null }] });
    window.RoomState.roomData.scoreTable = { 'u-me': pl('u-me', 'Minh', 5, 6), 'u-opp': pl('u-opp', 'Hoàng Long', 6, 5) };
    window.RoomStage.renderScores();
    const box = $('score-hero');
    expect(box.querySelector('.score-hero__num').textContent).toBe('0–0');
    expect([...box.querySelectorAll('.score-hero__name')].map((e) => e.textContent)).toEqual(['—', '—']);
    expect(box.querySelectorAll('tbody tr')).toHaveLength(2);
  });
  test('crosstable: finished pairs from scoreHistory, new player appended, sorted by points; a new seated pair shows 0–0', () => {
    load();
    Object.assign(window.RoomState.roomData, {
      scoreHistory: [{ key: 'a', players: [pl('u-x', 'X', 1, 4), pl('u-y', 'Y', 4, 1)] }],
      scoreTable: { 'u-me': pl('u-me', 'Minh', 3, 0), 'u-opp': pl('u-opp', 'Hoàng Long', 0, 3) },
      gameLog: [g(1, 'u-me')],
    });
    window.RoomStage.renderScores();
    const rows = [...$('score-hero').querySelectorAll('tbody tr')].map((tr) => tr.children[1].textContent + ':' + tr.lastChild.textContent);
    expect(rows).toEqual(['Y:4', 'Minh:3', 'X:1', 'Hoàng Long:0']);
    window.RoomState.roomData.users = [{ ...ME, slot: 1 }, { userId: 'u-z', displayName: 'Z', slot: 2 }];
    window.RoomStage.renderScores();
    expect($('score-hero').querySelector('.score-hero__num').textContent).toBe('0–0');
  });
  test('crosstable scrolls sideways inside its own wrapper instead of overflowing', () => {
    load();
    window.RoomState.roomData.scoreTable = { 'u-me': pl('u-me', 'Minh', 1, 0), 'u-opp': pl('u-opp', 'Hoàng Long', 0, 1) };
    window.RoomStage.renderScores();
    expect($('score-hero').querySelector('.score-games-wrap > table.score-games')).not.toBeNull();
    expect(CSS).toMatch(/\.score-games-wrap \{ overflow-x: auto;/);
    expect(CSS).toMatch(/\.score-games \{ min-width: 100%; width: max-content;/);
    expect(CSS).toMatch(/\.score-games td:nth-child\(1\) \{ position: sticky; left: 0;/);
    expect(CSS).toMatch(/\.score-games td:nth-child\(2\) \{ position: sticky; left: 28px;/);
  });
  test('quick-match session: empty dots for the games still to play', () => {
    load();
    Object.assign(window.RoomState.roomData, { matchMax: 3, gameLog: [g(1, 'u-opp')] });
    window.RoomStage.renderScores();
    expect($('score-hero').querySelectorAll('.score-dot')).toHaveLength(3);
    expect($('score-hero').querySelectorAll('.score-dot--l')).toHaveLength(1);
  });
  test('names are escaped', () => {
    load({ users: [{ ...ME, slot: 1 }, { ...OPP, displayName: '<img src=x>' }] });
    window.RoomState.roomData.gameLog = [g(1, 'u-me')];
    window.RoomStage.renderScores();
    expect($('score-hero').querySelector('img')).toBeNull();
  });
});

describe('#369 desktop "Sân khấu"', () => {
  const rect = (el, r) => { el.getBoundingClientRect = () => ({ top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, ...r }); };
  test('spectator chat → pill over the board (3 max), no unread badge (the chat is always on screen)', () => {
    load({ phone: false, users: [{ ...ME, slot: 1 }, OPP, guest(1)] });
    for (let i = 0; i < 4; i++) chat('Khách 1', 'm' + i, 'g1');
    expect($('stage-fly').children).toHaveLength(3);
    expect($('sheet-badge').hidden).toBe(true);
    expect($('float-messages').children).toHaveLength(0);
  });
  test('bubble beside a left-column card (pointing at the board); mine is the green one', () => {
    load({ phone: false });
    rect($('board-area-shell'), { left: 300, right: 900, width: 600 });
    rect($('seatcard-top'), { top: 70, left: 14, right: 284, bottom: 180 });
    rect($('seatcard-bottom'), { top: 700, left: 14, right: 284, bottom: 820 });
    chat('Hoàng Long', 'a', 'u-opp');
    chat('Minh', 'b', 'u-me');
    const [opp, me] = $('speech-layer').children;
    expect(opp.className).toBe('speech speech--side');
    expect([opp.style.top, opp.style.left]).toEqual(['84px', '260px']);
    expect(me.className).toBe('speech speech--side speech--mine');
  });
  test('top-row layout (<1100px: cards above the board) → bubble under the card', () => {
    load({ phone: false });
    rect($('board-area-shell'), { left: 10, right: 520, width: 510 });
    rect($('seatcard-top'), { top: 66, left: 10, right: 240, bottom: 130 });
    chat('Hoàng Long', 'a', 'u-opp');
    const b = $('speech-layer').firstElementChild;
    expect(b.className).toBe('speech speech--top');
    expect([b.style.top, b.style.left]).toEqual(['138px', '22px']);
  });
  test('the score hero lives in the left card on desktop (before the empty line), in the Tỉ số tab on phones', () => {
    load({ phone: false });
    expect($('score-hero').parentElement.id).toBe('scorecard');
    expect($('score-hero').nextElementSibling.className).toBe('scorecard__empty');
    load();
    expect($('score-hero').parentElement.id).toBe('tab-users');
    expect($('score-hero').nextElementSibling.id).toBe('score-panel');
  });
  test('a restored Tỉ số tab falls back to Chat on desktop (that tab is hidden there)', () => {
    load({ phone: false });
    window.RoomTabs.activate('tab-users');
    // re-run the layout through the media-query change listener (as a resize across 768px would)
    const mqCalls = window.matchMedia.mock.results.map((r) => r.value).filter((m) => m.addEventListener.mock.calls.length);
    mqCalls[0].addEventListener.mock.calls[0][1]();
    expect(document.querySelector('.tab-content--active').id).toBe('tab-chat');
  });
  test('the docked/collapsible rail is gone (markup, JS, CSS, i18n)', () => {
    expect(html).not.toMatch(/rail-dock-toggle/);
    expect(CSS).not.toMatch(/rail-collapsed|rail-dock-toggle/);
    expect(fs.readFileSync(path.join(__dirname, '..', 'js', 'room.js'), 'utf8')).not.toMatch(/setRailCollapsed|rail-collapsed/);
    expect(fs.readFileSync(path.join(__dirname, '..', 'js', 'i18n.js'), 'utf8')).not.toMatch(/room\.rail_(collapse|expand)/);
  });
  test('CSS: three columns ≥769px with the rail dissolved; top-row variant below 1100px; Tỉ số tab hidden', () => {
    const desk = CSS.slice(CSS.indexOf('@media (min-width: 769px) {'));
    expect(desk).toMatch(/grid-template-columns: var\(--left-w\) minmax\(0, 1fr\) var\(--right-w\)/);
    expect(desk).toMatch(/\.rail \{ display: contents; \}/);
    expect(desk).toMatch(/\.tab-btn\[data-tab="tab-users"\] \{ display: none; \}/);
    expect(desk).toMatch(/\.rail > \.stage \{[^}]*pointer-events: none/);
    expect(CSS).toMatch(/@media \(min-width: 769px\) and \(max-width: 1099px\), \(min-width: 769px\) and \(max-aspect-ratio: 3\/2\) \{[\s\S]*\.scorecard \{ grid-area: 1 \/ 2;/);
    // side panels docked to the viewport edges (user 2026-11-13): no outer side padding, full-height left/right panels
    expect(desk).toMatch(/padding: var\(--pad-y\) 0; max-width: none;/);
    expect(desk).toMatch(/\.room::before \{[^}]*grid-area: 1 \/ 1 \/ 5 \/ 2; margin: calc\(-1 \* var\(--pad-y\)\) 0;[^}]*border-right/);
    expect(desk).toMatch(/\.rpanel \{[^}]*margin: calc\(-1 \* var\(--pad-y\)\) 0;[^}]*border-left/);
    // the shared stage components come before the desktop block, so its overrides win
    expect(CSS.indexOf('body.arena-room .aud-pop {')).toBeLessThan(CSS.indexOf('@media (min-width: 769px) {'));
  });
});

// #399 — "8–16" wrapped onto two lines on ≤360px phones (en dash is a break opportunity, flex item shrank).
describe('#399 score-hero__num never wraps', () => {
  const rule = CSS.match(/body\.arena-room \.score-hero__num \{[^}]*\}/)[0];
  test('nowrap + no flex shrink', () => {
    expect(rule).toMatch(/white-space:\s*nowrap/);
    expect(rule).toMatch(/flex:\s*none/);
  });
  test('narrow phones get a smaller number', () => {
    expect(CSS).toMatch(/@media \(max-width: 360px\)\s*\{[^@]*\.score-hero__num \{ font-size: 32px/);
  });
});
