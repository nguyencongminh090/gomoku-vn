'use strict';

// #532 regression: the capacity-test worker waited for `game:moved`, which the
// server stopped emitting in #522 (only `game:moved2` now) → every run timed out.
// Feed the real server emitter into the worker's wait helper.
const { EventEmitter } = require('events');
const { emitMoved } = require('../socket/moved-emit');
const { waitForMove } = require('../../scripts/capacity-test/move-wait');

const players = [{ userId: 'u-black', color: 'BLACK' }, { userId: 'u-white', color: 'WHITE' }];

function fakeIoInto(socket) {
  return { to: () => ({ emit: (ev, data) => socket.emit(ev, data) }) };
}

describe('capacity-test waitForMove (#532)', () => {
  test('resolves on the event the server actually broadcasts, decoded with nextTurn', async () => {
    const socket = new EventEmitter();
    const p = waitForMove(socket, players, 1000);
    emitMoved(fakeIoInto(socket), 'room1', { x: 7, y: 8, color: 'BLACK', nextTurn: 'u-white', moveCount: 1 });
    const moved = await p;
    expect(moved).toMatchObject({ x: 7, y: 8, color: 'BLACK', nextTurn: 'u-white', moveCount: 1 });
    expect(socket.listenerCount('game:moved2')).toBe(0);
  });

  test('gameOver move decodes with no nextTurn', async () => {
    const socket = new EventEmitter();
    const p = waitForMove(socket, players, 1000);
    emitMoved(fakeIoInto(socket), 'room1', {
      x: 1, y: 1, color: 'WHITE', nextTurn: null, moveCount: 9, gameOver: true, result: { winner: 'WHITE' },
    });
    const moved = await p;
    expect(moved.gameOver).toBe(true);
    expect(moved.nextTurn).toBeNull();
  });

  test('times out and removes its listener', async () => {
    const socket = new EventEmitter();
    await expect(waitForMove(socket, players, 20)).rejects.toThrow('timeout waiting for game:moved2');
    expect(socket.listenerCount('game:moved2')).toBe(0);
  });
});
