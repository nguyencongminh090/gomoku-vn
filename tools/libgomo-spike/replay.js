'use strict';
// Replays an engine transcript through gomo.wasm + WorkerTransport (same pattern as libgomo's tests/wasm/replay_fixtures.mjs).
const fs = require('fs');
const { loadGomo } = require('./gomo-load');

async function replay(lines, position, { profileSuffix = '' } = {}) {
  const { mod, WorkerTransport, profileText } = await loadGomo();
  const events = []; const units = [];
  let t = null;
  t = new WorkerTransport({
    module: mod, profileText: profileText + profileSuffix, onEvent: (e) => events.push(e),
    sendCommand(u) {
      units.push(u);
      if (/^(START|RECTSTART) /.test(u)) t.onEngineLine(lines[0]);
      else if (u === 'BEGIN' || u.startsWith('BOARD\n')) for (const l of lines.slice(1)) t.onEngineLine(l);
    },
  });
  const start = t.startSearch(position, {});
  const state = t.state().state;
  t.destroy();
  return { events, units, start, state };
}
module.exports = { replay };
