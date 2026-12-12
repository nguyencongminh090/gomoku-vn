'use strict';
const MovedCodec = require('../../client-v2/src/shared/js/moved-codec');
const { emitMoved, emitMovedTo } = require('../socket/moved-emit');
const TimerManager = require('../managers/TimerManager');

const players = [{ userId: 'u-b', color: 'BLACK' }, { userId: 'u-w', color: 'WHITE' }];
const sync = (t, o = {}) => ({ black: 55, white: 60, activeColor: 'white', deadline: t + 60000, serverTime: t, running: true, ...o });

describe('MovedCodec', () => {
  test('round-trips a normal move with timerSync', () => {
    const p = { x: 7, y: 3, color: 'BLACK', nextTurn: 'u-w', moveCount: 5, timerSync: sync(1700000000123) };
    const arr = MovedCodec.encode(p);
    expect(MovedCodec.decode(arr, players)).toEqual(p);
    expect(JSON.stringify(arr).length).toBeLessThan(JSON.stringify(p).length / 2);
  });
  test('white mover, undoCancelled, paused clock', () => {
    const p = { x: 0, y: 14, color: 'WHITE', nextTurn: 'u-b', moveCount: 8, undoCancelled: true,
      timerSync: { black: 40, white: 31, activeColor: 'black', deadline: null, serverTime: 1700000000999, running: false } };
    expect(MovedCodec.decode(MovedCodec.encode(p), players)).toEqual(p);
  });
  test('game over keeps timer pair and result, nextTurn null', () => {
    const p = { x: 1, y: 1, color: 'WHITE', nextTurn: null, moveCount: 30, timer: { black: 12, white: 3 },
      gameOver: true, result: { winner: 'u-w', reason: 'win', winLine: [[1, 1]] } };
    expect(MovedCodec.decode(MovedCodec.encode(p), players)).toEqual(p);
  });
  test('no timer at all', () => {
    const p = { x: 2, y: 2, color: 'BLACK', nextTurn: 'u-w', moveCount: 1, timer: null };
    expect(MovedCodec.decode(MovedCodec.encode(p), players)).toEqual(p);
  });
  test('deadline derivation matches the real TimerManager.getSync', () => {
    const t = new TimerManager({ roomId: 'r', mode: 'per_game', seconds: 300, blackPlayerId: 'u-b', whitePlayerId: 'u-w', onTick() {}, onTimeout() {} });
    t.start(); t.switchTurn('white');
    const s = t.getSync();
    t.destroy();
    const p = { x: 1, y: 1, color: 'BLACK', nextTurn: 'u-w', moveCount: 1, timerSync: s };
    expect(MovedCodec.decode(MovedCodec.encode(p), players).timerSync).toEqual(s);
  });
});

describe('emitMoved', () => {
  const payload = { x: 1, y: 2, color: 'BLACK', nextTurn: 'u-w', moveCount: 1, timer: null };
  test('broadcasts only the positional game:moved2 to the room', () => {
    const sent = [];
    emitMoved({ to: (r) => ({ emit: (e, d) => sent.push([r, e, d]) }) }, 'R', payload);
    expect(sent).toEqual([['R', 'game:moved2', MovedCodec.encode(payload)]]);
  });
  test('replay to one socket uses the same format', () => {
    const s = { emit: jest.fn() };
    emitMovedTo(s, payload);
    expect(s.emit).toHaveBeenCalledWith('game:moved2', MovedCodec.encode(payload));
  });
});

describe('upstream game:move2 codec', () => {
  test('round-trips with and without crtt', () => {
    for (const m of [{ x: 6, y: 10, moveId: 'k3f9a2xq', crtt: 6 }, { x: 0, y: 0, moveId: 'abcdefgh' }]) {
      expect(MovedCodec.decodeMove(MovedCodec.encodeMove(m))).toEqual(m);
    }
  });
  test('non-array input decodes to {} (server rejects as INVALID_COORDS)', () => {
    for (const bad of [null, undefined, {}, 'x', 5]) expect(MovedCodec.decodeMove(bad)).toEqual({});
  });
  test('frame is well under half the object frame', () => {
    const obj = { x: 6, y: 10, moveId: 'c101afaa-32e2-4d33-9a1a-51fb2339c67c', crtt: 6 };
    const arr = MovedCodec.encodeMove({ ...obj, moveId: 'k3f9a2xq' });
    expect(JSON.stringify(arr).length).toBeLessThan(JSON.stringify(obj).length / 2);
  });
});
