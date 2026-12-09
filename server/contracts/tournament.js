// @ts-check
'use strict';

/**
 * tournament.js — Zod contracts + inferred JSDoc types for the tournament + tournament-match sockets (F582).
 *
 * Lenient (see common-game.js): ids are checked by the handlers with the pre-F582 truthiness tests and their
 * wire codes (MISSING_TOURNAMENT_ID, MISSING_PAIRING_CONTEXT, NO_ACTIVE_MATCH, ...), so nothing accepted
 * before F582 is rejected. NOT covered: `tmatch:move` / `tmatch:move2` (#560 hot path, positional frame),
 * `tmatch:moved2`, and the `disconnect`/`disconnecting` lifecycle listeners.
 */

const { lenientObject, noPayloadSchema } = require('./common-game');

// ── tournament:* ─────────────────────────────────────────────────────────
const tournamentNoPayloadSchema = noPayloadSchema;
const tournamentCreateSchema = lenientObject(['name', 'format', 'ruleSet', 'clubSlug']);
const tournamentIdSchema = lenientObject(['tournamentId']);
const tournamentRegisterTeamSchema = lenientObject(['tournamentId', 'clubSlug', 'usernames']);
const tournamentUnregisterTeamSchema = lenientObject(['tournamentId', 'clubSlug']);
const tournamentCancelSchema = lenientObject(['tournamentId', 'reason']);
const tournamentWithdrawSchema = lenientObject(['tournamentId', 'entryId']);
const tournamentPairingSchema = lenientObject([
  'tournamentId', 'pairingId', 'proposedTime', 'finalTime', 'reason', 'newProposedTime',
]);

// ── tmatch:* ─────────────────────────────────────────────────────────────
const tmatchNoPayloadSchema = noPayloadSchema;
const tmatchContextSchema = lenientObject(['tournamentId', 'pairingId']);
const tmatchUnsubscribeSchema = lenientObject(['pairingId']);
const tmatchChatSchema = lenientObject(['pairingId', 'text']);
const tmatchSwap2PlaceSchema = lenientObject(['tournamentId', 'pairingId', 'x', 'y']);
const tmatchSwap2ChoiceSchema = lenientObject(['tournamentId', 'pairingId', 'choice', 'n']);

/**
 * @typedef {import('zod').infer<typeof tournamentCreateSchema>} TournamentCreatePayload
 * @typedef {import('zod').infer<typeof tournamentIdSchema>} TournamentIdPayload
 * @typedef {import('zod').infer<typeof tournamentPairingSchema>} TournamentPairingPayload
 * @typedef {import('zod').infer<typeof tmatchContextSchema>} TmatchContextPayload
 * @typedef {import('zod').infer<typeof tmatchChatSchema>} TmatchChatPayload
 */

module.exports = {
  tournamentNoPayloadSchema, tournamentCreateSchema, tournamentIdSchema, tournamentRegisterTeamSchema,
  tournamentUnregisterTeamSchema, tournamentCancelSchema, tournamentWithdrawSchema, tournamentPairingSchema,
  tmatchNoPayloadSchema, tmatchContextSchema, tmatchUnsubscribeSchema, tmatchChatSchema,
  tmatchSwap2PlaceSchema, tmatchSwap2ChoiceSchema,
};
