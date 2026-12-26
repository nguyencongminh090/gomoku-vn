'use strict';

/**
 * socket-client.js — Socket.io client wrapper with cookie-based session auth.
 *
 * Provides:
 *   - Authentication via the HttpOnly session cookie (TODO.md #68)
 *   - Reconnection (the cookie is re-sent by the browser automatically)
 *   - Auth failure → redirect to login
 *   - Connection status tracking
 *
 * Since #68 this file no longer touches the credential at all: the browser
 * attaches the session cookie to the handshake, and identity arrives back from
 * the server as `session:me`. It used to read a JWT out of localStorage and
 * base64-decode it locally; that decode is gone, and `getUserInfo()` now just
 * forwards to the shared GvnSession cache (see session.js).
 *
 * Usage:
 *   const client = new SocketClient();
 *   client.on('lobby:update', (data) => { ... });
 *   client.emit('room:create', { settings: { ... } });
 */

// eslint-disable-next-line no-unused-vars
class SocketClient {
  constructor() {
    this.socket = null;
    this._listeners = [];
    this._statusEl = null;
    // F573: per-tab in-memory clientId (never sessionStorage, which Duplicate Tab clones).
    // Preserved across same-tab reconnects so the server replaces only this tab's stale socket.
    this._clientId = SocketClient._newClientId();
    this._tabLimit = null;
    this._tabLimitAttempts = 0;
    this._tabLimitTimer = null;
    this._tabLimitDeferred = false;
    this._everAdmitted = false;

    this._connect();
  }

  static _newClientId() {
    if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
      const b = window.crypto.getRandomValues(new Uint8Array(8));
      let id = '';
      for (const v of b) id += (v % 36).toString(36);
      return id;
    }
    return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  }

  /**
   * The page's one and only SocketClient (TODO.md #145).
   *
   * There is exactly one connection per page, and this is the single place
   * that fact is enforced. Both callers go through it: `socket-early.js`
   * (which runs in `<head>` to get the handshake started while the HTML is
   * still parsing) and the page controller that actually uses the socket
   * (`lobby.js`), whichever reaches it first.
   *
   * Why it has to be a choke point rather than a convention: opening a second
   * socket.io connection from the same page trips the server's
   * single-device-per-token eviction, and the victim is the page itself —
   * it kicks the player to login with "đăng nhập ở một thiết bị khác". That
   * is not hypothetical, it shipped once already (TODO.md #51, where a stale
   * `?v=` made `lobby.js` evaluate twice). #145 deliberately separates
   * *creating* the socket from *using* it, which is the same shape of hazard,
   * so the guard lives here where neither caller can bypass it.
   *
   * @returns {SocketClient}
   */
  static shared() {
    if (!window.__gvnSharedClient) {
      window.__gvnSharedClient = new SocketClient();
    }
    return window.__gvnSharedClient;
  }

  // ---------------------------------------------------------------------------
  // Connection
  // ---------------------------------------------------------------------------

  _connect() {
    if (!window.GvnSession.hasBelievedSession()) {
      window.location.replace('login.html');
      return;
    }

    const auth = { clientId: this._clientId };
    // #422: tells the server whether this page shows the room board. A player who pressed Back
    // mid-game lands on another page; the server then keeps the game paused and sends that page
    // room:joined (lobby.js navigates back into the room) instead of resuming it there.
    // F572: these fields ARE the "enter" of this connection (server/socket/attachments.js): only a socket at
    // the board keeps its player present there. enter()/detach() below change them while the socket lives.
    auth.roomPage = SocketClient.isRoomPage(window.location.pathname);
    // F573: with several tabs open the server sends a DM sound or a challenge redirect to ONE of them; it must
    // be a page that handles it.
    auth.page = SocketClient.pageType(window.location.pathname);
    // #492 (F3): a room page names its room from the first handshake (the URL), so the server treats a
    // returning member as watching at once instead of marking them away until room:join arrives.
    if (auth.roomPage) {
      const id = new URLSearchParams(window.location.search).get('id');
      if (id) auth.roomId = id;
    }
    // #567: a tournament-match page names its pairing from the first handshake so only that match page
    // resumes a disconnect grace (room #422 parity).
    if (SocketClient.isTournamentMatchPage(window.location.pathname)) {
      const pairingId = new URLSearchParams(window.location.search).get('pairingId');
      if (pairingId) auth.tmatchPairingId = pairingId;
    }
    // #415: socket-direct route (VN on a lossy ISP→Cloudflare leg). Present only when the server
    // set the `gvn_sock` cookie on this page's HTML; otherwise everything below is unchanged.
    const direct = SocketClient.directRoute();

    //
    // `transports: ['websocket', 'polling']` tries a direct WebSocket upgrade
    // first instead of socket.io's default HTTP long-polling handshake
    // (['polling', 'websocket']). Measured in docs/stress-test-report.md §10
    // and re-verified in TODO.md #28/#29: at a synchronized burst of many
    // thousand new connections, the polling-first handshake is measurably
    // more likely to fail (`connect timeout`) than websocket-first — up to
    // ~15 percentage points at 6000 concurrent connecting players in this
    // session's re-measurement. `tryAllTransports: true` is required for
    // socket.io-client >=4.8 so a failed *first* transport (e.g. a proxy that
    // blocks WebSocket entirely) falls through to the next one in the list
    // instead of failing the connection outright — this keeps the same
    // eventual-connectivity guarantee polling-first had, just with websocket
    // tried before polling instead of after.
    const opts = {
      auth,
      withCredentials: true,
      transports: ['websocket', 'polling'],
      tryAllTransports: true,
      autoConnect: false,
      reconnection: false, // _retry awaits a fresh ticket before each attempt
      // How long one connection *attempt* may hang before it is abandoned and
      // the reconnect loop above takes over. socket.io's default is 20 000 ms,
      // which is the entire user-visible cost when the first attempt dies:
      // measured in a HAR from a real player (TODO.md #131, 2026-08-19), the
      // first WebSocket sat unanswered — `blocked=44 616 ms, connect=7 196 ms`,
      // the SYN-retransmit signature of packet loss on the browser↔Cloudflare
      // edge leg — the client waited out the full 20 s, and the retry then
      // connected in 2.9 s. Total: ~24 s staring at "Đang kết nối…", 20 of them
      // spent waiting on an attempt that was already dead.
      //
      // 12 s comes from measuring the real distribution rather than that one
      // HAR sample. `mtr` from the origin host found ~17% packet loss starting
      // at the ISP's 8th hop (hops 1-5, home router and modem included, are
      // clean), and 12 WebSocket handshakes through Cloudflare under it landed
      // at 1.9 / 3.4 / 3.4 / 3.7 / 4.5 / 5.1 / 5.7 / 6.4 / 7.8 / 7.9 / 7.9 s.
      //
      // Those cluster on the SYN-retransmit ladder — 1 s, 3 s, 7 s, then 15 s —
      // because a handshake needs both the SYN and the SYN-ACK to survive. So
      // the useful thresholds are the gaps in that ladder, not round numbers:
      // 12 s clears every attempt that gets through by the 7 s rung (measured
      // max 7 948 ms) with room for jitter, and still gives up well before the
      // 15 s rung, where waiting is strictly worse than retrying. An earlier
      // revision of this line used 8 s, calibrated on the single 2.9 s sample
      // in the HAR; that sits directly on top of the observed success
      // distribution and would cut short attempts that were about to land.
      //
      // This does NOT fix the packet loss itself — that is upstream of the
      // premises, on a leg neither the server nor the client controls.
      timeout: 12000,
    };
    if (direct) {
      // Direct handshakes take tens of ms; a hang means the path is blocked → fall back fast.
      opts.timeout = SocketClient.DIRECT_TIMEOUT_MS;
      // One-time nonce (60 s, single use) for the first direct handshake; that handshake answers with
      // an HttpOnly cookie for the direct host, which every later reconnect sends (withCredentials).
      opts.query = { gvn_n: direct.n };
      this.socket = io(direct.u, opts);
      this._bindDirectRoute();
    } else {
      this.socket = io(opts);
    }

    // ── Connection lifecycle ──────────────────────────────────────────
    this.socket.on('connect', () => {
      clearTimeout(this._retryTimer);
      this._retryTimer = null;
      this._attempt = 0;
      this._triedAt = 0;
      this._resuming = false;
      this._resumeTicket = null; // of the previous connection; this one's own is on its way
      this._wasConnected = true;
      // B576: during a tab_limit retry, wait for `session:me` before clearing the banner
      // or treating the socket as admitted (server emits `session:tab_limit` right after connect).
      if (this._tabLimit) return;
      this._setStatus('connected');
      this._reportPresence(true);
      this._scheduleReupgrade(); // #434
    });
    this._bindPresence();
    this._bindLiveness();
    this._bindTabLimitVisibility();

    // The server states who this connection belongs to (TODO.md #68). With an
    // HttpOnly credential the client has no way to work this out for itself,
    // and the server was always the authority anyway — the old local JWT
    // decode just happened to agree with it.
    this.socket.on('session:me', (me) => {
      this._everAdmitted = true;
      if (this._tabLimit) {
        this._tabLimit = null;
        this._tabLimitAttempts = 0;
        this._tabLimitDeferred = false;
        clearTimeout(this._tabLimitTimer);
        this._tabLimitTimer = null;
        this._setStatus('connected');
        this._reportPresence(true);
        this._scheduleReupgrade(); // #434
      }
      window.GvnSession.applyServerIdentity(me);
    });

    // #728: the ticket for this tab's next connection (_resume). The server counts its ttl from the moment it sees
    // this socket close, so every engine ping proves the ticket is still good.
    this.socket.on('session:ticket', (m) => { this._resumeTicket = m; this._heardAt = Date.now(); });
    this.socket.io.on('ping', () => { this._heardAt = Date.now(); });

    this.socket.on('disconnect', (reason) => {
      // B576: while waiting on bounded tab_limit retries, keep the too_many_tabs banner
      // and do NOT fall into the #227 1-5s io-server-disconnect reconnect loop.
      if (this._tabLimit) {
        if (reason !== 'io client disconnect' && reason !== 'io server disconnect') {
          this._scheduleTabLimitRetry();
        }
        return;
      }
      this._setStatus('disconnected', reason);
      if (reason === 'io client disconnect') return;
      const restart = reason === 'io server disconnect';
      if (restart) this._resumeTicket = null; // the process that issued it is going away
      if (!this._resume()) this._retry(restart);
    });

    // F525: a deploy restart that keeps live games (graceful drain). Show the banner at once, not after
    // BANNER_DELAY_MS — the drop that follows is expected; the next connect hides it (room:joined resyncs).
    this.socket.on('server:restarting', () => {
      this._restarting = true;
      if (!this._statusEl) return;
      clearTimeout(this._bannerTimer);
      this._bannerTimer = null;
      this._renderBanner();
      this._statusEl.classList.add('visible');
    });

    // Auth failure → back to login.
    //
    // This is the moment the client learns its session is actually dead:
    // revoked, expired, or never valid. Only the local profile cache is
    // cleared — the cookie itself is HttpOnly and cannot be removed from here,
    // and does not need to be, since the server has already stopped honouring
    // it. AUTH_ORIGIN means the handshake was refused as cross-site (CSWSH
    // defence); it is not a session problem, so it is not treated as one.
    this.socket.on('connect_error', (err) => {
      const msg = err && err.message;
      this._resuming = false;
      if (msg === 'AUTH_REQUIRED' || msg === 'AUTH_INVALID') {
        window.GvnSession.clearUser();
        window.location.replace('login.html');
        return;
      }
      // B576: a transport failure during a tab_limit retry must stay on the bounded schedule
      // rather than falling back into socket.io's unbounded reconnect loop.
      if (this._tabLimit) this._scheduleTabLimitRetry();
      else if (msg !== 'AUTH_ORIGIN') this._retry();
    });

    // Server forced this session out (same account connected elsewhere) →
    // stash a notice for login.html to display, then sign out. This tab
    // already knows it was kicked via this live socket event, so it redirects
    // on its own — it must NOT clear the shared `gvn_user` cache, since
    // localStorage is shared across every tab of the origin (not per-tab) and
    // this app navigates via full page loads. Clearing it here would make a
    // sibling tab that was never kicked see a missing profile on its next
    // navigation and incorrectly redirect to login too. sessionStorage is
    // already per-tab, so gvn_kicked_notice alone is enough for this tab.
    //
    // Since #68 the server also revokes the session row before sending this,
    // so the eviction survives a reconnect instead of being undone by one.
    // Bell (#198): pages that mount the Arena shell show it live.
    this.socket.on('notify:new', (n) => {
      if (window.PlatformShell && window.PlatformShell.pushNotification) window.PlatformShell.pushNotification(n);
      // F444: a room invite / its decline also pops a toast — shell pages have PlatformShell.toast, the room page showToast.
      if (n && (n.type === 'room_invite' || n.type === 'room_invite_declined') && typeof window.t === 'function') {
        const p = n.payload || {};
        const text = window.t('notif.' + n.type, { name: p.from ? p.from.displayName : '', room: p.roomName || '' });
        if (window.PlatformShell && window.PlatformShell.toast) window.PlatformShell.toast(text);
        else if (typeof window.showToast === 'function') window.showToast(text, 'info');
      }
    });

    // #561: an auto-queue tournament assigned this player a match — open its room from any page.
    this.socket.on('tournament:match_assigned', (a) => SocketClient.goToAssignedMatch(a));

    this.socket.on('session:kicked', (info) => {
      // '1' = signed in on another device; 'locked' = staff locked the account (login.js picks the wording)
      sessionStorage.setItem('gvn_kicked_notice', info && info.code === 'ACCOUNT_LOCKED' ? 'locked' : '1');
      this.destroy();
      window.location.replace('login.html');
    });

    // F573: explicit logout in another tab of the same browser session — sign out cleanly without
    // showing the "signed in on another device" notice.
    this.socket.on('session:logout', () => {
      window.GvnSession.clearUser();
      this.destroy();
      window.location.replace('login.html');
    });

    // F573 / B576: this browser session already has MAX_SOCKETS_PER_SESSION open live tabs —
    // inform the user without clearing session, and retry on a bounded backoff in case a
    // half-open sibling times out or another tab closes, then stop permanently.
    this.socket.on('session:tab_limit', (info) => {
      const limit = (info && Number.isFinite(info.limit)) ? info.limit : 5;
      const firstNotice = !this._tabLimit;
      this._tabLimit = limit;
      this._lastStatus = 'tab_limit';
      this._lastDetail = limit;
      clearTimeout(this._bannerTimer);
      this._bannerTimer = null;
      clearTimeout(this._reupTimer);
      this._reupTimer = null;
      if (this._statusEl) {
        this._renderBanner();
        this._statusEl.classList.add('visible');
      } else if (firstNotice && typeof window.t === 'function') {
        const text = window.t('conn.too_many_tabs', { max: limit });
        if (window.PlatformShell && window.PlatformShell.toast) window.PlatformShell.toast(text);
        else if (typeof window.showToast === 'function') window.showToast(text, 'error');
      }
      if (firstNotice) {
        window.dispatchEvent(new CustomEvent('gvn:tab_limit', { detail: { limit } }));
      }
      this._scheduleTabLimitRetry();
    });
    this._openWithTicket();
  }

  static async _challenge({ sitekey, action }) {
    if (!document.body) await new Promise(resolve => document.addEventListener('DOMContentLoaded', resolve, { once: true }));
    if (!window.turnstile) {
      await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        const timer = setTimeout(() => { script.remove(); reject(new Error('Turnstile timeout')); }, 15000);
        script.onload = () => { clearTimeout(timer); resolve(); };
        script.onerror = () => { clearTimeout(timer); script.remove(); reject(new Error('Turnstile unavailable')); };
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        document.head.appendChild(script);
      });
    }
    // Keep an interactive challenge above the connection overlay, including on phones.
    // Full-width flex overlay (#633): a fixed box at left:50% shrinks to half the viewport and
    // squeezed the 300 px widget on phones. The overlay passes clicks through; only the widget takes them.
    const overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;top:0;right:0;bottom:0;left:0;display:flex;align-items:center;'
      + 'justify-content:center;pointer-events:none;z-index:2147483647';
    const box = document.createElement('div');
    box.style.pointerEvents = 'auto';
    overlay.appendChild(box);
    document.body.appendChild(overlay);
    let widget, timer;
    try {
      return await new Promise((resolve, reject) => {
        const fail = () => reject(new Error('Turnstile failed'));
        timer = setTimeout(fail, 120000);
        widget = window.turnstile.render(box, {
          sitekey, action, appearance: 'interaction-only', retry: 'never',
          callback: resolve, 'error-callback': fail, 'timeout-callback': fail,
        });
      });
    } finally {
      clearTimeout(timer);
      if (widget !== undefined) window.turnstile.remove(widget);
      overlay.remove();
    }
  }

  static async _ticket(route) {
    if (window.GvnSession.migration) await window.GvnSession.migration;
    const post = response => fetch('/api/socket-ticket', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ route, response }), signal: AbortSignal.timeout?.(12000),
    });
    // #731: the page's head may have asked already (public/js/early-ticket.js). One connection, on that route only.
    const early = window.__gvnTicket;
    window.__gvnTicket = null;
    const usable = early && early.route === route && Date.now() - early.at < SocketClient.EARLY_TICKET_MS;
    let res = (usable && await early.res.catch(() => null)) || await post();
    if (res.status === 403) res = await post(await SocketClient._challenge(await res.json()));
    if (res.status === 401) throw new Error('AUTH_REQUIRED');
    if (!res.ok) throw new Error('Ticket unavailable');
    const { ticket } = await res.json();
    if (!ticket) throw new Error('Missing ticket');
    return ticket;
  }

  async _openWithTicket() {
    const sock = this.socket;
    if (!sock || sock.connected || this._issuing) return;
    this._issuing = true;
    this._triedAt = Date.now();
    try {
      const ticket = await SocketClient._ticket(this._route || 'cf');
      if (this.socket !== sock) return;
      this._dial(ticket);
    } catch (err) {
      if (this.socket !== sock) return;
      if (err.message === 'AUTH_REQUIRED') {
        window.GvnSession.clearUser();
        window.location.replace('login.html');
      } else if (this._tabLimit) this._scheduleTabLimitRetry();
      else this._retry();
    } finally {
      this._issuing = false;
    }
  }

  _dial(ticket) {
    const opts = this.socket.io.opts;
    opts.query = { ...opts.query, gvn_t: ticket };
    this.socket.connect();
  }

  /**
   * #728: one quick attempt in front of _retry's backoff, with the ticket the lost connection left behind, so a short
   * drop costs neither the first 1 s wait nor the ticket request (a full round trip through Cloudflare). If it fails
   * for any reason, _retry runs from its first step as if this had not happened.
   * False = no usable ticket.
   */
  _resume() {
    const left = this._resumeTicket;
    if (!left || !left.ticket || this._restarting || this._retryTimer) return false;
    if (Date.now() - this._heardAt > left.ttl) return false; // a phone back from a long sleep
    this._retryTimer = setTimeout(() => {
      this._retryTimer = null;
      if (!this.socket || this.socket.connected || this._tabLimit) return;
      // Offline this attempt fails inside the browser and the server never sees the ticket: keep it for _backOnline.
      // Try all the same, because onLine can be false on a machine whose network works.
      if (navigator.onLine !== false) this._resumeTicket = null;
      this._resuming = true;
      this._triedAt = Date.now();
      this.socket.auth.reconnect = true;
      const direct = this._route === 'direct';
      if (direct) this.socket.io.timeout(SocketClient.RESUME_DIRECT_TIMEOUT_MS);
      this._dial(left.ticket); // reads the timeout now
      if (direct) this.socket.io.timeout(SocketClient.DIRECT_TIMEOUT_MS);
    }, SocketClient.RESUME_DELAY_MS + Math.random() * SocketClient.RESUME_JITTER_MS);
    return true;
  }

  /** #728: the network is back. Do not sit out the rest of a backoff step (up to 5 s), and check a socket that looks alive. */
  _backOnline() {
    if (!this.socket || this._tabLimit) return;
    if (this.socket.connected) { this._probeLiveness(); return; }
    if (!this._retryTimer) return; // an attempt is already under way
    clearTimeout(this._retryTimer);
    this._retryTimer = null;
    this._attempt = 0;
    if (!this._resume()) this._retry();
  }

  // Manager reconnect_attempt is synchronous. Own the backoff so that every
  // transport opens only after issuance, with the same Socket and send buffer.
  _retry(restart = false) {
    if (!this.socket || this._retryTimer || this._tabLimit) return;
    const attempt = this._attempt = (this._attempt || 0) + 1;
    const step = restart ? 1000 + Math.random() * 4000 : Math.min(5000, 1000 * 2 ** (attempt - 1) + Math.random() * 500);
    // #728: a step counts from the start of the attempt that failed, as in gRPC. One that hung until its timeout (4 s direct,
    // 12 s on Cloudflare) has waited long enough; one that was refused at once still sits out the step.
    const spent = this._triedAt ? Math.max(0, Date.now() - this._triedAt) : 0;
    const delay = Math.max(step - spent, SocketClient.RESUME_DELAY_MS + Math.random() * SocketClient.RESUME_JITTER_MS);
    this._retryTimer = setTimeout(() => {
      this._retryTimer = null;
      if (!this.socket || this.socket.connected || this._tabLimit) return;
      this._setStatus('reconnecting', attempt);
      if (this._wasConnected) this.socket.auth.reconnect = true;
      this._openWithTicket();
    }, delay);
  }

  _bindTabLimitVisibility() {
    if (this._onTabLimitVis) return;
    this._onTabLimitVis = () => {
      if (!document.hidden && this._tabLimit && this._tabLimitDeferred && !this._tabLimitTimer) {
        this._attemptTabLimitReconnect();
      }
    };
    document.addEventListener('visibilitychange', this._onTabLimitVis);
  }

  _scheduleTabLimitRetry() {
    clearTimeout(this._tabLimitTimer);
    this._tabLimitTimer = null;
    this._tabLimitDeferred = false;
    const delays = SocketClient.TAB_LIMIT_RETRY_DELAYS_MS || [];
    const step = this._tabLimitAttempts || 0;
    if (step >= delays.length) {
      this.destroy();
      return;
    }
    this._tabLimitAttempts = step + 1;
    const sock = this.socket;
    if (!sock) return;
    // Keep the same Socket + listeners intact, but stop socket.io's own reconnect loop.
    sock.disconnect();
    const jitter = Math.random() * (SocketClient.TAB_LIMIT_RETRY_JITTER_MS || 0);
    this._tabLimitTimer = setTimeout(() => {
      this._tabLimitTimer = null;
      if (!this._tabLimit || this.socket !== sock) return;
      if (document.hidden) {
        this._tabLimitDeferred = true;
        return;
      }
      this._attemptTabLimitReconnect();
    }, delays[step] + jitter);
  }

  _attemptTabLimitReconnect() {
    const sock = this.socket;
    if (!sock || !this._tabLimit || sock.connected) return;
    this._tabLimitDeferred = false;
    // An initial connect refused by tab_limit must not carry auth.reconnect=true, or a fresh
    // room page with no existingRoom would receive ROOM_GONE (#367).
    if (!this._everAdmitted && sock.auth && sock.auth.reconnect) {
      const nextAuth = Object.assign({}, sock.auth);
      delete nextAuth.reconnect;
      sock.auth = nextAuth;
    }
    this._openWithTicket();
  }

  /**
   * #561/#573: where to send a player for an assigned match, or null when this tab is already there, was
   * already sent once, or was open when another tab of this browser was sent (the server re-sends pending assignments on every connect;
   * after the first redirect the player may browse other pages freely). F642: the target is the match page, whose
   * waiting state is the check-in; the game starts there once both players are on it.
   */
  static assignedMatchUrl(a, loc = window.location, store) {
    return window.GvnSession.assignedMatchUrl(a, loc, store); // #562: one rule, shared with platform-shell
  }

  static goToAssignedMatch(a) {
    // A page may keep the player where they are (the match page shows the next match on its result
    // overlay instead of cutting the finished game short). It returns true when it took over.
    if (typeof SocketClient.assignmentHandler === 'function' && SocketClient.assignmentHandler(a) === true) return;
    const url = SocketClient.assignedMatchUrl(a);
    if (!url) return;
    if (typeof window.t === 'function') {
      const text = window.t('tournaments.match_assigned_toast', { name: (a && a.opponentName) || '' });
      if (window.PlatformShell && window.PlatformShell.toast) window.PlatformShell.toast(text);
      else if (typeof window.showToast === 'function') window.showToast(text, 'info');
    }
    window.location.assign(url);
  }

  /** #422: true on the room page (`/room.html`, or `/room` if served without the extension). */
  static isRoomPage(pathname) {
    return /\/room(\.html)?$/.test(String(pathname || ''));
  }

  /** #567: true on the tournament match page (`/tournament-match.html`, or `/tournament-match`). */
  static isTournamentMatchPage(pathname) {
    return /\/tournament-match(\.html)?$/.test(String(pathname || ''));
  }

  /** F573: page type in the handshake (server/socket/attachments.js `page`). Only four
   *  pages open a socket; the lobby is the rest because it has many URLs (`/`, `/index.html`, `/en`, `/en/`…). */
  static pageType(pathname) {
    const p = String(pathname || '');
    if (SocketClient.isRoomPage(p)) return 'room';
    if (SocketClient.isTournamentMatchPage(p)) return 'tmatch';
    if (/\/tournament(\.html)?$/.test(p)) return 'tournament';
    return 'lobby';
  }

  // ---------------------------------------------------------------------------
  // Socket-direct route (#415)
  // ---------------------------------------------------------------------------

  /** `{u, n}` from the `gvn_sock` cookie, or null (no cookie, malformed, or a recent path failure in this tab). */
  static directRoute() {
    try {
      const off = Number(sessionStorage.getItem(SocketClient.DIRECT_OFF_KEY));
      if (off && Date.now() - off < SocketClient.DIRECT_OFF_MS) return null;
      const m = document.cookie.match(/(?:^|;\s*)gvn_sock=([^;]+)/);
      if (!m) return null;
      const r = JSON.parse(decodeURIComponent(m[1]));
      if (!r || typeof r.n !== 'string' || typeof r.u !== 'string' || !/^https?:\/\//.test(r.u)) return null;
      return r;
    } catch (_) {
      return null;
    }
  }

  /**
   * One Socket, one Manager for the page's whole life: falling back only re-points the Manager's
   * uri, so every listener stays attached and no second connection can exist (#145 #367 #391).
   * Fallback when: the ticket is refused (any time), the first connect fails, or an
   * already-connected direct socket fails DIRECT_MAX_FAILS reconnects in a row. Never flips back on
   * this page; a path failure keeps the tab on CF for DIRECT_OFF_MS, a ticket refusal does not.
   */
  _bindDirectRoute() {
    let everConnected = false;
    let fails = 0;
    this.socket.on('connect', () => { everConnected = true; fails = 0; });
    this.socket.on('connect_error', (err) => {
      if (this._route === 'cf' || this._resuming) return; // #728: an unused leftover ticket says nothing about the route
      const ticketRefused = err && err.message === 'AUTH_TICKET';
      fails++;
      if (!ticketRefused && everConnected && fails < SocketClient.DIRECT_MAX_FAILS) return;
      // Refused credential (nonce reused by another tab, direct cookie expired): this page only — the
      // next page load brings a fresh nonce. A path
      // failure: remember for DIRECT_OFF_MS so this tab's next pages don't each wait it out again.
      this._fallbackToCf(!ticketRefused);
    });
    this._route = 'direct';
  }

  _fallbackToCf(remember) {
    this._route = 'cf';
    if (remember) {
      try { sessionStorage.setItem(SocketClient.DIRECT_OFF_KEY, String(Date.now())); } catch (_) { /* private mode */ }
    }
    if (!this.socket) return;
    this.socket.io.opts.query = {};
    this.socket.io.uri = window.location.origin;
    this.socket.io.timeout(12000);
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  /**
   * Run `callback` on every connect that follows a disconnect (not the first connect). Not the
   * Manager's 'reconnect' event: the #227 manual `sock.connect()` after `io server disconnect`
   * (graceful restart) never fires it (#472).
   */
  onReconnect(callback) {
    if (!this.socket) return this;
    let dropped = false;
    this.socket.on('disconnect', () => { dropped = true; });
    this.socket.on('connect', () => { if (dropped) { dropped = false; callback(); } });
    return this;
  }

  /** Register an event listener. Returns this for chaining. */
  on(event, callback) {
    if (!this.socket) return this;
    this.socket.on(event, callback);
    this._listeners.push({ event, callback });
    return this;
  }

  /**
   * Hold incoming events until the page's handlers exist (#393, #574).
   *
   * `socket-early.js` opens the socket in `<head>` (and `room-early-join.js`
   * emits the join intent there too), so server pushes on connect — `room:joined`,
   * `game:init`, `timer:sync`… — can arrive before the page's deferred modules
   * (`lobby.js` / `room-socket.js`) register their handlers. socket.io delivers
   * to whoever listens *now*, so those packets were lost. While held, every
   * incoming event is recorded with the listeners that already received it live;
   * `releaseEvents()` then hands each one, in arrival order, to the listeners
   * registered since.
   */
  holdEvents() {
    if (!this.socket || this._held || typeof this.socket.onAny !== 'function') return;
    this._held = [];
    this._onAnyHeld = (event, ...args) => {
      // onAny runs BEFORE the regular listeners (socket.io-client emitEvent),
      // so `listeners(event)` here is exactly the set getting it live.
      if (this._held.length < SocketClient.HOLD_MAX) {
        this._held.push({ event, args, at: Date.now(), seen: this.socket.listeners(event).slice() });
      }
    };
    this.socket.onAny(this._onAnyHeld);
  }

  /** Replay held events to late listeners, once, in arrival order; stop holding. */
  releaseEvents() {
    const held = this._held;
    if (!held) return;
    this._held = null;
    if (this.socket && typeof this.socket.offAny === 'function') this.socket.offAny(this._onAnyHeld);
    for (const { event, args, at, seen } of held) {
      if (!this.socket) return;
      const late = this.socket.listeners(event).filter((fn) => !seen.includes(fn));
      // How long the packet sat in the hold: clock code subtracts it so a
      // replayed serverTime isn't read as ~200 ms older than it is.
      this._replayAgeMs = Date.now() - at;
      for (const fn of late) {
        // Live, each packet is its own callback and a throwing handler loses only
        // that packet; keep it that way here, or one throw would drop every later
        // held event (room:joined included → overlay stuck, #40). Rethrown async
        // so the error is still reported.
        try {
          fn.apply(this.socket, args);
        } catch (e) {
          setTimeout(() => { throw e; });
        }
      }
      this._replayAgeMs = 0;
    }
  }

  /** ms the event being handled right now waited in the hold (0 for a live event). */
  replayAgeMs() {
    return this._replayAgeMs || 0;
  }

  /** Emit an event to the server. */
  emit(event, data) {
    if (!this.socket) return;
    this.socket.emit(event, data);
  }

  /**
   * Emit an event and wait for the server's ack, with a per-emit deadline.
   *
   * A separate method rather than a change to `emit()` above: every other
   * call site in the app fires and forgets, and giving them all ack semantics
   * is exactly the failure mode described below.
   *
   * `.timeout(ms)` sets the deadline for this one emit (socket.io-client
   * stores it in that emit's own `flags`), which is why it is safe here.
   * Socket.io also has a connection-level `retries` option that looks like
   * the ready-made version of this — it is not, and must not be enabled:
   * it applies to *every* emit regardless of whether an ack was asked for,
   * auto-attaches an ack callback to each one, and drains its queue strictly
   * one packet at a time. On this app's single shared page-wide socket that
   * means every fire-and-forget event (chat:message, room:sit, room:ready…)
   * would be resent `retries + 1` times because no handler acks them, and a
   * single unacked event would head-of-line block every event behind it,
   * game:move included. Verified against socket.io-client 4.8.3 source.
   *
   * @param {string}   event
   * @param {*}        data
   * @param {number}   timeoutMs  deadline for the ack
   * @param {Function} cb         err-first: `(err, response)`; `err` set means
   *                              the deadline passed with no ack
   */
  emitAck(event, data, timeoutMs, cb) {
    if (!this.socket) {
      cb(new Error('SOCKET_CLOSED'));
      return;
    }
    this.socket.timeout(timeoutMs).emit(event, data, cb);
  }

  /**
   * F572: this page now shows a board: `{ roomId }` or `{ tournamentId, pairingId }`. The handshake auth follows,
   * so a later reconnect enters the same board again. A multi-page board is entered by its own page load; this
   * is for a client that changes route on a live socket.
   */
  enter(place) {
    if (!this.socket) return;
    const now = this.socket.auth || {};
    const sameBoard = place.roomId ? now.roomId === place.roomId : now.tmatchPairingId === place.pairingId;
    if (!sameBoard) this.detach(); // leaving board A for board B; entering A twice must not read as an absence
    if (place.roomId) {
      Object.assign(this.socket.auth, { roomPage: true, roomId: place.roomId });
      this.socket.emit('room:join', { roomId: place.roomId });
    } else if (place.pairingId) {
      this.socket.auth.tmatchPairingId = place.pairingId;
      this.socket.emit('tmatch:subscribe', { tournamentId: place.tournamentId, pairingId: place.pairingId });
    }
  }

  /**
   * F572: the board is no longer shown but the socket stays. The server starts the same grace as for a dropped
   * connection; `room:leave` remains the explicit exit. No-op when no board is shown.
   */
  detach() {
    if (!this.socket) return;
    const { roomPage, roomId, tmatchPairingId, ...rest } = this.socket.auth || {};
    this.socket.auth = { ...rest, roomPage: false };
    // Offline: the drop already started the grace, and the next handshake names no board.
    if (!this.socket.connected) return;
    if (roomPage || roomId) this.socket.emit('room:detach');
    if (tmatchPairingId) this.socket.emit('tmatch:unsubscribe', { pairingId: tmatchPairingId });
  }

  /** Remove all registered listeners and disconnect. */
  destroy() {
    clearTimeout(this._retryTimer);
    clearTimeout(this._tabLimitTimer);
    this._tabLimitTimer = null;
    this._tabLimitDeferred = false;
    if (this._onTabLimitVis) {
      document.removeEventListener('visibilitychange', this._onTabLimitVis);
      this._onTabLimitVis = null;
    }
    if (!this.socket) return;
    for (const { event, callback } of this._listeners) {
      this.socket.off(event, callback);
    }
    this._listeners = [];
    this.socket.disconnect();
    this.socket = null;
    clearInterval(this._presenceTimer);
    clearInterval(this._livenessTimer);
    clearTimeout(this._reupTimer);
    // Release the shared slot too (TODO.md #145). Every caller of destroy()
    // navigates away immediately, so this is belt-and-braces — except on
    // session:tab_limit, where the page stays open and late scripts calling
    // SocketClient.shared() must receive this stopped instance rather than
    // spawning another refused connection.
    if (window.__gvnSharedClient === this && !this._tabLimit) window.__gvnSharedClient = null;
  }

  /**
   * Current user info, from the shared session cache (session.js).
   *
   * Used to decode the JWT locally; there is no longer a token to decode. The
   * returned object may briefly be null on the first paint after a fresh
   * login until `session:me` lands.
   */
  getUserInfo() {
    return window.GvnSession.getUser();
  }

  /**
   * Log out.
   *
   * Now a network call — the session lives on the server, so only the server
   * can end it (session.js logout()). If it fails the user is still signed in,
   * and navigating to the login page anyway would tell them they had logged
   * out of a shared machine when they had not. So on failure this stays put
   * and reports it.
   *
   * @returns {Promise<boolean>} true if the session was really ended
   */
  async logout() {
    const ok = await window.GvnSession.logout();
    if (!ok) return false;
    this.destroy();
    window.location.replace('login.html');
    return true;
  }

  // ---------------------------------------------------------------------------
  // Status banner
  // ---------------------------------------------------------------------------

  /** Bind a status banner DOM element. */
  bindStatusBanner(el) {
    this._statusEl = el;
    if (this._tabLimit && this._statusEl) {
      this._renderBanner();
      this._statusEl.classList.add('visible');
    }
    // Re-render the currently visible status text on language switch — it's
    // set via textContent (not data-i18n), so applyI18n() alone can't
    // translate it (TODO #45).
    window.addEventListener('langchange', () => {
      if (this._tabLimit && this._statusEl) this._renderBanner();
      else if (this._lastStatus) this._setStatus(this._lastStatus, this._lastDetail);
    });
  }

  // Site-wide presence (#372): on EVERY page, "away" = tab hidden or window unfocused. The server
  // treats away like offline (online list, counts, DM push, challenge picker).
  _bindPresence() {
    if (this._presenceBound) return;
    this._presenceBound = true;
    const report = () => this._reportPresence();
    document.addEventListener('visibilitychange', report);
    window.addEventListener('blur', report);
    window.addEventListener('focus', report);
    this._presenceTimer = setInterval(report, 5000); // safety net: blur/focus can be missed
  }

  /**
   * #435: a silently dead path (NAT rebinding, phone network switch, lossy VN→CF leg) leaves the socket
   * `connected` with nothing flowing: engine.io only notices at pingInterval + pingTimeout (~45 s), and
   * every emit meanwhile (own chat included) goes into the dead transport. Probe every LIVENESS_EVERY_MS
   * while the tab is visible; no ack within LIVENESS_ACK_MS → close the engine, which makes the SAME
   * Manager reconnect (no second socket, #145) and room-socket's silent rejoin resyncs the room.
   * Hidden tabs skip the probe (timers are throttled there); becoming visible probes at once.
   * #728: the direct route gets a shorter ack deadline, see LIVENESS_ACK_DIRECT_MS.
   */
  _bindLiveness() {
    if (this._livenessBound) return;
    this._livenessBound = true;
    this._livenessTimer = setInterval(() => this._probeLiveness(), SocketClient.LIVENESS_EVERY_MS);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this._probeLiveness(); });
    window.addEventListener('online', () => this._backOnline());
  }

  _probeLiveness() {
    const sock = this.socket;
    if (!sock || !sock.connected || this._tabLimit || document.hidden || this._probing) return;
    const engine = sock.io && sock.io.engine;
    if (!engine || typeof sock.timeout !== 'function') return;
    this._probing = true;
    // `{}` payload is required: the server's wrappedOn turns a bare first-arg ack fn into {} (lost ack).
    const deadline = this._route === 'direct' ? SocketClient.LIVENESS_ACK_DIRECT_MS : SocketClient.LIVENESS_ACK_MS;
    sock.timeout(deadline).emit('net:ping', {}, (err) => {
      this._probing = false;
      // A disconnect also fails the ack early (socket.io clears acks) — then the Manager is already on it.
      if (!err || this.socket !== sock || !sock.connected || sock.io.engine !== engine) return;
      engine.close();
    });
  }

  /**
   * #434: a reconnect whose websocket handshake errored lands on polling, and engine.io (tryAllTransports)
   * dropped websocket from that engine's list, so it never probes an upgrade again — the page stays on
   * long-polling (+1 RTT per back-to-back packet) until a reload. engine.io has no public "retry upgrade",
   * so after a backoff close the engine: the SAME Manager (#145) builds a fresh engine, websocket first.
   * Only at a quiet moment (tab visible, no liveness probe out, page not mid-game — `quietReconnectOk`),
   * and capped by REUPGRADE_DELAYS_MS so a network that really blocks websocket isn't dropped forever.
   */
  _scheduleReupgrade() {
    clearTimeout(this._reupTimer);
    const sock = this.socket;
    const engine = sock && sock.io && sock.io.engine;
    const name = engine && engine.transport && engine.transport.name;
    if (!name) return;
    if (name !== 'polling') { this._reupStep = 0; return; }
    const delays = SocketClient.REUPGRADE_DELAYS_MS;
    const step = this._reupStep || 0;
    if (step >= delays.length) return; // websocket keeps failing here: stay on polling
    this._reupStep = step + 1;
    this._reupTimer = setTimeout(() => this._tryReupgrade(sock, engine), delays[step]);
  }

  /**
   * #434 page hook helper: false while a seated player (`mySlot` set) is ready or has an unfinished game
   * (`ongoing`, or `interrupted` by the opponent's drop) — a transport drop then pauses the game or skips
   * the server's in-game grace. `{gameState, mySlot, isReady}` = RoomState's shape.
   */
  static seatIsQuiet(st) {
    if (!st || st.mySlot === null || st.mySlot === undefined) return true;
    if (st.isReady) return false;
    const status = st.gameState && st.gameState.status;
    return status !== 'ongoing' && status !== 'interrupted';
  }

  _tryReupgrade(sock, engine) {
    this._reupTimer = null;
    if (this.socket !== sock || !sock.connected || sock.io.engine !== engine) return;
    if (!engine.transport || engine.transport.name !== 'polling') return;
    let quiet = !document.hidden && !this._probing;
    if (quiet && typeof this.quietReconnectOk === 'function') {
      try { quiet = this.quietReconnectOk() !== false; } catch (_) { quiet = false; }
    }
    if (!quiet) {
      this._reupTimer = setTimeout(() => this._tryReupgrade(sock, engine), SocketClient.REUPGRADE_RECHECK_MS);
      return;
    }
    engine.close();
  }

  _reportPresence(force) {
    if (!this.socket || !this.socket.connected || this._tabLimit) return;
    // #492: on the room page room-socket.js is the one reporter (room:presence, sent once room:joined says
    // which room this page shows). Reporting here too sent every edge twice, and the forced report on
    // connect arrived before room:join and marked the member away for one room:updated (F3).
    if (SocketClient.isRoomPage(window.location.pathname)) return;
    const away = document.hidden || !document.hasFocus();
    if (!force && away === this._sentAway) return;
    this._sentAway = away;
    this.socket.emit('presence:set', { presence: away ? 'away' : 'active' });
  }

  _setStatus(status, detail) {
    if (status === 'connected') this._restarting = false;
    if (!this._statusEl) return;
    this._lastStatus = status;
    this._lastDetail = detail;

    // #367: a short drop is repaired by the silent auto-rejoin, so the banner
    // stays hidden unless the connection has been gone for BANNER_DELAY_MS —
    // a flashing "Mất kết nối" on every blip reads as an unstable site.
    if (status === 'connected') {
      clearTimeout(this._bannerTimer);
      this._bannerTimer = null;
      this._statusEl.classList.remove('visible');
      return;
    }
    if (status !== 'disconnected' && status !== 'reconnecting') return;
    if (this._statusEl.classList.contains('visible')) {
      this._renderBanner();
    } else if (!this._bannerTimer) {
      this._bannerTimer = setTimeout(() => {
        this._bannerTimer = null;
        if (this._lastStatus === 'connected') return;
        this._renderBanner();
        this._statusEl.classList.add('visible');
      }, SocketClient.BANNER_DELAY_MS);
    }
  }

  _renderBanner() {
    if (this._tabLimit) {
      this._statusEl.textContent = t('conn.too_many_tabs', { max: this._tabLimit });
      return;
    }
    this._statusEl.textContent = this._restarting ? t('conn.server_restarting')
      : this._lastStatus === 'reconnecting'
      ? t('conn.reconnecting_attempt', { n: this._lastDetail })
      : t('conn.disconnected_retrying');
  }
}

/** #367: how long a connection must stay lost before the top banner appears. */
SocketClient.BANNER_DELAY_MS = 8000;
/** #393: cap on held events — a page that never releases must not grow without bound. */
SocketClient.HOLD_MAX = 500;
/** #415: per-tab "direct failed, stay on Cloudflare" flag; attempt timeout on the direct path. */
SocketClient.DIRECT_OFF_KEY = 'gvn_sock_off';
SocketClient.DIRECT_TIMEOUT_MS = 4000;
SocketClient.DIRECT_MAX_FAILS = 5;
SocketClient.DIRECT_OFF_MS = 15 * 60 * 1000;
/** #731: a ticket lives 30 s from its issue; leave time for a slow handshake to bring it back. */
SocketClient.EARLY_TICKET_MS = 20 * 1000;
/** #728: the quick attempt after a drop; the jitter spreads the tabs that one proxy hiccup drops together. */
SocketClient.RESUME_DELAY_MS = 50;
SocketClient.RESUME_JITTER_MS = 350;
/** #728: on the direct route the quick attempt gives up early. A lost connection request is repeated after 1, 3 and 7 s, so one that
 *  fell into a short outage is slower than a fresh attempt. Not on Cloudflare, where a good handshake can take seconds. */
SocketClient.RESUME_DIRECT_TIMEOUT_MS = 1500;
/** #435: liveness probe cadence and ack deadline → a dead path is dropped within ~10 s, not ~45 s. */
SocketClient.LIVENESS_EVERY_MS = 4000;
SocketClient.LIVENESS_ACK_MS = 6000;
/** #728: on the direct route an ack takes tens of ms, so 2.5 s already covers three TCP retransmissions (after 0.2, 0.6
 *  and 1.4 s). Not on Cloudflare: at peak its slowest acks took 2.3-4.5 s on a path that was alive. */
SocketClient.LIVENESS_ACK_DIRECT_MS = 2500;
/** #434: wait before each attempt to leave a stuck polling transport (one per polling connect); then give up. */
SocketClient.REUPGRADE_DELAYS_MS = [30 * 1000, 2 * 60 * 1000, 10 * 60 * 1000];
/** #434: recheck cadence while the moment isn't quiet (hidden tab, own game running). */
SocketClient.REUPGRADE_RECHECK_MS = 15 * 1000;
/** B576: bounded retry delays after session:tab_limit (covers ~45 s engine.io timeout & tab close, then stops). */
SocketClient.TAB_LIMIT_RETRY_DELAYS_MS = [10 * 1000, 20 * 1000, 30 * 1000];
SocketClient.TAB_LIMIT_RETRY_JITTER_MS = 2 * 1000;

// Expose to global scope for ESM module usage
window.SocketClient = SocketClient;
