'use strict';

/**
 * tournaments.js — "Giải đấu" (Tournaments) screen of index.html.
 *
 * #539 M4 "Hành trình" (DESIGN.md › Tournaments, features/tournaments-redesign/mockups/m4-hanh-trinh.html):
 * one reading column, me first.
 *   1. #t-next   — my most urgent tournament match (GET /api/home → myMatches) with its one primary action.
 *                  Sẵn sàng / Báo giờ hand over to tournament.html (?ready= / ?report=), which owns the
 *                  check-in + auto-enter flow (checkAutoEnterMatch); this page is not in the tournament room.
 *   2. #t-mine   — tournaments I entered or organize, not finished.
 *   3. #t-open   — open for registration, grouped by start day (#538 fields), one-tap Đăng ký + undo toast.
 *   4. #t-running / #t-done — collapsed: running (live match count from live_matches:list), finished (champion).
 * Organizer Start / Cancel live in the detail page's Quản lý menu.
 * Plus the create-tournament modal → tournament:create.
 *
 * Reuses the SAME SocketClient instance as lobby.js (imported, not a second connection).
 */

import { client, setHeroTournamentCount } from './lobby.js?v=d5db7da1';

// ---------------------------------------------------------------------------
// Element refs
// ---------------------------------------------------------------------------
const panelEl       = document.getElementById('panel-tournaments');
const emptyEl       = document.getElementById('tournament-list');
const nextEl        = document.getElementById('t-next');
const noMatchEl     = document.getElementById('t-nomatch');
const mineSec       = document.getElementById('t-mine');
const mineList      = document.getElementById('t-mine-list');
const openSec       = document.getElementById('t-open');
const openList      = document.getElementById('t-open-list');
const runningEl     = document.getElementById('t-running');
const runningList   = document.getElementById('t-running-list');
const runningN      = document.getElementById('t-running-n');
const doneEl        = document.getElementById('t-done');
const doneList      = document.getElementById('t-done-list');
const doneN         = document.getElementById('t-done-n');
const toastEl       = document.getElementById('t-toast');
const toastText     = document.getElementById('t-toast-text');
const toastUndo     = document.getElementById('t-toast-undo');
const btnCreateTournament = document.getElementById('btn-create-tournament');
const modalOverlay  = document.getElementById('modal-create-tournament');
const modalClose    = document.getElementById('modal-tournament-close');
const modalCancel   = document.getElementById('modal-tournament-cancel');
const modalConfirm  = document.getElementById('modal-tournament-confirm');

const escapeAttr = (str) => globalThis.EscapeUtils.escapeAttr(str);
const SPRITE = 'assets/icons/phosphor-sprite.svg?v=1d6d0a18';
const icon = (id, cls = '') => `<svg class="icon${cls ? ' ' + cls : ''}" aria-hidden="true"><use href="${SPRITE}#ph-regular-${id}"></use></svg>`;

// Live view of the session identity (TODO.md #68): getters, because `session:me` lands after this module runs.
const currentUser = {
  get signedIn()    { return !!window.GvnSession.getUser(); },
  get userId()      { const u = window.GvnSession.getUser(); return u ? u.userId : null; },
  get isGuest()     { const u = window.GvnSession.getUser(); return !!(u && u.isGuest); },
};

let tournamentMap = new Map(); // tournamentId → summary (TournamentManager.listTournaments)
let liveByTournament = new Map(); // tournamentId → live match count (live_matches:list)
let myMatches = null;            // GET /api/home → myMatches; null = not loaded
let firstPaint = true;           // list-enter animation runs on the first render only (DESIGN.md › Motion)

// ---------------------------------------------------------------------------
// Socket subscriptions
// ---------------------------------------------------------------------------
client.emit('tournament:subscribe');
client.emit('live_matches:subscribe');

// B228: re-subscribe both lists after a reconnect (new server socket, no rooms). The disconnect gate
// keeps the first connect from doubling the load-time emits.
let tournamentsDropped = false;
client.on('disconnect', () => { tournamentsDropped = true; });
client.on('connect', () => {
  if (!tournamentsDropped) return;
  tournamentsDropped = false;
  client.emit('tournament:subscribe');
  client.emit('live_matches:subscribe');
});

client.on('tournament:list', (data) => {
  tournamentMap = new Map((data.tournaments || []).map((x) => [x.tournamentId, x]));
  settlePending();
  renderTournamentList();
});

client.on('tournament:list_patch', (data) => {
  let touchesMe = false;
  for (const tournamentId of data.removed || []) tournamentMap.delete(tournamentId);
  for (const x of data.upserts || []) {
    const prev = tournamentMap.get(x.tournamentId);
    if (prev && prev.status !== x.status && isEntered(x)) touchesMe = true; // started / finished: my matches changed
    tournamentMap.set(x.tournamentId, x);
  }
  settlePending();
  renderTournamentList();
  if (touchesMe) scheduleMatchesReload();
});

client.on('tournament:error', (data) => {
  const key = data.code ? 'err.' + data.code.toLowerCase() : '';
  const msg = key && t(key) !== key ? t(key) : (data.message || key);
  // A pending one-tap register / undo failed: the toast says why and the button comes back.
  pending.clear();
  showToast(msg, null);
  renderTournamentList();
});

client.on('live_matches:list', (data) => {
  liveByTournament = new Map();
  for (const m of data.matches || []) liveByTournament.set(m.tournamentId, (liveByTournament.get(m.tournamentId) || 0) + 1);
  renderTournamentList();
});

// ---------------------------------------------------------------------------
// My next match (GET /api/home → myMatches). Loaded when the screen is shown, refreshed when one of my
// tournaments changes status; the countdown line re-renders every 30 s while it is on screen.
// ---------------------------------------------------------------------------
const ACTIONABLE = ['InProgress', 'Ready', 'Reported', 'Negotiating', 'Paired'];

/** The one match the hero shows: in progress first, then the earliest agreed time, then reported, then the nearest deadline. */
function pickNextMatch(matches) {
  const rank = { InProgress: 0, Ready: 1, Reported: 2, Negotiating: 3, Paired: 3 };
  const when = (m) => Date.parse(m.state === 'Ready' ? m.agreedTime : m.deadline) || Infinity;
  return (matches || [])
    .filter((m) => ACTIONABLE.includes(m.state))
    .sort((a, b) => rank[a.state] - rank[b.state] || when(a) - when(b))[0] || null;
}

let matchesLoading = false;
function loadMyMatches() {
  if (!currentUser.signedIn || currentUser.isGuest || matchesLoading) {
    if (!currentUser.signedIn || currentUser.isGuest) { myMatches = []; renderNext(); }
    return;
  }
  matchesLoading = true;
  const init = { credentials: 'same-origin' };
  // api-early.js may already have /api/home in flight when the page opens on this screen (#263).
  (window.GvnEarly ? window.GvnEarly.fetch('/api/home', init) : fetch('/api/home', init))
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => { if (d) myMatches = d.myMatches || []; })
    .catch(() => { /* keep the last known matches */ })
    .finally(() => { matchesLoading = false; renderNext(); renderTournamentList(); });
}

let reloadTimer = null;
function scheduleMatchesReload() {
  clearTimeout(reloadTimer);
  reloadTimer = setTimeout(loadMyMatches, 800);
}

const screenOn = () => !!panelEl && panelEl.classList.contains('is-active') && !document.hidden;
if (panelEl && typeof MutationObserver === 'function') {
  let wasOn = false;
  const sync = () => { const on = screenOn(); if (on && !wasOn) loadMyMatches(); wasOn = on; };
  new MutationObserver(sync).observe(panelEl, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('visibilitychange', sync);
  sync();
}
setInterval(() => { if (screenOn() && nextEl && !nextEl.hidden) renderNext(); }, 30_000);

// Shared with the detail page (one source, #539): js/tournament-labels.js, a classic script before this module.
const { whenLabel, leftLabel, timeControlLabel, dayParts, hasTime, localDayKey, timeLabel } = globalThis.TournamentLabels;

function avatarHtml(name) {
  if (window.PlatformShell && typeof window.PlatformShell.avatar === 'function') {
    return window.PlatformShell.avatar(null, name || '—', 'pav--md').outerHTML;
  }
  return `<span class="pav pav--md" aria-hidden="true">${escapeHtml(String(name || '?').slice(0, 2).toUpperCase())}</span>`;
}

function renderNext() {
  if (!nextEl) return;
  const member = currentUser.signedIn && !currentUser.isGuest;
  const m = member && myMatches ? pickNextMatch(myMatches) : null;
  if (!m) {
    nextEl.hidden = true;
    nextEl.innerHTML = '';
    if (noMatchEl) noMatchEl.hidden = !(member && myMatches);
    return;
  }
  if (noMatchEl) noMatchEl.hidden = true;
  const detail = `tournament.html?id=${encodeURIComponent(m.tournamentId)}`;
  let head, sub, primary, href, intent = '';
  let pathLink = true;
  if (m.state === 'InProgress') {
    head = t('tournaments.next_live'); sub = '';
    primary = t('tdetail.btn_enter_match');
    href = `tournament-match.html?tournamentId=${encodeURIComponent(m.tournamentId)}&pairingId=${encodeURIComponent(m.pairingId)}`;
  } else if (m.state === 'Ready') {
    head = whenLabel(m.agreedTime) || t('tournaments.next_ready');
    sub = leftLabel(m.agreedTime) || t('tournaments.next_due');
    primary = t('tdetail.btn_ready');
    href = `${detail}&ready=${encodeURIComponent(m.pairingId)}`;
    intent = ` data-ready-intent="${escapeAttr(m.pairingId)}" data-tournament-id="${escapeAttr(m.tournamentId)}"`;
    if (m.autoQueue) { head = t('tdetail.auto_assigned'); sub = ''; } // #561: assigned now, no appointment
  } else if (m.autoQueue) {
    // #561: auto-queue — nothing to report; the server assigns it when both players are free.
    head = t('tdetail.auto_waiting'); sub = '';
    primary = t('tournaments.next_path');
    href = detail;
    pathLink = false;
  } else if (m.state === 'Reported') {
    head = t('tournaments.next_reported');
    sub = m.deadline ? t('tournaments.next_deadline', { left: leftLabel(m.deadline) || t('tdetail.deadline_overdue') }) : '';
    primary = t('tournaments.next_view_time');
    href = `${detail}&pairing=${encodeURIComponent(m.pairingId)}`;
  } else {
    head = t('tournaments.next_unscheduled');
    sub = m.deadline ? t('tournaments.next_deadline', { left: leftLabel(m.deadline) || t('tdetail.deadline_overdue') }) : '';
    primary = t('tdetail.btn_report');
    href = `${detail}&report=${encodeURIComponent(m.pairingId)}`;
  }
  nextEl.innerHTML = `
    <div class="tm4-now">
      <div class="tm4-now__when"><span class="tm4-mine">${icon('sword')}${escapeHtml(head)}</span>${sub ? `<span class="tm4-sub">${escapeHtml(sub)}</span>` : ''}</div>
      <div class="tm4-now__vs">${avatarHtml(m.opponent)}<div class="tm4-now__who"><b class="tm4-name">${escapeHtml(t('tournaments.next_vs', { name: m.opponent }))}</b><span class="tm4-sub tm4-name">${escapeHtml(m.tournamentName)}</span></div></div>
      <div class="tm4-cta"><a class="tm4-btn tm4-btn--primary tm4-btn--lg" href="${escapeAttr(href)}" data-next-primary${intent}>${escapeHtml(primary)}</a>${pathLink ? `<a class="tm4-quiet" href="${escapeAttr(detail)}">${escapeHtml(t('tournaments.next_path'))}</a>` : ''}</div>
    </div>`;
  nextEl.hidden = false;
}

// #542: the ?ready= link alone only focuses Sẵn sàng on the detail page; this real click stores the
// same-origin intent (read + cleared there, ≤ 30 s) that keeps the hero one-tap.
if (nextEl) nextEl.addEventListener('click', (ev) => {
  const a = ev.target.closest('[data-ready-intent]');
  if (!a) return;
  try {
    sessionStorage.setItem('gvn_tournament_ready_intent', JSON.stringify({ tournamentId: a.dataset.tournamentId, pairingId: a.dataset.readyIntent, ts: Date.now() }));
  } catch (_) { /* storage blocked: the detail page falls back to focusing the button */ }
});

// ---------------------------------------------------------------------------
// One-tap register + undo toast (planning.md decision 3: no confirm, ~5 s undo).
// The toast confirms only once the list shows me entered (the server's own answer), never optimistically.
// ---------------------------------------------------------------------------
const pending = new Map(); // tournamentId → 'register' | 'unregister'
let pendingTimer = null;

// Keyboard users keep their place (WCAG 2.4.3 / 2.2.1): a re-render puts focus back on the same control,
// and a keyboard-made registration moves focus onto Hoàn tác so the undo window is reachable in time.
let keyboardMode = false;
document.addEventListener('keydown', (e) => { if (e.key === 'Tab' || e.key === 'Enter' || e.key === ' ') keyboardMode = true; }, true);
document.addEventListener('pointerdown', () => { keyboardMode = false; }, true);
let focusAfterRender = null; // 'undo' | { id, action } — set by settlePending for the next render

function focusKey() {
  const a = document.activeElement;
  if (!a || !panelEl || !panelEl.contains(a)) return null;
  const item = a.closest('.tm4-item[data-tournament-id]');
  return item ? { id: item.dataset.tournamentId, action: a.dataset.action || null } : null;
}

function restoreFocus(k) {
  if (!k) return;
  const item = Array.from(panelEl.querySelectorAll('.tm4-item')).find((n) => n.dataset.tournamentId === k.id);
  if (!item) return;
  const el = (k.action && item.querySelector(`[data-action="${k.action}"]`)) || item.querySelector('.tm4-item__link');
  if (el && document.activeElement !== el) el.focus({ preventScroll: true });
}

function isEntered(x) { return !!currentUser.userId && (x.entryUserIds || []).includes(currentUser.userId); }
function isOrganizerOf(x) { return !!currentUser.userId && x.organizerId === currentUser.userId; }

function register(tournamentId) {
  // #561: the auto-queue tradeoff is accepted before a one-tap register too.
  const x = tournamentMap.get(tournamentId);
  if (x && x.playMode === 'autoQueue' && !window.confirm(t('tdetail.auto_register_confirm'))) return;
  pending.set(tournamentId, 'register');
  client.emit('tournament:register', { tournamentId });
  armPendingTimeout();
  renderTournamentList();
}

function undoRegister(tournamentId) {
  hideToast();
  pending.set(tournamentId, 'unregister');
  client.emit('tournament:unregister', { tournamentId });
  armPendingTimeout();
}

// No answer within 10 s (dropped socket): give the button back rather than spin forever.
function armPendingTimeout() {
  clearTimeout(pendingTimer);
  pendingTimer = setTimeout(() => { if (pending.size) { pending.clear(); renderTournamentList(); } }, 10_000);
}

/** Resolve pending register/unregister calls against the list the server just sent. */
function settlePending() {
  for (const [id, action] of pending) {
    const x = tournamentMap.get(id);
    if (!x) { pending.delete(id); continue; }
    if (action === 'register' && isEntered(x)) {
      pending.delete(id);
      showToast(t('tournaments.toast_registered', { name: x.name }), id);
      if (keyboardMode) focusAfterRender = 'undo';
    } else if (action === 'unregister' && !isEntered(x)) {
      pending.delete(id);
      showToast(t('tournaments.toast_unregistered', { name: x.name }), null);
      if (keyboardMode) focusAfterRender = { id, action: 'register' };
    }
  }
}

const TOAST_MS = 5000;
let toastTimer = null;
let toastLeft = 0;
let toastStarted = 0;
let toastUndoId = null;

function showToast(text, undoTournamentId) {
  if (!toastEl) return;
  toastText.textContent = text;
  toastUndoId = undoTournamentId;
  toastUndo.hidden = !undoTournamentId;
  toastEl.hidden = false;
  toastEl.classList.remove('is-in'); void toastEl.offsetWidth; toastEl.classList.add('is-in');
  toastLeft = TOAST_MS;
  runToastTimer();
}
function runToastTimer() {
  clearTimeout(toastTimer);
  toastStarted = Date.now();
  toastTimer = setTimeout(hideToast, toastLeft);
}
function hideToast() {
  clearTimeout(toastTimer);
  if (toastEl) toastEl.hidden = true;
  toastUndoId = null;
}
if (toastEl) {
  // WCAG 2.2.1: the undo window pauses while the pointer or focus is on the toast.
  const pause = () => { if (toastEl.hidden) return; clearTimeout(toastTimer); toastLeft = Math.max(1000, toastLeft - (Date.now() - toastStarted)); };
  const resume = () => { if (!toastEl.hidden && !toastEl.matches(':hover') && !toastEl.contains(document.activeElement)) runToastTimer(); };
  toastEl.addEventListener('pointerenter', pause);
  toastEl.addEventListener('pointerleave', resume);
  toastEl.addEventListener('focusin', pause);
  toastEl.addEventListener('focusout', () => setTimeout(resume, 0));
  toastUndo.addEventListener('click', () => { if (toastUndoId) undoRegister(toastUndoId); });
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

function formatLabel(format) {
  if (format === 'swiss') return t('tournaments.format_swiss');
  if (format === 'round_robin') return t('tournaments.format_round_robin');
  if (format === 'double_elim') return t('tournaments.format_double_elim_short');
  if (format === 'team') return t('tournaments.format_team');
  return format;
}

/** Group summaries by start day (local day for ISO timestamps), earliest first; undated ones last. */
function groupByDay(list) {
  const days = new Map();
  for (const x of list) {
    const key = localDayKey(x.startsAt);
    if (!days.has(key)) days.set(key, []);
    days.get(key).push(x);
  }
  return Array.from(days.entries())
    .sort(([a], [b]) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b)))
    .map(([day, items]) => ({
      day,
      items: items.sort((a, b) => {
        const ta = hasTime(a.startsAt) ? Date.parse(a.startsAt) : Infinity;
        const tb = hasTime(b.startsAt) ? Date.parse(b.startsAt) : Infinity;
        return ta !== tb ? ta - tb : a.name.localeCompare(b.name);
      }),
    }));
}

/** Split the list into the M4 sections. */
function sectionize(list, userId) {
  const mine = [], open = [], running = [], done = [];
  for (const x of list) {
    const me = !!userId && ((x.entryUserIds || []).includes(userId) || x.organizerId === userId);
    if (x.status === 'completed' || x.status === 'cancelled') done.push(x);
    else if (me) mine.push(x);
    else if (x.status === 'draft') open.push(x);
    else if (x.status === 'active') running.push(x);
  }
  done.sort((a, b) => String(b.endsAt || b.startsAt || '').localeCompare(String(a.endsAt || a.startsAt || '')));
  running.sort((a, b) => (liveByTournament.get(b.tournamentId) || 0) - (liveByTournament.get(a.tournamentId) || 0) || a.name.localeCompare(b.name));
  return { mine, open, running, done };
}

function playersFact(x) {
  if (x.format === 'team') return `<span>${escapeHtml(t('tournaments.teams_count', { n: x.teamCount || 0 }))}</span>`;
  const n = x.maxPlayers ? `${x.playerCount}/${x.maxPlayers}` : String(x.playerCount);
  return `<span class="tm4-num"><b>${n}</b> ${escapeHtml(t('tournaments.players_suffix'))}</span>`;
}

function startTimeFact(x) {
  if (x.status !== 'draft' || !hasTime(x.startsAt)) return '';
  const hm = timeLabel(x.startsAt);
  const left = leftLabel(x.startsAt);
  return `<span class="tm4-num"><b>${escapeHtml(hm)}</b>${left ? ` · ${escapeHtml(left)}` : ''}</span>`;
}

function factsHtml(x, extra = '') {
  const tc = timeControlLabel(x);
  const st = startTimeFact(x);
  return `<div class="tm4-facts">${st}<span><b>${escapeHtml(formatLabel(x.format))}</b></span>${tc ? `<span class="tm4-num"><b>${escapeHtml(tc)}</b></span>` : ''}${playersFact(x)}${extra}</div>`;
}

function liveFact(x) {
  const n = liveByTournament.get(x.tournamentId) || 0;
  return n ? `<span class="tm4-live">${icon('broadcast')}${escapeHtml(t('tournaments.live_count', { n }))}</span>` : '';
}

const detailHref = (x) => `tournament.html?id=${encodeURIComponent(x.tournamentId)}`;

/** Right-hand side of an open (not mine) row: one-tap Đăng ký, team roster link, or why it is closed. */
function openAction(x, isFirstPrimary) {
  if (x.format === 'team') {
    return x.registrationOpen !== false
      ? `<a class="tm4-btn tm4-btn--tonal" href="${escapeAttr(detailHref(x))}">${escapeHtml(t('tournaments.btn_choose_roster'))}</a>`
      : `<span class="tm4-sub">${escapeHtml(t('tournaments.status_full'))}</span>`;
  }
  if (x.registrationOpen === false) {
    const full = x.maxPlayers && x.playerCount >= x.maxPlayers;
    return `<span class="tm4-sub">${escapeHtml(t(full ? 'tournaments.status_full' : 'tournaments.status_reg_closed'))}</span>`;
  }
  if (!currentUser.signedIn) return '';
  if (currentUser.isGuest) return `<span class="tm4-sub">${escapeHtml(t('tournaments.guest_login_to_register'))}</span>`;
  const busy = pending.get(x.tournamentId) === 'register';
  return `<button class="tm4-btn ${isFirstPrimary ? 'tm4-btn--primary' : 'tm4-btn--tonal'}" type="button" data-action="register" data-tournament-id="${escapeAttr(x.tournamentId)}"${busy ? ' aria-disabled="true" aria-busy="true"' : ''}>${escapeHtml(t('tournaments.btn_register'))}</button>`;
}

function mineStatus(x) {
  if (x.status === 'active') return `<span class="tm4-mine">${icon('sword')}${escapeHtml(t('tournaments.filter_active'))}</span>`;
  if (isOrganizerOf(x)) return `<span class="tm4-mine">${icon('crown-simple')}${escapeHtml(t('tournaments.status_organizer_short'))}</span>`;
  return `<span class="tm4-mine">${icon('check-circle')}${escapeHtml(t('tournaments.status_registered'))}</span>`;
}

function itemHtml(x, right, extraFacts = '') {
  return `<div class="tm4-item" data-tournament-id="${escapeAttr(x.tournamentId)}">
      <div class="tm4-item__t"><h3><a class="tm4-item__link" href="${escapeAttr(detailHref(x))}">${escapeHtml(x.name)}</a></h3>${right}</div>
      ${factsHtml(x, extraFacts)}
    </div>`;
}

function daysHtml(list, rightOf, extraOf = () => '') {
  return groupByDay(list).map(({ day, items }, i) => {
    const p = dayParts(day);
    const label = p
      ? `<div class="tm4-day__d tm4-num">${p.date}<span>${escapeHtml(p.weekday)}</span></div>`
      : `<div class="tm4-day__d">${escapeHtml(t('tournaments.no_date'))}</div>`;
    return `<div class="tm4-day" style="--i:${Math.min(i, 7)}">${label}<div class="tm4-day__items">${items.map((x) => itemHtml(x, rightOf(x), extraOf(x))).join('')}</div></div>`;
  }).join('');
}

function renderTournamentList() {
  if (!panelEl) return;
  const keep = focusKey();
  setHeroTournamentCount(tournamentMap.size);
  const { mine, open, running, done } = sectionize(Array.from(tournamentMap.values()), currentUser.userId);

  emptyEl.hidden = tournamentMap.size > 0;

  mineSec.hidden = mine.length === 0;
  mineList.innerHTML = daysHtml(mine, mineStatus, liveFact);

  // One filled button per view: the first Đăng ký is primary only when no next match owns the screen.
  const heroOwnsPrimary = !!(nextEl && !nextEl.hidden);
  let primaryLeft = heroOwnsPrimary ? 0 : 1;
  openSec.hidden = open.length === 0;
  openList.innerHTML = daysHtml(open, (x) => {
    const canPrimary = primaryLeft > 0 && x.format !== 'team' && x.registrationOpen !== false && currentUser.signedIn && !currentUser.isGuest;
    if (canPrimary) primaryLeft--;
    return openAction(x, canPrimary);
  });
  openList.classList.toggle('tm4-enter', firstPaint && open.length > 0);
  if (tournamentMap.size) firstPaint = false;

  runningEl.hidden = running.length === 0;
  runningN.textContent = t('tournaments.n_tournaments', { n: running.length });
  runningList.innerHTML = running.map((x) => itemHtml(x, '', liveFact(x))).join('');

  doneEl.hidden = done.length === 0;
  doneN.textContent = t('tournaments.n_tournaments', { n: done.length });
  doneList.innerHTML = done.map((x) => {
    const right = x.status === 'cancelled'
      ? `<span class="tm4-sub">${escapeHtml(t('tournaments.status_cancelled'))}</span>`
      : (x.champion ? `<span class="tm4-champ">${icon('trophy')}<span class="tm4-name">${escapeHtml(x.champion.name)}</span></span>` : '');
    return itemHtml(x, right);
  }).join('');

  const want = focusAfterRender;
  focusAfterRender = null;
  if (want === 'undo' && toastUndo && !toastUndo.hidden) toastUndo.focus();
  else restoreFocus(want && want !== 'undo' ? want : keep);
}

panelEl && panelEl.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-action="register"]');
  if (!btn || btn.getAttribute('aria-disabled') === 'true') return; // aria-disabled, not disabled: focus stays on it
  e.preventDefault();
  register(btn.dataset.tournamentId);
});

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str == null ? '' : String(str);
  return div.innerHTML;
}

window.addEventListener('langchange', () => { renderNext(); renderTournamentList(); });

// ---------------------------------------------------------------------------
// Create Tournament Modal
// ---------------------------------------------------------------------------

// Set when the club page sent us here (TODO.md #200 slice 4); the server re-checks staff rights.
let pendingClubSlug = null;
const clubNote = document.getElementById('tournament-club-note');

function openCreateModal() {
  modalOverlay.classList.add('visible');
}
function closeCreateModal() {
  modalOverlay.classList.remove('visible');
  pendingClubSlug = null;
  if (clubNote) clubNote.hidden = true;
}

try {
  const slug = sessionStorage.getItem('gvn_club_tournament');
  sessionStorage.removeItem('gvn_club_tournament');
  if (slug) {
    pendingClubSlug = slug;
    if (clubNote) { clubNote.textContent = t('tournaments.club_note', { slug }); clubNote.hidden = false; }
    openCreateModal();
  }
} catch (_) { /* storage blocked — plain create flow */ }

btnCreateTournament.addEventListener('click', openCreateModal);
modalClose.addEventListener('click', closeCreateModal);
modalCancel.addEventListener('click', closeCreateModal);
modalOverlay.addEventListener('click', (e) => {
  if (e.target === modalOverlay) closeCreateModal();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && modalOverlay.classList.contains('visible')) closeCreateModal();
});

// #544: every choice in the create form is a <select>, read by name (same as the create-room modal).
const tPick = (name) => (document.querySelector(`select[name="${name}"]`) || {}).value;

function readTournamentFormat() {
  return tPick('tFormat') || 'swiss';
}

function readStartsAtValue() {
  const startDate = (document.getElementById('t-starts-at') || {}).value || '';
  const startTime = (document.getElementById('t-starts-at-time') || {}).value || '';
  if (!startDate) return { startDate: '', startTime, startsAt: null };
  if (startTime) {
    const d = new Date(`${startDate}T${startTime}`);
    return { startDate, startTime, startsAt: isNaN(d.getTime()) ? null : d.toISOString() };
  }
  return { startDate, startTime: '', startsAt: startDate };
}

function readTournamentRuleSet() {
  const boardSize = parseInt(tPick('tBoardSize'), 10);
  const timerMode = tPick('tTimerMode') || 'per_move';
  const timerSeconds = parseInt(document.getElementById('t-timer-seconds').value, 10) || 60;
  const timerIncrementSeconds = timerMode === 'blitz'
    ? (parseInt(document.getElementById('t-timer-increment').value, 10) || 0)
    : 0;
  const winningRule = tPick('tWinRule') || 'freestyle';
  const openRule    = tPick('tOpenRule');
  const ruleSwap2   = openRule === 'swap2';
  // Renju Taraguchi-10 / Yamaguchi (#427): Renju on 15x15 only (the server drops it otherwise).
  const openingRule = (openRule === 'taraguchi10' || openRule === 'yamaguchi') && winningRule === 'renju' && boardSize === 15 ? openRule : null;
  let   ruleWall    = document.getElementById('t-rule-wall').checked;
  let   rulePortal  = document.getElementById('t-rule-portal').checked;
  if (ruleSwap2 || openingRule) { ruleWall = false; rulePortal = false; }
  const hours = parseInt(document.getElementById('t-scheduling-hours').value, 10) || 48;

  const seriesMode = tPick('tSeriesMode') || 'fixedCount';
  let seriesGameCount = null;
  let seriesTargetScore = null;
  let seriesMargin = null;
  if (seriesMode === 'fixedCount') {
    seriesGameCount = parseInt(document.getElementById('t-series-game-count').value, 10);
  } else if (seriesMode === 'raceToMargin') {
    seriesTargetScore = parseInt(document.getElementById('t-series-target').value, 10);
    seriesMargin = parseInt(document.getElementById('t-series-margin').value, 10);
  }

  const { startsAt } = readStartsAtValue();
  const format = readTournamentFormat();
  if (format === 'team') {
    const boardCount = parseInt((document.getElementById('t-board-count') || {}).value, 10);
    const teamRounds = parseInt((document.getElementById('t-team-rounds') || {}).value, 10);
    return {
      boardSize, winningRule, ruleWall, rulePortal, ruleSwap2, openingRule,
      timerMode, timerSeconds, timerIncrementSeconds,
      schedulingWindowMs: hours * 60 * 60 * 1000,
      startsAt,
      endsAt: document.getElementById('t-ends-at').value || null,
      maxPlayers: null,
      registrationClosesAt: document.getElementById('t-reg-closes-at').value || null,
      seriesMode: 'single', seriesGameCount: null, seriesTargetScore: null, seriesMargin: null,
      playMode: 'scheduled',
      boardCount, teamRounds,
    };
  }

  // #561: auto-queue has no per-match scheduling window or end date (play runs until every match is done).
  const playMode = tPick('tPlayMode') === 'autoQueue' ? 'autoQueue' : 'scheduled';
  return {
    boardSize, winningRule, ruleWall, rulePortal, ruleSwap2, openingRule,
    timerMode, timerSeconds, timerIncrementSeconds,
    schedulingWindowMs: playMode === 'autoQueue' ? null : hours * 60 * 60 * 1000,
    playMode,
    startsAt,
    endsAt: playMode === 'autoQueue' ? null : (document.getElementById('t-ends-at').value || null),
    maxPlayers: parseInt(document.getElementById('t-max-players').value, 10) || null,
    registrationClosesAt: document.getElementById('t-reg-closes-at').value || null,
    seriesMode, seriesGameCount, seriesTargetScore, seriesMargin,
  };
}

modalConfirm.addEventListener('click', () => {
  const name = document.getElementById('tournament-name').value.trim();
  const format = readTournamentFormat();
  const { startDate, startTime } = readStartsAtValue();
  const ruleSet = readTournamentRuleSet();

  if (startTime && !startDate) {
    alert(t('tournaments.start_date_required'));
    return;
  }
  if (startDate && startTime && (!ruleSet.startsAt || Date.parse(ruleSet.startsAt) <= Date.now())) {
    alert(t('tournaments.start_time_past'));
    return;
  }

  // Client-side validation (backend already falls back to 'single' safely on
  // bad input — this just stops the organizer from silently getting 'single'
  // when they meant to configure a series, per docs/todo/B53-*.md).
  if (startDate && ruleSet.endsAt && ruleSet.endsAt < startDate) {
    alert(t('tournaments.period_validation'));
    return;
  }
  // #550: every open round robin pair is due by the end date.
  if (format === 'round_robin' && ruleSet.playMode !== 'autoQueue' && !ruleSet.endsAt) {
    alert(t('tournaments.rr_end_required'));
    return;
  }
  if (format === 'team') {
    if (!(Number.isInteger(ruleSet.boardCount) && ruleSet.boardCount >= 1 && ruleSet.boardCount <= 30)) {
      alert(t('tournaments.team_validation_boards'));
      return;
    }
    if (!(Number.isInteger(ruleSet.teamRounds) && ruleSet.teamRounds >= 1 && ruleSet.teamRounds <= 10)) {
      alert(t('tournaments.team_validation_rounds'));
      return;
    }
  } else {
    if (ruleSet.maxPlayers !== null && !(ruleSet.maxPlayers >= 2 && ruleSet.maxPlayers <= 512)) {
      alert(t('tournaments.max_players_validation'));
      return;
    }
    if (ruleSet.seriesMode === 'fixedCount'
        && !(Number.isInteger(ruleSet.seriesGameCount) && ruleSet.seriesGameCount >= 2)) {
      alert(t('tournaments.series_validation_count'));
      return;
    }
    if (ruleSet.seriesMode === 'raceToMargin'
        && !(ruleSet.seriesTargetScore > 0 && ruleSet.seriesMargin > 0)) {
      alert(t('tournaments.series_validation_race'));
      return;
    }
  }

  client.emit('tournament:create', {
    name: name || undefined,
    format,
    ruleSet,
    clubSlug: pendingClubSlug || undefined,
  });
  closeCreateModal();
});

// Swap2 (opening rule) is played on a plain board → disable & clear board setup.
// Mirrors lobby.js's identical interlock for the room-create modal.
(function () {
  const sync = () => {
    // Taraguchi-10 / Yamaguchi need Renju on 15x15 (#427): disable them otherwise, falling back to "none".
    const win = tPick('tWinRule');
    const renju15 = win === 'renju' && tPick('tBoardSize') === '15';
    const open = document.getElementById('tor-select');
    if (open) {
      [...open.options].forEach((o) => { if (o.value === 'taraguchi10' || o.value === 'yamaguchi') o.disabled = !renju15; });
      if (!renju15 && (open.value === 'taraguchi10' || open.value === 'yamaguchi')) open.value = 'none';
    }
    const hint = document.getElementById('tor-renju-hint');
    if (hint) hint.hidden = renju15 || win !== 'renju';
    const disabled = ['swap2', 'taraguchi10', 'yamaguchi'].includes(tPick('tOpenRule'));
    ['t-rule-wall', 't-rule-portal'].forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      if (disabled) el.checked = false;
      el.disabled = disabled;
      const trow = el.closest('.toggle-row');
      if (trow) trow.style.opacity = disabled ? '0.45' : '';
    });
  };
  // Renju's standard board is 15x15: picking it selects 15, still editable afterwards (#425).
  document.querySelectorAll('select[name="tWinRule"]').forEach((r) => r.addEventListener('change', () => {
    const b = document.getElementById('tbs-select');
    if (r.value === 'renju' && b) b.value = '15';
  }));
  document.querySelectorAll('select[name="tOpenRule"], select[name="tWinRule"], select[name="tBoardSize"]').forEach((r) => r.addEventListener('change', sync));
  sync();
})();

// Timer increment only takes effect in Blitz mode — disable & gray it out otherwise.
(function () {
  const sync = () => {
    const active = tPick('tTimerMode') === 'blitz';
    const el = document.getElementById('t-timer-increment');
    if (!el) return;
    if (!active) el.value = 0;
    el.disabled = !active;
    const row = document.getElementById('t-timer-increment-row');
    if (row) row.style.opacity = active ? '' : '0.45';
  };
  document.querySelectorAll('select[name="tTimerMode"]').forEach((r) => r.addEventListener('change', sync));
  sync();
})();

// Series mode (TODO.md #53) — show the game-count input only in "fixedCount",
// the target/margin inputs only in "raceToMargin".
(function () {
  const rowCount  = document.getElementById('t-series-count-row');
  const rowRace   = document.getElementById('t-series-race-row');
  const rowMargin = document.getElementById('t-series-margin-row');
  const teamOpts  = document.getElementById('t-team-options');
  const maxInput  = document.getElementById('t-max-players');
  const maxWrap   = maxInput ? maxInput.parentElement : null;
  const seriesRow = document.querySelector('select[name="tSeriesMode"]')?.closest('.setting-row');
  const sync = () => {
    const isTeam = readTournamentFormat() === 'team';
    if (teamOpts) teamOpts.hidden = !isTeam;
    if (maxWrap) maxWrap.hidden = isTeam;
    if (seriesRow) seriesRow.hidden = isTeam;
    const mode = isTeam ? 'single' : (tPick('tSeriesMode') || 'single');
    rowCount.style.display = mode === 'fixedCount' ? '' : 'none';
    rowRace.style.display = mode === 'raceToMargin' ? '' : 'none';
    rowMargin.style.display = mode === 'raceToMargin' ? '' : 'none';
  };
  document.querySelectorAll('select[name="tSeriesMode"], select[name="tFormat"]').forEach((r) => r.addEventListener('change', sync));
  sync();
})();

// #561: play mode — hidden for team (always scheduled); auto shows its tradeoff and hides scheduling-only options.
(function () {
  const row = document.getElementById('t-play-mode-row');
  const warn = document.getElementById('t-play-mode-warning');
  const ends = document.getElementById('t-ends-at-wrap');
  const schedWin = document.getElementById('t-scheduling-window-wrap');
  const sync = () => {
    const isTeam = readTournamentFormat() === 'team';
    const auto = !isTeam && tPick('tPlayMode') === 'autoQueue';
    if (row) row.hidden = isTeam;
    if (warn) warn.hidden = !auto;
    if (ends) ends.hidden = auto;
    if (schedWin) schedWin.hidden = auto;
  };
  document.querySelectorAll('select[name="tPlayMode"], select[name="tFormat"]').forEach((r) => r.addEventListener('change', sync));
  sync();
})();
