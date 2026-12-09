// @ts-check
'use strict';

/**
 * PrivateChatHandler.js — 1-on-1 real-time private chat for lobby users (#159).
 *
 * Events:
 *   private_message:send    {toUserId, text}  (client → server)
 *   private_message:receive {messageId, fromUserId, fromUsername, text, timestamp}
 *                                             (server → both participants)
 *   private_message:error   {code}            (server → sender)
 *   user:status             {userId, status}  (server → chat partners on disconnect)
 *   user:disconnected       {userId}          (server → chat partners on disconnect)
 *
 * Ephemeral for guests (no DB, online-only). Member ↔ member messages are also
 * persisted through the injected store (#198 slice 4, DmService). Messages are
 * routed straight to the two participant sockets — NEVER broadcast to `lobby`
 * or any shared room.
 *
 * Reuses server/managers/ChatHandler's `sanitize` (angle-bracket escaping) and
 * the shared profanity filter. Rate limiting mirrors that module's sliding
 * window but with its own config constants (PRIVATE_CHAT_RATE_*).
 */

const crypto = require('crypto');
const config = require('../../config');
const logger = require('../../utils/logger');
const dmText = require('../../managers/DmText');
const privacyGate = require('../../managers/PrivacyGate');
const attachments = require('../attachments');
const { onValidated } = require('../../contracts/socket');
const { privateMessageSendSchema } = require('../../contracts/chat');
const {
  getActiveSockets,
  hasActiveSocket,
  pickPreferredSocket,
  emitToUser,
  hasPresentSocket,
} = require('../state');

/**
 * userId → Set<userId> of people this user currently has an open conversation
 * with (a message was exchanged either direction). Used only to notify the
 * other side when someone disconnects.
 */
const activePeers = new Map();

/** Persistence for member↔member messages (DmService); null = ephemeral only. Wired by SocketHandler. */
/** @type {any} */
let store = null;
function setStore(s) { store = s; }

function linkPeers(a, b) {
  if (!activePeers.has(a)) activePeers.set(a, new Set());
  if (!activePeers.has(b)) activePeers.set(b, new Set());
  activePeers.get(a).add(b);
  activePeers.get(b).add(a);
}

/**
 * Send one incoming DM to every tab of its recipient (F573). One tab plays the sound: the visible one among the
 * pages that can show a DM; the others get `silent: true`. Also used by the REST path (SocketHandler emitter).
 */
function deliverToRecipient(userId, msg) {
  const socks = getActiveSockets(userId);
  const soundSock = socks.length > 1 ? pickPreferredSocket(userId, attachments.showsDm) : socks[0];
  for (const s of socks) s.emit('private_message:receive', s === soundSock ? msg : { ...msg, silent: true });
}

/**
 * Register private-chat listeners on a socket.
 * @param {import('socket.io').Server} io
 * @param {import('../../contracts/socket').AuthedSocket} socket
 */
function register(io, socket) {
  const user = socket.user;

  onValidated(socket, 'private_message:send', privateMessageSendSchema, (payload) => {
    const fail = (code) => socket.emit('private_message:error', { code });

    if (!user || !user.userId) return fail('MISSING_RECIPIENT');

    const toUserId = payload.toUserId;
    if (!toUserId || typeof toUserId !== 'string') return fail('MISSING_RECIPIENT');
    if (toUserId === user.userId) return fail('CANNOT_CHAT_SELF');

    const recipientSockets = getActiveSockets(toUserId);

    if (!config.PRIVATE_CHAT_ALLOW_GUESTS &&
        (user.isGuest || recipientSockets.some((s) => s.user && s.user.isGuest))) {
      return fail('GUEST_CHAT_DISABLED');
    }

    const filtered = dmText.clean(payload.text);
    if (!filtered) return; // silently ignore empty

    if (dmText.isRateLimited(user.userId)) return fail('PRIVATE_CHAT_RATE_LIMITED');

    // #198: member → member messages are stored, so an offline recipient is fine
    // (they get a bell notification); guests keep the ephemeral online-only behaviour.
    const persist = !!(store && !user.isGuest && store.isMember(toUserId));
    if (recipientSockets.length === 0 && !persist) return fail('RECIPIENT_OFFLINE');
    if (persist && !privacyGate.allowed(user.userId, toUserId, 'dm')) return fail('DM_NOT_ALLOWED');

    /** @type {string} */
    let messageId = crypto.randomUUID();
    let timestamp = Date.now();
    if (persist) {
      const saved = store.save(user.userId, toUserId, filtered, { notify: !hasPresentSocket(toUserId) });
      messageId = String(saved.id);
      timestamp = saved.createdAtMs;
    }
    const base = {
      messageId,
      fromUserId: user.userId,
      fromUsername: user.displayName,
      text: filtered,
      timestamp,
    };

    // `conversationWith` is the *other* participant from each recipient's point
    // of view, so the client can key the message into the right window without
    // guessing. Same messageId both ways (dedup + DOM key only).
    // F573: fan out to ALL tabs of both participants; only ONE preferred recipient tab plays sound.
    deliverToRecipient(toUserId, { ...base, conversationWith: user.userId });
    const senderSockets = getActiveSockets(user.userId);
    if (senderSockets.length > 0) {
      for (const s of senderSockets) s.emit('private_message:receive', { ...base, conversationWith: toUserId });
    } else {
      socket.emit('private_message:receive', { ...base, conversationWith: toUserId });
    }

    linkPeers(user.userId, toUserId);
  });
}

/**
 * Notify anyone chatting with `userId` that they went offline, and drop the
 * links. Called from SocketHandler's disconnect branch (after the session
 * registry entry for this socket was removed).
 *
 * @param {import('socket.io').Server} io
 * @param {string} userId
 */
function cleanupUser(io, userId) {
  // F573: only clean up and notify partners when the user's LAST active socket is gone —
  // closing one of several tabs (or an evicted socket draining) leaves them online and keeps
  // their DM rate-limit window intact.
  if (hasActiveSocket(userId)) return;

  dmText.forget(userId);

  const peers = activePeers.get(userId);
  if (peers) {
    for (const peerId of peers) {
      emitToUser(peerId, 'user:status', { userId, status: 'offline' });
      emitToUser(peerId, 'user:disconnected', { userId });
      const back = activePeers.get(peerId);
      if (back) {
        back.delete(userId);
        if (back.size === 0) activePeers.delete(peerId);
      }
    }
    activePeers.delete(userId);
  }
}

module.exports = { register, cleanupUser, setStore, deliverToRecipient };
