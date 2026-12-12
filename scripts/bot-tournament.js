'use strict';

/**
 * bot-tournament.js — spawn guest bots into a running server and play a full
 * round-robin tournament (open schedule), N games per pair, so the tournament
 * UI can be watched/tested by hand.
 *
 * Bots are socket clients with minted guest JWTs (same bypass as
 * scripts/tournament-latency-test.js). Moves use a small greedy heuristic
 * (win > block > extend) so games finish in a realistic number of moves.
 * Pairs that share no player run concurrently; a player is never in two live
 * games (#550).
 *
 * DB: every game persists to the server's real DB. Point this at the PC dev
 * server (dev.play3cr.win, stale DB) — never at production.
 *
 * Usage: node scripts/bot-tournament.js [--url http://localhost:3000]
 *          [--players 6] [--games 3] [--name "Bot RR"] [--delay 300]
 *          [--keep-open]   (keep the organizer sockets connected at the end)
 */

const { io: ioClient } = require('socket.io-client');
const jwt = require('jsonwebtoken');
const { randomUUID } = require('crypto');
const config = require('../server/config.js');
const MovedCodec = require('../client-v2/src/shared/js/moved-codec'); // #560: moves travel as tmatch:move2 / tmatch:moved2

const argv = process.argv.slice(2);
const arg = (f, d) => { const i = argv.indexOf(f); return i !== -1 && argv[i + 1] !== undefined ? argv[i + 1] : d; };
const URL = arg('--url', 'http://localhost:3000');
const PLAYERS = parseInt(arg('--players', '6'), 10);
const GAMES = parseInt(arg('--games', '3'), 10);
const NAME = arg('--name', `Bot RR ${new Date().toISOString().slice(11, 16)}`);
const MOVE_DELAY = parseInt(arg('--delay', '300'), 10);
const KEEP_OPEN = argv.includes('--keep-open');
const RESUME = arg('--resume', null); // tournament id: finish its remaining bot-vs-bot pairs
const APPROVE_ONLY = argv.includes('--approve-only'); // with --resume: only approve reschedule requests (organizer = Bot1), then stay
const humanLive = new Set(); // bot userIds currently in a Ready/InProgress game with the human: don't schedule them elsewhere
const HUMAN = argv.includes('--human'); // leave one seat for a person; bots answer them reactively
const BOARD = config.DEFAULT_BOARD_SIZE;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

function mint(displayName) {
  const userId = 'bot_' + randomUUID().slice(0, 8);
  const token = jwt.sign({ userId, username: userId, displayName, isGuest: true }, config.JWT_SECRET, { expiresIn: config.JWT_GUEST_EXPIRY });
  return { userId, token, displayName };
}

function connect(token) {
  return new Promise((resolve, reject) => {
    const s = ioClient(URL, { auth: { token }, reconnection: false, timeout: 10000 });
    const to = setTimeout(() => { s.close(); reject(new Error('connect timeout')); }, 10000);
    s.on('connect', () => { clearTimeout(to); resolve(s); });
    s.on('connect_error', (e) => { clearTimeout(to); reject(e); });
  });
}

function once(socket, event, ms) {
  return new Promise((resolve, reject) => {
    const to = setTimeout(() => { socket.off(event, h); reject(new Error(`timeout waiting for ${event}`)); }, ms);
    function h(p) { clearTimeout(to); socket.off(event, h); resolve(p); }
    socket.on(event, h);
  });
}

function onceFor(socket, event, pairingId, ms) {
  return new Promise((resolve, reject) => {
    const to = setTimeout(() => { socket.off(event, h); reject(new Error(`timeout waiting for ${event}`)); }, ms);
    function h(p) { if (p && p.pairingId !== pairingId) return; clearTimeout(to); socket.off(event, h); resolve(p); }
    socket.on(event, h);
  });
}

function raceOk(socket, ok, errs, ms) {
  return Promise.race([
    once(socket, ok, ms),
    ...errs.map((e) => once(socket, e, ms).then((p) => { throw new Error(`${e}: ${p && p.message} (${p && p.code})`); })),
  ]);
}

function waitState(coord, pairingId, states, ms) {
  const want = new Set(states);
  return new Promise((resolve, reject) => {
    const to = setTimeout(() => { coord.off('tournament:pairings_patch', h); reject(new Error(`timeout ${pairingId} -> ${states}`)); }, ms);
    function h(p) {
      const m = (p.pairings || []).find((x) => x.pairingId === pairingId && want.has(x.state));
      if (m) { clearTimeout(to); coord.off('tournament:pairings_patch', h); resolve(m); }
    }
    coord.on('tournament:pairings_patch', h);
  });
}

// ── greedy move picker ────────────────────────────────────────────────────
const DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]];
function lineScore(board, x, y, v, n) {
  // value of placing v at (x,y): sum over 4 dirs of open-run strength
  let total = 0;
  for (const [dx, dy] of DIRS) {
    let run = 1, open = 0;
    for (const s of [1, -1]) {
      let cx = x + dx * s, cy = y + dy * s;
      while (cx >= 0 && cy >= 0 && cx < n && cy < n && board[cy][cx] === v) { run++; cx += dx * s; cy += dy * s; }
      if (cx >= 0 && cy >= 0 && cx < n && cy < n && board[cy][cx] === 0) open++;
    }
    if (run >= 5) total += 100000;
    else total += [0, 1, 10, 100, 1000][run] * (open === 2 ? 3 : open === 1 ? 1 : 0.1);
  }
  return total;
}
function pickMove(board, n, me, opp) {
  let best = null, bestScore = -1;
  let any = false;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (board[y][x] !== 0) any = true;
  if (!any) { const c = Math.floor(n / 2); return { x: c, y: c }; }
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (board[y][x] !== 0) continue;
      let near = false;
      for (let dy = -2; dy <= 2 && !near; dy++) for (let dx = -2; dx <= 2; dx++) {
        const cx = x + dx, cy = y + dy;
        if (cx >= 0 && cy >= 0 && cx < n && cy < n && board[cy][cx] !== 0) { near = true; break; }
      }
      if (!near) continue;
      const sc = lineScore(board, x, y, me, n) * 1.1 + lineScore(board, x, y, opp, n) + Math.random();
      if (sc > bestScore) { bestScore = sc; best = { x, y }; }
    }
  }
  return best;
}

// ── play one game of a pairing: negotiate → ready → moves until over ──────
async function playGame(coord, tid, pairing, s1, s2, u1, u2, first) {
  const pairingId = pairing.pairingId;
  if (first) {
    for (let attempt = 0; ; attempt++) {
      const e1 = once(s1, 'tournament:error', 8000).then((e) => { const x = new Error(`report_time: ${e.code} ${e.message}`); x.code = e.code; throw x; });
      e1.catch(() => {});
      s1.emit('tournament:report_time', { tournamentId: tid, pairingId, proposedTime: new Date().toISOString() });
      try { await Promise.race([waitState(coord, pairingId, ['Reported'], 8000), e1]); break; }
      catch (e) {
        // a player is also in a human pairing around now (#SCHEDULE_CONFLICT): wait it out
        if (e.code !== 'SCHEDULE_CONFLICT' || attempt > 240) throw e;
        await sleep(10000);
      }
    }
    s2.emit('tournament:confirm_time', { tournamentId: tid, pairingId });
    await waitState(coord, pairingId, ['Ready'], 15000);
  } else {
    await sleep(800); // series: server moved the pairing straight to Ready after the previous game
  }

  const i1 = onceFor(s1, 'tmatch:init', pairingId, 15000);
  const i2 = onceFor(s2, 'tmatch:init', pairingId, 15000);
  s1.emit('tournament:ready', { tournamentId: tid, pairingId });
  s2.emit('tournament:ready', { tournamentId: tid, pairingId });
  i1.catch(() => {}); i2.catch(() => {});
  const init = await i1; await i2; if (process.env.BOTDBG) console.log('INIT', JSON.stringify({ct: init.currentTurn, u1, u2, op: init.opening, ork: init.openingRule, fz: init.firstMoveZones, sw: init.swap2, bs: init.boardSize}));

  const n = init.boardSize || BOARD;
  const board = init.board.map((r) => r.slice());
  const sock = new Map([[u1, s1], [u2, s2]]);
  const val = new Map(); // userId -> 1|2, learned from echoes
  let turn = init.currentTurn;
  for (let i = 0; i < n * n; i++) {
    const mover = sock.get(turn);
    if (!mover) throw new Error(`unknown turn ${turn}`);
    const other = turn === u1 ? u2 : u1;
    const me = val.get(turn) || (val.get(other) ? 3 - val.get(other) : 1);
    const cell = pickMove(board, n, me, 3 - me);
    if (!cell) break;
    await sleep(MOVE_DELAY);
    if (process.env.BOTDBG) { mover.onAny((ev, d) => console.log('EV', ev, JSON.stringify(d).slice(0, 120))); console.log('EMIT', cell, tid, pairingId); }
    const moved = once(mover, 'tmatch:moved2', 10000).then((arr) => MovedCodec.decode(arr, init.players));
    let ackErr;
    const err = new Promise((_, rej) => { ackErr = rej; });
    mover.emit('tmatch:move2', [cell.x, cell.y, `b${i}_${Date.now().toString(36)}`, pairingId], (res) => {
      if (res && res.error) ackErr(new Error(`${res.code}: ${res.error}`));
    });
    const m = await Promise.race([moved, err]);
    const v = m.color === 'BLACK' ? 1 : 2;
    val.set(turn, v); val.set(other, 3 - v);
    board[cell.y][cell.x] = v;
    if (m.gameOver || !m.nextTurn) return { moves: i + 1 };
    turn = m.nextTurn;
  }
  return { moves: n * n };
}

// Reschedule requests are approved by the ORGANIZER only (PairingLifecycle.approveReschedule), never the opponent.
// `org` is the organizer's socket (Bot1). Approves any pending request once, ~1.5 s after it appears.
function autoApproveReschedules(org, tid) {
  const seen = new Set();
  org.on('tournament:pairings_patch', (payload) => {
    for (const m of payload.pairings || []) {
      const r = m.rescheduleRequest;
      if (!r) continue;
      const key = `${m.pairingId}|${r.newTime}`;
      if (seen.has(key)) continue;
      seen.add(key);
      setTimeout(() => {
        org.emit('tournament:approve_reschedule', { tournamentId: tid, pairingId: m.pairingId });
        log(`  [organizer bot] approved reschedule on ${m.pairingId.slice(0, 8)} -> ${r.newTime}`);
      }, 1500);
    }
  });
}

// ── reactive bot for a pairing that includes the human ────────────────────
function reactHuman(coord, tid, p, entryUser, sockByUser) {
  const u1 = entryUser.get(p.player1EntryId), u2 = entryUser.get(p.player2EntryId);
  const botUser = sockByUser.has(u1) ? u1 : u2;
  const botEntry = botUser === u1 ? p.player1EntryId : p.player2EntryId;
  const bs = sockByUser.get(botUser);
  const pid = p.pairingId;
  const TERMINAL = new Set(['Completed', 'Walkover', 'DoubleNoShow', 'OrganizerAdjusted', 'Cancelled']);
  return new Promise((resolve) => {
    let st = p.state, confirmedFor = null, readyTimer = null, board = null, players = null, n = BOARD, turn = null, gameOn = false;
    const val = new Map();
    const humanUser = botUser === u1 ? u2 : u1;
    const stopReady = () => { if (readyTimer) { clearInterval(readyTimer); readyTimer = null; } };
    const myTurnMove = async () => {
      await sleep(MOVE_DELAY + 100);
      if (!gameOn || turn !== botUser) return;
      const me = val.get(botUser) || (val.get(humanUser) ? 3 - val.get(humanUser) : 1);
      const cell = pickMove(board, n, me, 3 - me);
      if (cell) bs.emit('tmatch:move2', [cell.x, cell.y, `h${Date.now().toString(36)}`, pid], () => {});
    };
    const onInit = (d) => {
      if (d.pairingId !== pid) return;
      stopReady();
      n = d.boardSize || BOARD; board = d.board.map((r) => r.slice()); turn = d.currentTurn; gameOn = true; val.clear(); players = d.players;
      log(`  [human] game start vs ${botUser.slice(0, 8)}, turn=${turn === botUser ? 'bot' : 'human'}`);
      if (turn === botUser) myTurnMove();
    };
    const onMoved = (arr) => {
      if (!board) return;
      const m = MovedCodec.decode(arr, players); // the frame carries no pairingId: this socket sits in one live match
      const v = m.color === 'BLACK' ? 1 : 2, other = turn === botUser ? humanUser : botUser;
      val.set(turn, v); val.set(other, 3 - v);
      board[m.y][m.x] = v;
      if (m.gameOver || !m.nextTurn) { gameOn = false; return; }
      turn = m.nextTurn;
      if (turn === botUser) myTurnMove();
    };
    const onPatch = (payload) => {
      const m = (payload.pairings || []).find((x) => x.pairingId === pid);
      if (!m) return;
      st = m.state;
      if (st === 'Ready' || st === 'InProgress') humanLive.add(botUser); else humanLive.delete(botUser);
      if (st === 'Reported' && m.reportedBy && m.reportedBy !== botEntry && confirmedFor !== m.proposedTime) {
        confirmedFor = m.proposedTime;
        setTimeout(() => bs.emit('tournament:confirm_time', { tournamentId: tid, pairingId: pid }), 1200);
        log(`  [human] bot confirms the time you proposed`);
      }
      if (st === 'Ready' && !readyTimer) {
        readyTimer = setInterval(() => { if (st === 'Ready') bs.emit('tournament:ready', { tournamentId: tid, pairingId: pid }); }, 4000);
        setTimeout(() => { if (st === 'Ready') bs.emit('tournament:ready', { tournamentId: tid, pairingId: pid }); }, 1000);
      }
      if (st !== 'Ready') stopReady();
      if (TERMINAL.has(st)) {
        stopReady(); humanLive.delete(botUser); coord.off('tournament:pairings_patch', onPatch); bs.off('tmatch:init', onInit); bs.off('tmatch:moved2', onMoved);
        log(`  [human] pairing vs ${botUser.slice(0, 8)} finished: ${st}`);
        resolve();
      }
    };
    bs.on('tmatch:init', onInit); bs.on('tmatch:moved2', onMoved); coord.on('tournament:pairings_patch', onPatch);
    // resume: sync with the state the pairing is already in
    onPatch({ pairings: [p] });
    if (p.state === 'InProgress') bs.emit('tmatch:subscribe', { tournamentId: tid, pairingId: pid });
  });
}

async function main() {
  log(`server=${URL} players=${PLAYERS} gamesPerPair=${GAMES} name="${NAME}"`);
  const BOTS = HUMAN ? PLAYERS - 1 : PLAYERS;
  let ids = Array.from({ length: BOTS }, (_, i) => mint(`Bot${i + 1}`));
  let resumeDetail = null;
  if (RESUME) {
    // re-attach to an existing tournament: re-mint tokens for the bot entries (ids come from the server)
    const probe = await connect(mint('probe').token);
    probe.emit('tournament:get', { tournamentId: RESUME });
    resumeDetail = (await once(probe, 'tournament:detail', 10000));
    probe.close();
    ids = resumeDetail.tournament.entries.filter((e) => /^Bot\d+$/.test(e.displayName || ''))
      .sort((a, b) => a.displayName.localeCompare(b.displayName))
      .map((e) => ({ userId: e.userId, displayName: e.displayName, token: jwt.sign({ userId: e.userId, username: e.userId, displayName: e.displayName, isGuest: true }, config.JWT_SECRET, { expiresIn: config.JWT_GUEST_EXPIRY }) }));
  }
  const socks = [];
  for (const id of ids) socks.push(await connect(id.token));
  const org = socks[0];
  log(`connected ${socks.length} bots; organizer=${ids[0].displayName}`);

  let tid = RESUME;
  if (!RESUME) {
    org.emit('tournament:create', {
      name: NAME, format: 'round_robin',
      ruleSet: { seriesMode: 'fixedCount', seriesGameCount: GAMES },
    });
    const created = await raceOk(org, 'tournament:created', ['tournament:error'], 10000);
    tid = created.tournamentId;
    log(`created tournament ${tid}  → ${URL}/tournaments/${tid}`);

    for (const s of socks) s.emit('tournament:register', { tournamentId: tid });
    await Promise.all(socks.map((s) => raceOk(s, 'tournament:registered', ['tournament:error'], 10000)));
    log('all registered');

    if (HUMAN) {
      log(`>>> OPEN ${URL}/tournaments/${tid} and REGISTER yourself (${BOTS} bots already in; starts when you join)`);
      const botIds = new Set(ids.map((i) => i.userId));
      for (;;) {
        org.emit('tournament:get', { tournamentId: tid });
        const d = await once(org, 'tournament:detail', 10000);
        const h = d.tournament.entries.find((e) => !botIds.has(e.userId));
        if (h) { log(`human joined: ${h.displayName || h.userId}`); break; }
        await sleep(2000);
      }
      await sleep(3000); // let them look at the lobby
    }
    const upd = once(org, 'tournament:updated', 10000);
    org.emit('tournament:start', { tournamentId: tid });
    await upd;
  }
  org.emit('tournament:get', { tournamentId: tid });
  const detail = await once(org, 'tournament:detail', 10000);
  const t = detail.tournament;
  log(`started: scheduleMode=${t.ruleSet && t.ruleSet.scheduleMode} seriesMode=${t.ruleSet && t.ruleSet.seriesMode}/${t.ruleSet && t.ruleSet.seriesGameCount}`);
  const entryUser = new Map(t.entries.map((e) => [e.entryId, e.userId]));
  const sockByUser = new Map(socks.map((s, i) => [ids[i].userId, s]));
  const nameByUser = new Map(ids.map((i) => [i.userId, i.displayName]));

  autoApproveReschedules(org, tid);
  if (APPROVE_ONLY) { log('approve-only: watching reschedule requests (Ctrl-C to stop)'); return new Promise(() => {}); }
  const botUsers = new Set(ids.map((i) => i.userId));
  const all = detail.pairings.filter((p) => p.player2EntryId && p.state !== 'Completed').map((p) => ({ ...p, tournamentId: tid, gamesDone: 0 }));
  const humanPairs = all.filter((p) => !botUsers.has(entryUser.get(p.player1EntryId)) || !botUsers.has(entryUser.get(p.player2EntryId)));
  const queue = all.filter((p) => !humanPairs.includes(p));
  log(`${queue.length} bot pairs + ${humanPairs.length} human pairs; ${GAMES} games per pair`);

  const humanDone = humanPairs.map((p) => reactHuman(org, tid, p, entryUser, sockByUser));
  if (humanPairs.length) log(`bots wait for you in ${humanPairs.length} pairs — go to ${URL}/tournaments/${tid}`);
  const busy = new Set();
  const errors = [];
  let totalGames = 0;
  const running = new Set();

  async function runPair(p) {
    const u1 = entryUser.get(p.player1EntryId), u2 = entryUser.get(p.player2EntryId);
    const label = `${nameByUser.get(u1)} v ${nameByUser.get(u2)}`;
    try {
      const startG = ((p.games || []).length) + 1;
      const negotiate = p.state === 'Negotiating' || p.state === 'Paired';
      log(`  start ${label} at game ${startG}/${GAMES} (state=${p.state})`);
      for (let g = startG; g <= GAMES; g++) {
        // wait until the pairing is negotiable again (state after prior game)
        const r = await playGame(org, tid, p, sockByUser.get(u1), sockByUser.get(u2), u1, u2, negotiate && g === startG);
        totalGames++;
        log(`  ${label} game ${g}/${GAMES} done (${r.moves} moves)  [${totalGames}/${queue.length * GAMES}]`);
      }
    } catch (e) {
      errors.push(`${label}: ${e.message}`);
      log(`  ERROR ${label}: ${e.message}`);
    } finally {
      busy.delete(u1); busy.delete(u2);
    }
  }

  let lastBlockedLog = 0;
  // pairs already holding an agreed time (Ready) go first: their 180-min window would block the same player's other pairs (SCHEDULE_CONFLICT)
  const pending = [...queue].sort((a, b) => (b.state === 'Ready') - (a.state === 'Ready'));
  while (pending.length || running.size) {
    for (let i = 0; i < pending.length;) {
      const p = pending[i];
      const u1 = entryUser.get(p.player1EntryId), u2 = entryUser.get(p.player2EntryId);
      if (busy.has(u1) || busy.has(u2) || humanLive.has(u1) || humanLive.has(u2)) { i++; continue; }
      busy.add(u1); busy.add(u2); pending.splice(i, 1);
      const pr = runPair(p).then(() => running.delete(pr));
      running.add(pr);
    }
    if (running.size) await Promise.race(running);
    else if (pending.length) {
      if (Date.now() - lastBlockedLog > 30000) { lastBlockedLog = Date.now(); log(`  ${pending.length} bot pairs waiting; humanLive=${[...humanLive].map((u) => nameByUser.get(u)).join(',')} busy=${busy.size}`); }
      await sleep(3000); // blocked by a human game: re-check
    }
    else break;
  }

  if (humanDone.length) { log('bot-bot pairs done; waiting for your games (Ctrl-C to stop)…'); await Promise.all(humanDone); }
  org.emit('tournament:get', { tournamentId: tid });
  const fin = await once(org, 'tournament:detail', 10000);
  log(`final status=${fin.tournament.status}; pairing states: ` +
    JSON.stringify(fin.pairings.reduce((a, p) => (a[p.state] = (a[p.state] || 0) + 1, a), {})));
  if (errors.length) { log(`${errors.length} errors:`); errors.forEach((e) => log('  - ' + e)); }
  log(`DONE ${URL}/tournaments/${tid}`);
  if (!KEEP_OPEN) socks.forEach((s) => s.close());
  process.exit(errors.length ? 1 : 0);
}

if (require.main === module) main().catch((e) => { console.error('FATAL', e); process.exit(1); });
module.exports = { mint, connect, once, raceOk, pickMove, sleep, log, MovedCodec, BOARD, MOVE_DELAY };
