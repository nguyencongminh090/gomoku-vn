// @ts-check
'use strict';

/**
 * game.js — Zod contracts + inferred JSDoc types for the non-hot-path game sockets (F582).
 *
 * NOT covered, on purpose: `game:move` / `game:move2` / `game:moved2` (#522 binary codec, #167 latency path).
 * Lenient (see common-game.js): coordinate/choice validation keeps its wire error codes in GameHandler.
 */

const { lenientObject, noPayloadSchema } = require('./common-game');

/** resync / resign / draw_* / undo_* / time requests carry no payload. */
const gameNoPayloadSchema = noPayloadSchema;
const gameSwap2PlaceSchema = lenientObject(['x', 'y']);
const gameSwap2ChoiceSchema = lenientObject(['choice', 'n']);

/**
 * @typedef {import('zod').infer<typeof gameSwap2PlaceSchema>} GameSwap2PlacePayload
 * @typedef {import('zod').infer<typeof gameSwap2ChoiceSchema>} GameSwap2ChoicePayload
 */

module.exports = { gameNoPayloadSchema, gameSwap2PlaceSchema, gameSwap2ChoiceSchema };
