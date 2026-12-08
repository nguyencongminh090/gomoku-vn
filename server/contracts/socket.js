// @ts-check
'use strict';

/**
 * socket.js — Socket.io boundary validation helper (F579).
 *
 * Bad payloads never throw and never reach `handler`:
 *   - If the client passed an ack callback, responds `{ ok: false, error: 'bad_payload' }`.
 *   - If `ack` is missing (pre-#152 or fire-and-forget clients), drops the event silently.
 *
 * Note: SocketHandler.js wraps `socket.on` and coerces primitive/null first args to `{}` for
 * legacy handlers; arrays and objects with invalid/unexpected fields still reach `onValidated`
 * untouched and are rejected here.
 */

/** @type {Readonly<{ ok: false, error: 'bad_payload' }>} */
const BAD_PAYLOAD_ACK = Object.freeze({ ok: false, error: 'bad_payload' });

/**
 * @typedef {{ userId: string, displayName: string, isGuest?: boolean }} SocketUser
 * @typedef {import('socket.io').Socket & { user: SocketUser, sessionId?: string | null, clientId?: string | null }} AuthedSocket
 * @typedef {(...args: any[]) => void} SocketAck
 */

/**
 * Register a Socket.io listener validated by a Zod schema.
 *
 * @template {import('zod').ZodType} S
 * @param {import('socket.io').Socket} socket
 * @param {string} event
 * @param {S} schema
 * @param {(payload: import('zod').infer<S>, ack?: SocketAck) => void} handler
 */
function onValidated(socket, event, schema, handler) {
  return socket.on(event, (/** @type {any[]} */ ...args) => {
    const last = args.length > 0 ? args[args.length - 1] : undefined;
    /** @type {SocketAck | undefined} */
    const ack = typeof last === 'function' ? last : undefined;
    const rawPayload = ack && args.length === 1 ? undefined : args[0];

    let parsed;
    try {
      parsed = schema.safeParse(rawPayload);
    } catch (_) {
      parsed = null;
    }

    if (!parsed || !parsed.success) {
      if (ack) {
        try { ack({ ok: false, error: 'bad_payload' }); } catch (_) { /* never throw on ack failure */ }
      }
      return;
    }

    handler(parsed.data, ack);
  });
}

module.exports = {
  BAD_PAYLOAD_ACK,
  onValidated,
};
