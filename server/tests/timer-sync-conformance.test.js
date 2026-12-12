'use strict';

/**
 * timer-sync-conformance.test.js — Guards the #168 step-1 extraction.
 *
 * `client-v2/src/shared/js/timer-sync-core.js` exists so the room and the diagnostic page
 * describe the SAME clock. That only holds while the room actually calls it.
 * The failure mode this test exists for is silent: someone debugging a timer
 * issue inlines "just this one" expression back into room-socket.js, both
 * files keep passing their own tests, and every diagnostic report from then on
 * describes a clock the room no longer runs.
 *
 * Source-text assertions, deliberately. There is no client-side test runner in
 * this repo (see CLAUDE.md) and no jsdom harness for room-socket.js/game-ui.js,
 * so a behavioural check is not available — grepping the shipped source is.
 * Keep the patterns narrow: they must catch a re-inlined copy without failing
 * on ordinary edits to unrelated parts of these large files.
 */

const fs = require('fs');
const path = require('path');

const SHARED_JS = path.join(__dirname, '..', '..', 'client-v2', 'src', 'shared', 'js');

/** Strip block and line comments so prose about the maths isn't mistaken for it. */
function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^[ \t]*\/\/.*$/gm, '');
}

describe('the shared core owns the clock constants', () => {
  test('the core itself is the only file that owns these constants', () => {
    const core = stripComments(fs.readFileSync(path.join(SHARED_JS, 'timer-sync-core.js'), 'utf8'));
    expect(core).toContain('const RTT_SAMPLE_MAX_MS = 30000;');
    expect(core).toContain('const TRANSIT_CLAMP_MS = 8000;');
    expect(core).toContain('const EMA_ALPHA = 0.5;');
  });
});

// #637 — the live room is v2 (client-v2/src/clock.ts); it must call the same core, with no private copy.
describe('v2 room clock (clock.ts) uses the shared clock maths', () => {
  const V2_SRC = path.join(__dirname, '..', '..', 'client-v2', 'src');
  const clockTs = stripComments(fs.readFileSync(path.join(V2_SRC, 'clock.ts'), 'utf8'));
  const v1Ts = fs.readFileSync(path.join(V2_SRC, 'v1.ts'), 'utf8');

  test('clock.ts calls the core for half-RTT, shave, offset and remaining time', () => {
    expect(clockTs).toContain('TimerSyncCore.halfRttEma(');
    expect(clockTs).toContain('TimerSyncCore.displayShaveSec(');
    expect(clockTs).toContain('TimerSyncCore.clockOffsetMs(');
    expect(clockTs).toContain('TimerSyncCore.compensatedRemainingSec(');
  });

  test('v1.ts binds TimerSyncCore from the shared timer-sync-core.js that /diag also loads', () => {
    expect(v1Ts).toMatch(/import TimerSyncCoreModule from '@shared\/js\/timer-sync-core\.js'/);
  });

  test('clock.ts does not re-inline the 8s clamp, 30s ceiling, 50/50 blend or two-clock offset', () => {
    expect(clockTs).not.toMatch(/Math\.min\s*\([^)]*8000/);
    expect(clockTs).not.toMatch(/>\s*30000/);
    expect(clockTs).not.toMatch(/\*\s*0\.5\s*\+/);
    expect(clockTs).not.toMatch(/serverTime[^;\n]*\)\s*-\s*Date\.now\(\)/);
  });
});
