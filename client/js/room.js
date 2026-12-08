'use strict';

/**
 * room.js — Room page bootstrap entry point.
 *
 * This file is now intentionally minimal (~150 lines).
 * It is responsible for:
 *   1. Auth guard
 *   2. Declaring and initializing window.RoomState (the shared state singleton)
 *   3. Exposing window.RoomClient (the SocketClient wrapper)
 *   4. Setting up stable DOM event listeners (tabs, leave, chat input, overlay)
 *
 * All domain logic has been extracted to:
 *   chat-ui.js    — appendChatMessage, showFloatMessage, showToast
 *   room-ui.js    — renderSlot, updateUI, renderSettings, renderScoreTable, …
 *   game-ui.js    — initBoard, updateBoardState, renderTimers, renderSwap2, …
 *   room-socket.js — all client.on(…) socket event bindings
 *
 * Load order in room.html:
 *   room.js → chat-ui.js → room-ui.js → game-ui.js → room-socket.js
 *
 * Manual test checklist:
 *   [ ] Redirect to login.html if not authenticated
 *   [ ] Room data populates after room:joined
 *   [ ] Sit / stand / leave / kick work
 *   [ ] Start modal appears (no countdown) once both slots are filled
 *   [ ] Clicking Start opens a 15s countdown for the other seat; that seat's
 *       own view shows "waiting for opponent" once they click
 *   [ ] Not confirming within 15s for the 3rd time vacates that seat (toast
 *       shown to that player); misses 1-2 just reset both to not-ready
 *   [ ] Settings change emitted correctly (host only)
 *   [ ] Chat send on Enter and button click
 *   [ ] Start modal reappears (no separate rematch flow) once a game ends
 */

// ---------------------------------------------------------------------------
// Auth guard
// ---------------------------------------------------------------------------
(function authGuard() {
  // See lobby.js — optimistic only; the socket handshake is the real check.
  window.GvnSession.requireAuth();
})();

// ---------------------------------------------------------------------------
// Socket client — exposed globally so modules can emit without circular deps.
// The page's one shared client (#391): socket-early.js already created it in
// <head>, so the handshake overlaps the module downloads. Never `new` here —
// a second client is a second socket, and the server evicts the player (#51).
// ---------------------------------------------------------------------------
window.RoomClient = SocketClient.shared();
// #434: never drop the transport (to leave a stuck long-polling one) while I'm a seated player whose
// game is unfinished (ongoing, or interrupted by the opponent's drop) or who pressed ready — the server
// would pause the game / skip in-game grace. A viewer, or a seat between games, is fine.
window.RoomClient.quietReconnectOk = () => SocketClient.seatIsQuiet(window.RoomState);

// ---------------------------------------------------------------------------
// Shared state singleton (read/written by all modules)
// ---------------------------------------------------------------------------
window.RoomState = {
  // Socket / user.
  //
  // A live getter, not a value captured at load (TODO.md #68). Identity now
  // arrives from the server via `session:me` shortly AFTER this object is
  // built, so a snapshot taken here would be null on the first load after
  // migration and stay null forever — every `st.myUser.userId` read in
  // game-ui/room-ui/room-socket would then throw. Reading through to the
  // session cache means those call sites see the identity as soon as it
  // lands, with no re-assignment plumbing.
  get myUser() { return window.GvnSession.getUser(); },

  // Room
  roomData:          null,   // latest room:joined / room:updated payload
  myRole:            null,   // 'host' | 'player' | 'guest'
  mySlot:            null,   // 1 | 2 | null
  isReady:           false,
  standRequested:    false,  // set true just before an intentional room:stand emit

  // Game
  gameState:         null,   // from game:init / room:joined.gameState
  controlling:       true,   // F573: only one tab of this session controls the game; sibling tabs are view-only
  timerValues:       { black: 0, white: 0 },

  // Half of the last measured move round-trip, in ms (TODO.md #165). The
  // server stamps `timer:sync` with its clock reading, but that packet then
  // spends ~d ms in flight before we read it, so our clock offset ends up d
  // ms short and the displayed clock runs d ms behind — invisible at d≈20ms,
  // a visible 1–3s over-count on a lossy/VPN link. We subtract this estimate
  // of d from the *displayed* remaining only (never activeDeadline/serverNow,
  // so the desync watchdog is untouched). Measured from game:move acks — a
  // real round trip on the exact path that matters, no extra packets.
  halfRttMs:         0,
  drawOfferPending:  null,   // { from, fromName } | null
  timeRequestPending:null,   // { from, fromName, bonus } | null

  // Predicted turn-switch overlay (TODO.md #155 — Full CSP). Render-only,
  // symmetric to boardRenderer.optimisticStone: sendMove() sets it so the
  // turn-bar/timer flip to the opponent with 0ms perceived latency, but it
  // never writes gameState.currentTurn/timerValues — those stay the real,
  // server-confirmed values, so a rollback is just active:false, never a
  // hand-written "restore".
  predictedTurn: { active: false, forColor: null, snapshotTimerValues: null, switchedAtLocalTs: null },

  // Board preferences (persisted to localStorage). The look itself (paper/stone,
  // colours, coordinates) is window.BoardPrefs since #216; this mirror is kept
  // for older readers.
  boardDisplayMode: (() => {
    const v = localStorage.getItem('play3cr_board_display') || 'paper';
    return ['paper', 'stone'].includes(v) ? v : 'paper';
  })(),
  clickMode: (() => {
    const v = localStorage.getItem('gomoku_click_mode') || 'double';
    return ['single', 'double'].includes(v) ? v : 'double';
  })(),

  // Board renderer instance (created by game-ui.js)
  boardRenderer: null,
};

// ---------------------------------------------------------------------------
// Status banner
// ---------------------------------------------------------------------------
const statusBanner = document.getElementById('status-banner');
window.RoomClient.bindStatusBanner(statusBanner);

// ---------------------------------------------------------------------------
// Tab navigation
// ---------------------------------------------------------------------------
const tabBtns     = document.querySelectorAll('.tab-btn');
const tabContents = document.querySelectorAll('.tab-content');
const chatMessages = document.getElementById('chat-messages');

// Shows one rail tab. room-ui.js calls it (via RoomTabs) to move the user off
// a tab whose button just disappeared. The zen drawer that tab clicks used to
// collapse/expand is gone with the #216 layout.
function activateTab(tabId) {
  const btn = document.querySelector(`.tab-btn[data-tab="${tabId}"]`);
  const content = document.getElementById(tabId);
  if (!btn || !content) return;

  tabBtns.forEach(b => b.classList.remove('tab-btn--active'));
  tabContents.forEach(c => c.classList.remove('tab-content--active'));
  btn.classList.add('tab-btn--active');
  content.classList.add('tab-content--active');

  if (tabId === 'tab-chat' && chatMessages) {
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }
}

// room-ui.js's renderUsersList()/renderScoreTable() call this when the tab the
// user is standing on is about to be hidden.
window.RoomTabs = { activate: activateTab };

// Binding guard: a stale `?v=` cross-import can re-run this module's top level
// (the cache-busting hazard in CLAUDE.md); bind the tab clicks once per document.
if (!document.body.dataset.roomTabsBound) {
  document.body.dataset.roomTabsBound = '1';
  tabBtns.forEach(btn => {
    btn.addEventListener('click', () => activateTab(btn.getAttribute('data-tab')));
  });
}

const chatInput = document.getElementById('chat-input');

// #218: on phones the document never scrolls (.room is the scroller), so when the keyboard shrinks the viewport
// nothing brings the chat field back into view on its own in browsers that resize the layout. Do it on every
// viewport resize while the field is focused (also pans the visual viewport in browsers that only resize that).
// #485: iOS only shrinks the visual viewport (the layout, so .room and the dock, stay under the keyboard), and
// iOS 26 floats the ^ v ✓ bar + URL pill over what is left. --kb lifts the dock above both (room-arena.css).
const IOS_FLOATING_BAR = 96; // px, read off an iPhone screenshot; not exposed by any API
if (chatInput && !document.body.dataset.roomKeyboardBound) {
  document.body.dataset.roomKeyboardBound = '1';
  const root = document.documentElement;
  let kb = 0;
  /** Returns true while the dock is lifted by hand. */
  const syncKeyboard = () => {
    const vv = window.visualViewport;
    const dock = document.getElementById('rdock');
    const ua = navigator.userAgent;
    // iOS only: Android keeps the #218 path below. scale: pinch-zoom is not a keyboard.
    // clientHeight too: iOS may shrink innerHeight along with the keyboard.
    const up = !!(/iP(hone|ad|od)/.test(ua) && vv && dock && document.activeElement === chatInput && vv.scale <= 1.01
      && window.matchMedia('(max-width: 768px)').matches
      && Math.max(root.clientHeight, window.innerHeight) - vv.height > 150);
    document.body.classList.toggle('kb-up', up);
    if (!up) {
      kb = 0;
      root.style.removeProperty('--kb');
      root.style.removeProperty('--kb-vis');
      return false;
    }
    const floating = !/Version\/(1\d|[1-9])\./.test(ua); // iOS <= 18: opaque bar
    const visible = vv.height - (floating ? IOS_FLOATING_BAR : 0);
    // Measured from where the dock really is, so it holds however far iOS panned and never stacks.
    kb = Math.max(0, Math.round(kb + dock.getBoundingClientRect().bottom - (vv.offsetTop + visible)));
    root.style.setProperty('--kb', kb + 'px');
    root.style.setProperty('--kb-vis', Math.round(visible) + 'px');
    return true;
  };
  const keepChatInView = () => {
    if (syncKeyboard() || document.activeElement !== chatInput) return;
    const bar = chatInput.closest('.chat-input') || chatInput;
    if (typeof bar.scrollIntoView === 'function') bar.scrollIntoView({ block: 'end', inline: 'nearest' });
  };
  (window.visualViewport || window).addEventListener('resize', keepChatInView);
  if (window.visualViewport) window.visualViewport.addEventListener('scroll', syncKeyboard);
  chatInput.addEventListener('focus', syncKeyboard);
  chatInput.addEventListener('blur', syncKeyboard);
}

// ---------------------------------------------------------------------------
// Phone panel: the #217 minimize/expand toggle is gone (#368) — on phones the tabs open as a bottom sheet from
// the live-stage dock (room-stage.js), so the board, clocks and chat bar never move.
// ---------------------------------------------------------------------------
// #369: the desktop rail is no longer docked/collapsible — the room is a 3-column stage (room-arena.css).

// ---------------------------------------------------------------------------
// Leave room
// ---------------------------------------------------------------------------
const btnLeave = document.getElementById('btn-leave');
btnLeave.addEventListener('click', () => {
  const st = window.RoomState;
  if (st.gameState && st.gameState.status === 'ongoing' && st.mySlot !== null && st.controlling !== false) {
    if (!confirm(t('room.confirm_leave'))) return;
  }
  window.RoomClient.emit('room:leave');
});

// ---------------------------------------------------------------------------
// Chat input
// ---------------------------------------------------------------------------
const btnSend = document.getElementById('btn-send');

function sendChatFrom(inputEl) {
  const text = inputEl.value.trim();
  if (!text) return;
  // Optimistic client-side pass — purely cosmetic UX; the server's own
  // filterMessage() pass in ChatHandler.handleMessage is authoritative for
  // what other participants actually receive.
  const filtered = window.ProfanityFilter ? window.ProfanityFilter.filterMessage(text) : text;
  sendChatReliably(filtered);
  inputEl.value = '';
}

// #435: fire-and-forget chat emitted into a silently dead socket was lost for good. Ask for an ack; on a
// miss, resend the SAME client id once the socket is (re)connected (the server drops a repeated id, so a
// copy that did land is not shown twice); after CHAT_TRIES misses say so instead of losing it silently.
const CHAT_ACK_MS = 6000;
const CHAT_TRIES = 3;
function sendChatReliably(text, cid, tries) {
  cid = cid || Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  tries = tries || 1;
  const client = window.RoomClient;
  client.emitAck('chat:message', { text, cid }, CHAT_ACK_MS, (err) => {
    if (!err) return;
    if (tries >= CHAT_TRIES) {
      if (window.ChatUI) window.ChatUI.appendSystemMessage('⚠ ' + t('room.chat_not_sent', { text }));
      return;
    }
    const retry = () => sendChatReliably(text, cid, tries + 1);
    const sock = client.socket;
    if (!sock) return;
    if (sock.connected) retry(); else sock.once('connect', retry);
  });
}

function sendChat() { sendChatFrom(chatInput); }

// #264: the filter (~39 KB) is only this cosmetic pre-send pass, so fetch it on first chat focus instead of at
// startup. Classic <script>, not import() — it is a UMD file that must attach window.ProfanityFilter (see
// room-entry.js header). Until it arrives, sendChatFrom sends the raw text and the server filters it.
function loadProfanityFilter() {
  if (window.ProfanityFilter || document.querySelector('script[src*="profanity-filter.js"]')) return;
  const s = document.createElement('script');
  s.src = '/js/profanity-filter.js?v=ffb6ee81';
  document.head.appendChild(s);
}
chatInput.addEventListener('focus', loadProfanityFilter);

btnSend.addEventListener('click', sendChat);
chatInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') sendChat();
});
