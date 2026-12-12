'use strict';

/**
 * PrivacyGate — one place that answers "may `fromId` DM / challenge / friend-request `toId`?"
 * from the recipient's stored audience setting (#199): everyone | friends | nobody.
 * 'friends' = accepted friends only. Unknown user or unknown action → allowed=false only for
 * known settings; callers still do their own USER_NOT_FOUND handling.
 */

const database = require('../db/database');

const COLUMN = { dm: 'who_can_dm', challenge: 'who_can_challenge', friend: 'who_can_friend' };

/** @param {'dm'|'challenge'|'friend'} action */
function allowed(fromId, toId, action) {
  const col = COLUMN[action];
  if (!col) throw new Error(`PrivacyGate: unknown action ${action}`);
  const target = database.getProfileById(toId);
  const setting = target ? target[col] : 'everyone';
  return allowsAudience(setting, () => require('./FriendService').statusBetween(fromId, toId) === 'friends');
}

// List endpoints already have the audience and can load the viewer's friends once.
function allowsAudience(setting, isFriend) {
  return setting !== 'nobody' && (setting !== 'friends' || isFriend());
}

module.exports = { allowed, allowsAudience };
