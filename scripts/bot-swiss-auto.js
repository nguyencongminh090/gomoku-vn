'use strict';

/**
 * bot-swiss-auto.js — try an auto-queue Swiss tournament by hand (#561): N bots + you.
 * The script creates the tournament, registers the bots, waits until YOU register in the
 * browser, starts it, then every bot reacts on its own to server-assigned matches
 * (ready → play greedy moves). Rounds are ceil(log2(players)); 5 players → 3 rounds + a bye.
 *
 * DB: games persist to the server's DB. Use the PC dev server (stale DB) — never production.
 * Usage: node scripts/bot-swiss-auto.js [--url http://localhost:3000] [--bots 4] [--delay 600]
 *          [--name "Bot Swiss"]
 */

const jwt = require('jsonwebtoken');
const { io: ioClient } = require('socket.io-client');
const config = require('../server/config.js');
const { mint, connect, once, raceOk, sleep, log, MovedCodec, BOARD } = require('./bot-tournament.js');

const argv = process.argv.slice(2);
const arg = (f, d) => { const i = argv.indexOf(f); return i !== -1 && argv[i + 1] !== undefined ? argv[i + 1] : d; };
const URL = arg('--url', 'http://localhost:3000');
const BOTS = parseInt(arg('--bots', '4'), 10);
const DELAY = parseInt(arg('--delay', '600'), 10);
const NAME = arg('--name', `Bot Swiss ${new Date().toISOString().slice(11, 16)}`);
const LIVE = new Set(['Ready', 'InProgress']);
const TERMINAL = new Set(['Completed', 'Walkover', 'DoubleNoShow', 'OrganizerAdjusted', 'Cancelled']);

// Random bot: any empty cell, no heuristic.
function pickMove(board, n) {
  const free = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (board[y][x] === 0) free.push({ x, y });
  return free.length ? free[Math.floor(Math.random() * free.length)] : null;
}

// One reactive agent per bot: readies any assigned pairing, plays whenever it is its turn.
function agent(bot, sock, tid) {
  let board = null, players = null, n = BOARD, turn = null, on = false, me = 1, pid = null;
  const readyTimers = new Map();
  const stop = (id) => { clearInterval(readyTimers.get(id)); readyTimers.delete(id); };
  const move = async () => {
    await sleep(DELAY);
    if (!on || turn !== bot.userId) return;
    const c = pickMove(board, n);
    if (c) sock.emit('tmatch:move2', [c.x, c.y, `s${Date.now().toString(36)}`, pid], () => {});
  };
  sock.on('tmatch:init', (d) => {
    pid = d.pairingId; n = d.boardSize || BOARD; board = d.board.map((r) => r.slice());
    turn = d.currentTurn; players = d.players; on = true; me = 1;
    stop(pid); log(`  ${bot.displayName}: game start`);
    if (turn === bot.userId) move();
  });
  sock.on('tmatch:moved2', (arr) => {
    if (!on) return;
    const m = MovedCodec.decode(arr, players);
    const v = m.color === 'BLACK' ? 1 : 2;
    me = turn === bot.userId ? v : 3 - v;
    board[m.y][m.x] = v;
    if (m.gameOver || !m.nextTurn) { on = false; return; }
    turn = m.nextTurn;
    if (turn === bot.userId) move();
  });
  return (pairings, entryOf) => { // called with every patch
    for (const p of pairings) {
      if (!p.player2EntryId || (p.player1EntryId !== entryOf && p.player2EntryId !== entryOf)) continue;
      if (TERMINAL.has(p.state)) { stop(p.pairingId); continue; }
      if (p.state === 'Ready' && !readyTimers.has(p.pairingId)) {
        const go = () => sock.emit('tournament:ready', { tournamentId: tid, pairingId: p.pairingId });
        setTimeout(go, 1500 + Math.random() * 1500);
        readyTimers.set(p.pairingId, setInterval(go, 5000));
      }
    }
  };
}

async function main() {
  const bots = Array.from({ length: BOTS }, (_, i) => mint(`Bot${i + 1}`));
  const socks = [];
  for (const b of bots) socks.push(await connect(b.token));
  const org = socks[0];
  org.emit('tournament:create', {
    name: NAME, format: 'swiss',
    ruleSet: { playMode: 'autoQueue', seriesMode: 'fixedCount', seriesGameCount: 1 },
  });
  const tid = (await raceOk(org, 'tournament:created', ['tournament:error'], 10000)).tournamentId;
  for (const s of socks) s.emit('tournament:register', { tournamentId: tid });
  await Promise.all(socks.map((s) => raceOk(s, 'tournament:registered', ['tournament:error'], 10000)));
  log(`created + ${BOTS} bots registered: ${URL}/tournaments/${tid}`);
  log('>>> open that link, log in and REGISTER yourself; the script starts as soon as you join');

  const botIds = new Set(bots.map((b) => b.userId));
  for (;;) {
    org.emit('tournament:get', { tournamentId: tid });
    const d = await once(org, 'tournament:detail', 10000);
    const h = d.tournament.entries.find((e) => !botIds.has(e.userId));
    if (h) { log(`you joined: ${h.displayName || h.userId}`); break; }
    await sleep(2000);
  }
  await sleep(4000);
  const upd = once(org, 'tournament:updated', 10000);
  org.emit('tournament:start', { tournamentId: tid });
  await upd;

  org.emit('tournament:get', { tournamentId: tid });
  const detail = await once(org, 'tournament:detail', 10000);
  const entryOfBot = new Map(detail.tournament.entries.map((e) => [e.userId, e.entryId]));
  log(`started: ${detail.tournament.entries.length} players, ${detail.tournament.totalRounds} rounds`);
  const react = bots.map((b, i) => ({ fn: agent(b, socks[i], tid), entry: entryOfBot.get(b.userId) }));
  const feed = (pairings) => react.forEach((r) => r.fn(pairings, r.entry));
  feed(detail.pairings);
  org.on('tournament:pairings_patch', (p) => feed(p.pairings || []));
  org.on('tournament:updated', () => { org.emit('tournament:get', { tournamentId: tid }); });
  org.on('tournament:detail', (d) => feed(d.pairings || []));

  for (;;) {
    await sleep(5000);
    org.emit('tournament:get', { tournamentId: tid });
    const d = await once(org, 'tournament:detail', 10000).catch(() => null);
    if (!d) continue;
    if (d.tournament.status === 'completed' || d.tournament.status === 'finished') { log(`DONE status=${d.tournament.status}`); break; }
  }
  socks.forEach((s) => s.close());
  process.exit(0);
}

main().catch((e) => { console.error('FATAL', e); process.exit(1); });
