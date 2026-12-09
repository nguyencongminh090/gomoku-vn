// @ts-check
'use strict';

/**
 * common-game.js — shared building blocks for the F582 socket contracts (chat/engine/game/tournament).
 *
 * These handlers historically accepted ANY first argument (the SocketHandler wrapper already coerces
 * primitives/null to `{}`; arrays and odd shapes still reached the handler, which read fields with `||`
 * fallbacks or ignored them). F579/F582 Don't: never reject a payload accepted today. So the contracts
 * here are *normalising*, not rejecting: `lenientObject` keeps the named fields verbatim (the handler
 * keeps its own field-level checks and wire error codes) and gives them a typed `payload.x` shape.
 *
 * Pure module (no Socket.io/Node-only imports) so the v2 SPA can import it directly.
 */

const { z } = require('zod');

/**
 * @param {unknown} raw
 * @returns {Record<string, any>}
 */
function asRecord(raw) {
  return raw !== null && typeof raw === 'object' ? /** @type {Record<string, any>} */ (raw) : {};
}

/**
 * Accept anything; expose only `keys`, each copied verbatim (absent → undefined).
 *
 * @template {string} K
 * @param {readonly K[]} keys
 * @returns {import('zod').ZodType<Record<K, any>>}
 */
function lenientObject(keys) {
  return z.unknown().transform((raw) => {
    const src = asRecord(raw);
    /** @type {Record<string, any>} */
    const out = {};
    for (const k of keys) out[k] = src[k];
    return /** @type {Record<K, any>} */ (out);
  });
}

/** Events that carry no payload: accept whatever arrives (clients may send `{}`), expose nothing. */
const noPayloadSchema = z.unknown().transform(() => undefined);

module.exports = { asRecord, lenientObject, noPayloadSchema };
