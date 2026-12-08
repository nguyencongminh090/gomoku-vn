'use strict';

/**
 * state-online-users.test.js — shape of getOnlineUsersList() (#159).
 *
 * It used to return a bare sorted `string[]` of display names. Private Chat
 * needs the userId (to route a message) and the guest flag (to badge a row),
 * so it now returns `[{ userId, displayName, isGuest }]`, still sorted by
 * displayName.
 */

jest.mock('../utils/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }));
jest.mock('../managers/rank-cache', () => ({ standingOf: () => null, ratingsOf: () => ({}) }));

const { trackSocket, hasActiveSocket, clearSockets, getOnlineUsersList, getOnlineUsersCount } = require('../socket/state');
const roomManager = require('../managers/RoomManager');

function fakeSocket(userId, displayName, isGuest) {
  return { id: 'sock-' + userId, user: { userId, displayName, isGuest } };
}
const addSession = (userId, displayName, isGuest) => trackSocket(fakeSocket(userId, displayName, isGuest));

describe('getOnlineUsersList()', () => {
  beforeEach(() => clearSockets());
  afterAll(() => clearSockets());

  test('returns [] when nobody is online', () => {
    expect(getOnlineUsersList()).toEqual([]);
  });

  test('returns one object per session with exactly userId/displayName/isGuest/avatarUrl/ratings (#439)', () => {
    addSession('u1', 'Alice', false);
    const list = getOnlineUsersList();
    expect(list).toHaveLength(1);
    expect(list[0]).toEqual({ userId: 'u1', displayName: 'Alice', isGuest: false, avatarUrl: null, ratings: {} });
    expect(Object.keys(list[0]).sort()).toEqual(['avatarUrl', 'displayName', 'isGuest', 'ratings', 'userId']);
  });

  // Lobby faces (#364) drew initials for everyone: the payload carried no avatarUrl.
  describe('avatarUrl (same lookup as the room payload)', () => {
    const saved = roomManager.avatarLookup;
    afterEach(() => { roomManager.avatarLookup = saved; });

    test('members get their avatar URL; guests and members without one get null', () => {
      roomManager.avatarLookup = (id) => (id === 'm1' ? '/api/profile/avatar/m1.webp?v=7' : null);
      addSession('m1', 'Member', false);
      addSession('m2', 'NoPhoto', false);
      addSession('g1', 'Guest', true);
      const by = Object.fromEntries(getOnlineUsersList().map(u => [u.userId, u.avatarUrl]));
      expect(by).toEqual({ m1: '/api/profile/avatar/m1.webp?v=7', m2: null, g1: null });
    });

    // perf/play-lag: the home counters only need the number — counting must not do one avatar
    // lookup (a DB read) per online user, which blocked the event loop at ~1000 online.
    test('getOnlineUsersCount() equals the list length and does no avatar lookup', () => {
      const spy = jest.fn(() => '/x');
      roomManager.avatarLookup = spy;
      addSession('m1', 'Member', false);
      addSession('m2', 'Other', false);
      addSession('g1', 'Guest', true);
      expect(getOnlineUsersCount()).toBe(3);
      expect(spy).not.toHaveBeenCalled();
      expect(getOnlineUsersCount()).toBe(getOnlineUsersList().length);
    });

    test('does not look a guest up, and tolerates no lookup being wired', () => {
      const spy = jest.fn(() => '/x');
      roomManager.avatarLookup = spy;
      addSession('g1', 'Guest', true);
      getOnlineUsersList();
      expect(spy).not.toHaveBeenCalled();
      roomManager.avatarLookup = undefined;
      addSession('m1', 'Member', false);
      expect(getOnlineUsersList().find(u => u.userId === 'm1').avatarUrl).toBeNull();
    });
  });

  test('sorts by displayName, not insertion order', () => {
    addSession('u3', 'Charlie', false);
    addSession('u1', 'alice', false);
    addSession('u2', 'Bob', false);
    expect(getOnlineUsersList().map(u => u.displayName)).toEqual(['alice', 'Bob', 'Charlie']);
  });

  test('reflects isGuest per session and coerces missing/truthy values to boolean', () => {
    addSession('g1', 'Guest-1', true);
    addSession('m1', 'Member-1', undefined);
    const byId = Object.fromEntries(getOnlineUsersList().map(u => [u.userId, u]));
    expect(byId.g1.isGuest).toBe(true);
    expect(byId.m1.isGuest).toBe(false);
  });

  test('hide-online members are left out of the list but stay active; unhiding restores them (#199)', () => {
    const { setHideOnline } = require('../socket/state');
    addSession('u1', 'Alice', false);
    addSession('u2', 'Bob', false);
    setHideOnline('u1', true);
    expect(getOnlineUsersList().map(u => u.userId)).toEqual(['u2']);
    expect(hasActiveSocket('u1')).toBe(true);
    setHideOnline('u1', false);
    expect(getOnlineUsersList().map(u => u.userId)).toEqual(['u1', 'u2']);
  });
});
