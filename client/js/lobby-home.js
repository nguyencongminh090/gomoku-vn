/**
 * lobby-home.js — the lobby's three screens and the "Chơi" dashboard (B195, R2).
 *
 * Screens follow the hash the shared Arena nav links to:
 *   ''            → home   (#screen-home, #358 M4: greeting + online, news line, resume strip, Vào chơi + room code, count cards)
 *   '#rooms'      → rooms  (#panel-tables: the room list lobby.js renders)
 *   '#tournaments'→ tournaments (#panel-tournaments: tournaments.js)
 * Legacy `?tab=tournaments` (tournament.html's back link) still lands on tournaments.
 *
 * Dashboard data: GET /api/home (server/routes/home.js) on entering the home
 * screen, then a 60 s fallback poll. Between polls the server pushes the stats
 * strip and the live list (B225: home:subscribe → home:stats / home:live,
 * server/socket/home-feed.js) — only while the home screen is shown and the tab visible. All text goes in via textContent.
 */

import { client, setHeroTab, roomsRule } from './lobby.js?v=d5db7da1';

const t = (k, v) => window.t(k, v);
const SCREENS = { home: 'screen-home', rooms: 'panel-tables', tournaments: 'panel-tournaments' };
const HASH = { home: '', rooms: '#rooms', tournaments: '#tournaments' };
const NAV = { home: 'lobby', rooms: 'rooms', tournaments: 'tournaments' };
const ACTION = { rooms: [], tournaments: ['btn-create-tournament'] }; // rooms: create = the grid's ghost card (#364)
const ROOM_CODE = /^[A-HJ-NP-Z2-9]{3}$/; // RoomManager._generateRoomId: '#' + 3 chars, no I O 0 1
const POLL_MS = 60000; // fallback only — stats + live list arrive by push (B225)

let current = null;
let pollTimer = null;
let lastData = null;
let lastJson = '';
let subscribed = false; // in the server's `home` socket room
let lobbySubscribed = false; // in the server's `lobby` socket room (rooms screen only, B229)

/** Leading sprite icon (B212, #214); a no-op before platform-shell.js has loaded. */
function withIcon(node, name) { if (name && window.PlatformShell) node.prepend(window.PlatformShell.icon(name)); return node; }

function el(tag, text, cls) {
  const n = document.createElement(tag);
  if (text !== undefined && text !== null) n.textContent = text;
  if (cls) n.className = cls;
  return n;
}

function screenFromLocation() {
  if (new URLSearchParams(location.search).get('tab') === 'tournaments') return 'tournaments';
  if (location.hash === '#tournaments') return 'tournaments';
  if (location.hash === '#rooms' || location.hash === '#room') return 'rooms';
  return 'home';
}

export function showScreen(name) {
  if (!SCREENS[name]) name = 'home';
  current = name;
  document.documentElement.removeAttribute('data-lobby-start'); // #424: skin-preload.js kept Home's table off until now
  document.body.classList.toggle('is-home', name === 'home'); // #418: phone hero puts the shell nav over the photo
  for (const [key, id] of Object.entries(SCREENS)) {
    const node = document.getElementById(id);
    if (!node) continue;
    const on = key === name;
    node.classList.toggle('is-active', on);
    if (key === 'home') node.hidden = !on;
  }
  for (const [key, ids] of Object.entries(ACTION)) {
    for (const id of ids) {
      const btn = document.getElementById(id);
      if (btn) btn.hidden = key !== name;
    }
  }
  const bar = document.getElementById('lobby-bar');
  if (bar) bar.hidden = name !== 'tournaments';
  setHeroTab(name === 'rooms' ? 'tables' : name);
  if (window.PlatformShell) window.PlatformShell.setActive(NAV[name]);
  const want = location.pathname + HASH[name];
  if (location.search || location.hash !== HASH[name]) history.replaceState(null, '', want);
  if (name === 'home') startPolling(); else stopPolling();
  setSubscribed(name === 'home' && !document.hidden);
  setLobbySubscribed(name === 'rooms' && !document.hidden);
}

// ── Vào bằng mã: the 3-box code form on Home (#358; the Phòng hero copy was dropped in #440) ──

/** "#a3f" / "a3f " / "A3F" → "#A3F"; null when it cannot be a room code. */
export function parseRoomCode(raw) {
  const code = String(raw || '').trim().replace(/^#/, '').toUpperCase();
  return ROOM_CODE.test(code) ? '#' + code : null;
}

// ── Formatting ──────────────────────────────────────────────────────────────

/** "10" for whole minutes, else "90s". */
function clockAmount(sec) {
  return sec % 60 === 0 ? String(sec / 60) : sec + 's';
}

/**
 * "Caro VN · 5+3" from a room's rule/timer fields; unknown parts are dropped.
 * Only blitz carries an increment (TimerManager.applyMove) — per_game is a bare total (B196).
 */
export function ruleLine(r) {
  return ruleParts(r).join(' · ');
}

/** Same parts as ruleLine, kept separate so a ticket can lay them out as spaced segments (no "·" strings). */
function ruleParts(r) {
  const parts = [];
  if (r.winningRule) parts.push(t('rankings.cat_' + r.winningRule));
  if (r.timerSeconds) {
    if (r.timerMode === 'blitz') parts.push(clockAmount(r.timerSeconds) + '+' + (r.timerIncrementSeconds || 0));
    else if (r.timerMode === 'per_game') {
      parts.push(r.timerSeconds % 60 === 0 ? t('home.per_game', { m: r.timerSeconds / 60 }) : t('home.per_game_s', { s: r.timerSeconds }));
    }
    else if (r.timerMode === 'per_move') parts.push(t('home.per_move', { s: r.timerSeconds }));
  }
  return parts;
}

/** meta: a string or an array of segments — segments render as separate spans, spaced by CSS gap. */
function row(title, meta, action, onClick, bullet) {
  const r = el(onClick ? 'button' : 'div', undefined, 'prow hrow');
  if (onClick) { r.type = 'button'; r.addEventListener('click', onClick); }
  if (bullet !== undefined) r.appendChild(el('span', undefined, 'hbullet' + (bullet ? ' on' : '')));
  const body = el('div', undefined, 'prow__body');
  const metaBox = el('div', undefined, 'prow__m hrow__meta');
  for (const part of [].concat(meta)) if (part) metaBox.appendChild(el('span', part));
  body.append(el('div', title, 'prow__t'), metaBox);
  r.appendChild(body);
  if (action) r.appendChild(el('span', action, 'prow__act'));
  return r;
}

// ── Rendering ───────────────────────────────────────────────────────────────

function renderMine(data) {
  const box = document.getElementById('home-mine');
  if (!box) return;
  box.replaceChildren();
  const g = data.myGame;
  if (g) {
    const title = g.opponent ? t('home.vs', { name: g.opponent }) : (g.roomName || '');
    const meta = [...(g.opponent ? ruleParts(g) : []), g.state === 'playing' ? t(g.myTurn ? 'home.your_turn' : 'home.opp_turn') : t('home.waiting')];
    box.appendChild(row(title, meta, t('home.go_game'), () => window.joinRoom(g.roomId), true));
  }
  for (const m of data.myMatches || []) {
    const title = m.tournamentName;
    const meta = [m.roundIndex !== null && m.roundIndex !== undefined ? t('home.round', { n: m.roundIndex + 1 }) : '', t('home.vs', { name: m.opponent }), t('home.match_' + m.state)];
    box.appendChild(row(title, meta, t('home.details'), () => {
      location.href = 'tournament.html?id=' + encodeURIComponent(m.tournamentId);
    }, m.state === 'Ready'));
  }
  const card = document.getElementById('home-mine-card');
  if (card) card.hidden = !box.children.length; // nothing to resume → the card is gone, Home stays two buttons
}

/** Greeting row (#358): "Chào <b>name</b>" — the name is user text, so it goes in as a text node; guests get the plain greeting. */
function renderHello() {
  const box = document.getElementById('home-hello');
  if (!box) return;
  const u = window.GvnSession && window.GvnSession.getUser && window.GvnSession.getUser();
  if (!u || u.isGuest || !u.displayName) { box.textContent = t('home.hello_anon'); return; }
  const [before, after = ''] = t('home.hello', { name: '%%name%%' }).split('%%name%%');
  box.replaceChildren(before, el('b', u.displayName), after);
}

/**
 * Counts (B223) → the desktop scoreboard (#366 "Bảng quán cờ"): one plate per digit (textContent stays the number;
 * a 1-digit value gets a leading "0" plate from CSS), zero = dimmed plates (#292). Label always names what it counts.
 */
function renderStats(data) {
  const st = data.stats;
  const online = document.getElementById('home-online');   // phone greeting-row tag (desktop hides it: the board shows the count)
  if (online) {
    online.hidden = !st || !st.online;
    if (!online.hidden) online.replaceChildren(el('span', undefined, 'hq-online__dot'), el('span', t('home.online', { n: st.online })));
  }
  const fill = (numId, labelId, n, parts) => {
    const num = document.getElementById(numId);
    if (!num) return;
    const text = st ? String(n || 0) : '–';
    num.replaceChildren(...[...text].map((c) => el('i', c)));
    num.classList.toggle('is-zero', !n);
    num.classList.toggle('is-1', text.length === 1);
    const label = labelId && document.getElementById(labelId);
    if (label) label.replaceChildren(...parts.filter(Boolean).map((p) => el('span', p)));
  };
  fill('home-n-online', null, st && st.online, []);
  fill('home-n-live', 'home-n-live-l', st && st.playing, [t('home.pulse_playing')]);
  renderPulse(st);
  for (const [id, n] of [['home-s-online', st && st.online], ['home-s-live', st && st.playing]]) {
    const dd = document.getElementById(id);
    if (dd) dd.textContent = st ? String(n || 0) : '–';
  }
  renderLive(data.live || []);
  const one = document.getElementById('home-live-one');
  if (!one) return;
  const g = (data.live || [])[0];
  one.replaceChildren();
  if (!g || !g.black || !g.white) return;
  const b = el('button', undefined, 'hq-live');
  b.type = 'button';
  b.append(el('span', g.black + ' vs ' + g.white, 'hq-live__t'), el('span', t('home.moves', { n: g.moves || 0 }), 'hq-live__m'));
  b.addEventListener('click', () => window.joinRoom(g.roomId));
  one.appendChild(b);
}

/** #419 real mini board from `thumb` ({cols, rows, cells: '.bw' row-major, last}); null when the payload has none/odd.
 *  Drawn like the room board (board.js): one SVG, grid lines and stones on the same cell-centre coordinates, so they
 *  can't drift apart at any size (CSS-grid spans + background-tile lines rounded differently and looked off). */
const SVG_NS = 'http://www.w3.org/2000/svg';
const MINI_CELL = 10;
const MINI_STONE_R = 4.1; // 0.82 cell
let miniUid = 0;
function svgEl(tag, attrs) {
  const n = document.createElementNS(SVG_NS, tag);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  return n;
}
function miniBoard(th) {
  if (!th || !(th.cols > 0) || !(th.rows > 0) || typeof th.cells !== 'string' || th.cells.length !== th.cols * th.rows) return null;
  const P = MINI_CELL, W = th.cols * P, H = th.rows * P, c = (i) => i * P + P / 2;
  const uid = 'hm' + (++miniUid);
  const svg = svgEl('svg', { class: 'hh-mini hh-mini--real', viewBox: `0 0 ${W} ${H}`, 'data-cols': th.cols, 'data-rows': th.rows });
  // same stone gradients as the room board's defsSvg()
  svg.innerHTML = `<defs><radialGradient id="${uid}b" cx="36%" cy="30%" r="72%"><stop offset="0" stop-color="#6e6e6e"/><stop offset=".35" stop-color="#262626"/><stop offset="1" stop-color="#050505"/></radialGradient>` +
    `<radialGradient id="${uid}w" cx="36%" cy="30%" r="75%"><stop offset="0" stop-color="#fff"/><stop offset=".6" stop-color="#ececea"/><stop offset="1" stop-color="#b9b9b4"/></radialGradient></defs>`;
  let d = '';
  for (let x = 0; x < th.cols; x++) d += `M${c(x)} 0V${H}`;
  for (let y = 0; y < th.rows; y++) d += `M0 ${c(y)}H${W}`;
  svg.appendChild(svgEl('path', { class: 'hh-mini__grid', d }));
  const stones = svgEl('g', { class: 'hh-mini__stones' });
  for (let i = 0; i < th.cells.length; i++) {
    const v = th.cells[i];
    if (v !== 'b' && v !== 'w') continue;
    const cx = c(i % th.cols), cy = c(Math.floor(i / th.cols));
    stones.appendChild(svgEl('circle', { class: 'is-' + v, 'data-c': i, cx, cy, r: MINI_STONE_R, fill: `url(#${uid}${v})` }));
    if (i === th.last) stones.appendChild(svgEl('circle', { class: 'is-last', cx, cy, r: MINI_STONE_R + 0.6 }));
  }
  svg.appendChild(stones);
  return svg;
}

/** #418 phone "Đang diễn ra": up to 3 live games (server order: most viewers first). #419: the mini board shows the
 *  real position window (`thumb`, refreshed by the poll — pushes only on game start/end); without one it falls back to
 *  the #418 decorative pattern. Names are user text → textContent. */
function renderLive(live) {
  const list = document.getElementById('home-live');
  if (!list) return;
  const games = live.filter((g) => g && g.black && g.white);
  list.replaceChildren(...games.map((g, i) => {
    const li = el('li');
    const b = el('button', undefined, 'hh-game');
    b.type = 'button';
    b.setAttribute('aria-label', t('home.live_aria', { black: g.black, white: g.white, n: g.viewers || 0 }));
    const mini = miniBoard(g.thumb) || el('span', undefined, 'hh-mini hh-mini--' + (i % 3));
    mini.setAttribute('aria-hidden', 'true');
    const names = el('span', undefined, 'hh-game__p');
    names.append(el('span', g.black, 'hh-game__n'), el('span', t('home.live_vs_word'), 'hh-game__vs'), el('span', g.white, 'hh-game__n'));
    const watch = withIcon(el('span', String(g.viewers || 0), 'hh-game__w'), 'ph-regular-eye');
    watch.setAttribute('aria-hidden', 'true');
    b.append(mini, names, watch);
    b.addEventListener('click', () => window.joinRoom(g.roomId));
    li.appendChild(b);
    return li;
  }));
  if (!games.length) list.appendChild(el('li', t('home.live_empty'), 'hh-live__empty'));
}

/** #362 phone status line: "M ván đang chơi" links to Phòng › Quan sát only when M > 0. */
function renderPulse(st) {
  const live = document.getElementById('home-pulse-live');
  if (!live) return;
  const nl = st && st.playing;
  const b = el('b', st ? String(nl || 0) : '–');
  b.classList.toggle('is-zero', !nl);
  live.replaceChildren(b, el('span', t('home.pulse_playing')));
  if (nl) {
    live.href = '#rooms';
    live.title = t('home.pulse_watch');
  } else {
    live.removeAttribute('href');
    live.removeAttribute('title');
  }
}

/** Same-site path only — the server already enforces it; this guards a stale/odd payload too. */
const SAFE_LINK = /^\/(?![/\\])[^\s\\]*$/;

function newsLine(n) {
  const line = SAFE_LINK.test(n.link || '') ? el('a', undefined, 'hnews__line') : el('p', undefined, 'hnews__line');
  if (line.tagName === 'A') line.href = n.link;
  line.append(el('span', t('home.news'), 'hnews__tag'), el('span', n.body, 'hnews__body'));
  if (line.tagName === 'A') line.appendChild(el('span', '›', 'hnews__go'));
  const at = n.createdAt ? new Date(n.createdAt) : null;
  if (at && !isNaN(at)) { // #418 phone card shows the day; desktop hides it
    const time = el('time', String(at.getDate()).padStart(2, '0') + '/' + String(at.getMonth() + 1).padStart(2, '0'), 'hnews__at');
    time.dateTime = at.toISOString();
    line.appendChild(time);
  }
  return line;
}

/** Admin news (#224) under the stats strip; a link makes the whole line clickable. #419: `news` is the newest ≤ 2 —
 *  the phone card lists both, desktop CSS shows the first only. */
function renderNews(data) {
  const box = document.getElementById('home-news');
  if (!box) return;
  const items = (Array.isArray(data.news) ? data.news : []).filter((n) => n && n.body);
  box.replaceChildren();
  box.hidden = !items.length;
  if (box.hidden) return;
  const head = withIcon(el('h2', t('home.news_title'), 'hnews__head'), 'ph-regular-megaphone'); // #418 phone card title; desktop hides it
  box.append(head, ...items.map(newsLine));
}

export function renderHome(data) {
  lastData = data;
  lastJson = JSON.stringify(data);
  renderStats(data);
  renderNews(data);
  renderMine(data);
}

export async function loadHome() {
  try {
    // First call takes the request api-early.js started during parsing (#263); polls fetch fresh.
    const init = { credentials: 'same-origin' };
    const res = await (window.GvnEarly ? window.GvnEarly.fetch('/api/home', init) : fetch('/api/home', init));
    if (!res.ok) throw new Error(String(res.status));
    const data = await res.json();
    if (JSON.stringify(data) !== lastJson) renderHome(data); // unchanged poll → no DOM rebuild
  } catch {
    if (!lastData) renderHome({ myGame: null, myMatches: [], tournaments: [], live: [] });
  }
}

function startPolling() {
  stopPolling();
  loadHome();
  pollTimer = setInterval(() => { if (!document.hidden) loadHome(); }, POLL_MS);
}
function stopPolling() {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = null;
}

// ── Live push (B225) ────────────────────────────────────────────────────────

function setSubscribed(on) {
  if (on === subscribed) return;
  subscribed = on;
  client.emit(on ? 'home:subscribe' : 'home:unsubscribe');
}

function setLobbySubscribed(on) {
  if (on === lobbySubscribed) return;
  lobbySubscribed = on;
  // subscribe answers with a full snapshot of the rule tab's channel (#439/#440)
  if (on) client.emit('lobby:subscribe', { rule: roomsRule() || undefined });
  else client.emit('lobby:unsubscribe');
}
// #440: a rule tab switch moves the subscription to that rule's channel (the server leaves the old one).
window.addEventListener('rooms:rule', () => {
  if (lobbySubscribed) client.emit('lobby:subscribe', { rule: roomsRule() || undefined });
});

/** Merge one pushed field into the last /api/home payload and redraw only its section. */
function applyPush(key, value, render) {
  if (current !== 'home') return;
  lastData = { ...(lastData || { myGame: null, myMatches: [], tournaments: [], live: [] }), [key]: value };
  lastJson = JSON.stringify(lastData);
  render(lastData);
}

client.on('home:stats', (st) => applyPush('stats', st, renderStats));
client.on('home:live', (live) => applyPush('live', Array.isArray(live) ? live : [], renderStats)); // #418: the phone live card follows pushes
// A reconnect is a fresh server socket outside every room: subscribe again and resync the rest.
client.on('disconnect', () => { subscribed = false; lobbySubscribed = false; });
client.on('connect', () => {
  if (current === 'rooms' && !document.hidden) setLobbySubscribed(true);
  if (current !== 'home' || document.hidden || subscribed) return;
  setSubscribed(true);
  loadHome();
});

// ── Greeting + the guest line under Vào chơi ─────────────────────────────────

function isMember() {
  const u = window.GvnSession && window.GvnSession.getUser && window.GvnSession.getUser();
  return !!(u && !u.isGuest);
}

/** Guest reason + a real link to act on it (ui-audit home F2: "đăng nhập" was plain text). */
export function renderViewer() {
  renderHello();
  const line = document.getElementById('qm-line');
  if (!line) return;
  line.replaceChildren();
  if (isMember()) return;
  const note = el('span', t('qm.guest_casual_only') + ' — ', 'qm-line__note');
  const a = el('a', t('qm.guest_login_rated'), 'qm-line__login');
  a.href = '/login.html';
  note.appendChild(a);
  line.appendChild(note);
}

// ── Vào phòng bằng mã on Home (#358): 3 boxes, auto-advance, paste "#a3f" fills all; same parse + join as the rooms form ──

function wireCodeBoxes(formId, errId, boxSel) {
  const form = document.getElementById(formId);
  const err = document.getElementById(errId);
  if (!form || !err) return;
  const boxes = [...form.querySelectorAll(boxSel)];
  const fill = (text, from) => {
    let i = from;
    for (const c of String(text).replace(/[^a-z0-9]/gi, '').toUpperCase()) {
      if (i >= boxes.length) break;
      boxes[i++].value = c;
    }
    boxes[Math.min(i, boxes.length - 1)].focus();
  };
  boxes.forEach((b, i) => {
    b.addEventListener('focus', () => b.select());
    b.addEventListener('input', () => {
      err.hidden = true;
      const v = b.value;
      if (v.length > 1) { b.value = ''; fill(v, i); return; }
      b.value = v.replace(/[^a-z0-9]/gi, '').toUpperCase();
      if (b.value && i < boxes.length - 1) boxes[i + 1].focus();
    });
    b.addEventListener('keydown', (e) => {
      if (e.key === 'Backspace' && !b.value && i > 0) { e.preventDefault(); boxes[i - 1].value = ''; boxes[i - 1].focus(); }
      else if (e.key === 'ArrowLeft' && i > 0) { e.preventDefault(); boxes[i - 1].focus(); }
      else if (e.key === 'ArrowRight' && i < boxes.length - 1) { e.preventDefault(); boxes[i + 1].focus(); }
    });
    b.addEventListener('paste', (e) => {
      const text = e.clipboardData ? e.clipboardData.getData('text') : '';
      if (!text) return;
      e.preventDefault();
      err.hidden = true;
      fill(text, i);
    });
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const id = parseRoomCode(boxes.map((b) => b.value).join(''));
    if (!id) {
      err.textContent = t('lobby.join_code_invalid');
      err.hidden = false;
      (boxes.find((b) => !b.value) || boxes[0]).focus();
      return;
    }
    window.joinRoom(id);
  });
}

function wireHub() {
  const rooms = document.getElementById('hub-rooms');
  if (rooms) rooms.addEventListener('click', (e) => { e.preventDefault(); showScreen('rooms'); });
  const all = document.getElementById('home-live-all');
  if (all) all.addEventListener('click', (e) => { e.preventDefault(); showScreen('rooms'); });
  const play = document.getElementById('home-play');
  if (play) play.addEventListener('click', (e) => { e.preventDefault(); showScreen('rooms'); });
  wireCodeBoxes('home-code', 'home-code-error', '.hq-code__box');
}
wireHub();

// ── Wiring ──────────────────────────────────────────────────────────────────

window.addEventListener('hashchange', () => showScreen(screenFromLocation()));
// Hidden tab: no pushes (the poll already skips); back to visible → resubscribe + catch up.
document.addEventListener('visibilitychange', () => {
  if (current === 'rooms') setLobbySubscribed(!document.hidden);
  if (current !== 'home') return;
  setSubscribed(!document.hidden);
  if (!document.hidden) loadHome();
});
// Shell "Chơi" link while already on the lobby: switch, don't reload.
document.querySelectorAll('#pl-shell a[data-tab="lobby"]').forEach((a) => a.addEventListener('click', (e) => {
  if (location.pathname.endsWith('/index.html') || /^(?:\/en)?\/?$/.test(location.pathname)) { e.preventDefault(); showScreen('home'); }
}));
window.addEventListener('langchange', () => { if (lastData) renderHome(lastData); renderViewer(); });

renderViewer();
showScreen(screenFromLocation());
