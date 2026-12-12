'use strict';

/**
 * tournament-detail.js — Tournament detail page (client/tournament.html).
 *
 * Wires the Phase 6 mockup (client/tournament-detail-mockup.html) to the
 * real PairingLifecycle socket protocol from Phase 4
 * (server/socket/handlers/TournamentHandler.js). See TODO.md #48 /
 * instruction.md B48.
 *
 * Standings and round grouping are computed CLIENT-SIDE from the pairings
 * list already received (mirrors server/managers/tournament/standings.js's
 * pure functions) rather than adding a new socket round-trip — the server
 * never exposes a "get standings" event, but every pairing's result is
 * already in the `tournament:detail`/`tournament:pairings_patch` payloads,
 * which is all that pure computation needs.
 *
 * Manual test checklist:
 *   [ ] tournament:get on load renders header/pairings/standings
 *   [ ] "your turn" banner appears for the right pairing state
 *   [ ] report/confirm/dispute/reschedule all emit the right event+payload
 *   [ ] organizer-only actions only render for the organizer, and only in
 *       the pairing states PairingLifecycle actually allows them in
 *   [ ] tournament:pairings_patch / tournament:updated live-update the page
 *   [ ] "Vào trận" navigates to tournament-match.html with the right ids
 */

// #547: logged-out visitors get a read-only page from GET /api/tournaments/:id/public (non-club,
// non-draft only) instead of a login redirect. The live socket opens only with a believed session —
// SocketClient itself would send a logged-out page to login.html. The inert stand-in keeps every
// `client.on/emit` below a no-op; no action control renders without a session.
const publicView = typeof window.GvnSession.hasBelievedSession === 'function'
  && !window.GvnSession.hasBelievedSession();
const client = publicView
  ? { on() {}, emit() {}, bindStatusBanner() {} }
  : new SocketClient();

const params = new URLSearchParams(window.location.search);
const tournamentId = params.get('id');
if (!tournamentId) window.location.replace('index.html');

// ── Element refs ─────────────────────────────────────────────────────────
const statusBanner = document.getElementById('status-banner');
const navUser = document.getElementById('nav-user');
const navBadge = document.getElementById('nav-badge');
const detailNameEl = document.getElementById('detail-name');
const detailMetaEl = document.getElementById('detail-meta');
const actionBannerSlot = document.getElementById('action-banner-slot');
const teamPanelSlot = document.getElementById('team-panel-slot');
const detailCancelSlot = document.getElementById('detail-cancel-slot');
// #539 M4: sections instead of the old three sub-tabs.
const primarySlot = document.getElementById('detail-primary');
const anchorsEl = document.getElementById('detail-anchors');
const liveSec = document.getElementById('live-games');
const liveCount = document.getElementById('live-games-count');
const liveList = document.getElementById('live-games-list');
const pathSec = document.getElementById('path');
const pathTitle = document.getElementById('path-title');
const pathSum = document.getElementById('path-sum');
const pathList = document.getElementById('path-list');
const aroundSec = document.getElementById('around');
const aroundSub = document.getElementById('around-sub');
const aroundList = document.getElementById('around-list');
const bracketSec = document.getElementById('bracket');
const bracketMore = document.getElementById('bracket-more');
const bracketTitle = document.getElementById('bracket-title');
const pairingsMore = document.getElementById('pairings-more');
const gamesMore = document.getElementById('games-more');
const rulesMore = document.getElementById('rules-more');
const rulesList = document.getElementById('rules-list');
const entrantsMore = document.getElementById('entrants-more');
const entrantsN = document.getElementById('entrants-n');
const entrantsList = document.getElementById('entrants-list');
const pairingsContainer = document.getElementById('pairings-container');
const standingsContainer = document.getElementById('standings-container');
const gamesContainer = document.getElementById('games-container');

const SPRITE = 'assets/icons/phosphor-sprite.svg?v=1d6d0a18';
const icon = (id, weight = 'regular') => `<svg class="icon" aria-hidden="true"><use href="${SPRITE}#ph-${weight}-${id}"></use></svg>`;
const Labels = globalThis.TournamentLabels;

const escapeHtml = (str) => {
  const div = document.createElement('div');
  div.textContent = str == null ? '' : String(str);
  return div.innerHTML;
};
const escapeAttr = (str) => globalThis.EscapeUtils.escapeAttr(str);

// Live view of the session identity (TODO.md #68).
//
// Deliberately an object of getters rather than a snapshot: identity now
// arrives from the server as `session:me` shortly AFTER this module runs, so
// a value captured here would be null on the first load following the
// migration and would never update. Every `userInfo.userId` / `.displayName`
// read below therefore stays live, with no re-assignment plumbing. Use
// `userInfo.signedIn` where the old code tested the snapshot for truthiness —
// this object itself is always truthy.
const userInfo = {
  get signedIn()    { return !!window.GvnSession.getUser(); },
  get userId()      { const u = window.GvnSession.getUser(); return u ? u.userId : null; },
  get displayName() { const u = window.GvnSession.getUser(); return u ? u.displayName : ''; },
  get isGuest()     { const u = window.GvnSession.getUser(); return !!(u && u.isGuest); },
};
// Site-wide Arena header (B193); it owns the user chip the old topnav showed.
if (window.PlatformShell) window.PlatformShell.build('tournaments');
if (userInfo.signedIn && navUser && navBadge) {
  navUser.textContent = userInfo.displayName;
  navBadge.textContent = userInfo.isGuest ? t('nav.guest_badge') : '';
  navBadge.style.display = userInfo.isGuest ? '' : 'none';
}
client.bindStatusBanner(statusBanner);

// ── State ────────────────────────────────────────────────────────────────
let tournament = null;               // serializeTournament() payload
let pairingsById = new Map();        // pairingId -> serializePairing() payload
let entriesById = new Map();         // entryId -> entry

// Captain club-roster state (B460: format === 'team')
const captainState = {
  loaded: false,
  loading: false,
  staffClubs: [],                    // [{ slug, name, tag, color, role }]
  selectedSlug: '',
  clubMembersBySlug: new Map(),      // `${slug}|${cat}` -> [{ username, displayName, avatarUrl, rating }]
  pickedBySlug: new Map(),           // slug -> Set<username>
  search: '',
};

function renderAvatarHtml(url, name, cls, ident) {
  if (window.PlatformShell && typeof window.PlatformShell.avatar === 'function') {
    return window.PlatformShell.avatar(url || null, name || '—', cls, ident).outerHTML;
  }
  const label = (ident && ident.tag) || String(name || '?').slice(0, 2).toUpperCase();
  return `<span class="pav ${cls || ''}" aria-hidden="true">${escapeHtml(label)}</span>`;
}

function teamForEntry(entryId) {
  if (!tournament || tournament.format !== 'team' || !Array.isArray(tournament.teams)) return null;
  const e = entriesById.get(entryId);
  if (e && e.teamId) return tournament.teams.find((t) => t.teamId === e.teamId) || null;
  return tournament.teams.find((t) => (t.roster || []).some((r) => r.entryId === entryId)) || null;
}

function computeLiveTeamStandings() {
  if (!tournament || tournament.format !== 'team') return [];
  const teams = Array.isArray(tournament.teams) ? tournament.teams : [];
  const stats = new Map();
  for (const tm of teams) {
    for (const r of tm.roster || []) {
      stats.set(r.entryId, { score: 0, wins: 0, draws: 0, losses: 0 });
    }
  }
  for (const p of pairingsById.values()) {
    if (p.state !== 'Completed' && p.state !== 'Walkover') continue;
    if (p.player2EntryId == null) continue;
    const s1 = stats.get(p.player1EntryId);
    const s2 = stats.get(p.player2EntryId);
    const w = p.result ? p.result.winnerEntryId : undefined;
    if (w === null) {
      if (s1) { s1.score += 0.5; s1.draws += 1; }
      if (s2) { s2.score += 0.5; s2.draws += 1; }
    } else if (w === p.player1EntryId) {
      if (s1) { s1.score += 1; s1.wins += 1; }
      if (s2) { s2.losses += 1; }
    } else if (w === p.player2EntryId) {
      if (s2) { s2.score += 1; s2.wins += 1; }
      if (s1) { s1.losses += 1; }
    }
  }
  const rows = teams.map((tm) => {
    let score = 0, wins = 0, draws = 0, losses = 0;
    const roster = (tm.roster || []).map((r) => {
      const es = stats.get(r.entryId) || { score: 0, wins: 0, draws: 0, losses: 0 };
      score += es.score; wins += es.wins; draws += es.draws; losses += es.losses;
      return { ...r, ...es };
    });
    return { ...tm, score, wins, draws, losses, roster };
  });
  rows.sort((a, b) => b.score - a.score || (a.teamOrder || 0) - (b.teamOrder || 0));
  let rank = 1;
  return rows.map((row, idx) => {
    if (idx > 0 && rows[idx - 1].score !== row.score) rank = idx + 1;
    return { ...row, liveRank: tournament.status === 'completed' && row.finalRank ? row.finalRank : rank };
  });
}

async function ensureCaptainClubsLoaded() {
  if (!userInfo.signedIn || userInfo.isGuest || captainState.loaded || captainState.loading) return;
  captainState.loading = true;
  try {
    const res = await fetch('/api/clubs/mine', { credentials: 'same-origin' });
    if (res.ok) {
      const data = await res.json();
      captainState.staffClubs = (data.clubs || []).filter((c) => c.role === 'owner' || c.role === 'officer');
      if (!captainState.selectedSlug && captainState.staffClubs.length) {
        captainState.selectedSlug = captainState.staffClubs[0].slug;
      }
    }
    captainState.loaded = true;
  } catch (_) {
    captainState.loaded = true;
  } finally {
    captainState.loading = false;
    if (tournament && tournament.format === 'team') {
      ensureSelectedClubRosterLoaded();
      renderTeamOverview();
    }
  }
}

async function ensureSelectedClubRosterLoaded() {
  if (!tournament || tournament.format !== 'team' || !captainState.selectedSlug) return;
  const slug = captainState.selectedSlug;
  const cat = (tournament.ruleSet && tournament.ruleSet.winningRule) || 'freestyle';
  const key = `${slug}|${cat}`;
  if (captainState.clubMembersBySlug.has(key)) return;
  captainState.clubMembersBySlug.set(key, null); // in-flight marker
  try {
    const res = await fetch(`/api/clubs/${encodeURIComponent(slug)}?category=${encodeURIComponent(cat)}`, { credentials: 'same-origin' });
    if (!res.ok) { captainState.clubMembersBySlug.delete(key); return; }
    const detail = await res.json();
    const members = (detail.leaderboard || []).map((m) => ({
      username: m.username,
      displayName: m.displayName,
      avatarUrl: m.avatarUrl || null,
      rating: m.rating ?? null,
    }));
    captainState.clubMembersBySlug.set(key, members);
    if (!captainState.pickedBySlug.has(slug)) {
      const existing = (tournament.teams || []).find((tm) => tm.clubSlug === slug);
      if (existing && existing.roster) {
        const byDisplay = new Map(members.map((m) => [m.displayName, m.username]));
        const picked = new Set();
        for (const r of existing.roster) {
          const match = members.find((m) => m.displayName === r.displayName) || (byDisplay.get(r.displayName) && { username: byDisplay.get(r.displayName) });
          if (match) picked.add(match.username);
        }
        if (picked.size) captainState.pickedBySlug.set(slug, picked);
      }
    }
    renderTeamOverview();
  } catch (_) {
    captainState.clubMembersBySlug.delete(key);
  }
}

function myEntry() {
  // Signed-out: entries carry userId null (#547 public payload), which would equal userInfo.userId.
  if (!userInfo.signedIn || !tournament) return null;
  for (const e of tournament.entries) if (e.userId === userInfo.userId) return e;
  return null;
}
function isMinePairing(pairing) {
  const me = myEntry();
  return !!me && (pairing.player1EntryId === me.entryId || pairing.player2EntryId === me.entryId);
}
function isOrganizer() {
  return userInfo.signedIn && !!tournament && tournament.organizerId === userInfo.userId;
}
function entryName(entryId) {
  const e = entriesById.get(entryId);
  return e ? e.displayName : '—';
}

// ── Fetch + live updates ─────────────────────────────────────────────────

// #564: monotonic server snapshotSeq + live-socket flag so a late HTTP snapshot
// never overwrites a newer socket `tournament:detail` or live patch.
let lastSnapshotSeq = 0;
let hasLiveSocketState = false;

if (publicView) loadPublicDetail();
else {
  loadSignedInDetail();
  client.emit('tournament:get', { tournamentId });
  if (typeof client.onReconnect === 'function') {
    client.onReconnect(() => client.emit('tournament:get', { tournamentId }));
  }
}

// #564: signed-in first render from HTTP in parallel with socket handshake + `tournament:get`.
// Socket path owns auth redirects, live updates, and error handling (401/404).
async function loadSignedInDetail() {
  if (!tournamentId) return;
  const url = `/api/tournaments/${encodeURIComponent(tournamentId)}`;
  const init = { credentials: 'same-origin' };
  let res;
  try {
    res = await (window.GvnEarly ? window.GvnEarly.fetch(url, init) : fetch(url, init));
  } catch (_) { return; }
  if (!res.ok) return;
  let data;
  try { data = await res.json(); } catch (_) { return; }
  applyDetail(data, { source: 'http' });
}

// Same snapshot shape as `tournament:detail`; a 404 (club-hosted, draft, unknown) still needs login.
async function loadPublicDetail() {
  let res;
  try {
    res = await fetch(`/api/tournaments/${encodeURIComponent(tournamentId)}/public`, { credentials: 'same-origin' });
  } catch (_) { return; }
  if (res.status === 404) { window.location.replace('login.html'); return; }
  if (!res.ok) return;
  applyDetail(await res.json(), { source: 'http' });
}

// TODO.md #76 — the match clock starts server-side the instant both players
// check in ready (TournamentManager.markPairingReady -> timer.start()), so
// any manual "Vào trận" click delay eats into a real player's own clock.
// Skip the click for real participants; spectators still click through
// (isMinePairing() is false for them, so this never fires for a "watch"
// button). One flag is enough since goToMatch() navigates the page away.
let navigatingToMatch = false;
function checkAutoEnterMatch() {
  if (navigatingToMatch) return;
  for (const pairing of pairingsById.values()) {
    if (pairing.state === 'InProgress' && isMinePairing(pairing)) {
      navigatingToMatch = true;
      goToMatch(pairing.pairingId);
      return;
    }
  }
}

client.on('tournament:detail', (data) => applyDetail(data, { source: 'socket' }));
function applyDetail(data, { source = 'socket' } = {}) {
  if (!data || !data.tournament || data.tournament.tournamentId !== tournamentId) return;
  const seq = Number.isFinite(data.snapshotSeq) ? data.snapshotSeq : null;
  if (source === 'http') {
    if (hasLiveSocketState) return;
    if (seq !== null && seq <= lastSnapshotSeq) return;
    if (seq === null && lastSnapshotSeq > 0) return;
  } else {
    if (seq !== null && seq < lastSnapshotSeq) return;
    hasLiveSocketState = true;
  }
  if (seq !== null && seq > lastSnapshotSeq) lastSnapshotSeq = seq;
  tournament = data.tournament;
  entriesById = new Map(tournament.entries.map((e) => [e.entryId, e]));
  pairingsById = new Map(data.pairings.map((p) => [p.pairingId, p]));
  checkAutoEnterMatch();
  renderAll();
  handleDeepLink();
}

// #539: the lobby's "next match" hero hands its primary action over to this page, which owns the
// check-in + auto-enter flow: ?ready=<pairingId> focuses Sẵn sàng, ?report=<pairingId> opens Báo giờ,
// ?pairing=<pairingId> scrolls to the pairing. Runs once, then drops the param so a reload never re-sends it.
// #542: a URL param alone never checks in (anyone can post the link). Check-in needs the same-origin intent
// the hero click stores (tournaments.js); it is consumed here, matched to this pairing and ≤ 30 s old.
const READY_INTENT_KEY = 'gvn_tournament_ready_intent';
const READY_INTENT_MAX_AGE_MS = 30_000;
function takeReadyIntent(pairingId) {
  let raw = null;
  try { raw = sessionStorage.getItem(READY_INTENT_KEY); sessionStorage.removeItem(READY_INTENT_KEY); } catch (_) { return false; }
  if (!raw || !pairingId) return false;
  try {
    const it = JSON.parse(raw);
    const age = Date.now() - Number(it.ts);
    return it.tournamentId === tournamentId && it.pairingId === pairingId && age >= 0 && age <= READY_INTENT_MAX_AGE_MS;
  } catch (_) { return false; }
}
let deepLinkDone = false;
function handleDeepLink() {
  if (deepLinkDone) return;
  deepLinkDone = true;
  const readyId = params.get('ready');
  const readyIntent = takeReadyIntent(readyId);
  const reportId = params.get('report');
  const focusId = params.get('pairing') || readyId || reportId;
  if (!focusId) return;
  const me = myEntry();
  const p = pairingsById.get(focusId);
  let focusReady = false;
  if (p && me && isMinePairing(p)) {
    if (readyId && p.state === 'Ready' && !(p.readyPlayers || []).includes(me.entryId)) {
      if (readyIntent) client.emit('tournament:ready', { tournamentId, pairingId: p.pairingId });
      else focusReady = true;
    } else if (reportId && !isAuto() && (p.state === 'Negotiating' || p.state === 'Paired')) {
      openReportModal(p.pairingId);
    }
  }
  if (p) scrollToPairing(p.pairingId);
  if (focusReady) {
    const sel = `[data-action="ready"][data-pairing-id="${String(p.pairingId).replace(/["\\]/g, '\\$&')}"]`;
    const b = pathList.querySelector(sel) || pairingsContainer.querySelector(sel);
    if (b) b.focus({ preventScroll: true });
  }
  try { history.replaceState(null, '', `${location.pathname}?id=${encodeURIComponent(tournamentId)}${location.hash}`); } catch (_) { /* keep URL */ }
}

client.on('tournament:updated', (data) => {
  if (!tournament || data.tournamentId !== tournamentId) return;
  hasLiveSocketState = true;
  const { entries, ...scalars } = data;
  Object.assign(tournament, scalars);
  if (entries) {
    for (const entryId of entries.removed) entriesById.delete(entryId);
    for (const entry of entries.upserts) entriesById.set(entry.entryId, entry);
    tournament.entries = Array.from(entriesById.values());
  }
  renderAll();
});

client.on('tournament:pairings_patch', (data) => {
  if (!tournament || data.tournamentId !== tournamentId) return;
  hasLiveSocketState = true;
  for (const pairing of data.pairings) pairingsById.set(pairing.pairingId, pairing);
  checkAutoEnterMatch();
  renderAll();
});

client.on('tournament:error', (data) => {
  if (regPending) { regPending = false; regAction = null; renderPrimary(); }
  const key = data.code ? 'err.' + data.code.toLowerCase() : '';
  const msg = key && t(key) !== key ? t(key, data) : (data.message || key);
  alert(msg);
});

// ── Sections (#539 M4: disclosures instead of the old sub-tabs) ─────────────

// Games history has no live socket payload (unlike pairings/standings, which are derived from data already
// in memory): fetch lazily, the first time its section is opened.
let gamesLoaded = false;
gamesMore.addEventListener('toggle', () => {
  if (gamesMore.open && !gamesLoaded) { gamesLoaded = true; loadGamesHistory(); }
});

/** Open the disclosure holding `el` (if any) and bring `el` into view. */
function reveal(el) {
  if (!el) return;
  const box = el.closest('details');
  if (box && !box.open) box.open = true;
  const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  requestAnimationFrame(() => el.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: el.id ? 'start' : 'center' }));
}

// In-page anchors open the section they point at (a closed <details> would scroll to a bare summary).
anchorsEl.addEventListener('click', (ev) => {
  const a = ev.target.closest('a[href^="#"]');
  if (!a) return;
  const target = document.getElementById(a.getAttribute('href').slice(1));
  if (!target) return;
  ev.preventDefault();
  if (target.tagName === 'DETAILS') target.open = true;
  reveal(target);
});

// ── Registration (individual formats; team rosters go through the team panel) ──────────────────

let regPending = false;
function register() {
  if (regPending) return;
  // #561: the auto-queue tradeoff is accepted before registering, not discovered mid-event.
  if (isAuto() && !confirm(t('tdetail.auto_register_confirm'))) { regAction = null; return; }
  regPending = true;
  client.emit('tournament:register', { tournamentId });
  renderPrimary();
}
function unregister() {
  if (regPending) return;
  regPending = true;
  client.emit('tournament:unregister', { tournamentId });
  renderPrimary();
}
// The server takes an unregistered socket out of the tournament room before it broadcasts the new entry
// list, so this page would never see its own removal and would stop getting live updates. Ask again:
// tournament:get re-joins the room and answers with a fresh snapshot.
client.on('tournament:unregistered', (data) => {
  if (data.tournamentId !== tournamentId) return;
  client.emit('tournament:get', { tournamentId });
});

// ── Formatting helpers ───────────────────────────────────────────────────

function formatDateTime(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString(getLanguage() === 'en' ? 'en-US' : 'vi-VN', {
      day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
    });
  } catch (e) { return iso; }
}
function formatHoursRemaining(iso) {
  if (!iso) return '';
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return t('tdetail.deadline_overdue');
  const hours = Math.max(1, Math.round(ms / 3_600_000));
  return t('tdetail.deadline_hours', { n: hours });
}
function formatLabel(format) {
  if (format === 'swiss') return t('tournaments.format_swiss');
  if (format === 'round_robin') return t('tournaments.format_round_robin');
  if (format === 'double_elim') return t('tournaments.format_double_elim');
  if (format === 'team') return t('tournaments.format_team');
  return format;
}
function statusBadgeInfo(status) {
  if (status === 'active') return { cls: 'badge--live', label: t('tournaments.filter_active') };
  if (status === 'completed') return { cls: 'badge--done', label: t('tournaments.filter_done') };
  if (status === 'cancelled') return { cls: 'badge--done', label: t('tournaments.status_cancelled') };
  return { cls: 'badge--upcoming', label: t('tournaments.filter_upcoming') };
}

// ── Header ───────────────────────────────────────────────────────────────

function closeManageMenu() {
  const m = document.getElementById('manage-menu');
  if (m && !m.hidden) { m.hidden = true; document.getElementById('btn-manage')?.setAttribute('aria-expanded', 'false'); }
}
// pointerdown, not click: iOS WebKit never fires click on non-interactive elements, so a tap on blank page would leave the menu open.
document.addEventListener('pointerdown', (ev) => { if (!ev.target.closest('#manage-menu, #btn-manage')) closeManageMenu(); });
document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') closeManageMenu(); });

const STATUS_ICON = { draft: 'calendar', active: 'sword', completed: 'flag-checkered', cancelled: 'x' };

// #550: a round robin without rounds — every pair open at once. A draft will start open;
// only a round robin started before #550 reports 'rounds'.
function isOpenRR() {
  return tournament.format === 'round_robin' && tournament.scheduleMode !== 'rounds';
}

// #561: the server assigns every match (no appointments, no end date).
function isAuto() {
  return !!tournament && tournament.format !== 'team' && (tournament.ruleSet || {}).playMode === 'autoQueue';
}

// "Vòng 2 / 5" for round-based formats once rounds exist; '' otherwise.
function roundFact() {
  const isTeam = tournament.format === 'team';
  if (tournament.format === 'double_elim' || !tournament.totalRounds || tournament.status === 'draft') return '';
  // round_robin's currentRoundIndex is a 0-based array index server-side
  // (Swiss's and Team's are already 1-based) — normalize to a 1-based display number.
  const displayRound = tournament.format === 'round_robin'
    ? (tournament.currentRoundIndex || 0) + 1
    : (tournament.currentRoundIndex || 1);
  return t('tdetail.round_label', { n: Math.min(displayRound, tournament.totalRounds), total: tournament.totalRounds });
}

function renderHeader() {
  detailNameEl.textContent = tournament.name;
  const rs = tournament.ruleSet || {};
  const isTeam = tournament.format === 'team';
  // One fact per span (DESIGN.md › Tournaments: never "A · B · C" or comma-joined facts).
  const facts = [`<span class="tm4-status">${icon(STATUS_ICON[tournament.status] || 'calendar')}<b>${escapeHtml(statusBadgeInfo(tournament.status).label)}</b></span>`,
    `<span><b>${escapeHtml(formatLabel(tournament.format))}</b></span>`];
  const round = roundFact();
  if (round) facts.push(`<span class="tm4-num">${escapeHtml(round)}</span>`);
  if (isTeam) {
    facts.push(`<span>${t('tdetail.team_clubs_count', { n: (tournament.teams || []).length })}</span>`,
      `<span>${t('tdetail.team_boards_per_team', { n: rs.boardCount || 3 })}</span>`,
      `<span>${t('tdetail.team_unrated')}</span>`);
  } else {
    const n = tournament.entries.length;
    facts.push(`<span class="tm4-num"><b>${rs.maxPlayers ? `${n}/${rs.maxPlayers}` : n}</b> ${escapeHtml(t('tournaments.players_suffix'))}</span>`);
  }
  const tc = Labels.timeControlLabel(rs);
  if (tc) facts.push(`<span class="tm4-num">${escapeHtml(tc)}</span>`);
  facts.push(`<span>${t('tournaments.organized_by', { name: escapeHtml(tournament.organizerName || '—') })}</span>`);
  if (tournament.status === 'completed' && !isTeam) {
    const champs = tournament.entries.filter((e) => e.finalRank === 1);
    if (champs.length === 1) facts.push(`<span class="tm4-champ">${icon('trophy')}${escapeHtml(t('tdetail.cross_table_champion'))} <b class="tm4-name">${escapeHtml(champs[0].displayName)}</b></span>`);
  }
  detailMetaEl.innerHTML = facts.join('');

  const me = myEntry();
  const canWithdraw = tournament.status === 'active' && me && !me.withdrawn;
  const droppable = tournament.status === 'active' && isOrganizer()
    ? tournament.entries.filter((e) => !e.withdrawn) : [];
  const canCancel = isOrganizer() && (tournament.status === 'draft' || tournament.status === 'active');
  const canStartTeam = isTeam && tournament.status === 'draft' && isOrganizer() && (tournament.teams || []).length === 2;
  // #539: Start for individual formats moved here from the list card (organizer tools behind one Quản lý control).
  const canStart = !isTeam && tournament.status === 'draft' && isOrganizer() && tournament.entries.length >= 2;
  const item = (id, ico, key) => `<button class="manage-menu__item" type="button" role="menuitem" id="${id}">${icon(ico)}${t(key)}</button>`;
  const menuItems = (canStart ? item('btn-start-tournament', 'play', 'tournaments.btn_start') : '')
    + (canWithdraw ? item('btn-withdraw', 'sign-out', 'tdetail.btn_withdraw') : '')
    + (droppable.length ? item('btn-drop-player', 'user-minus', 'tdetail.btn_drop_player') : '')
    + (canCancel ? item('btn-cancel-tournament', 'warning', 'tdetail.btn_cancel_tournament') : '');
  // Organizer controls are never filled (DESIGN.md › Tournaments): the view's one filled button belongs to the player.
  const startBtnHtml = canStartTeam
    ? `<button class="tm4-btn tm4-btn--tonal" type="button" id="btn-start-team-tournament">${t('tdetail.team_start')}</button>`
    : '';
  detailCancelSlot.innerHTML = startBtnHtml + (menuItems
    ? `<div class="manage-wrap"><button class="tm4-btn tm4-btn--quiet manage-btn" type="button" id="btn-manage" aria-haspopup="menu" aria-expanded="false">${t('tdetail.btn_manage')}${icon('caret-down')}</button><div class="manage-menu" id="manage-menu" role="menu" hidden>${menuItems}</div></div>`
    : '');
  const startTeamBtn = document.getElementById('btn-start-team-tournament');
  if (startTeamBtn) {
    startTeamBtn.addEventListener('click', () => {
      client.emit('tournament:start', { tournamentId });
    });
  }
  const manageBtn = document.getElementById('btn-manage');
  const menuEl = document.getElementById('manage-menu');
  const setMenu = (open) => { menuEl.hidden = !open; manageBtn.setAttribute('aria-expanded', String(open)); };
  if (manageBtn) manageBtn.addEventListener('click', () => { setMenu(menuEl.hidden); });
  const onItem = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener('click', () => { setMenu(false); fn(); }); };
  onItem('btn-cancel-tournament', () => {
    document.getElementById('cancel-tournament-reason-input').value = '';
    document.getElementById('modal-cancel-tournament').classList.add('visible');
  });
  onItem('btn-start-tournament', () => client.emit('tournament:start', { tournamentId }));
  onItem('btn-withdraw', () => {
    if (confirm(t('tdetail.confirm_withdraw'))) client.emit('tournament:withdraw', { tournamentId });
  });
  const dropBtn = document.getElementById('btn-drop-player');
  if (dropBtn) dropBtn.addEventListener('click', () => {
    menuEl.innerHTML = `<div class="manage-menu__title">${t('tdetail.btn_drop_player')}</div>` + droppable.map((e) => `<button class="manage-menu__item" type="button" role="menuitem" data-drop-entry="${escapeAttr(e.entryId)}">${escapeHtml(e.displayName)}</button>`).join('');
    menuEl.querySelectorAll('[data-drop-entry]').forEach((b) => b.addEventListener('click', () => {
      setMenu(false);
      if (confirm(t('tdetail.confirm_drop_player'))) client.emit('tournament:withdraw', { tournamentId, entryId: b.dataset.dropEntry });
    }));
  });
}

// ── Who needs to act ─────────────────────────────────────────────────────

/** The organizer's open decision (a disputed time, then a reschedule request), or null. */
function organizerAttentionPairing() {
  if (!isOrganizer()) return null;
  const pairings = Array.from(pairingsById.values());
  const disputed = pairings.find((p) => p.disputed && p.state === 'Reported');
  if (disputed) return { type: 'organizer_dispute', pairing: disputed };
  const reschedule = pairings.find((p) => p.rescheduleRequest);
  if (reschedule) return { type: 'organizer_reschedule', pairing: reschedule };
  return null;
}

/** My pairing that needs me now (in progress, confirm, check in, report), or null. Player side only. */
function findMyActionablePairing() {
  const me = myEntry();
  if (!me) return null;
  const mine = Array.from(pairingsById.values()).filter((p) => p.player1EntryId === me.entryId || p.player2EntryId === me.entryId);
  // #550: several matches can be open at once — the earliest agreed time is the one to act on.
  if (isOpenRR()) mine.sort(byStateThenTime);

  const inProgress = mine.find((p) => p.state === 'InProgress');
  if (inProgress) return { type: 'in_progress', pairing: inProgress };

  const needsConfirm = mine.find((p) => p.state === 'Reported' && !p.disputed && p.reportedBy !== me.entryId);
  if (needsConfirm) return { type: 'needs_confirm', pairing: needsConfirm };

  const needsCheckIn = mine.find((p) => p.state === 'Ready' && !p.readyPlayers.includes(me.entryId));
  if (needsCheckIn) return { type: 'needs_checkin', pairing: needsCheckIn };

  const needsReport = mine.find((p) => p.state === 'Negotiating' || p.state === 'Paired');
  if (needsReport) return { type: 'needs_report', pairing: needsReport };

  return null;
}

/** The cancelled notice, or the organizer's open decision as a quiet row (never a filled button). */
function renderActionBanner() {
  if (tournament.status === 'cancelled') {
    actionBannerSlot.innerHTML = `<div class="dispute-notice tm4-notice">${icon('warning')}<span>${t('tdetail.cancelled_notice')}${tournament.cancelReason ? ` — ${escapeHtml(tournament.cancelReason)}` : ''}</span></div>`;
    return;
  }
  // #561: players see how the event runs before anything else (shown until it is over).
  const autoHtml = isAuto() && tournament.status !== 'completed'
    ? `<div class="tm4-attn tm4-attn--auto" id="auto-queue-banner">${icon('shuffle')}<div class="tm4-attn__t"><b>${escapeHtml(t('tdetail.auto_banner_title'))}</b><span class="tm4-sub">${escapeHtml(t('tdetail.auto_banner_sub'))}</span></div></div>`
    : '';
  const action = organizerAttentionPairing();
  if (!action) { actionBannerSlot.innerHTML = autoHtml; return; }
  const names = { p1: entryName(action.pairing.player1EntryId), p2: entryName(action.pairing.player2EntryId) };
  const key = action.type === 'organizer_dispute' ? 'tdetail.banner_organizer_dispute' : 'tdetail.banner_organizer_reschedule';
  actionBannerSlot.innerHTML = autoHtml + `
    <div class="tm4-attn">
      ${icon('crown-simple')}
      <div class="tm4-attn__t"><b>${escapeHtml(t(key + '_title'))}</b><span class="tm4-sub">${escapeHtml(t(key + '_sub', names))}</span></div>
      <button class="tm4-btn tm4-btn--quiet" type="button" id="action-banner-btn">${escapeHtml(t('tdetail.banner_view'))}</button>
    </div>`;
  document.getElementById('action-banner-btn').addEventListener('click', () => scrollToPairing(action.pairing.pairingId, true));
}

// ── The state's primary (diagram/state-primary-action.md) ───────────────────────────────────

/** Why registering is not possible right now (mirrors TournamentManager._registrationBlock), or ''. */
function registrationBlock() {
  const rs = tournament.ruleSet || {};
  if (rs.maxPlayers && tournament.entries.length >= rs.maxPlayers) return 'tournaments.status_full';
  const lastDay = [rs.registrationClosesAt, rs.endsAt].filter(Boolean).sort()[0];
  if (lastDay && new Date().toISOString().slice(0, 10) > lastDay) return 'tournaments.status_reg_closed';
  return '';
}

function seatsHtml() {
  const rs = tournament.ruleSet || {};
  const n = tournament.entries.length;
  if (!rs.maxPlayers) return `<span class="tm4-sub tm4-num">${escapeHtml(t('tdetail.n_registered', { n }))}</span>`;
  return `<span class="tm4-seats tm4-num"><b>${escapeHtml(t('tdetail.seats_left', { n: Math.max(0, rs.maxPlayers - n) }))}</b> <span class="tm4-sub">${escapeHtml(t('tdetail.seats_of', { max: rs.maxPlayers }))}</span></span>`;
}

function regClosesDay() {
  const rs = tournament.ruleSet || {};
  return Labels.dayParts([rs.registrationClosesAt, rs.endsAt].filter(Boolean).sort()[0]);
}

// Register / unregister settle on the server's own entry list, never optimistically (like the list's toast).
let regAction = null;   // 'register' | 'unregister' while the server has not answered with the new list
// The "Đã đăng ký" status pops in once after my own registration.
let regPop = false;
function settleRegistration() {
  if (regAction === 'register' && myEntry()) { regAction = null; regPending = false; regPop = true; }
  if (regAction === 'unregister' && !myEntry()) { regAction = null; regPending = false; }
}

function bracketLabel() {
  return tournament.format === 'double_elim' ? t('tdetail.btn_view_bracket') : t('tdetail.btn_view_standings');
}

function renderPrimary() {
  primarySlot.innerHTML = '';
  if (!tournament || tournament.status === 'cancelled' || tournament.format === 'team' && tournament.status === 'draft') return;
  const busy = regPending ? ' aria-disabled="true" aria-busy="true"' : '';
  if (tournament.status === 'draft') {
    const me = myEntry();
    const closes = regClosesDay();
    const closesHtml = closes && !me ? `<p class="tm4-sub tm4-primary__note">${escapeHtml(t('tdetail.reg_closes', { date: closes.date }))}</p>` : '';
    if (me) {
      primarySlot.innerHTML = `<div class="tm4-cta"><span class="tm4-btn tm4-btn--tonal tm4-btn--lg tm4-status-btn${regPop ? ' is-pop' : ''}" role="status">${icon('check-circle')}${escapeHtml(t('tournaments.status_registered'))}</span><button class="tm4-quiet" type="button" id="btn-unregister"${busy}>${escapeHtml(t('tournaments.btn_unregister'))}</button></div><p class="tm4-primary__note">${seatsHtml()}</p>`;
      regPop = false;
    } else {
      const blocked = registrationBlock();
      if (blocked) primarySlot.innerHTML = `<p class="tm4-sub">${escapeHtml(t(blocked))}</p>`;
      else if (userInfo.isGuest) primarySlot.innerHTML = `<p class="tm4-sub">${escapeHtml(t('tournaments.guest_login_to_register'))}</p>`;
      else if (userInfo.signedIn) primarySlot.innerHTML = `<div class="tm4-cta"><button class="tm4-btn tm4-btn--primary tm4-btn--lg" type="button" id="btn-register"${busy}>${escapeHtml(t('tournaments.btn_register'))}</button>${seatsHtml()}</div>${closesHtml}`;
    }
  } else if (!myEntry() || tournament.status === 'completed') {
    // Spectators, and everyone once it is over: the bracket / standings is the job (table row "spectator", "completed").
    primarySlot.innerHTML = `<div class="tm4-cta"><button class="tm4-btn tm4-btn--primary tm4-btn--lg" type="button" id="btn-view-bracket">${escapeHtml(bracketLabel())}</button></div>`;
  }
  const regBtn = document.getElementById('btn-register');
  if (regBtn) regBtn.addEventListener('click', () => { regAction = 'register'; register(); });
  const unregBtn = document.getElementById('btn-unregister');
  if (unregBtn) unregBtn.addEventListener('click', () => { regAction = 'unregister'; unregister(); });
  const viewBtn = document.getElementById('btn-view-bracket');
  if (viewBtn) viewBtn.addEventListener('click', () => { bracketMore.open = true; reveal(bracketSec); });
}

// ── My path (timeline) ───────────────────────────────────────────────────

const FINISHED = new Set(['Completed', 'Walkover', 'DoubleNoShow', 'OrganizerAdjusted', 'Cancelled']);

// "Vòng 2", "Vòng 2 nhánh thắng", "Chung kết tổng" for a pairing.
function roundLabelOf(p) {
  if (tournament.format === 'double_elim') {
    const id = p.bracketMatchId;
    const b = tournament.bracket;
    if (id === 'GF') return t('tdetail.bracket_grand_final');
    if (id === 'GF_RESET') return t('tdetail.bracket_reset');
    if (b) {
      const wi = b.winners.findIndex((r) => r.some((m) => m.id === id));
      if (wi >= 0) return t('tdetail.de_winners_round', { n: wi + 1 });
      const li = b.losers.findIndex((r) => r.some((m) => m.id === id));
      if (li >= 0) return t('tdetail.de_losers_round', { n: li + 1 });
    }
    return '';
  }
  if (p.roundIndex == null) return '';
  return `${t('tdetail.round_word')} ${tournament.format === 'round_robin' ? p.roundIndex + 1 : p.roundIndex}`;
}

function myPairings() {
  const me = myEntry();
  if (!me) return [];
  const mine = Array.from(pairingsById.values()).filter((p) => p.player1EntryId === me.entryId || p.player2EntryId === me.entryId);
  if (isOpenRR()) return mine.sort(byStateThenTime);
  return mine.sort((a, b) => (tournament.format !== 'double_elim' && (a.roundIndex ?? 0) !== (b.roundIndex ?? 0))
    ? (a.roundIndex ?? 0) - (b.roundIndex ?? 0)
    : (a.pairedAt < b.pairedAt ? -1 : a.pairedAt > b.pairedAt ? 1 : 0));
}

// #550 open round robin order: finished first (oldest result first, so the path reads top-down),
// then the live game, then agreed, pending and unscheduled matches, each by their time.
const OPEN_RANK = { InProgress: 1, Ready: 2, Reported: 3, Negotiating: 4, Paired: 4 };
function stateRank(p) { return FINISHED.has(p.state) ? 0 : (OPEN_RANK[p.state] || 5); }
function sortTime(p) {
  if (FINISHED.has(p.state)) return p.endedAt || p.pairedAt || '';
  return p.agreedTime || p.proposedTime || '\uffff' + (p.pairedAt || '');
}
function byStateThenTime(a, b) {
  const r = stateRank(a) - stateRank(b);
  if (r) return r;
  const ta = sortTime(a), tb = sortTime(b);
  return ta < tb ? -1 : ta > tb ? 1 : 0;
}

/** { text, won } for a finished pairing of mine. */
function myResult(p, me) {
  if (p.player2EntryId == null) return { text: t('tdetail.res_bye'), won: true };
  if (!p.result || p.state === 'DoubleNoShow' || p.state === 'Cancelled') return { text: stateLabel(p).label, won: false };
  const { winnerEntryId, reason } = p.result;
  if (winnerEntryId === null) return { text: reason === 'organizer_adjusted' ? t('tdetail.result_adjusted') : t('tdetail.result_draw'), won: false };
  const won = winnerEntryId === me.entryId;
  const walk = isWalkoverReason(reason);
  let text = t(won ? (walk ? 'tdetail.res_walkover_win' : 'tdetail.res_win') : (walk ? 'tdetail.res_walkover_loss' : 'tdetail.res_loss'));
  if (!walk && p.seriesScore && p.games && p.games.length > 1) {
    const oppId = p.player1EntryId === me.entryId ? p.player2EntryId : p.player1EntryId;
    text += ` ${fmtScore(p.seriesScore[me.entryId] || 0)}–${fmtScore(p.seriesScore[oppId] || 0)}`;
  }
  return { text, won };
}

const btn = (cls, action, pairingId, label) => `<button class="tm4-btn ${cls}" type="button" data-action="${action}" data-pairing-id="${escapeAttr(pairingId)}">${escapeHtml(label)}</button>`;
const quiet = (action, pairingId, label) => `<button class="tm4-quiet" type="button" data-action="${action}" data-pairing-id="${escapeAttr(pairingId)}">${escapeHtml(label)}</button>`;

/** The body of an unfinished pairing of mine: when, what is going on, and what I can do. */
function nowStepBody(p, me, filled) {
  const facts = [];
  let sub = '';
  let primary = null;
  const quiets = [];
  const deadline = () => (p.deadline ? `<span>${escapeHtml(t('tournaments.next_deadline', { left: Labels.leftLabel(p.deadline) || t('tdetail.deadline_overdue') }))}</span>` : '');
  switch (p.state) {
    case 'Paired':
    case 'Negotiating':
      if (isAuto()) { // #561: nothing to do but wait — the server assigns it when both are free
        facts.push(`<span><b>${escapeHtml(t('tdetail.auto_waiting'))}</b></span>`);
        break;
      }
      facts.push(`<span><b>${escapeHtml(t('tournaments.next_unscheduled'))}</b></span>`, deadline());
      primary = ['report', t('tdetail.btn_report')];
      break;
    case 'Reported':
      facts.push(`<span class="tm4-num"><b>${escapeHtml(Labels.whenLabel(p.proposedTime))}</b></span>`, deadline());
      if (p.disputed) sub = t('tdetail.now_disputed');
      else if (p.reportedBy === me.entryId) sub = t('tdetail.now_reported_me');
      else { sub = t('tdetail.now_reported_opp'); primary = ['confirm', t('tdetail.btn_confirm')]; quiets.push(['dispute', t('tdetail.btn_dispute')]); }
      break;
    case 'Ready': {
      if (isAuto()) facts.push(`<span><b>${escapeHtml(t('tdetail.auto_assigned'))}</b></span>`);
      else facts.push(`<span class="tm4-num"><b>${escapeHtml(Labels.whenLabel(p.agreedTime) || t('tournaments.next_ready'))}</b></span>`,
        `<span>${escapeHtml(Labels.leftLabel(p.agreedTime) || t('tournaments.next_due'))}</span>`);
      const checkedIn = (p.readyPlayers || []).includes(me.entryId);
      if (p.rescheduleRequest) sub = t('tdetail.reschedule_pending', { name: entryName(p.rescheduleRequest.requestedBy), time: formatDateTime(p.rescheduleRequest.newTime) });
      else if (checkedIn) sub = t('tdetail.checked_in_waiting');
      if (!checkedIn) primary = ['ready', t('tdetail.btn_ready')];
      else quiets.push(['unready', t('tdetail.btn_unready')]);
      if (!p.rescheduleRequest && !isAuto()) quiets.push(['reschedule', t('tdetail.btn_request_reschedule')]);
      break;
    }
    case 'InProgress':
      facts.push(`<span><b>${escapeHtml(t('tournaments.next_live'))}</b></span>`);
      primary = ['enter', t('tdetail.btn_enter_match')];
      break;
    default:
      facts.push(`<span>${escapeHtml(stateLabel(p).label)}</span>`);
  }
  const cta = (primary || quiets.length)
    ? `<div class="tm4-cta">${primary ? btn(filled ? 'tm4-btn--primary tm4-btn--lg' : 'tm4-btn--tonal tm4-btn--lg', primary[0], p.pairingId, primary[1]) : ''}${quiets.map(([a, l]) => quiet(a, p.pairingId, l)).join('')}</div>`
    : '';
  return { html: `<div class="tm4-facts">${facts.join('')}</div>${sub ? `<p class="tm4-step__note">${escapeHtml(sub)}</p>` : ''}${cta}`, usedFilled: !!primary && filled };
}

/** Where a Double Elimination run goes next: the match my last result feeds into, if not created yet. */
function deNextStep(last, me) {
  const b = tournament.bracket;
  if (!b || !last || !last.bracketMatchId) return null;
  const ifWin = !FINISHED.has(last.state);   // still to play: show where a win leads
  const won = ifWin || !!(last.result && last.result.winnerEntryId === me.entryId) || last.player2EntryId == null;
  const type = won ? 'winner' : 'loser';
  const defs = [...b.winners.flat(), ...b.losers.flat(), ...(b.grandFinal ? [b.grandFinal] : [])];
  const next = defs.find((d) => [d.slotA, d.slotB].some((s) => s && s.type === type && s.matchId === last.bracketMatchId));
  if (!next) return null;
  const byMatch = pairingsByMatchId();
  if (byMatch.has(next.id)) return null; // already a pairing: it is in the list above
  const resolved = resolveBracketView(b, byMatch);
  numberBracketMatches(b, resolved);
  const r = resolved.get(next.id);
  const mineA = [next.slotA].some((s) => s.type === type && s.matchId === last.bracketMatchId);
  const otherSlot = mineA ? next.slotB : next.slotA;
  const otherId = mineA ? r.b : r.a;
  const who = otherId ? t('tournaments.next_vs', { name: entryName(otherId) }) : t('tournaments.next_vs', { name: slotPlaceholder(otherSlot) });
  return { label: next.id === 'GF' ? t('tdetail.bracket_grand_final') : roundLabelOf({ bracketMatchId: next.id }), who, ifWin };
}

function stepHtml(cls, node, small, main, body = '', pairingId = '') {
  return `<li class="${cls}"${pairingId ? ` data-pairing-id="${escapeAttr(pairingId)}"` : ''}><span class="tm4-node">${node}</span><div class="tm4-step">${small ? `<small>${small}</small>` : ''}<b class="tm4-step__main">${main}</b>${body}</div></li>`;
}

function draftSteps() {
  const rs = tournament.ruleSet || {};
  const me = myEntry();
  const closes = regClosesDay();
  const starts = Labels.dayParts(rs.startsAt);
  const ends = Labels.dayParts(rs.endsAt);
  const hours = rs.schedulingWindowMs ? Math.round(rs.schedulingWindowMs / 3_600_000) : 0;
  const steps = [];
  steps.push([me ? 'is-done' : 'is-now', me ? icon('check') : '1', '', escapeHtml(t('tdetail.step_register')),
    escapeHtml(closes ? t('tdetail.step_register_until', { date: closes.date }) : t('tdetail.step_register_open'))]);
  const openRR = isOpenRR();
  const startTimed = Labels.hasTime(rs.startsAt);
  const startLeft = startTimed ? Labels.leftLabel(rs.startsAt) : '';
  const startSub = startTimed
    ? `${t('tdetail.step_start_auto', { when: Labels.whenLabel(rs.startsAt) })}${startLeft ? ` (${startLeft})` : ''}`
    : (starts ? t('tdetail.step_start_on', { weekday: starts.weekday, date: starts.date }) : t('tdetail.step_start_manual'));
  steps.push(['', '2', '', escapeHtml(openRR ? t('tdetail.step_rr_open_start') : `${t('tdetail.round_word')} 1`),
    escapeHtml(startSub)
      + (hours && !openRR && !isAuto() ? ` ${escapeHtml(t('tdetail.step_window', { n: hours }))}` : '')]);
  const rest = tournament.format === 'double_elim'
    ? [t('tdetail.step_rounds_de_t'), t('tdetail.step_rounds_de')]
    : openRR && !isAuto()
      ? [t('tdetail.step_rr_open_t'), t('tdetail.step_rr_open')]
      : tournament.format === 'round_robin'
      ? [t('tdetail.step_rounds_next'), t('tdetail.step_rounds_rr')]
      : [tournament.totalRounds > 1 ? t('tdetail.step_rounds_range', { n: tournament.totalRounds }) : t('tdetail.step_rounds_next'), t('tdetail.step_rounds_swiss')];
  steps.push(['', '3', '', escapeHtml(rest[0]), escapeHtml(rest[1])]);
  steps.push(['', icon('trophy'), '', escapeHtml(t('tdetail.step_end')),
    escapeHtml(tournament.format === 'double_elim' ? t('tdetail.step_end_de') : t('tdetail.step_end_rank')) + (ends ? ` ${escapeHtml(t('tdetail.step_end_on', { date: ends.date }))}` : '')]);
  return steps.map(([cls, node, small, main, sub]) => stepHtml(cls, node, small, main, `<span class="tm4-step__sub">${sub}</span>`)).join('');
}

function renderPath() {
  const me = myEntry();
  const isDraft = tournament.status === 'draft';
  const show = isDraft ? tournament.format !== 'team' : !!me && myPairings().length > 0;
  pathSec.hidden = !show;
  if (!show) { pathList.innerHTML = ''; pathSum.innerHTML = ''; return; }
  if (isDraft) {
    pathTitle.textContent = t(me ? 'tdetail.sec_path' : 'tdetail.sec_path_draft');
    pathSum.innerHTML = '';
    pathList.innerHTML = draftSteps();
    return;
  }
  pathTitle.textContent = t('tdetail.sec_path');
  const mine = myPairings();
  const action = findMyActionablePairing();
  let filledUsed = false;
  let w = 0, d = 0, l = 0;
  // Past rounds stay collapsed (DESIGN.md › Forbidden, audit U7): only my latest result shows, the rest
  // behind one quiet toggle, so the step that needs me stays in the first screen.
  const doneIdx = mine.map((p, i) => (FINISHED.has(p.state) ? i : -1)).filter((i) => i >= 0);
  // With a match to play and two or more results, the latest result folds away too.
  const hasOpen = mine.some((p) => !FINISHED.has(p.state));
  const older = new Set(hasOpen && doneIdx.length > 1 ? doneIdx : doneIdx.slice(0, -1));
  const steps = mine.map((p, i) => {
    const small = [roundLabelOf(p), tournament.format === 'team' && p.boardNumber ? t('tdetail.team_board', { n: p.boardNumber }) : '']
      .filter(Boolean).map((x) => `<span>${escapeHtml(x)}</span>`).join('');
    const oppId = p.player1EntryId === me.entryId ? p.player2EntryId : p.player1EntryId;
    const main = escapeHtml(oppId == null ? t('tdetail.bye_opponent') : t('tournaments.next_vs', { name: entryName(oppId) }));
    if (FINISHED.has(p.state)) {
      const r = myResult(p, me);
      if (p.result && p.result.winnerEntryId === null && p.result.reason !== 'organizer_adjusted') d++;
      else if (r.won) w++;
      else if (p.result && p.result.winnerEntryId) l++;
      return stepHtml(older.has(i) ? 'is-done is-older' : 'is-done', icon('check'), small, main, `<span class="tm4-step__res${r.won ? ' is-won' : ''}">${escapeHtml(r.text)}</span>`, p.pairingId);
    }
    const filled = !filledUsed && !!action && action.pairing.pairingId === p.pairingId;
    const body = nowStepBody(p, me, filled);
    if (body.usedFilled) filledUsed = true;
    return stepHtml('is-now', icon('sword'), small, main, `<div class="tm4-step__card">${body.html}</div>`, p.pairingId);
  });

  if (older.size) {
    steps.splice(0, 0, `<li class="is-more"><span class="tm4-node"></span><div class="tm4-step"><button class="tm4-quiet" type="button" data-path-more>${escapeHtml(t('tdetail.path_more', { n: older.size }))}</button></div></li>`);
  }

  // What comes after the last result.
  const open = mine.some((p) => !FINISHED.has(p.state));
  const last = mine[mine.length - 1];
  if (tournament.status === 'active' && !me.withdrawn && tournament.format === 'double_elim' && l < 2) {
    const nx = deNextStep(last, me);
    if (nx) steps.push(stepHtml('is-next', '', escapeHtml(nx.label), escapeHtml(nx.who), `<span class="tm4-step__sub">${escapeHtml(t(nx.ifWin ? 'tdetail.step_if_win' : 'tdetail.step_wait'))}</span>`));
  } else if (tournament.status === 'active' && !open && !me.withdrawn) {
    if (tournament.totalRounds) {
      const cur = tournament.format === 'round_robin' ? (tournament.currentRoundIndex || 0) + 1 : (tournament.currentRoundIndex || 1);
      if (cur < tournament.totalRounds) {
        steps.push(stepHtml('is-next', '', escapeHtml(`${t('tdetail.round_word')} ${cur + 1}`), escapeHtml(t('tdetail.next_round_wait', { n: cur })), ''));
      }
    }
  }
  // The end of the road.
  let end = '';
  if (me.withdrawn) end = t('tdetail.withdrawn_self');
  else if (tournament.status === 'completed' && me.finalRank) end = me.finalRank === 1 ? t('tdetail.cross_table_champion') : t('tdetail.final_rank', { n: me.finalRank });
  else if (tournament.format === 'double_elim' && l >= 2) end = t('tdetail.eliminated');
  else if (tournament.status === 'active') {
    end = tournament.format === 'double_elim' ? (mine.some((p) => /^GF/.test(p.bracketMatchId || '')) ? '' : t('tdetail.bracket_grand_final'))
      : isOpenRR() ? t('tdetail.step_rr_open_end')
      : tournament.totalRounds ? t('tdetail.step_last_round', { n: tournament.totalRounds }) : '';
  }
  if (end) steps.push(stepHtml(tournament.status === 'completed' ? 'is-end is-done' : 'is-end', icon('trophy'), '', escapeHtml(end)));

  const sum = [`<span class="tm4-num"><b>${w}</b> ${escapeHtml(t('tdetail.n_wins'))}</span>`];
  if (tournament.format !== 'double_elim') sum.push(`<span class="tm4-num"><b>${d}</b> ${escapeHtml(t('tdetail.n_draws'))}</span>`);
  sum.push(`<span class="tm4-num"><b>${l}</b> ${escapeHtml(t('tdetail.n_losses'))}</span>`);
  if (tournament.format === 'swiss' || tournament.format === 'round_robin') {
    const row = computeStandings().find((r) => r.id === me.entryId);
    // Once it is over the server's finalRank is the answer; while it runs, the provisional rank.
    if (row && tournament.status === 'completed' && me.finalRank) row.rank = me.finalRank;
    if (row) sum.unshift(`<span class="tm4-num"><b>${escapeHtml(t('tdetail.rank_now', { n: row.rank }))}</b></span>`, `<span class="tm4-num"><b>${fmtScore(row.score)}</b> ${escapeHtml(t('tdetail.points'))}</span>`);
  }
  pathSum.innerHTML = sum.join('');
  pathList.innerHTML = steps.join('');
  pathList.classList.toggle('is-expanded', pathExpanded);
}

let pathExpanded = false;   // kept across live re-renders
pathList.addEventListener('click', (ev) => {
  if (ev.target.closest('[data-path-more]')) { pathExpanded = true; pathList.classList.add('is-expanded'); return; }
  const b = ev.target.closest('[data-action][data-pairing-id]');
  if (b) handlePairingAction(b.dataset.action, b.dataset.pairingId);
});

// ── "Quanh bạn" (Swiss / Round Robin, DESIGN.md › hierarchy, M4): my row with two above and two below ──
// A window of five, clamped at the ends (the leader sees self + four below). The full table stays in #bracket-more.
const AROUND_SIZE = 5;
function aroundWindow(ranked, myId) {
  const i = ranked.findIndex((r) => r.id === myId);
  if (i < 0) return null;
  const start = Math.max(0, Math.min(i - 2, ranked.length - AROUND_SIZE));
  return { rows: ranked.slice(start, start + AROUND_SIZE), rank: ranked[i].rank };
}

function renderAround() {
  const me = myEntry();
  const fits = me && (tournament.format === 'swiss' || tournament.format === 'round_robin') && tournament.status !== 'draft';
  const win = fits ? aroundWindow(computeStandings(), me.entryId) : null;
  aroundSec.hidden = !win;
  if (!win) return;
  aroundSub.textContent = t('tdetail.around_sub', { rank: win.rank, n: tournament.entries.length });
  aroundList.innerHTML = win.rows.map((r) => {
    const withdrawn = tournament.entries.find((e) => e.entryId === r.id)?.withdrawn;
    return `<li class="${r.id === me.entryId ? 'is-me' : ''}"><span class="tm4-around__rank tm4-num">${r.rank}</span>`
      + `<span class="tm4-name">${escapeHtml(entryName(r.id))}${withdrawn ? ` <span class="tm4-sub">${t('tdetail.withdrawn_tag')}</span>` : ''}</span>`
      + `<span class="tm4-around__pts tm4-num">${t('tdetail.around_points', { n: fmtScore(r.score) })}</span></li>`;
  }).join('');
}
document.getElementById('around-full').addEventListener('click', () => { bracketMore.open = true; reveal(bracketSec); });

// ── Section visibility, anchors, rules, entrants ─────────────────────────

let bracketOpenSet = false;
function renderSections() {
  const isDraft = tournament.status === 'draft';
  const hasPairings = pairingsById.size > 0;
  bracketSec.hidden = isDraft;
  bracketTitle.textContent = tournament.format === 'double_elim' ? t('tdetail.sec_bracket') : t('tdetail.tab_standings');
  // Spectators get the bracket first and open; a playing participant reads their path first (DESIGN.md › hierarchy).
  if (!isDraft && !bracketOpenSet) {
    bracketOpenSet = true;
    bracketMore.open = !(myEntry() && tournament.status === 'active');
  }
  pairingsMore.hidden = isDraft && !hasPairings;
  gamesMore.hidden = isDraft;
  entrantsMore.hidden = !(isDraft && tournament.format !== 'team');

  const links = [];
  if (liveSec && !liveSec.hidden) links.push(['live-games', t('tdetail.sec_live')]);
  if (!pathSec.hidden && !isDraft) links.push(['path', t('tdetail.sec_path')]);
  if (!aroundSec.hidden) links.push(['around', t('tdetail.sec_around')]);
  if (!bracketSec.hidden) links.push(['bracket-more', bracketTitle.textContent]);
  if (!pairingsMore.hidden) links.push(['pairings-more', t('tdetail.sec_pairings')]);
  links.push(['rules-more', t('tdetail.sec_rules')]);
  anchorsEl.hidden = links.length < 3;
  anchorsEl.innerHTML = links.map(([id, label]) => `<a class="tm4-chip" href="#${id}">${escapeHtml(label)}</a>`).join('');
}

function ruleValueRows() {
  const rs = tournament.ruleSet || {};
  const rows = [[t('tournaments.format_label'), formatLabel(tournament.format)]];
  if (tournament.totalRounds && tournament.format !== 'double_elim') rows.push([t('tdetail.rule_rounds'), String(tournament.totalRounds)]);
  if (rs.winningRule) rows.push([t('modal.win_rule'), t('rule.' + rs.winningRule)]);
  const tc = Labels.timeControlLabel(rs);
  if (tc) rows.push([t('tdetail.rule_time'), tc]);
  if (rs.boardSize) rows.push([t('tdetail.rule_board'), `${rs.boardSize} \u00d7 ${rs.boardSize}`]);
  if (tournament.format !== 'team') rows.push([t('tournaments.play_mode_label'), t(isAuto() ? 'tournaments.play_mode_auto' : 'tournaments.play_mode_scheduled')]);
  if (rs.schedulingWindowMs && !isAuto()) rows.push([t('tdetail.rule_window'), t('tdetail.window_hours', { n: Math.round(rs.schedulingWindowMs / 3_600_000) })]);
  if (tournament.format !== 'team') {
    const series = rs.seriesMode === 'fixedCount' ? t('tdetail.series_fixed', { n: rs.seriesGameCount })
      : rs.seriesMode === 'raceToMargin' ? t('tdetail.series_race', { target: rs.seriesTargetScore, margin: rs.seriesMargin })
        : t('tdetail.series_single');
    rows.push([t('tdetail.rule_series'), series]);
  }
  if (tournament.format === 'swiss' || tournament.format === 'round_robin') rows.push([t('tdetail.rule_tiebreak'), t('tdetail.tiebreak_bh_sb')]);
  const from = Labels.dayParts(rs.startsAt), to = Labels.dayParts(rs.endsAt);
  const fromStr = from ? (Labels.hasTime(rs.startsAt) ? `${from.date} ${Labels.timeLabel(rs.startsAt)}` : from.date) : null;
  if (fromStr || to) rows.push([t('tdetail.rule_period'), fromStr && to ? t('tdetail.period_range', { from: fromStr, to: to.date }) : (fromStr || to.date)]);
  const closes = Labels.dayParts(rs.registrationClosesAt);
  if (closes) rows.push([t('tdetail.rule_reg_closes'), closes.date]);
  if (rs.maxPlayers && tournament.format !== 'team') rows.push([t('tournaments.max_players_label'), String(rs.maxPlayers)]);
  rows.push([t('tdetail.rule_organizer'), tournament.organizerName || '—']);
  return rows;
}

function renderRules() {
  rulesList.innerHTML = ruleValueRows().map(([k, v]) => `<dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd>`).join('');
}

function renderEntrants() {
  if (entrantsMore.hidden) { entrantsList.innerHTML = ''; return; }
  const me = myEntry();
  entrantsN.textContent = String(tournament.entries.length);
  entrantsList.innerHTML = tournament.entries.map((e) => `<li class="${me && e.entryId === me.entryId ? 'is-me' : ''}"><span class="tm4-name">${escapeHtml(e.displayName)}</span>${me && e.entryId === me.entryId ? `<span class="tm4-sub">${escapeHtml(t('tdetail.you'))}</span>` : ''}</li>`).join('');
}

function scrollToPairing(pairingId, inList = false) {
  const sel = `[data-pairing-id="${String(pairingId).replace(/["\\]/g, '\\$&')}"]`;
  reveal((inList ? null : pathList.querySelector(`li${sel}`)) || pairingsContainer.querySelector(`.pairing-card${sel}`));
}
function goToMatch(pairingId) {
  window.location.href = `tournament-match.html?tournamentId=${encodeURIComponent(tournamentId)}&pairingId=${encodeURIComponent(pairingId)}`;
}

// ── Live games (top of active tournament for viewers) ────────────────────

function livePairings() {
  if (!tournament || tournament.status !== 'active') return [];
  const live = Array.from(pairingsById.values())
    .filter((p) => p.state === 'InProgress' && p.player2EntryId != null);
  return live.sort((a, b) => {
    if (tournament.format === 'team' && a.boardNumber != null && b.boardNumber != null && a.boardNumber !== b.boardNumber) {
      return a.boardNumber - b.boardNumber;
    }
    const ta = a.startedAt || a.pairedAt || '';
    const tb = b.startedAt || b.pairedAt || '';
    if (ta !== tb) return ta < tb ? -1 : 1;
    return a.pairingId < b.pairingId ? -1 : a.pairingId > b.pairingId ? 1 : 0;
  });
}

function renderLiveGameRow(pairing) {
  const me = myEntry();
  const isMine = isMinePairing(pairing);
  const isTeam = tournament.format === 'team';
  const p1Name = entryName(pairing.player1EntryId);
  const p2Name = entryName(pairing.player2EntryId);
  const team1 = isTeam ? teamForEntry(pairing.player1EntryId) : null;
  const team2 = isTeam ? teamForEntry(pairing.player2EntryId) : null;
  const p1Base = me && pairing.player1EntryId === me.entryId
    ? `<span class="pairing-card__you">${escapeHtml(t('tdetail.you'))}</span>`
    : escapeHtml(p1Name);
  const p2Base = me && pairing.player2EntryId === me.entryId
    ? `<span class="pairing-card__you">${escapeHtml(t('tdetail.you'))}</span>`
    : escapeHtml(p2Name);
  const p1Label = isTeam
    ? `<span class="pairing-card__side"><span class="match-stone-dot match-stone-dot--black" title="${escapeAttr(t('tdetail.team_black'))}"></span>${team1 ? `<span class="team-club-tag">${escapeHtml(team1.clubTag || team1.clubName)}</span>` : ''}${p1Base}</span>`
    : p1Base;
  const p2Label = isTeam
    ? `<span class="pairing-card__side"><span class="match-stone-dot match-stone-dot--white" title="${escapeAttr(t('tdetail.team_white'))}"></span>${team2 ? `<span class="team-club-tag">${escapeHtml(team2.clubTag || team2.clubName)}</span>` : ''}${p2Base}</span>`
    : p2Base;

  const rs = tournament.ruleSet || {};
  const isSeries = rs.seriesMode === 'fixedCount' || rs.seriesMode === 'raceToMargin';
  const scoreHtml = isSeries && pairing.seriesScore
    ? `<span class="tm4-live-row__score tm4-num">${escapeHtml(fmtScore(pairing.seriesScore[pairing.player1EntryId] || 0))} – ${escapeHtml(fmtScore(pairing.seriesScore[pairing.player2EntryId] || 0))}</span>`
    : '<span class="pairing-card__vs">vs</span>';

  const meta = [];
  if (isTeam && pairing.boardNumber) {
    meta.push(`<span>${escapeHtml(t('tdetail.team_board', { n: pairing.boardNumber }))}</span>`);
  } else if (!isOpenRR()) {
    const rl = roundLabelOf(pairing);
    if (rl) meta.push(`<span>${escapeHtml(rl)}</span>`);
  }
  if (isSeries) {
    const gameNum = (Array.isArray(pairing.games) ? pairing.games.length : 0) + 1;
    meta.push(`<span class="tm4-num">${escapeHtml(t('tdetail.live_game_num', { n: gameNum }))}</span>`);
  }

  const btnLabel = isMine ? t('tdetail.btn_enter_match') : t('tdetail.btn_watch_match');
  const btnIcon = isMine ? icon('sword') : icon('eye');

  return `
    <li class="tm4-live-row${isMine ? ' is-me' : ''}" data-pairing-id="${escapeAttr(pairing.pairingId)}">
      <div class="tm4-live-row__info">
        <div class="tm4-live-row__players">${p1Label}${scoreHtml}${p2Label}</div>
        ${meta.length ? `<div class="tm4-facts tm4-live-row__meta">${meta.join('')}</div>` : ''}
      </div>
      <button class="tm4-btn tm4-btn--tonal tm4-live-row__btn" type="button" data-action="enter" data-pairing-id="${escapeAttr(pairing.pairingId)}">${btnIcon}${escapeHtml(btnLabel)}</button>
    </li>
  `;
}

function renderLiveGames() {
  if (!liveSec || !liveList) return;
  const live = livePairings();
  liveSec.hidden = live.length === 0;
  if (live.length === 0) {
    liveList.innerHTML = '';
    if (liveCount) liveCount.textContent = '';
    return;
  }
  if (liveCount) liveCount.textContent = t('tdetail.live_count', { n: live.length });
  liveList.innerHTML = live.map(renderLiveGameRow).join('');
}

if (liveList) {
  liveList.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-action][data-pairing-id]');
    if (b) handlePairingAction(b.dataset.action, b.dataset.pairingId);
  });
}

// ── Pairings list ────────────────────────────────────────────────────────

function stateLabel(pairing) {
  if (pairing.player2EntryId === null) return { cls: 'completed', label: t('tdetail.state_bye') };
  if (pairing.disputed && pairing.state === 'Reported') return { cls: 'disputed', label: t('tdetail.state_disputed') };
  switch (pairing.state) {
    case 'Paired':
    case 'Negotiating': return { cls: 'negotiating', label: t(isAuto() ? 'tdetail.state_auto_waiting' : 'tdetail.state_negotiating') };
    case 'Reported': return { cls: 'reported', label: t('tdetail.state_reported') };
    case 'Ready': return { cls: 'ready', label: t('tdetail.state_ready') };
    case 'InProgress': return { cls: 'inprogress', label: t('tdetail.state_inprogress') };
    case 'Completed': return { cls: 'completed', label: t('tdetail.state_completed') };
    case 'Walkover': return { cls: 'walkover', label: t('tdetail.state_walkover') };
    case 'DoubleNoShow': return { cls: 'walkover', label: t('tdetail.state_doublenoshow') };
    case 'OrganizerAdjusted': return { cls: 'completed', label: t('tdetail.state_adjusted') };
    case 'Cancelled': return { cls: 'walkover', label: t('tdetail.state_cancelled') };
    default: return { cls: 'negotiating', label: pairing.state };
  }
}

// 'withdrawn' (B241 drop/forfeit) and 'noshow_cap' (replay cap) are walkovers too.
function isWalkoverReason(reason) {
  return reason === 'walkover' || reason === 'withdrawn' || reason === 'noshow_cap';
}

function resultLine(pairing, me) {
  if (!pairing.result) return '';
  const { winnerEntryId, reason } = pairing.result;
  let text;
  if (winnerEntryId === null) {
    text = reason === 'organizer_adjusted' ? t('tdetail.result_adjusted') : t('tdetail.result_draw');
  } else {
    const won = me && winnerEntryId === me.entryId;
    const winnerName = entryName(winnerEntryId);
    text = won ? t('tdetail.result_you_won') : t('tdetail.result_winner', { name: winnerName });
    if (isWalkoverReason(reason)) text += ` (${t('tdetail.reason_walkover')})`;
    else if (reason === 'bye') text += ` (${t('tdetail.reason_bye')})`;
  }
  return `<div class="pairing-card__result">${t('tdetail.result_label')}: <span class="win">${escapeHtml(text)}</span></div>`;
}

function renderPairingCard(pairing) {
  const me = myEntry();
  const isMine = isMinePairing(pairing);
  const st = stateLabel(pairing);
  const p1Name = entryName(pairing.player1EntryId);
  const p2Name = pairing.player2EntryId ? entryName(pairing.player2EntryId) : t('tdetail.bye_opponent');

  const isTeam = tournament.format === 'team';
  const team1 = isTeam ? teamForEntry(pairing.player1EntryId) : null;
  const team2 = isTeam ? teamForEntry(pairing.player2EntryId) : null;
  const p1Base = me && pairing.player1EntryId === me.entryId ? `<span class="pairing-card__you">${t('tdetail.you')}</span>` : escapeHtml(p1Name);
  const p2Base = me && pairing.player2EntryId === me.entryId ? `<span class="pairing-card__you">${t('tdetail.you')}</span>` : escapeHtml(p2Name);
  const p1Label = isTeam
    ? `<span class="pairing-card__side"><span class="match-stone-dot match-stone-dot--black" title="${t('tdetail.team_black')}"></span>${team1 ? `<span class="team-club-tag">${escapeHtml(team1.clubTag || team1.clubName)}</span>` : ''}${p1Base}</span>`
    : p1Base;
  const p2Label = isTeam
    ? `<span class="pairing-card__side"><span class="match-stone-dot match-stone-dot--white" title="${t('tdetail.team_white')}"></span>${team2 ? `<span class="team-club-tag">${escapeHtml(team2.clubTag || team2.clubName)}</span>` : ''}${p2Base}</span>`
    : p2Base;
  const boardBadge = isTeam && pairing.boardNumber
    ? `<span class="pairing-card__board">${t('tdetail.team_board', { n: pairing.boardNumber })}</span>`
    : '';

  // #539: one fact per span (no "·" joins); my own actions live in "Lộ trình của bạn", so this list only
  // keeps the spectator's Xem trận and the organizer's tools, never filled (DESIGN.md › Tournaments).
  const facts = [];
  let actions = '';
  const organizerActions = [];
  const ico = (id) => `<svg class="icon" aria-hidden="true"><use href="${SPRITE}#ph-regular-${id}"></use></svg>`;
  const act = (cls, action, label) => `<button class="tm4-btn ${cls}" type="button" data-action="${action}" data-pairing-id="${escapeAttr(pairing.pairingId)}">${label}</button>`;
  const adjustBtn = () => act('tm4-btn--quiet tm4-btn--danger', 'adjust', t('tdetail.btn_adjust'));

  if (pairing.state === 'Negotiating' || pairing.state === 'Paired') {
    if (!isAuto()) facts.push(`${ico('hourglass')}${formatHoursRemaining(pairing.deadline)}`);
    if (isOrganizer()) organizerActions.push(adjustBtn());
  } else if (pairing.state === 'Reported') {
    if (pairing.disputed) {
      facts.push(`${ico('hourglass')}${formatHoursRemaining(pairing.deadline)}`);
      if (isOrganizer()) organizerActions.push(act('tm4-btn--tonal', 'resolve', t('tdetail.btn_resolve')), adjustBtn());
    } else {
      facts.push(`${ico('calendar')}${t('tdetail.proposed_label')}: ${formatDateTime(pairing.proposedTime)}`);
      if (isMine) facts.push(formatHoursRemaining(pairing.deadline));
      if (isOrganizer()) organizerActions.push(adjustBtn());
    }
  } else if (pairing.state === 'Ready') {
    if (!isAuto()) facts.push(`${ico('calendar')}${formatDateTime(pairing.agreedTime)}`);
    if (pairing.rescheduleRequest) {
      facts.push(`${ico('arrows-clockwise')}${t('tdetail.reschedule_pending', { name: escapeHtml(entryName(pairing.rescheduleRequest.requestedBy)), time: formatDateTime(pairing.rescheduleRequest.newTime) })}`);
      if (isOrganizer()) organizerActions.push(act('tm4-btn--tonal', 'approve_reschedule', t('tdetail.btn_approve')), act('tm4-btn--quiet', 'deny_reschedule', t('tdetail.btn_deny')));
    }
    if (isMine && pairing.readyPlayers.includes(me.entryId)) facts.push(t('tdetail.checked_in_waiting'));
  } else if (pairing.state === 'InProgress') {
    if (!isMine) actions += act('tm4-btn--quiet', 'enter', t('tdetail.btn_watch_match'));
  }
  const metaLine = facts.map((f) => `<span class="pairing-card__fact">${f}</span>`).join('');

  const organizerToolsHtml = organizerActions.length
    ? `<div class="organizer-tools"><span class="organizer-tools__label">${ico('crown-simple')}${t('tdetail.organizer_tools')}</span>${organizerActions.join('')}</div>`
    : '';

  return `
    <div class="pairing-card${isMine ? ' is-me' : ''}" data-pairing-id="${escapeAttr(pairing.pairingId)}">
      <div class="pairing-card__top">
        <div class="pairing-card__players">${boardBadge}${p1Label}<span class="pairing-card__vs">vs</span>${p2Label}</div>
        <span class="state-pill state-pill--${st.cls}">${st.label}</span>
      </div>
      ${metaLine ? `<div class="pairing-card__meta">${metaLine}</div>` : ''}
      ${resultLine(pairing, me)}
      ${actions ? `<div class="pairing-card__actions">${actions}</div>` : ''}
      ${organizerToolsHtml}
    </div>
  `;
}

function renderPairings() {
  const me = myEntry();
  const pairings = Array.from(pairingsById.values());

  if (pairings.length === 0) {
    pairingsContainer.innerHTML = tournament.format === 'team'
      ? `<div class="empty-tournaments">
           <span class="room-list__empty-text">${t('tdetail.team_no_pairings')}</span>
           <span class="room-list__empty-sub">${t('tdetail.team_no_pairings_sub')}</span>
         </div>`
      : `
      <div class="empty-tournaments">
        <span class="room-list__empty-text">${t('tdetail.no_pairings')}</span>
        <span class="room-list__empty-sub">${t('tdetail.no_pairings_sub')}</span>
      </div>
    `;
    return;
  }

  if (tournament.format === 'double_elim') {
    const sorted = [...pairings].sort((a, b) => (a.pairedAt < b.pairedAt ? 1 : -1));
    pairingsContainer.innerHTML = `
      <div class="round-group">
        <div class="round-group__title">${t('tdetail.bracket_matches')}</div>
        <div class="pairing-list">${sorted.map(renderPairingCard).join('')}</div>
      </div>
    `;
  } else if (isOpenRR()) {
    // #550: no rounds — one flat list, live and agreed matches first, then unscheduled, finished last.
    const sorted = [...pairings].sort((a, b) => {
      const ra = FINISHED.has(a.state) ? 9 : stateRank(a), rb = FINISHED.has(b.state) ? 9 : stateRank(b);
      if (ra !== rb) return ra - rb;
      const ta = sortTime(a), tb = sortTime(b);
      return ta < tb ? -1 : ta > tb ? 1 : 0;
    });
    // The section heading already says "Tất cả cặp đấu": no group title.
    pairingsContainer.innerHTML = `
      <div class="round-group">
        <div class="pairing-list">${sorted.map(renderPairingCard).join('')}</div>
      </div>
    `;
  } else {
    const byRound = new Map();
    for (const p of pairings) {
      const idx = p.roundIndex ?? 0;
      if (!byRound.has(idx)) byRound.set(idx, []);
      byRound.get(idx).push(p);
    }
    const roundIndexes = Array.from(byRound.keys()).sort((a, b) => b - a);
    const currentIdx = tournament.currentRoundIndex;

    pairingsContainer.innerHTML = roundIndexes.map((idx) => {
      const displayNum = tournament.format === 'round_robin' ? idx + 1 : idx;
      const isCurrent = idx === currentIdx && tournament.status === 'active';
      const label = `${t('tdetail.round_word')} ${displayNum}${isCurrent ? ` (${t('tdetail.round_current')})` : (tournament.status !== 'draft' ? ` (${t('tdetail.round_past')})` : '')}`;
      const list = byRound.get(idx).sort((a, b) => (a.boardNumber && b.boardNumber ? a.boardNumber - b.boardNumber : (a.pairedAt < b.pairedAt ? -1 : 1)));
      return `
        <div class="round-group">
          <div class="round-group__title">${label}</div>
          <div class="pairing-list">${list.map(renderPairingCard).join('')}</div>
        </div>
      `;
    }).join('');
  }

  bindPairingActionHandlers();
  void me;
}

function bindPairingActionHandlers() {
  pairingsContainer.querySelectorAll('[data-action]').forEach((btn) => {
    const pairingId = btn.dataset.pairingId;
    const action = btn.dataset.action;
    btn.addEventListener('click', () => handlePairingAction(action, pairingId));
  });
}

function handlePairingAction(action, pairingId) {
  switch (action) {
    case 'report': openReportModal(pairingId); break;
    case 'confirm':
      if (confirm(t('tdetail.confirm_time_prompt'))) client.emit('tournament:confirm_time', { tournamentId, pairingId });
      break;
    case 'dispute': openDisputeModal(pairingId); break;
    case 'reschedule': openRescheduleModal(pairingId); break;
    case 'ready':
      client.emit('tournament:ready', { tournamentId, pairingId });
      break;
    case 'unready':
      client.emit('tournament:unready', { tournamentId, pairingId });
      break;
    case 'enter': goToMatch(pairingId); break;
    case 'resolve': openResolveModal(pairingId); break;
    case 'adjust': openAdjustModal(pairingId); break;
    case 'approve_reschedule':
      if (confirm(t('tdetail.approve_reschedule_prompt'))) client.emit('tournament:approve_reschedule', { tournamentId, pairingId });
      break;
    case 'deny_reschedule':
      if (confirm(t('tdetail.deny_reschedule_prompt'))) client.emit('tournament:deny_reschedule', { tournamentId, pairingId });
      break;
  }
}

// ── Modals ───────────────────────────────────────────────────────────────

let activePairingId = null;

function openModal(id, pairingId) {
  activePairingId = pairingId;
  document.getElementById(id).classList.add('visible');
}
function closeModal(id) {
  document.getElementById(id).classList.remove('visible');
  activePairingId = null;
}
document.querySelectorAll('[data-modal-close]').forEach((btn) => {
  btn.addEventListener('click', () => closeModal(btn.dataset.modalClose));
});
document.querySelectorAll('.modal-overlay').forEach((ov) => {
  ov.addEventListener('click', (e) => { if (e.target === ov) ov.classList.remove('visible'); });
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  document.querySelectorAll('.modal-overlay.visible').forEach((ov) => ov.classList.remove('visible'));
});

// #551: the three time modals share one picker block ([data-sched], schedule-picker.js).
const schedRoot = (modalId) => document.querySelector(`#${modalId} [data-sched]`);
document.querySelectorAll('[data-sched]').forEach((root) => SchedulePicker.mount(root));
function openTimeModal(modalId, pairingId) { SchedulePicker.reset(schedRoot(modalId)); openModal(modalId, pairingId); }
function pickedTime(modalId) { return SchedulePicker.value(schedRoot(modalId)); }
function openReportModal(pairingId) { openTimeModal('modal-report-time', pairingId); }
function openDisputeModal(pairingId) { openModal('modal-dispute-time', pairingId); }
function openRescheduleModal(pairingId) { openTimeModal('modal-reschedule', pairingId); }
function openResolveModal(pairingId) { openTimeModal('modal-resolve', pairingId); }
function openAdjustModal(pairingId) { document.getElementById('adjust-reason-input').value = ''; openModal('modal-adjust', pairingId); }

document.getElementById('btn-submit-report-time').addEventListener('click', () => {
  const iso = pickedTime('modal-report-time');
  if (!iso) return; // the picker shows the error inline
  client.emit('tournament:report_time', { tournamentId, pairingId: activePairingId, proposedTime: iso });
  closeModal('modal-report-time');
});
document.getElementById('btn-submit-dispute').addEventListener('click', () => {
  client.emit('tournament:dispute_time', { tournamentId, pairingId: activePairingId });
  closeModal('modal-dispute-time');
});
document.getElementById('btn-submit-reschedule').addEventListener('click', () => {
  const iso = pickedTime('modal-reschedule');
  if (!iso) return; // the picker shows the error inline
  client.emit('tournament:request_reschedule', { tournamentId, pairingId: activePairingId, newProposedTime: iso });
  closeModal('modal-reschedule');
});
document.getElementById('btn-submit-resolve').addEventListener('click', () => {
  const iso = pickedTime('modal-resolve');
  if (!iso) return; // the picker shows the error inline
  client.emit('tournament:organizer_resolve', { tournamentId, pairingId: activePairingId, finalTime: iso });
  closeModal('modal-resolve');
});
document.getElementById('btn-submit-adjust').addEventListener('click', () => {
  const reason = document.getElementById('adjust-reason-input').value.trim();
  client.emit('tournament:organizer_adjust', { tournamentId, pairingId: activePairingId, reason: reason || undefined });
  closeModal('modal-adjust');
});
document.getElementById('btn-submit-cancel-tournament').addEventListener('click', () => {
  const reason = document.getElementById('cancel-tournament-reason-input').value.trim();
  client.emit('tournament:cancel', { tournamentId, reason: reason || undefined });
  document.getElementById('modal-cancel-tournament').classList.remove('visible');
});

// ── Standings (client-side port of standings.js's pure functions) ────────

function computeStandings() {
  const entries = tournament.entries.map((e) => ({ id: e.entryId }));
  const completed = Array.from(pairingsById.values())
    .filter((p) => p.state === 'Completed' || p.state === 'Walkover')
    .map((p) => ({
      player1: p.player1EntryId,
      player2: p.player2EntryId,
      winner: p.result ? (p.result.winnerEntryId === null ? 'draw' : p.result.winnerEntryId) : undefined,
    }));

  const score = new Map(entries.map((e) => [e.id, 0]));
  const opponents = new Map(entries.map((e) => [e.id, []]));
  for (const p of completed) {
    if (p.player2 == null) {
      if (score.has(p.player1)) score.set(p.player1, score.get(p.player1) + 1);
      continue;
    }
    if (p.winner === 'draw') {
      if (score.has(p.player1)) score.set(p.player1, score.get(p.player1) + 0.5);
      if (score.has(p.player2)) score.set(p.player2, score.get(p.player2) + 0.5);
    } else if (p.winner === p.player1 && score.has(p.player1)) {
      score.set(p.player1, score.get(p.player1) + 1);
    } else if (p.winner === p.player2 && score.has(p.player2)) {
      score.set(p.player2, score.get(p.player2) + 1);
    }
    if (opponents.has(p.player1)) opponents.get(p.player1).push(p.player2);
    if (opponents.has(p.player2)) opponents.get(p.player2).push(p.player1);
  }
  const standings = entries.map((e) => ({ id: e.id, score: score.get(e.id) || 0, opponents: opponents.get(e.id) || [] }));

  const scoreById = new Map(standings.map((s) => [s.id, s.score]));
  const resultsAgainst = new Map(standings.map((s) => [s.id, new Map()]));
  for (const p of completed) {
    if (p.player2 == null) continue;
    if (!resultsAgainst.has(p.player1) || !resultsAgainst.has(p.player2)) continue;
    if (p.winner === 'draw') {
      resultsAgainst.get(p.player1).set(p.player2, 'draw');
      resultsAgainst.get(p.player2).set(p.player1, 'draw');
    } else if (p.winner === p.player1) {
      resultsAgainst.get(p.player1).set(p.player2, 'win');
      resultsAgainst.get(p.player2).set(p.player1, 'loss');
    } else if (p.winner === p.player2) {
      resultsAgainst.get(p.player2).set(p.player1, 'win');
      resultsAgainst.get(p.player1).set(p.player2, 'loss');
    }
  }
  const tiebreaks = standings.map((s) => {
    let buchholz = 0, sonnebornBerger = 0;
    for (const [oppId, result] of resultsAgainst.get(s.id)) {
      const oppScore = scoreById.get(oppId) || 0;
      buchholz += oppScore;
      if (result === 'win') sonnebornBerger += oppScore;
      else if (result === 'draw') sonnebornBerger += oppScore / 2;
    }
    return { id: s.id, score: s.score, buchholz, sonnebornBerger };
  });

  const sorted = [...tiebreaks].sort((a, b) => b.score - a.score || b.buchholz - a.buchholz || b.sonnebornBerger - a.sonnebornBerger);
  const ranked = [];
  let rank = 1;
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0) {
      const prev = sorted[i - 1], cur = sorted[i];
      const tied = prev.score === cur.score && prev.buchholz === cur.buchholz && prev.sonnebornBerger === cur.sonnebornBerger;
      if (!tied) rank = i + 1;
    }
    ranked.push({ ...sorted[i], rank });
  }
  return ranked;
}

// ── Cross Table (Round Robin only — TODO.md #64) ─────────────────────────
//
// Round Robin has every entry facing every other entry exactly once, so
// (unlike Swiss, whose opponents differ per player) a pairwise grid of real
// scores is more informative than a ranked list — this is the standard
// "cross table" display for round-robin events in chess/esports. Rank/
// tie-break math is untouched (computeStandings() below, Buchholz/SB is
// still correct per FIDE — see docs/todo/B63-*.md) — this only replaces how
// Round Robin RENDERS its standings; Swiss keeps the ranked-list table.

function fmtScore(n) {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

/**
 * entryId pair -> pairing, for pairings that involve exactly 2 real entries
 * (no byes). A void/replay (PairingLifecycle._createReplayPairing, Round
 * Robin/Swiss branch) creates a brand-new pairing between the same two
 * entries rather than reusing the old one, so more than one pairing can
 * exist for the same pair — keep the one with the latest `pairedAt`
 * explicitly (not whichever happens to be visited last in Map iteration
 * order, which depends on server sort order / live-patch insertion order
 * and isn't guaranteed to put the newest pairing last).
 */
function buildPairingLookup() {
  const lookup = new Map();
  for (const p of pairingsById.values()) {
    if (p.player2EntryId == null) continue; // bye — only one real player, no cell to fill
    const key = p.player1EntryId < p.player2EntryId
      ? `${p.player1EntryId}|${p.player2EntryId}`
      : `${p.player2EntryId}|${p.player1EntryId}`;
    const existing = lookup.get(key);
    if (!existing || p.pairedAt > existing.pairedAt) lookup.set(key, p);
  }
  return lookup;
}

function pairingBetween(lookup, entryIdA, entryIdB) {
  const key = entryIdA < entryIdB ? `${entryIdA}|${entryIdB}` : `${entryIdB}|${entryIdA}`;
  return lookup.get(key) || null;
}

/** Cell content for the pairing between rowEntryId and colEntryId, from rowEntryId's point of view. */
function crossTableCell(lookup, rowEntryId, colEntryId) {
  if (rowEntryId === colEntryId) return `<span class="cross-table__diag">—</span>`;

  const p = pairingBetween(lookup, rowEntryId, colEntryId);
  if (!p) return `<span class="cross-table__empty">–</span>`;
  if (p.state === 'InProgress') return `<span class="cross-table__live">${t('tdetail.cross_table_live')}</span>`;
  if (p.state !== 'Completed' && p.state !== 'Walkover') return `<span class="cross-table__empty">–</span>`;

  // Walkover has no real games played — no score to sum, show W/L instead
  // (same convention as the pairing-card state pill for walkover elsewhere).
  if (p.result && isWalkoverReason(p.result.reason)) {
    const won = p.result.winnerEntryId === rowEntryId;
    return won
      ? `<span class="cross-table__win">${t('tdetail.cross_table_walkover_win')}</span>`
      : `<span class="cross-table__loss">${t('tdetail.cross_table_walkover_loss')}</span>`;
  }

  if (p.seriesScore) {
    const mine = p.seriesScore[rowEntryId] || 0;
    const theirs = p.seriesScore[colEntryId] || 0;
    const cls = mine > theirs ? 'cross-table__win' : (mine < theirs ? 'cross-table__loss' : '');
    return `<span class="${cls}">${fmtScore(mine)}–${fmtScore(theirs)}</span>`;
  }

  // Defensive fallback (shouldn't happen — every non-bye Completed/Walkover
  // pairing has seriesScore, even single-game ones — see series.js).
  if (!p.result) return `<span class="cross-table__empty">–</span>`;
  if (p.result.winnerEntryId === null) return `<span>0.5–0.5</span>`;
  const won = p.result.winnerEntryId === rowEntryId;
  return `<span class="${won ? 'cross-table__win' : 'cross-table__loss'}">${won ? '1–0' : '0–1'}</span>`;
}

/**
 * #541: Vô địch / Á quân once the tournament is over (rank is provisional while `active`, TODO.md #75):
 * a trophy icon + label, never a row colour. Ties at rank 1 all count as champions; runner-up is rank 2.
 */
function placeMarks(ranked) {
  const marks = new Map();
  if (tournament.status !== 'completed') return marks;
  // The server's finalRank is the official result (the podium reads it too); computed rank only when it is absent.
  const official = tournament.entries.filter((e) => e.finalRank === 1 || e.finalRank === 2);
  if (official.length) {
    for (const e of official) marks.set(e.entryId, e.finalRank === 1 ? 'champion' : 'runner-up');
    return marks;
  }
  for (const r of ranked) {
    if (r.rank === 1) marks.set(r.id, 'champion');
    else if (r.rank === 2) marks.set(r.id, 'runner-up');
  }
  return marks;
}

function placeMarkHtml(kind) {
  if (!kind) return '';
  const key = kind === 'champion' ? 'tdetail.cross_table_champion' : 'tdetail.cross_table_runner_up';
  return `<span class="tm4-place tm4-place--${kind}"><svg class="icon" aria-hidden="true"><use href="assets/icons/phosphor-sprite.svg?v=1d6d0a18#ph-regular-trophy"></use></svg>${t(key)}</span>`;
}

function renderCrossTable() {
  const me = myEntry();
  const ranked = computeStandings(); // rank/match-points/Buchholz/SB — unchanged, only its ORDER is now consumed for row/col layout
  const rankById = new Map(ranked.map((r) => [r.id, r]));
  const lookup = buildPairingLookup();
  // Row/col order follows current rank (leader first), not registration order —
  // both axes reuse the same `entries` array so the grid stays symmetric ([i,j]/[j,i]).
  const entriesByIdLocal = new Map(tournament.entries.map((e) => [e.entryId, e]));
  const entries = ranked.map((r) => entriesByIdLocal.get(r.id)).filter(Boolean);
  const partialNotice = tournament.status === 'cancelled'
    ? `<div class="dispute-notice"><svg class="icon" style="font-size:18px;"><use href="assets/icons/phosphor-sprite.svg?v=1d6d0a18#ph-regular-warning"></use></svg><span>${t('tdetail.standings_partial_notice')}</span></div>`
    : '';

  const marks = placeMarks(ranked);

  standingsContainer.innerHTML = `
    ${partialNotice}
    <div class="cross-table-wrap">
      <table class="cross-table">
        <thead>
          <tr>
            <th class="cross-table__name-col">${t('tdetail.th_player')}</th>
            ${entries.map((e) => `<th>${escapeHtml(entryName(e.entryId))}</th>`).join('')}
            <th class="cross-table__total">${t('tdetail.th_score')}</th>
            <th class="cross-table__total">#</th>
          </tr>
        </thead>
        <tbody>
          ${entries.map((rowEntry) => {
            const r = rankById.get(rowEntry.entryId);
            const mark = marks.get(rowEntry.entryId);
            const rowCls = [
              me && rowEntry.entryId === me.entryId ? 'is-me' : '',
              mark ? `is-${mark}` : '',
            ].filter(Boolean).join(' ');
            return `
              <tr class="${rowCls}">
                <th class="cross-table__name-col" scope="row"><span class="tm4-name">${escapeHtml(entryName(rowEntry.entryId))}</span>${placeMarkHtml(mark)}</th>
                ${entries.map((colEntry) => `<td>${crossTableCell(lookup, rowEntry.entryId, colEntry.entryId)}</td>`).join('')}
                <td class="cross-table__total tm4-num">${r ? fmtScore(r.score) : '0'}</td>
                <td class="cross-table__total tm4-num">${r ? r.rank : '—'}</td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    </div>
  `;
}

// ── Bracket / round-column result views (Swiss + Double Elimination) ─────
//
// Same data as the pairing list, drawn as columns of match cards (Arena style:
// dark surface cards, brand-green winner row). Double Elimination draws the
// full skeleton (tournament.bracket) so future matches show "Winner of W1M1";
// Swiss has no tree, so it is one column per round with every player's row
// highlightable across rounds.

/** Latest pairing per local bracket match id (replays create a new pairing for the same match). */
function pairingsByMatchId() {
  const map = new Map();
  for (const p of pairingsById.values()) {
    if (!p.bracketMatchId) continue;
    const cur = map.get(p.bracketMatchId);
    if (!cur || p.pairedAt > cur.pairedAt) map.set(p.bracketMatchId, p);
  }
  return map;
}

/** Winner entryId of a finished pairing, null when none/undecided. */
function pairingWinner(p) {
  if (!p || (p.state !== 'Completed' && p.state !== 'Walkover')) return null;
  return p.result ? (p.result.winnerEntryId ?? null) : null;
}

/** Mirror of doubleElim.resolveBracket for display: undefined = not yet known, null = empty (bye). */
function resolveBracketView(bracket, byMatch) {
  const defs = new Map();
  for (const round of bracket.winners) for (const m of round) defs.set(m.id, m);
  for (const round of bracket.losers) for (const m of round) defs.set(m.id, m);
  if (bracket.grandFinal) defs.set(bracket.grandFinal.id, bracket.grandFinal);
  const cache = new Map();
  const slot = (s) => {
    if (s.type === 'seed') return bracket.playersBySeed[s.seed - 1] ?? null;
    const m = match(s.matchId);
    return s.type === 'winner' ? m.winner : m.loser;
  };
  function match(id) {
    if (cache.has(id)) return cache.get(id);
    const def = defs.get(id);
    const a = slot(def.slotA);
    const b = slot(def.slotB);
    let out;
    if (a === undefined || b === undefined) out = { a, b, winner: undefined, loser: undefined };
    else if (a === null && b === null) out = { a, b, winner: null, loser: null };
    else if (a === null || b === null) out = { a, b, winner: a ?? b, loser: null, bye: true };
    else {
      const w = pairingWinner(byMatch.get(id));
      out = { a, b, winner: w ?? undefined, loser: w ? (w === a ? b : a) : undefined };
    }
    cache.set(id, out);
    return out;
  }
  const resolved = new Map();
  for (const id of defs.keys()) resolved.set(id, match(id));
  return resolved;
}

function bracketRow(entryId, placeholder, pairing, isWinner, isLoser) {
  if (entryId == null) {
    // null = empty bye seat; undefined = not decided yet (show where the player comes from)
    const text = entryId === null ? t('tdetail.bracket_bye') : placeholder;
    return `<div class="bm__row bm__row--tbd"><span class="bm__name">${escapeHtml(text)}</span></div>`;
  }
  const me = myEntry();
  const score = pairing && pairing.seriesScore && pairing.player2EntryId != null && ['InProgress', 'Completed', 'Walkover'].includes(pairing.state)
    ? fmtScore(pairing.seriesScore[entryId] || 0) : '';
  const cls = ['bm__row', isWinner ? 'is-winner' : '', isLoser ? 'is-loser' : '', me && me.entryId === entryId ? 'is-me' : ''].filter(Boolean).join(' ');
  return `<div class="${cls}" data-entry="${entryId}"><span class="bm__name">${escapeHtml(entryName(entryId))}</span><span class="bm__score">${score}</span></div>`;
}

function bracketCard(label, a, b, winner, pairing, ph = {}) {
  const live = pairing && pairing.state === 'InProgress';
  const cls = ['bm', live ? 'is-live' : '', pairing && isMinePairing(pairing) ? 'is-mine' : ''].filter(Boolean).join(' ');
  const done = winner != null;
  const link = pairing && pairing.player2EntryId != null ? ` data-pairing="${escapeHtml(pairing.pairingId)}" role="link" tabindex="0"` : '';
  return `<div class="${cls}"${link}><div class="bm__id"><span>${escapeHtml(label)}</span>${live ? `<span class="bm__live">${t('tdetail.cross_table_live')}</span>` : ''}</div>`
    + bracketRow(a, ph.a || '—', pairing, done && winner === a, done && winner !== a && a != null)
    + bracketRow(b, ph.b || '—', pairing, done && winner === b, done && winner !== b && b != null)
    + '</div>';
}

// Player-facing match numbers (1, 2, 3 … in play order) instead of engine ids like W2M1; byes take no number.
let bracketNumbers = new Map();
function numberBracketMatches(bracket, resolved) {
  bracketNumbers = new Map();
  const all = [...bracket.winners.flat(), ...bracket.losers.flat(), ...(bracket.grandFinal ? [bracket.grandFinal] : [])];
  for (const def of all) {
    const r = resolved.get(def.id);
    if (r.a !== null && r.b !== null) bracketNumbers.set(def.id, bracketNumbers.size + 1);
  }
}
function matchLabel(def, r) {
  if (r.a === null || r.b === null) return t('tdetail.bracket_bye');
  return t('tdetail.bracket_match_n', { n: bracketNumbers.get(def.id) });
}
function slotPlaceholder(s) {
  if (s.type === 'seed') return t('tdetail.bracket_bye');
  return t(s.type === 'winner' ? 'tdetail.bracket_winner_of' : 'tdetail.bracket_loser_of', { id: bracketNumbers.get(s.matchId) ?? '?' });
}

// #539 slice 3: one markup for both widths. Desktop (> 860px) = M5 canvas: every round side by side, SVG wires
// from each match to the match its winner goes to, zoom when the tree is wider than the canvas. Phone = one round
// at a time behind a round pager (DESIGN.md › Forbidden: no horizontal bracket scroller on phones without one).
// Tab, round and zoom survive re-renders (pairings_patch re-renders the whole container).
const bracketView = { tab: null, round: {}, zoom: 1, scroll: {} };
const ZOOMS = [0.5, 0.67, 0.8, 1];

/** Unfinished = both players known and no winner yet. */
const isOpen = (r) => r && r.a != null && r.b != null && r.winner === undefined;

/** Default round of a section: my unfinished match, else the first round with an unfinished match, else the last. */
function defaultRound(cols) {
  const mine = cols.findIndex((c) => c.some((m) => m.open && m.mine));
  if (mine >= 0) return mine;
  const open = cols.findIndex((c) => c.some((m) => m.open));
  return open >= 0 ? open : Math.max(0, cols.length - 1);
}

function pagerHtml(key, titles, on) {
  return `<div class="tm4-pager" data-pager="${key}"><button type="button" class="tm4-pager__btn" data-pg="-1" aria-label="${escapeHtml(t('tdetail.pager_prev'))}"${on === 0 ? ' disabled' : ''}>${icon('caret-left')}</button>`
    + `<div class="tm4-pager__mid"><b class="tm4-pager__label" aria-live="polite">${escapeHtml(titles[on] || '')}</b><span class="tm4-pager__dots" aria-hidden="true">${titles.map((_, i) => `<i${i === on ? ' class="on"' : ''}></i>`).join('')}</span></div>`
    + `<button type="button" class="tm4-pager__btn" data-pg="1" aria-label="${escapeHtml(t('tdetail.pager_next'))}"${on === titles.length - 1 ? ' disabled' : ''}>${icon('caret-right')}</button></div>`;
}

/**
 * A paged canvas: `cols` = [{ title, html, merge }] (html = the column's slots). The pager only shows on phones;
 * the zoom tools only on desktop when the tree overflows (toggled by drawWires).
 */
function canvasHtml(key, cols, on, { tree = true } = {}) {
  const titles = cols.map((c) => c.title);
  return pagerHtml(key, titles, on)
    + `<div class="tm4-canvas__tools" data-zoom-tools hidden><button type="button" class="tm4-pager__btn" data-zoom="-1" aria-label="${escapeHtml(t('tdetail.zoom_out'))}"><span aria-hidden="true">&minus;</span></button>`
    + `<button type="button" class="tm4-pager__btn" data-zoom="1" aria-label="${escapeHtml(t('tdetail.zoom_in'))}"><span aria-hidden="true">+</span></button></div>`
    + `<div class="tm4-canvas" data-canvas="${key}"><div class="tm4-canvas__sizer"><div class="bracket__cols${tree ? ' tm4-canvas__tree' : ''}">`
    + cols.map((c, i) => `<div class="bracket__col${c.merge ? ' bracket__col--merge' : ''}${i === on ? ' is-on' : ''}"><div class="bracket__col-title">${escapeHtml(c.title)}</div>${c.html}</div>`).join('')
    + `<svg class="tm4-wires" aria-hidden="true"></svg></div></div></div>`;
}

function roundOf(key, cols) {
  const saved = bracketView.round[key];
  const on = saved == null ? defaultRound(cols.map((c) => c.matches)) : saved;
  return Math.max(0, Math.min(cols.length - 1, on));
}

/** Columns of one DE section: each slot carries data-mid and data-from (the same-section matches whose winner feeds it). */
function sectionCols(rounds, resolved, byMatch) {
  const me = myEntry();
  const inSection = new Set(rounds.flat().map((d) => d.id));
  return rounds.map((round, i) => {
    const matches = round.map((def) => {
      const r = resolved.get(def.id);
      const p = byMatch.get(def.id);
      return { open: isOpen(r), mine: !!(me && (r.a === me.entryId || r.b === me.entryId)) || !!(p && isMinePairing(p)) };
    });
    const html = round.map((def, j) => {
      const r = resolved.get(def.id);
      const pos = j % 2 ? ' is-bottom' : ' is-top';
      if (r.a === null && r.b === null) return `<div class="bracket__slot is-empty${pos}"></div>`; // empty slot keeps the column geometry
      const from = [def.slotA, def.slotB].filter((s) => s.type === 'winner' && inSection.has(s.matchId)).map((s) => s.matchId).join(' ');
      return `<div class="bracket__slot${pos}" data-mid="${escapeHtml(def.id)}"${from ? ` data-from="${escapeHtml(from)}"` : ''}>${bracketCard(matchLabel(def, r), r.a, r.b, r.winner, byMatch.get(def.id), { a: slotPlaceholder(def.slotA), b: slotPlaceholder(def.slotB) })}</div>`;
    }).join('');
    return { title: `${t('tdetail.round_word')} ${i + 1}`, html, matches, merge: i < rounds.length - 1 && rounds[i + 1].length < round.length };
  });
}

/** Champion / runner-up strip once the tournament is over (from the server's finalRank). */
function podiumHtml() {
  if (tournament.status !== 'completed') return '';
  const byRank = (r) => tournament.entries.filter((e) => e.finalRank === r);
  const place = (list, cls, key) => list.map((e) => `<span class="podium__item podium__item--${cls}"><svg class="icon"><use href="assets/icons/phosphor-sprite.svg?v=1d6d0a18#ph-regular-trophy"></use></svg><span class="podium__label">${t(key)}</span><strong>${escapeHtml(e.displayName)}</strong></span>`).join('');
  const html = place(byRank(1), 'champion', 'tdetail.cross_table_champion') + place(byRank(2), 'runner-up', 'tdetail.cross_table_runner_up');
  return html ? `<div class="podium">${html}</div>` : '';
}

function renderBracketTree() {
  const bracket = tournament.bracket;
  if (!bracket || tournament.status === 'draft') {
    standingsContainer.innerHTML = `<div class="empty-tournaments"><span class="room-list__empty-text">${t('tdetail.bracket_not_started')}</span></div>`;
    return;
  }
  const byMatch = pairingsByMatchId();
  const resolved = resolveBracketView(bracket, byMatch);
  numberBracketMatches(bracket, resolved);
  const panes = [];
  const w = sectionCols(bracket.winners, resolved, byMatch);
  if (w.length) panes.push(['w', t('tdetail.bracket_winners'), w]);
  const l = sectionCols(bracket.losers, resolved, byMatch);
  if (l.length) panes.push(['l', t('tdetail.bracket_losers'), l]);
  if (bracket.grandFinal) {
    const g = resolved.get('GF');
    const reset = byMatch.get('GF_RESET');
    const me = myEntry();
    const cols = [{ title: t('tdetail.bracket_grand_final'), matches: [{ open: isOpen(g), mine: !!(me && (g.a === me.entryId || g.b === me.entryId)) }],
      html: `<div class="bracket__slot" data-mid="GF">${bracketCard(matchLabel(bracket.grandFinal, g), g.a, g.b, g.winner, byMatch.get('GF'), { a: slotPlaceholder(bracket.grandFinal.slotA), b: slotPlaceholder(bracket.grandFinal.slotB) })}</div>` }];
    if (reset) cols.push({ title: t('tdetail.bracket_reset'), matches: [{ open: !pairingWinner(reset), mine: isMinePairing(reset) }], html: `<div class="bracket__slot">${bracketCard(t('tdetail.bracket_reset'), reset.player1EntryId, reset.player2EntryId, pairingWinner(reset), reset)}</div>` });
    panes.push(['f', t('tdetail.bracket_final_tab'), cols]);
  }
  // Default tab: where my unfinished match is, else where a match is still open, else the final.
  const keys = panes.map((p) => p[0]);
  let tab = keys.includes(bracketView.tab) ? bracketView.tab : null;
  if (!tab) {
    const has = (pred) => panes.find((p) => p[2].some((c) => c.matches.some(pred)));
    tab = (has((m) => m.open && m.mine) || has((m) => m.open) || panes[panes.length - 1])[0];
  }
  const tabs = panes.length > 1
    ? `<div class="tm4-seg" role="tablist" aria-label="${escapeHtml(t('tdetail.sec_bracket'))}">${panes.map(([k, label]) => `<button type="button" role="tab" data-br-tab="${k}" aria-selected="${k === tab}"${k === tab ? '' : ' tabindex="-1"'}>${escapeHtml(label)}</button>`).join('')}</div>`
    : '';
  standingsContainer.innerHTML = podiumHtml() + `<div class="bracket tm4-br">${tabs}`
    + panes.map(([k, , cols]) => `<div class="tm4-br__pane" data-br-pane="${k}" role="tabpanel"${k === tab ? '' : ' hidden'}>${canvasHtml(k, cols, roundOf(k, cols))}</div>`).join('')
    + '</div>';
  scheduleWires();
}

function swissRoundsHtml() {
  const byRound = new Map();
  for (const p of pairingsById.values()) {
    const idx = p.roundIndex ?? 0;
    if (!byRound.has(idx)) byRound.set(idx, []);
    byRound.get(idx).push(p);
  }
  if (!byRound.size) return '';
  // Oldest round first, so "Vòng trước / Vòng sau" read left to right; the pager opens on the latest round.
  const cols = Array.from(byRound.keys()).sort((a, b) => a - b).map((idx) => {
    const html = byRound.get(idx).sort((a, b) => (a.pairedAt < b.pairedAt ? -1 : 1)).map((p, i) => {
      if (p.player2EntryId == null) {
        return `<div class="bracket__slot">${bracketCard(t('tdetail.bracket_bye'), p.player1EntryId, null, p.player1EntryId, p, { b: t('tdetail.bracket_bye') })}</div>`;
      }
      return `<div class="bracket__slot">${bracketCard(t('tdetail.bracket_board', { n: i + 1 }), p.player1EntryId, p.player2EntryId, pairingWinner(p), p)}</div>`;
    }).join('');
    return { title: `${t('tdetail.round_word')} ${idx}`, html, matches: [] };
  });
  const saved = bracketView.round.s;
  const on = Math.max(0, Math.min(cols.length - 1, saved == null ? cols.length - 1 : saved));
  return `<div class="bracket bracket--swiss tm4-br"><div class="round-group__title">${t('tdetail.bracket_swiss_title')}</div>${canvasHtml('s', cols, on, { tree: false })}</div>`;
}

// ── Canvas behaviour: pager, tabs, zoom, wires ──────────────────────────
const raf = (fn) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(fn) : setTimeout(fn, 0));
const isPhone = () => typeof matchMedia === 'function' && matchMedia('(max-width: 860px)').matches;
let wiresQueued = false;
function scheduleWires() {
  if (wiresQueued) return;
  wiresQueued = true;
  raf(() => { wiresQueued = false; drawWires(); });
}

/** Position of `el` inside `box` from offset* (layout px, unaffected by the zoom transform). */
function offsetIn(el, box) {
  let x = 0, y = 0;
  for (let n = el; n && n !== box; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
  return { x, y };
}

function drawWires() {
  standingsContainer.querySelectorAll('[data-canvas]').forEach((cv) => {
    const sizer = cv.querySelector('.tm4-canvas__sizer');
    const cols = cv.querySelector('.bracket__cols');
    const svg = cv.querySelector('.tm4-wires');
    const tools = cv.parentElement.querySelector('[data-zoom-tools]');
    if (!cols || !svg) return;
    const br = cv.closest('.tm4-br');
    if (isPhone()) { // one round at a time, no wires, no zoom
      cols.style.transform = ''; sizer.style.width = ''; sizer.style.height = ''; br.style.width = ''; br.style.marginLeft = '';
      if (tools) tools.hidden = true;
      return;
    }
    if (!cols.offsetWidth) return; // hidden tab or closed <details>: redrawn on tab switch / toggle
    // Desktop: the canvas is as wide as the tree (CSS clamps it between the reading column and the wide canvas).
    const colEls = cols.querySelectorAll(':scope > .bracket__col');
    const last = colEls[colEls.length - 1];
    const treeW = last ? last.offsetLeft + last.offsetWidth : 0;
    const colW = br.parentElement.clientWidth;
    const maxW = innerWidth >= 1100 ? Math.min(1240, innerWidth - 120) : colW; // 861-1099px: stay in the column, scroll inside
    br.style.width = `${Math.max(colW, Math.min(maxW, Math.ceil(treeW * bracketView.zoom)))}px`;
    br.style.marginLeft = br.offsetWidth > colW ? `${Math.floor((colW - br.offsetWidth) / 2)}px` : ''; // centred on the reading column
    let d = '', dMe = '';
    if (cols.classList.contains('tm4-canvas__tree')) {
      const card = (id) => { const s = cols.querySelector(`.bracket__slot[data-mid="${id}"]`); return s && s.querySelector('.bm'); };
      cols.querySelectorAll('.bracket__slot[data-from]').forEach((slot) => {
        const to = slot.querySelector('.bm');
        if (!to) return;
        const p2 = offsetIn(to, cols);
        const x2 = p2.x, y2 = p2.y + to.offsetHeight / 2;
        for (const id of slot.dataset.from.split(' ')) {
          const from = card(id);
          if (!from) continue;
          const p1 = offsetIn(from, cols);
          const x1 = p1.x + from.offsetWidth, y1 = p1.y + from.offsetHeight / 2, xm = Math.round((x1 + x2) / 2);
          const seg = `M${x1} ${y1}H${xm}V${y2}H${x2}`;
          if (from.querySelector('.bm__row.is-me') && to.querySelector('.bm__row.is-me')) dMe += seg; else d += seg;
        }
      });
    }
    svg.setAttribute('width', cols.scrollWidth);
    svg.setAttribute('height', cols.scrollHeight);
    svg.innerHTML = (d ? `<path d="${d}"/>` : '') + (dMe ? `<path class="is-me" d="${dMe}"/>` : '');
    // Zoom only matters when the tree is wider than the canvas; the sizer keeps the scroll box at the scaled size.
    const overflow = cols.scrollWidth > cv.clientWidth + 1;
    if (tools) tools.hidden = !overflow && bracketView.zoom === 1;
    const z = bracketView.zoom;
    cols.style.transform = z === 1 ? '' : `scale(${z})`;
    sizer.style.width = z === 1 ? '' : `${Math.ceil(cols.scrollWidth * z)}px`;
    sizer.style.height = z === 1 ? '' : `${Math.ceil(cols.scrollHeight * z)}px`;
    // Keep where the user panned to across re-renders; the first time, bring the current round into view.
    const key = cv.dataset.canvas;
    const on = cols.querySelector(':scope > .bracket__col.is-on');
    if (bracketView.scroll[key] != null) cv.scrollLeft = bracketView.scroll[key];
    else if (on && overflow) cv.scrollLeft = Math.max(0, on.offsetLeft * z - 24);
    if (tools) {
      tools.querySelector('[data-zoom="-1"]').disabled = z === ZOOMS[0];
      tools.querySelector('[data-zoom="1"]').disabled = z === ZOOMS[ZOOMS.length - 1];
    }
  });
}

function pageTo(pager, step) {
  const key = pager.dataset.pager;
  const cv = standingsContainer.querySelector(`[data-canvas="${key}"]`);
  const cols = [...cv.querySelectorAll('.bracket__col')];
  let i = cols.findIndex((c) => c.classList.contains('is-on'));
  i = Math.max(0, Math.min(cols.length - 1, i + step));
  bracketView.round[key] = i;
  cols.forEach((c, k) => { c.classList.toggle('is-on', k === i); c.classList.toggle('is-fresh', k === i); });
  pager.querySelector('.tm4-pager__label').textContent = cols[i].querySelector('.bracket__col-title').textContent;
  pager.querySelectorAll('.tm4-pager__dots i').forEach((x, k) => x.classList.toggle('on', k === i));
  pager.querySelector('[data-pg="-1"]').disabled = i === 0;
  pager.querySelector('[data-pg="1"]').disabled = i === cols.length - 1;
}

function selectBracketTab(key, focus) {
  bracketView.tab = key;
  standingsContainer.querySelectorAll('[data-br-tab]').forEach((b) => {
    const on = b.dataset.brTab === key;
    b.setAttribute('aria-selected', String(on));
    if (on) { b.removeAttribute('tabindex'); if (focus) b.focus(); } else b.setAttribute('tabindex', '-1');
  });
  standingsContainer.querySelectorAll('[data-br-pane]').forEach((p) => { p.hidden = p.dataset.brPane !== key; p.classList.toggle('is-fresh', !p.hidden); });
  scheduleWires();
}

standingsContainer.addEventListener('click', (ev) => {
  const pg = ev.target.closest('[data-pg]');
  if (pg) { pageTo(pg.closest('[data-pager]'), Number(pg.dataset.pg)); return; }
  const tab = ev.target.closest('[data-br-tab]');
  if (tab) { selectBracketTab(tab.dataset.brTab); return; }
  const zm = ev.target.closest('[data-zoom]');
  if (zm) {
    const i = ZOOMS.indexOf(bracketView.zoom) + Number(zm.dataset.zoom);
    bracketView.zoom = ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, i))];
    drawWires();
  }
});
// Arrow keys move between the bracket tabs (WAI-ARIA tabs pattern).
standingsContainer.addEventListener('keydown', (ev) => {
  const tab = ev.target.closest('[data-br-tab]');
  if (!tab || (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight')) return;
  const all = [...standingsContainer.querySelectorAll('[data-br-tab]')];
  const i = (all.indexOf(tab) + (ev.key === 'ArrowRight' ? 1 : -1) + all.length) % all.length;
  ev.preventDefault();
  selectBracketTab(all[i].dataset.brTab, true);
});
// Drag to pan a canvas wider than the column (mouse only; touch scrolls natively). A drag never opens a match.
let pan = null;
standingsContainer.addEventListener('pointerdown', (ev) => {
  const cv = ev.target.closest('[data-canvas]');
  if (!cv || ev.pointerType !== 'mouse' || ev.button !== 0 || cv.scrollWidth <= cv.clientWidth) return;
  pan = { cv, x: ev.clientX, left: cv.scrollLeft, moved: false };
});
window.addEventListener('pointermove', (ev) => {
  if (!pan) return;
  const dx = ev.clientX - pan.x;
  if (Math.abs(dx) > 4) { pan.moved = true; pan.cv.classList.add('is-panning'); }
  if (pan.moved) pan.cv.scrollLeft = pan.left - dx;
});
window.addEventListener('pointerup', () => {
  if (!pan) return;
  const { cv, moved } = pan;
  pan = null;
  cv.classList.remove('is-panning');
  if (!moved) return;
  // Swallow the click that ends this drag (if any) but never a later one: drop the guard after this event turn.
  const guard = (e) => { e.stopPropagation(); e.preventDefault(); };
  cv.addEventListener('click', guard, { capture: true, once: true });
  setTimeout(() => cv.removeEventListener('click', guard, { capture: true }), 0);
});
// scroll does not bubble: listen in the capture phase to remember each canvas's pan position.
standingsContainer.addEventListener('scroll', (ev) => {
  const cv = ev.target;
  if (cv && cv.dataset && cv.dataset.canvas && !isPhone()) bracketView.scroll[cv.dataset.canvas] = cv.scrollLeft;
}, true);
bracketMore.addEventListener('toggle', scheduleWires);
window.addEventListener('resize', scheduleWires);
if (document.fonts && document.fonts.ready) document.fonts.ready.then(scheduleWires);

// Hover a player anywhere → light up that player's rows in every round/column.
standingsContainer.addEventListener('mouseover', (ev) => {
  const row = ev.target.closest('.bm__row[data-entry]');
  const id = row ? row.dataset.entry : null;
  standingsContainer.querySelectorAll('.bm__row.is-tracked').forEach((el) => el.classList.remove('is-tracked'));
  if (id) standingsContainer.querySelectorAll(`.bm__row[data-entry="${id}"]`).forEach((el) => el.classList.add('is-tracked'));
});
// Whole card opens the match page (mouse or Enter/Space) — same target as the pairing list's buttons.
standingsContainer.addEventListener('click', (ev) => {
  const card = ev.target.closest('.bm[data-pairing]');
  if (card) goToMatch(card.dataset.pairing);
});
standingsContainer.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Enter' && ev.key !== ' ') return;
  const card = ev.target.closest('.bm[data-pairing]');
  if (card && ev.target === card) { ev.preventDefault(); goToMatch(card.dataset.pairing); }
});
// Keyboard focus on a card lights up the same player everywhere, like hover does.
standingsContainer.addEventListener('focusin', (ev) => {
  const card = ev.target.closest('.bm');
  standingsContainer.querySelectorAll('.bm__row.is-tracked').forEach((el) => el.classList.remove('is-tracked'));
  if (card && ev.target === card) card.querySelectorAll('.bm__row[data-entry]').forEach((r) => standingsContainer.querySelectorAll(`.bm__row[data-entry="${r.dataset.entry}"]`).forEach((el) => el.classList.add('is-tracked')));
});
standingsContainer.addEventListener('mouseleave', () => {
  standingsContainer.querySelectorAll('.bm__row.is-tracked').forEach((el) => el.classList.remove('is-tracked'));
});

function renderTeamOverview() {
  if (!teamPanelSlot) return;
  if (!tournament || tournament.format !== 'team') {
    teamPanelSlot.innerHTML = '';
    return;
  }

  ensureCaptainClubsLoaded();

  const boardCount = (tournament.ruleSet && tournament.ruleSet.boardCount) || 3;
  const teams = Array.isArray(tournament.teams) ? tournament.teams : [];
  const staffSlugs = new Set(captainState.staffClubs.map((c) => c.slug));

  if (tournament.status !== 'draft') {
    const liveTeams = computeLiveTeamStandings();
    if (liveTeams.length < 2) {
      teamPanelSlot.innerHTML = '';
      return;
    }
    const byOrder = [...liveTeams].sort((a, b) => (a.teamOrder || 0) - (b.teamOrder || 0));
    const [left, right] = byOrder;
    const isCompleted = tournament.status === 'completed';
    const tiedFirst = left.score === right.score;
    const rankPill = (tm) => {
      if (!isCompleted) return `<span class="team-rank-pill">${t('tdetail.team_rank', { n: tm.liveRank })}</span>`;
      if (tiedFirst) return `<span class="team-rank-pill">${t('tdetail.team_tied_first_n')}</span>`;
      return tm.liveRank === 1
        ? `<span class="team-rank-pill">${t('tdetail.team_champion_n')}</span>`
        : `<span class="team-rank-pill">${t('tdetail.team_runner_up_n')}</span>`;
    };
    teamPanelSlot.innerHTML = `
      <section class="team-overview" id="team-scoreboard">
        <div class="team-scoreboard">
          <div class="team-scoreboard__side">
            ${renderAvatarHtml(null, left.clubName, 'pav--md', { tag: left.clubTag, color: left.clubColor })}
            <div class="team-scoreboard__info">
              <a class="team-scoreboard__name" href="/c/${encodeURIComponent(left.clubSlug)}">${escapeHtml(left.clubName)}</a>
              <div class="team-scoreboard__meta">
                ${rankPill(left)}
                <span>${t('tdetail.team_wins', { n: left.wins })}</span>
                <span>${t('tdetail.team_draws', { n: left.draws })}</span>
                <span>${t('tdetail.team_losses', { n: left.losses })}</span>
              </div>
            </div>
          </div>
          <div class="team-scoreboard__center" aria-label="${t('tdetail.team_score_label')}">
            <span>${fmtScore(left.score)}</span>
            <span>:</span>
            <span>${fmtScore(right.score)}</span>
          </div>
          <div class="team-scoreboard__side team-scoreboard__side--right">
            <div class="team-scoreboard__info">
              <a class="team-scoreboard__name" href="/c/${encodeURIComponent(right.clubSlug)}">${escapeHtml(right.clubName)}</a>
              <div class="team-scoreboard__meta">
                ${rankPill(right)}
                <span>${t('tdetail.team_wins', { n: right.wins })}</span>
                <span>${t('tdetail.team_draws', { n: right.draws })}</span>
                <span>${t('tdetail.team_losses', { n: right.losses })}</span>
              </div>
            </div>
            ${renderAvatarHtml(null, right.clubName, 'pav--md', { tag: right.clubTag, color: right.clubColor })}
          </div>
        </div>
      </section>
    `;
    return;
  }

  // Draft: show registered club teams + captain roster selector
  const registeredBoxes = teams.length
    ? `<div class="team-grid">${teams.map((tm) => {
        const canUnreg = isOrganizer() || staffSlugs.has(tm.clubSlug);
        return `
          <div class="team-box" data-team-slug="${escapeAttr(tm.clubSlug)}">
            <div class="team-box__top">
              <div class="team-box__club">
                ${renderAvatarHtml(null, tm.clubName, 'pav--sm', { tag: tm.clubTag, color: tm.clubColor })}
                <a href="/c/${encodeURIComponent(tm.clubSlug)}">${escapeHtml(tm.clubName)}</a>
              </div>
              ${canUnreg ? `<button type="button" class="btn-secondary btn-secondary--danger" data-unregister-team="${escapeAttr(tm.clubSlug)}">${t('tdetail.team_withdraw')}</button>` : ''}
            </div>
            <div class="team-box__meta">
              <span>${t('tdetail.team_captain', { name: escapeHtml(tm.captainName || '—') })}</span>
              <span>${t('tdetail.team_boards_filled', { n: (tm.roster || []).length, total: boardCount })}</span>
            </div>
            <div class="team-roster-list">
              ${(tm.roster || []).map((r) => `
                <div class="team-roster-row">
                  <div class="team-roster-row__left">
                    <span class="team-roster-row__board">${t('tdetail.team_board', { n: r.boardNumber })}</span>
                    <span class="team-roster-row__name">${escapeHtml(r.displayName)}</span>
                  </div>
                  <div class="team-roster-row__meta">
                    <span>${r.ratingAtReg != null ? t('tdetail.team_rating', { n: r.ratingAtReg }) : t('tdetail.team_player_unrated')}</span>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        `;
      }).join('')}</div>`
    : `<p class="team-card__sub">${t('tdetail.team_none_registered')}</p>`;

  let builderHtml = '';
  const eligibleClubs = captainState.staffClubs.filter((c) => teams.length < 2 || teams.some((tm) => tm.clubSlug === c.slug));
  if (eligibleClubs.length > 0) {
    if (!eligibleClubs.some((c) => c.slug === captainState.selectedSlug)) {
      captainState.selectedSlug = eligibleClubs[0].slug;
    }
    ensureSelectedClubRosterLoaded();
    const slug = captainState.selectedSlug;
    const cat = (tournament.ruleSet && tournament.ruleSet.winningRule) || 'freestyle';
    const members = captainState.clubMembersBySlug.get(`${slug}|${cat}`);
    const picked = captainState.pickedBySlug.get(slug) || new Set();
    const q = captainState.search.trim().toLocaleLowerCase('vi');
    const filtered = Array.isArray(members)
      ? members.filter((m) => !q || `${m.username} ${m.displayName}`.toLocaleLowerCase('vi').includes(q))
      : [];
    const orderedPreview = Array.isArray(members)
      ? members.filter((m) => picked.has(m.username)).sort((a, b) =>
          (Number(b.rating != null) - Number(a.rating != null))
          || ((b.rating ?? 0) - (a.rating ?? 0))
          || a.username.localeCompare(b.username))
      : [];
    const existingForSlug = teams.some((tm) => tm.clubSlug === slug);

    builderHtml = `
      <div class="team-card" id="team-roster-builder">
        <div class="team-card__head">
          <div>
            <h3 class="team-card__title">${t('tdetail.team_builder_title')}</h3>
            <p class="team-card__sub">${t('tdetail.team_builder_sub', { n: boardCount })}</p>
          </div>
        </div>
        <div class="team-builder__controls">
          <div class="team-builder__field">
            <label for="team-club-select">${t('tdetail.team_club_label')}</label>
            <select id="team-club-select">
              ${eligibleClubs.map((c) => `<option value="${escapeAttr(c.slug)}" ${c.slug === slug ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('')}
            </select>
          </div>
          <div class="team-builder__field">
            <label for="team-member-search">${t('tdetail.team_search_label')}</label>
            <input type="search" id="team-member-search" value="${escapeAttr(captainState.search)}" placeholder="${t('tdetail.team_search_ph')}" />
          </div>
        </div>
        ${!Array.isArray(members)
          ? `<p class="team-card__sub">${t('tdetail.team_loading_members')}</p>`
          : `<div class="team-pick-list" id="team-member-list">
              ${filtered.map((m) => {
                const checked = picked.has(m.username);
                return `
                  <label class="team-pick-item${checked ? ' is-checked' : ''}">
                    <input type="checkbox" value="${escapeAttr(m.username)}" ${checked ? 'checked' : ''} />
                    ${renderAvatarHtml(m.avatarUrl, m.displayName, 'pav--sm')}
                    <span class="team-pick-item__body">
                      <span class="team-pick-item__name">${escapeHtml(m.displayName)}</span>
                      <span class="team-pick-item__sub">
                        <span>@${escapeHtml(m.username)}</span>
                        <span>${m.rating != null ? t('tdetail.team_rating', { n: m.rating }) : t('tdetail.team_player_unrated')}</span>
                      </span>
                    </span>
                  </label>
                `;
              }).join('')}
            </div>`}
        <div id="team-board-preview">
          <p class="team-card__sub">${t(orderedPreview.length ? 'tdetail.team_picked_order' : 'tdetail.team_picked', { n: orderedPreview.length, total: boardCount })}</p>
          ${orderedPreview.length ? `<div class="team-roster-list">
            ${orderedPreview.map((m, idx) => `
              <div class="team-roster-row">
                <div class="team-roster-row__left">
                  <span class="team-roster-row__board">${t('tdetail.team_board', { n: idx + 1 })}</span>
                  <span class="team-roster-row__name">${escapeHtml(m.displayName)}</span>
                </div>
                <div class="team-roster-row__meta">
                  <span>@${escapeHtml(m.username)}</span>
                  <span>${m.rating != null ? t('tdetail.team_rating', { n: m.rating }) : t('tdetail.team_player_unrated')}</span>
                </div>
              </div>
            `).join('')}
          </div>` : ''}
        </div>
        <div class="pairing-card__actions">
          <button type="button" class="btn btn-confirm" id="btn-submit-team-roster" ${orderedPreview.length !== boardCount ? 'disabled' : ''}>
            ${t(existingForSlug ? 'tdetail.team_update_roster' : 'tdetail.team_register_roster')}
          </button>
        </div>
      </div>
    `;
  }

  teamPanelSlot.innerHTML = `
    <section class="team-overview">
      <div class="team-card" id="team-registered-panel">
        <div class="team-card__head">
          <h3 class="team-card__title">${t('tdetail.team_registered_title', { n: teams.length })}</h3>
        </div>
        ${registeredBoxes}
      </div>
      ${builderHtml}
    </section>
  `;

  teamPanelSlot.querySelectorAll('[data-unregister-team]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const slugToDrop = btn.dataset.unregisterTeam;
      if (confirm(t('tdetail.team_withdraw_confirm'))) {
        client.emit('tournament:unregister_team', { tournamentId, clubSlug: slugToDrop });
      }
    });
  });

  const clubSel = document.getElementById('team-club-select');
  if (clubSel) {
    clubSel.addEventListener('change', () => {
      captainState.selectedSlug = clubSel.value;
      ensureSelectedClubRosterLoaded();
      renderTeamOverview();
    });
  }
  const searchInput = document.getElementById('team-member-search');
  if (searchInput) {
    searchInput.addEventListener('input', () => {
      captainState.search = searchInput.value;
      const caret = searchInput.selectionStart;
      renderTeamOverview();
      const fresh = document.getElementById('team-member-search');
      if (fresh) { fresh.focus(); try { fresh.setSelectionRange(caret, caret); } catch (_) { /* ignore */ } }
    });
  }
  const memberList = document.getElementById('team-member-list');
  if (memberList) {
    memberList.querySelectorAll('input[type="checkbox"]').forEach((box) => {
      box.addEventListener('change', () => {
        const slug = captainState.selectedSlug;
        if (!captainState.pickedBySlug.has(slug)) captainState.pickedBySlug.set(slug, new Set());
        const set = captainState.pickedBySlug.get(slug);
        if (box.checked) set.add(box.value);
        else set.delete(box.value);
        renderTeamOverview();
      });
    });
  }
  const submitBtn = document.getElementById('btn-submit-team-roster');
  if (submitBtn) {
    submitBtn.addEventListener('click', () => {
      const slug = captainState.selectedSlug;
      const set = captainState.pickedBySlug.get(slug) || new Set();
      client.emit('tournament:register_team', {
        tournamentId,
        clubSlug: slug,
        usernames: Array.from(set),
      });
    });
  }
}

function renderTeamStandings() {
  const liveTeams = computeLiveTeamStandings();
  if (liveTeams.length === 0) {
    standingsContainer.innerHTML = `<div class="empty-tournaments"><span class="room-list__empty-text">${t('tdetail.team_standings_empty')}</span></div>`;
    return;
  }
  const me = myEntry();
  const isCompleted = tournament.status === 'completed';
  const tiedFirst = liveTeams.length === 2 && liveTeams[0].score === liveTeams[1].score;
  const partialNotice = tournament.status === 'cancelled'
    ? `<div class="dispute-notice"><svg class="icon" style="font-size:18px;"><use href="assets/icons/phosphor-sprite.svg?v=1d6d0a18#ph-regular-warning"></use></svg><span>${t('tdetail.standings_partial_notice')}</span></div>`
    : '';

  standingsContainer.innerHTML = `
    ${partialNotice}
    <div class="team-table-wrap">
    <table class="standings-table" id="team-standings-table">
      <thead>
        <tr>
          <th>#</th>
          <th>${t('tdetail.team_th_club')}</th>
          <th style="text-align:right;">${t('tdetail.team_th_wins')}</th>
          <th style="text-align:right;">${t('tdetail.team_th_draws')}</th>
          <th style="text-align:right;">${t('tdetail.team_th_losses')}</th>
          <th style="text-align:right;">${t('tdetail.th_score')}</th>
        </tr>
      </thead>
      <tbody>
        ${liveTeams.map((tm) => {
          const isMyTeam = me && tm.roster.some((r) => r.entryId === me.entryId);
          const badge = isCompleted
            ? (tiedFirst
                ? `<span class="team-rank-pill">${t('tdetail.team_tied_first')}</span>`
                : (tm.liveRank === 1 ? `<span class="team-rank-pill">${t('tdetail.team_champion')}</span>` : ''))
            : '';
          return `
            <tr class="${isMyTeam ? 'is-me' : ''}">
              <td class="rank-cell">${tm.liveRank}</td>
              <td class="name-cell">
                <span class="pairing-card__side">
                  ${renderAvatarHtml(null, tm.clubName, 'pav--sm', { tag: tm.clubTag, color: tm.clubColor })}
                  <a href="/c/${encodeURIComponent(tm.clubSlug)}">${escapeHtml(tm.clubName)}</a>
                  ${badge}
                </span>
              </td>
              <td class="num-cell">${tm.wins}</td>
              <td class="num-cell">${tm.draws}</td>
              <td class="num-cell">${tm.losses}</td>
              <td class="num-cell"><strong>${fmtScore(tm.score)}</strong></td>
            </tr>
          `;
        }).join('')}
      </tbody>
    </table>
    </div>
    <div class="team-grid" id="team-boards-breakdown" style="margin-top:18px;">
      ${liveTeams.map((tm) => `
        <div class="team-box">
          <div class="team-box__top">
            <div class="team-box__club">
              ${renderAvatarHtml(null, tm.clubName, 'pav--sm', { tag: tm.clubTag, color: tm.clubColor })}
              <span>${escapeHtml(tm.clubName)}</span>
            </div>
            <span class="team-rank-pill">${t('tdetail.team_points', { n: fmtScore(tm.score) })}</span>
          </div>
          <div class="team-roster-list">
            ${tm.roster.map((r) => `
              <div class="team-roster-row${me && me.entryId === r.entryId ? ' is-me' : ''}">
                <div class="team-roster-row__left">
                  <span class="team-roster-row__board">${t('tdetail.team_board', { n: r.boardNumber })}</span>
                  <span class="team-roster-row__name">${escapeHtml(r.displayName)}</span>
                </div>
                <div class="team-roster-row__meta">
                  <span>${t('tdetail.team_wins', { n: r.wins })}</span><span>${t('tdetail.team_draws', { n: r.draws })}</span><span>${t('tdetail.team_losses', { n: r.losses })}</span>
                  <strong>${t('tdetail.team_points', { n: fmtScore(r.score) })}</strong>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      `).join('')}
    </div>
  `;
}

function renderStandings() {
  if (tournament.format === 'team') {
    renderTeamStandings();
    return;
  }

  if (tournament.format === 'double_elim') {
    renderBracketTree();
    return;
  }

  if (tournament.format === 'round_robin') {
    renderCrossTable();
    return;
  }

  const me = myEntry();
  const ranked = computeStandings();
  const marks = placeMarks(ranked);
  const partialNotice = tournament.status === 'cancelled'
    ? `<div class="dispute-notice"><svg class="icon" style="font-size:18px;"><use href="assets/icons/phosphor-sprite.svg?v=1d6d0a18#ph-regular-warning"></use></svg><span>${t('tdetail.standings_partial_notice')}</span></div>`
    : '';
  standingsContainer.innerHTML = `
    ${partialNotice}
    <div class="cross-table-wrap">
    <table class="standings-table">
      <thead>
        <tr>
          <th>#</th><th>${t('tdetail.th_player')}</th>
          <th style="text-align:right;">${t('tdetail.th_score')}</th>
          <th style="text-align:right;">${t('tdetail.th_buchholz')}</th>
          <th style="text-align:right;"><span class="tm4-th-full">${t('tdetail.th_sb')}</span><abbr class="tm4-th-short" title="${escapeAttr(t('tdetail.th_sb'))}">SB</abbr></th>
        </tr>
      </thead>
      <tbody>
        ${ranked.map((row) => `
          <tr class="${[me && row.id === me.entryId ? 'is-me' : '', marks.has(row.id) ? `is-${marks.get(row.id)}` : ''].filter(Boolean).join(' ')}">
            <td class="rank-cell tm4-num">${row.rank}</td>
            <td class="name-cell">${escapeHtml(entryName(row.id))}${placeMarkHtml(marks.get(row.id))}${tournament.entries.find((e) => e.entryId === row.id)?.withdrawn ? ` <span class="badge badge--withdrawn">${t('tdetail.withdrawn_tag')}</span>` : ''}</td>
            <td class="num-cell">${row.score.toFixed(1)}</td>
            <td class="num-cell">${row.buchholz.toFixed(1)}</td>
            <td class="num-cell">${row.sonnebornBerger.toFixed(1)}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
    </div>
    ${tournament.format === 'swiss' ? podiumHtml() + swissRoundsHtml() : ''}
  `;
}

// ── Games History (TODO.md #78) ─────────────────────────────────────────

let gamesHistory = null; // cached last-fetched list, re-rendered on langchange without refetching
let gamesPagination = null; // cached last-fetched pagination, re-rendered on langchange without refetching
let currentGamesPage = 1;

// #471: GameEngine writes 'win' (five in a row) and 'agreement' (draw); the older names stay for legacy rows.
const GAME_REASON_KEY = {
  win: 'history.reason_normal',
  agreement: 'history.reason_draw_agreement',
  normal: 'history.reason_normal',
  resign: 'game.btn_resign',
  timeout: 'history.reason_timeout',
  draw_agreement: 'history.reason_draw_agreement',
  board_full: 'history.reason_board_full',
};

/** #541: outcome and reason apart, so the row shows them on two deliberate lines (not a wrapped "A — B" string). */
function gameResultParts(g) {
  const reason = GAME_REASON_KEY[g.reason] ? t(GAME_REASON_KEY[g.reason]) : (g.reason || '');
  if (!g.winner || g.winner === 'draw') return { main: t('history.result_draw'), reason };
  const name = g.winner === 'BLACK' ? g.black_player_name : g.white_player_name;
  return { main: t('history.x_won', { name }), reason };
}

function gameResultHtml(g) {
  const { main, reason } = gameResultParts(g);
  return `<span class="tm4-games__out">${escapeHtml(main)}</span>${reason ? `<span class="tm4-games__why">${escapeHtml(reason)}</span>` : ''}`;
}

function gameMatchLabel(g) {
  const pairing = pairingsById.get(g.pairing_id);
  if (!pairing) return '—';
  return tournament.format === 'double_elim'
    ? (pairing.bracketMatchId || '—')
    : (pairing.roundIndex != null ? `${t('tdetail.round_word')} ${pairing.roundIndex}` : '—');
}

async function loadGamesHistory(page = 1) {
  gamesContainer.innerHTML = `<div class="empty-tournaments"><span class="room-list__empty-text">${t('history.loading')}</span></div>`;
  try {
    const res = await fetch(`/api/tournaments/${encodeURIComponent(tournamentId)}/games?page=${page}&limit=20`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'load failed');
    currentGamesPage = page;
    gamesHistory = data.games;
    gamesPagination = data.pagination;
    renderGamesHistory();
  } catch (err) {
    gamesContainer.innerHTML = `<div class="empty-tournaments"><span class="room-list__empty-text">${t('tdetail.games_load_error')}</span></div>`;
  }
}

function renderGamesHistory() {
  if (!gamesHistory) return;
  if (gamesHistory.length === 0) {
    gamesContainer.innerHTML = `
      <div class="empty-tournaments">
        <span class="room-list__empty-text">${t('tdetail.games_empty')}</span>
      </div>
    `;
    return;
  }

  // #541: one table; at <= 860px CSS lays each <tr> out as a list row (label + time, players, result + Xem lại).
  gamesContainer.innerHTML = `
    <table class="tm4-games">
      <thead>
        <tr>
          <th scope="col">${t('tdetail.games_th_match')}</th>
          <th scope="col">${t('tdetail.games_th_players')}</th>
          <th scope="col">${t('tdetail.games_th_result')}</th>
          <th scope="col">${t('tdetail.games_th_ended')}</th>
          <th scope="col"><span class="sr-only">${t('tdetail.games_btn_replay')}</span></th>
        </tr>
      </thead>
      <tbody>
        ${gamesHistory.map((g) => `
          <tr class="tm4-games__row">
            <td class="tm4-games__match">${escapeHtml(gameMatchLabel(g))}</td>
            <td class="tm4-games__players"><span class="tm4-name">${escapeHtml(g.black_player_name)}</span> <span class="tm4-games__vs">vs</span> <span class="tm4-name">${escapeHtml(g.white_player_name)}</span></td>
            <td class="tm4-games__result">${gameResultHtml(g)}</td>
            <td class="tm4-games__time tm4-num">${escapeHtml(formatDateTime(g.ended_at))}</td>
            <td class="tm4-games__act"><a class="tm4-games__replay" href="/replay/${encodeURIComponent(g.id)}?source=tournament">${t('tdetail.games_btn_replay')}</a></td>
          </tr>
        `).join('')}
      </tbody>
    </table>
    <nav class="tm4-pages" id="games-pagination" aria-label="${escapeAttr(t('tdetail.games_pages_aria'))}"></nav>
  `;
  renderGamesPagination();
}

function renderGamesPagination() {
  const el = document.getElementById('games-pagination');
  if (!el || !gamesPagination) return;
  const p = gamesPagination;
  if (p.totalPages <= 1) { el.innerHTML = ''; return; }

  // #541: current page = ink outline + aria-current (not a filled button); the gap is text, not a dead button.
  let html = `<button type="button" class="tm4-pages__step" data-page="${p.page - 1}" aria-label="${escapeAttr(t('tdetail.games_prev'))}" ${p.page <= 1 ? 'disabled' : ''}>‹</button>`;
  for (let i = 1; i <= p.totalPages; i++) {
    if (p.totalPages > 7 && Math.abs(i - p.page) > 2 && i !== 1 && i !== p.totalPages) {
      if (i === 2 || i === p.totalPages - 1) html += '<span class="tm4-pages__gap" aria-hidden="true">…</span>';
      continue;
    }
    html += i === p.page
      ? `<button type="button" class="tm4-num" data-page="${i}" aria-current="page">${i}</button>`
      : `<button type="button" class="tm4-num" data-page="${i}">${i}</button>`;
  }
  html += `<button type="button" class="tm4-pages__step" data-page="${p.page + 1}" aria-label="${escapeAttr(t('tdetail.games_next'))}" ${p.page >= p.totalPages ? 'disabled' : ''}>›</button>`;
  el.innerHTML = html;

  el.querySelectorAll('button[data-page]:not([disabled]):not([aria-current])').forEach((btn) => {
    btn.addEventListener('click', () => loadGamesHistory(parseInt(btn.dataset.page, 10)));
  });
}

// ── Render orchestration ─────────────────────────────────────────────────

function renderAll() {
  if (!tournament) return;
  settleRegistration();
  renderHeader();
  renderActionBanner();
  renderPrimary();
  renderTeamOverview();
  renderLiveGames();
  renderPath();
  renderAround();
  renderSections();
  renderPairings();
  renderStandings();
  renderRules();
  renderEntrants();
}

window.addEventListener('langchange', () => {
  renderAll();
  if (gamesHistory) renderGamesHistory();
});
