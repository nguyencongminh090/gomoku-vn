'use strict';

const { encodeMoves } = require('../db/moves-codec');

// Only unicast snapshots to clients advertising the decoder. Keep one Socket.IO text frame,
// including on polling. Preserve the actual board (walls, portals, opening steps and undo)
// independently of history. Never mutate an engine or a payload shared with another socket.
function snapshotFor(socket, state) {
  if (socket?.handshake?.auth?.snapshot !== 1 || !state) return state;
  const { board, boardSize, moveHistory } = state;
  if (!Array.isArray(board) || board.length !== boardSize || !boardSize) return state;
  const history = encodeMoves(moveHistory);
  if (!history) return state;
  let cells = '';
  for (const row of board) {
    if (!Array.isArray(row) || row.length !== boardSize) return state;
    for (const value of row) {
      if (!Number.isInteger(value) || value < -2 || value > 2) return state;
      cells += value + 2;
    }
  }
  return { ...state, board: cells, moveHistory: history.toString('base64') };
}

function emitJoined(socket, payload) {
  socket.emit('room:joined', payload.gameState
    ? { ...payload, gameState: snapshotFor(socket, payload.gameState) }
    : payload);
}

module.exports = { snapshotFor, emitJoined };
