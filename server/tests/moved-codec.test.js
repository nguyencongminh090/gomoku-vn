'use strict';
const MovedCodec = require('../../client/js/moved-codec');
const logger = require('../utils/logger');
const { emitMoved, emitMovedTo, CAP_ROOM, SAFE_AFTER_MS, _resetForTest } = require('../socket/moved-emit');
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
  function io(rooms) {
    const sent = [];
    return {
      sent,
      of: () => ({ adapter: { rooms: new Map(Object.entries(rooms).map(([k, v]) => [k, new Set(v)])) } }),
      to(target) {
        return { except: (ex) => ({ emit: (e, d) => sent.push({ target, ex, e, d }) }), emit: (e, d) => sent.push({ target, e, d }) };
      },
    };
  }
  const payload = { x: 1, y: 2, color: 'BLACK', nextTurn: 'u-w', moveCount: 1, timer: null };
  test('v2 members get game:moved2, rest get game:moved', () => {
    const i = io({ R: ['a', 'b'], [CAP_ROOM]: ['b', 'zzz'] });
    emitMoved(i, 'R', payload);
    expect(i.sent[0]).toMatchObject({ target: 'R', ex: CAP_ROOM, e: 'game:moved', d: payload });
    expect(i.sent[1]).toMatchObject({ target: ['b'], e: 'game:moved2', d: MovedCodec.encode(payload) });
  });
  test('no capable sockets: one plain game:moved to the room', () => {
    const i = io({ R: ['a'] });
    emitMoved(i, 'R', payload);
    expect(i.sent).toEqual([{ target: 'R', e: 'game:moved', d: payload }]);
  });
  test('io without adapter (test doubles) still emits game:moved', () => {
    const sent = [];
    emitMoved({ to: () => ({ emit: (e, d) => sent.push([e, d]) }) }, 'R', payload);
    expect(sent).toEqual([['game:moved', payload]]);
  });
  test('replay picks the format per socket', () => {
    const a = { data: { moved2: true }, emit: jest.fn() }; const b = { emit: jest.fn() };
    emitMovedTo(a, payload); emitMovedTo(b, payload);
    expect(a.emit).toHaveBeenCalledWith('game:moved2', MovedCodec.encode(payload));
    expect(b.emit).toHaveBeenCalledWith('game:moved', payload);
  });
});

describe('removal switch', () => {
  const payload = { x: 1, y: 2, color: 'BLACK', nextTurn: 'u-w', moveCount: 1, timer: null };
  const mk = (rooms) => ({ of: () => ({ adapter: { rooms: new Map(Object.entries(rooms).map(([k, v]) => [k, new Set(v)])) } }), to: () => ({ except() { return this; }, emit() {} }) });
  let now; let spy;
  beforeEach(() => { _resetForTest(); now = Date.now(); spy = jest.spyOn(Date, 'now').mockImplementation(() => now); jest.spyOn(logger, 'info').mockImplementation(() => {}); });
  afterEach(() => jest.restoreAllMocks());
  const said = () => logger.info.mock.calls.filter((c) => /moved2/.test(c[0])).length;

  test('announces once after 24h with only capable sockets', () => {
    const io = mk({ R: ['a'], [CAP_ROOM]: ['a'] });
    now += SAFE_AFTER_MS - 1; emitMoved(io, 'R', payload); expect(said()).toBe(0);
    now += 1; emitMoved(io, 'R', payload); emitMoved(io, 'R', payload); expect(said()).toBe(1);
  });
  test('a legacy socket resets the clock and re-arms the message', () => {
    const ok = mk({ R: ['a'], [CAP_ROOM]: ['a'] });
    const old = mk({ R: ['a', 'b'], [CAP_ROOM]: ['a'] });
    now += SAFE_AFTER_MS; emitMoved(ok, 'R', payload); expect(said()).toBe(1);
    emitMoved(old, 'R', payload);
    now += SAFE_AFTER_MS - 1; emitMoved(ok, 'R', payload); expect(said()).toBe(1);
    now += 1; emitMoved(ok, 'R', payload); expect(said()).toBe(2);
  });
});
