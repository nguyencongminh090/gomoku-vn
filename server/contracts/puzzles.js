// @ts-check
'use strict';

/**
 * puzzles.js — Zod contracts for `/api/puzzles` (F585). Pure module, non-rejecting: PuzzleService validates
 * puzzle content (rules, moves, tags) and owns every `PUZZLE_*` code.
 */

const { z } = require('zod');
const { lenientBodyObject, passthroughBodySchema, rawField } = require('./common');

/** Create / edit / review bodies are handed to PuzzleService whole. */
const puzzleObjectBodySchema = passthroughBodySchema;

/** `PATCH /:id/title {title}` */
const puzzleTitleBodySchema = lenientBodyObject({ title: rawField() });

/** `POST /:id/solve {moves}` — array shape/length is checked by the service. */
const puzzleSolveBodySchema = lenientBodyObject({ moves: rawField() });

/** `POST /:id/report {reason, note?}` (#666) */
const puzzleReportBodySchema = lenientBodyObject({ reason: rawField(), note: rawField() });

/** `POST /:id/reports/resolve {ids}` (#666) */
const puzzleResolveBodySchema = lenientBodyObject({ ids: rawField() });

/**
 * @typedef {z.infer<typeof puzzleTitleBodySchema>} PuzzleTitleBody
 * @typedef {z.infer<typeof puzzleSolveBodySchema>} PuzzleSolveBody
 */

module.exports = { puzzleObjectBodySchema, puzzleTitleBodySchema, puzzleSolveBodySchema, puzzleReportBodySchema, puzzleResolveBodySchema };
