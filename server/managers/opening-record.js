'use strict';
const { createHash } = require('node:crypto');
const logger = require('../utils/logger');
const { RULE_IDS } = require('../engine/constants');

const opposite = seat => seat === 'BLACK' ? 'WHITE' : 'BLACK';
const alternating = (m, i) => m?.color === (i % 2 ? 'WHITE' : 'BLACK');
const pendingLengths = new Map([
  ['place3', [0, 1, 2]], ['p2choice', [3]], ['place2', [3, 4]], ['p1choice', [5]],
]);

// Read only the surviving state. Opening choices can themselves have been undone.
function openingRecord(engine) {
  const { ruleSwap2, openingRule, openingPhase, playPhaseStartIndex: boundary,
    colorsAssigned, players, firstPlayerId: first, secondPlayerId: second, moveHistory } = engine;
  if (openingRule) return null;
  const invalid = () => {
    logger.warn('[Replay] Inconsistent opening state, saving without opening record');
    return null;
  };
  if (ruleSwap2 === false) {
    const assigned = players.length === 2 && ['BLACK', 'WHITE'].every(seat => players.some(p => p.color === seat));
    return assigned && colorsAssigned === true && openingPhase === 'play' && boundary === 0 ? 'ordinary' : invalid();
  }
  if (ruleSwap2 !== true || !first || !second || first === second || players.length !== 2
      || ![first, second].every(id => players.some(p => p.userId === id))
      || engine.walls.length || engine.portals.length || typeof engine.recordColor !== 'function') return invalid();
  const p1 = engine.recordColor(first);
  const p2 = engine.recordColor(second);
  if (colorsAssigned === false) {
    return boundary === null && pendingLengths.get(openingPhase)?.includes(moveHistory.length)
      && moveHistory.every(alternating) && p1 === 'BLACK' && p2 === 'WHITE'
      && players.every(p => p.color == null) ? 'swap2_pending' : invalid();
  }
  if (colorsAssigned !== true || openingPhase !== 'play' || ![3, 5].includes(boundary)
      || moveHistory.length < boundary || !moveHistory.slice(0, boundary).every(alternating)
      || !['BLACK', 'WHITE'].includes(p1) || p2 !== opposite(p1)
      || players.some(p => p.color !== engine.recordColor(p.userId))) return invalid();
  return `swap2_${boundary}_${p1.toLowerCase()}`;
}

// Explicit records stand on their own. Only legacy rows need the tournament fallback.
function replayMetadata(game, database) {
  const { moves, walls, portals, opening_record: record, tournament_id: tournament } = game;
  const fallback = record == null && tournament
    ? database.getTournamentById(tournament)?.rule_set?.ruleSwap2 : null;
  const layout = walls.length > 0 || portals.length > 0;
  const supported = Object.hasOwn(RULE_IDS, game.winning_rule);
  const match = /^swap2_([35])_(black|white)$/.exec(record);
  const pending = record === 'swap2_pending';
  const boundary = pending ? moves.length : Number(match?.[1]);
  const swap = supported && !layout && !game.rule_wall && !game.rule_portal
    && (pending ? boundary <= 5 : !!match && moves.length >= boundary)
    && moves.slice(0, boundary).every(alternating);
  const ordinary = supported && (record === 'ordinary' || (record == null && (fallback === false || layout)));
  const p1 = pending ? 'BLACK' : match?.[2].toUpperCase();
  const placements = moves.map((move, i) => {
    const beforeAssignment = swap && i < boundary;
    if (beforeAssignment) return { actor: i < 3 ? p1 : opposite(p1), beforeAssignment };
    // Both Swap2 branches agree on placement six and later, even for legacy rows.
    const byColor = supported && alternating(move, i) && (ordinary || swap || i >= 5);
    return { actor: byColor ? move.color : null, beforeAssignment };
  });
  const replayId = createHash('sha256').update(JSON.stringify([
    game.board_size, game.winning_rule, game.rule_wall, game.rule_portal, walls, portals,
    moves.map(m => [m?.x, m?.y, m?.color]), tournament, record, fallback,
  ])).digest('hex');
  return { replayId, placements, provisional: swap && pending };
}

module.exports = { openingRecord, replayMetadata };
