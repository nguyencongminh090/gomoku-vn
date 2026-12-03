/**
 * #522 — `game:moved2` (positional) must land exactly like the object `game:moved`.
 * @jest-environment jsdom
 */
'use strict';
const fs = require('fs');
const path = require('path');
const JS = (n) => fs.readFileSync(path.join(__dirname, '..', 'js', n), 'utf8');

function load() {
  document.body.innerHTML = '<div id="board-area"></div>';
  const listeners = {};
  window.RoomClient = {
    socket: { connected: false }, on(e, cb) { listeners[e] = cb; return this; },
    emit() {}, emitAck() {},
  };
  window.ChatUI = { appendSystemMessage: jest.fn(), appendChatMessage: jest.fn(), showFloatMessage: jest.fn() };
  window.RoomUI = { updateUI: jest.fn() };
  window.RoomState = {
    myUser: { userId: 'me' }, roomData: { roomId: 'r1' }, boardRenderer: null, timerValues: { black: 60, white: 60 },
    predictedTurn: { active: false },
    gameState: {
      status: 'ongoing', moveCount: 4, currentTurn: 'them', moveHistory: [],
      board: Array.from({ length: 15 }, () => new Array(15).fill(0)),
      players: [{ userId: 'me', color: 'BLACK' }, { userId: 'them', color: 'WHITE' }],
    },
  };
  window.eval(JS('moved-codec.js'));
  window.eval(JS('timer-sync-core.js'));
  window.eval(JS('i18n.js'));
  window.eval(JS('game-ui.js'));
  for (const f of ['updateBoardState', 'renderDrawPrompt', 'renderUndoPrompt', 'renderTimePrompt', 'initBoard', 'renderSwap2', 'renderTimers', 'renderGameControls', 'setTurnBarVisible']) window.GameUI[f] = jest.fn();
  window.eval(JS('room-socket.js'));
  return { listeners, st: window.RoomState };
}

test('game:moved2 applies the same state as game:moved', () => {
  const now = Date.now();
  const obj = { x: 3, y: 4, color: 'WHITE', nextTurn: 'me', moveCount: 5,
    timerSync: { black: 50, white: 58, activeColor: 'black', deadline: now + 50000, serverTime: now, running: true } };
  const a = load(); a.listeners['game:moved'](obj);
  const viaObject = JSON.parse(JSON.stringify({ ...a.st.gameState, moveHistory: a.st.gameState.moveHistory.map(({ x, y, color }) => ({ x, y, color })) }));
  const b = load(); b.listeners['game:moved2'](window.MovedCodec.encode(obj));
  const viaArray = JSON.parse(JSON.stringify({ ...b.st.gameState, moveHistory: b.st.gameState.moveHistory.map(({ x, y, color }) => ({ x, y, color })) }));
  expect(viaArray).toEqual(viaObject);
  expect(b.st.gameState.currentTurn).toBe('me');
  expect(b.st.gameState.moveCount).toBe(5);
});

test('game:moved2 duplicates / gaps use the same moveCount rules', () => {
  const { listeners, st } = load();
  const enc = (n) => window.MovedCodec.encode({ x: 1, y: 1, color: 'WHITE', nextTurn: 'me', moveCount: n, timer: null });
  listeners['game:moved2'](enc(4)); // already applied
  expect(st.gameState.moveCount).toBe(4);
  expect(st.gameState.board[1][1]).toBe(0);
});
