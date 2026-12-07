/**
 * F572 — SocketClient.enter()/detach(): the page changes board on a live socket. The handshake auth must follow
 * (a reconnect re-enters what is shown now), and detach must tell the server exactly what was left.
 *
 * @jest-environment jsdom
 */
'use strict';
const fs = require('fs');
const path = require('path');

const SOURCE = fs.readFileSync(path.join(__dirname, '..', 'js', 'socket-client.js'), 'utf8');

function setup(auth, connected = true) {
  let sock;
  window.io = () => { sock = { on: jest.fn(), off: jest.fn(), emit: jest.fn(), disconnect: jest.fn(), io: { on: jest.fn() } }; return sock; };
  window.GvnSession = { hasBelievedSession: () => true, legacyToken: () => null, applyServerIdentity: jest.fn(), getUser: () => null };
  window.eval(SOURCE);
  const client = new window.SocketClient();
  Object.assign(sock, { auth, connected });
  return { client, sock };
}

test.each([
  ['room', { roomPage: true, roomId: '#A1', reconnect: true }, [['room:detach']]],
  ['room page before its room is known', { roomPage: true, reconnect: true }, [['room:detach']]],
  ['match', { roomPage: false, tmatchPairingId: 'p1', reconnect: true }, [['tmatch:unsubscribe', { pairingId: 'p1' }]]],
  ['no board', { roomPage: false, reconnect: true }, []],
])('detach from %s', (_c, auth, emits) => {
  const { client, sock } = setup(auth);
  client.detach();
  client.detach(); // repeat: nothing
  expect(sock.emit.mock.calls).toEqual(emits);
  expect(sock.auth).toEqual({ roomPage: false, reconnect: true });
});

test('detach while offline only changes the next handshake', () => {
  const { client, sock } = setup({ roomPage: true, roomId: '#A1' }, false);
  client.detach();
  expect(sock.emit).not.toHaveBeenCalled();
  expect(sock.auth).toEqual({ roomPage: false });
});

test.each([
  ['a room from no board', { roomPage: false }, { roomId: '#B2' }, [['room:join', { roomId: '#B2' }]], { roomPage: true, roomId: '#B2' }],
  ['the same room again: no detach', { roomPage: true, roomId: '#B2' }, { roomId: '#B2' }, [['room:join', { roomId: '#B2' }]], { roomPage: true, roomId: '#B2' }],
  ['a match from a room', { roomPage: true, roomId: '#B2' }, { tournamentId: 't1', pairingId: 'p1' },
    [['room:detach'], ['tmatch:subscribe', { tournamentId: 't1', pairingId: 'p1' }]], { roomPage: false, tmatchPairingId: 'p1' }],
])('enter %s', (_c, auth, place, emits, after) => {
  const { client, sock } = setup(auth);
  client.enter(place);
  expect(sock.emit.mock.calls).toEqual(emits);
  expect(sock.auth).toEqual(after);
});
