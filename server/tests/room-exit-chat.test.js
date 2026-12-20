'use strict';

// One exit = one system line: a plain leave, a mid-game leave (forfeit) and a kick. Real RoomManager; a reload adds none.
jest.mock('../utils/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));
jest.mock('../socket/home-feed', () => ({ scheduleHomeUpdate: jest.fn(), register: jest.fn() }));
jest.mock('../socket/handlers/GameHandler', () => ({ handleGameEnd: jest.fn(), startGame: jest.fn() }));
const roomManager = require('../managers/RoomManager');
const RoomHandler = require('../socket/handlers/RoomHandler');

const info = (id) => ({ userId: id, displayName: id.toUpperCase(), isGuest: true });
let sent; let room; let io;
function leaveOrKick(userId, ev, payload) {
  const on = {};
  const socket = { id: 's-' + userId, user: info(userId), on: (e, fn) => { on[e] = fn; }, emit: jest.fn(), join: jest.fn(), leave: jest.fn() };
  RoomHandler.register(io, socket);
  on[ev](payload);
}
const codes = () => sent.map((m) => [m.code, m.vars.name]);

beforeEach(() => {
  sent = [];
  io = { to: () => ({ emit: (e, d) => { if (e === 'chat:message') sent.push(d); } }), sockets: { sockets: new Map() }, of: () => ({ sockets: new Map() }) };
  room = roomManager.createRoom(info('host'), { boardSize: 15 }).room;
  roomManager.joinRoom(info('bob'), room.roomId);
});
afterEach(() => { for (const id of ['bob', 'host']) roomManager.leaveRoom(id); });
afterAll(() => { if (roomManager.destroy) roomManager.destroy(); });

test('joinRoom tells a new member from one who comes back', () => {
  expect(roomManager.joinRoom(info('bob'), room.roomId).rejoined).toBe(true);
  roomManager.leaveRoom('bob');
  expect(roomManager.joinRoom(info('bob'), room.roomId).rejoined).toBeUndefined();
});

test('a plain leave', () => {
  leaveOrKick('bob', 'room:leave');
  expect(codes()).toEqual([['ROOM_PLAYER_LEFT', 'BOB']]);
});

test('leaving a live game is one line, not "forfeit" plus "left"', () => {
  room.gameState = { status: 'ongoing', players: [{ userId: 'bob' }, { userId: 'host' }], result: null, resign: () => ({}) };
  leaveOrKick('bob', 'room:leave');
  expect(codes()).toEqual([['ROOM_PLAYER_LEFT_FORFEIT', 'BOB']]);
});

test('a kick', () => {
  leaveOrKick('host', 'room:kick', { userId: 'bob' });
  expect(codes()).toEqual([['ROOM_PLAYER_KICKED', 'BOB']]);
});
