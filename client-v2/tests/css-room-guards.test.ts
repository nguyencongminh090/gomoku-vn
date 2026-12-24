// @ts-nocheck -- ported from v1 jsdom JS; regex groups are not worth typing
/**
 * Room / match-room layout guards ported from the v1 suite (#672). room-arena.css serves both rooms;
 * room-dock.css (#658) loads after it and reshapes the room (.room-side), on desktop and on phones. Markup rules read the TSX.
 */
import { describe, expect, test } from 'vitest';
import { sheet, source } from './css-sheets';

const arena = sheet('room-arena.css');
const PHONE = '@media (max-width: 768px) {';
const at = arena.indexOf(PHONE);
if (at < 0) throw new Error('phone block not found in room-arena.css');
const phone = arena.slice(at);
const dock = source('src/pages/room-dock.css');
const room = source('src/pages/room.tsx');

describe('room-arena-blank-space (#218)', () => {
  test('game.css still caps phone chat at 180px, so the room must undo it', () => {
    expect(sheet('game.css')).toMatch(/\.chat-messages \{\s*max-height: 180px;/);
  });
  test('the room phone block lifts the chat cap so messages fill the panel down to the input', () => {
    expect(phone).toMatch(/body\.arena-room \.chat-messages \{[^}]*max-height: none/);
  });
  test('few chat messages are bottom-aligned next to the input without breaking scroll-back', () => {
    expect(phone).toMatch(/body\.arena-room \.chat-messages > :first-child \{ margin-top: auto; \}/);
  });
  test('page overscroll is off on html and body', () => {
    expect(arena).toMatch(/html:has\(body\.arena-room\), body\.arena-room \{ overscroll-behavior: none; \}/);
  });
  test('chat lists chain their scroll into .room; .room itself never bounces', () => {
    expect(phone).not.toMatch(/\.tab-content, body\.arena-room \.chat-messages \{ overscroll-behavior: contain/);
    expect(phone).not.toMatch(/\.chat-messages \{[^}]*overscroll-behavior: (contain|none)/);
    expect(phone).toMatch(/body\.arena-room \.room \{[^}]*overscroll-behavior: none;/);
    expect(dock).not.toMatch(/\.chat-messages[^{]*\{[^}]*overscroll-behavior/);
  });
  test('no expand mode is left', () => {
    expect(arena).not.toMatch(/rpanel-toggle|rpanel--min|aria-expanded="true"\]\) \.board-area-shell/);
  });
  test('the dock is sticky at the bottom of .room and the stage takes the leftover height', () => {
    expect(phone).toMatch(/body\.arena-room \.rail > \.rdock \{[^}]*position: sticky; bottom: 0;/);
    expect(phone).toMatch(/body\.arena-room \.rail > \.stage \{[^}]*flex: 1 1 0; min-height: 0;/);
    expect(phone).toMatch(/body\.arena-room \.board-area-shell \{ top: var\(--seatcard-h\); z-index: 20; \}/);
  });
});

describe('room-arena-mobile-sticky (#216, #412, #413)', () => {
  test('the document never scrolls on phones; .room is the scroller', () => {
    expect(phone).toMatch(/html:has\(body\.arena-room\), body\.arena-room \{ overflow: hidden; \}/);
    expect(phone).toMatch(/body\.arena-room \.room \{[^}]*height: calc\(100dvh - var\(--nav-h\)\);[^}]*overflow-y: auto/);
    expect(phone).not.toMatch(/body\.arena-room \.room \{[^}]*min-height: calc\(100dvh/);
    expect(phone).toMatch(/body\.arena-room \.room > \*, body\.arena-room \.rail > \* \{ flex-shrink: 0; \}/);
    expect(phone).toMatch(/\.seatcard--top \{ top: 0;/);
  });
  test('--board-h is not redeclared on body (it would shadow the :root value)', () => {
    expect(arena + dock).not.toMatch(/body\.arena-room \{[^}]*--board-h\s*:/);
  });
  test('board is capped only on short viewports, with svh (stable while the toolbar collapses)', () => {
    expect(arena).toMatch(/max-height: 600px\) \{\s*body\.arena-room \.board-area-shell \.board-area \{\s*width: min\(100%, max\(260px, calc\(100svh/);
    expect(arena).not.toMatch(/\.board-area \{\s*width: min\(100%, max\(260px, calc\(100dvh/);
  });
  test('every phone caps the board so nav + seat row + board + tiles + minimized bar fit', () => {
    const cap = /@media \(max-width: 768px\) \{\s*body\.arena-room \{ --tiles-h: 62px; --minbar-h: 57px; \}\s*body\.arena-room \.board-area-shell \.board-area \{\s*width: min\(100%, max\(260px, calc\(100svh - var\(--nav-h\) - var\(--seatcard-h\) - var\(--tiles-h\) - var\(--minbar-h\)\)\)\);/;
    expect(arena).toMatch(cap);
    // the short-screen rule comes after it, so it wins below 600px
    expect(arena.indexOf('max-height: 600px')).toBeGreaterThan(arena.search(cap));
  });
  test('#412: phone chat input is >= 16px (iOS Safari zooms on focus below that)', () => {
    expect(phone).toMatch(/body\.arena-room \.chat-input input \{[^}]*font-size: 16px/);
  });
  test('#413: both cards are half-width, sticky at the top; the bottom card is pulled up into the right half', () => {
    expect(phone).toMatch(/\.seatcard--top \{ order: 1; \}/);
    expect(phone).toMatch(/\.seatcard--bottom \{ order: 1; \}/);
    expect(phone).toMatch(/body\.arena-room \.seatcard \{[^}]*width: 50%;/);
    expect(phone).toMatch(/\.seatcard--bottom \{ margin: calc\(-1 \* var\(--seatcard-h\)\) 0 0 50%;/);
    expect(phone).toMatch(/\.seatcard--bottom \{ top: 0; z-index: 30;/);
    expect(phone).not.toMatch(/top: calc\(var\(--seatcard-h\) \+ var\(--board-h/);
  });
  test('#413: board caps count one seat row, not two', () => {
    expect(arena).not.toMatch(/2 \* var\(--seatcard-h\)/);
  });
  test('#413: long names are one line with ellipsis; name and clock scale down on small screens', () => {
    expect(arena).toMatch(/\.seatcard__name \{[^}]*white-space: nowrap; overflow: hidden; text-overflow: ellipsis;/);
    expect(phone).toMatch(/\.seatcard__id \{ grid-area: id; min-width: 0; \}/);
    expect(phone).toMatch(/\.seatcard__name \{ font-size: clamp\(12px, 3\.6vw, 15px\);/);
    expect(phone).toMatch(/font-size: clamp\(20px, 6\.4vw, 26px\)/);
  });
  test('#413: my card is mirrored and the running cell is filled', () => {
    expect(phone).toMatch(/grid-template-areas: "st id av" "st clk av"; text-align: right;/);
    expect(phone).toMatch(/\.seatcard--turn::before \{ background: var\(--c-brand\);/);
  });
});

// v1's RoomTabs / double-module-load cases went with room.js.
describe('room-arena-layout (#216)', () => {
  const rail = room.slice(room.indexOf('<aside class="rail"'), room.indexOf('</aside>'));

  test('the rail reads opponent card, score, panel, actions, your card, stage, dock', () => {
    const marks = ['<Seat key="top"', 'class="scorecard"', 'class="rpanel"', 'class="game-controls"', '<Seat key="bottom"', 'class="stage"', 'class="rdock"'];
    const at = marks.map((m) => rail.indexOf(m));
    expect(at.filter((i) => i < 0)).toEqual([]);
    expect(at).toEqual([...at].sort((a, b) => a - b));
  });

  test('tabs: moves, chat, people, settings; chat open by default', () => {
    expect([...rail.matchAll(/\{tabBtn\('(\w+)'/g)].map((m) => m[1])).toEqual(['moves', 'chat', 'people', 'settings']);
    expect(room).toContain("useState<Tab>('chat')");
  });

  test('request toasts live in the panel, never inside the board area', () => {
    expect(rail.slice(rail.indexOf('class="rpanel"'), rail.indexOf('class="game-controls"'))).toContain('<Toasts ');
    const board = room.slice(room.indexOf('<section class="board-area-shell"'));
    expect(board.slice(0, board.indexOf('</section>'))).not.toMatch(/Toasts|prompt-area/);
    expect(room).toContain("(['draw', 'time', 'undo'] as const)");
    for (const id of ['id={`${kind}-prompt-area`}', 'id="confirm-prompt-area"']) expect(room).toContain(id);
  });

  test('phones: the rail dissolves into the page column in the designed order', () => {
    expect(phone).toMatch(/\.rail \{ display: contents; \}/);
    const order = (sel) => Number((phone.match(new RegExp(sel.replace(/\./g, '\\.') + ' \\{[^}]*order: (\\d)')) || [])[1]);
    expect([order('.seatcard--top'), order('.board-area-shell'), order('.seatcard--bottom'), order('.game-controls'), order('.gtoasts'), order('.rail > .stage'), order('.rail > .rdock')])
      .toEqual([1, 2, 1, 4, 5, 6, 7]);
    expect(phone).toMatch(/body\.arena-room \.rpanel \{ display: contents; \}/);
  });

  test('§B36: the start modal overlay never catches clicks; only its card does', () => {
    expect(sheet('game.css')).toMatch(/\.start-modal\s*\{[^}]*pointer-events:\s*none/);
    expect(sheet('game.css')).toMatch(/\.start-modal__card\s*\{[^}]*pointer-events:\s*auto/);
  });

  test('the start modal is a sibling of #board-area (the board is mounted into #board-area)', () => {
    expect(room).toMatch(/<div ref=\{host\} class="board-area" id="board-area" \/>\s*\{r && <StartModal /);
  });

  test('#329: phone toasts are in flow above the stage, never absolute over the dock', () => {
    expect(phone).toMatch(/body\.arena-room \.gtoasts \{ order: 5; position: static;/);
  });
});

describe('tournament-match-board-css (#470)', () => {
  const tmatch = source('src/pages/tournament-match.tsx');

  test('the match page shares the room layout', () => {
    expect(tmatch).toContain("body.add('arena-room', 'tmatch-room')");
    expect(tmatch).toContain("import '@shared/css/room-arena.css';");
    expect(tmatch).toMatch(/class="board-area-shell"[\s\S]*class="board-area" id="board-area"/);
    expect(source('src/tmatch-store.ts')).toContain("wrap.id = 'board-wrap'");
  });

  test('the shared arena rules give the board area a full-size box, and tournament sheets leave it alone', () => {
    expect(arena).toMatch(/body\.arena-room \.board-area \{\s*width: 100%; height: 100%;/);
    expect(sheet('tournament.css') + source('src/pages/tournament.css')).not.toMatch(/\.board-area/);
  });
});

// Static half of e2e/tournament-match-board-phone-width.spec.ts (#426): the pixel measurement is not ported.
describe('phone board width (#426): the full-bleed shell is cancelled where .room has no padding', () => {
  test('room.css still bleeds the shell 16px per side on phones', () => {
    expect(sheet('room.css')).toMatch(/\.board-area-shell \{[^}]*width: calc\(100% \+ 32px\);[^}]*margin-left: -16px/);
  });
  test('arena rooms cancel it and drop the desktop frame', () => {
    expect(phone).toMatch(/body\.arena-room \.board-area-shell \{[^}]*width: 100%; margin: 0;/);
    expect(arena).toMatch(/body\.arena-room \.board-area \{[^}]*border: 0; border-radius: 0;/);
  });
});
