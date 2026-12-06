/**
 * platform-shell.js — Arena top nav + mobile tab bar, one header site-wide
 * (rankings, profile, clubs #189; lobby, history, tournament B193). Mirrors client/platform-arena-mockup.html:
 * sticky nav with link row, light/dark toggle, user chip; bottom tabs on mobile.
 *
 * Needs, in order: i18n.js, ui-mode.js, session.js. Builds DOM with
 * textContent only. The user chip (members and guests) opens a menu (B211: Hồ sơ · Cài đặt · Quản trị · Đăng xuất);
 * for members it asks /api/rankings/me for the username and /api/admin/me for the staff entry (guests / signed-out never call them).
 * Members also get the notification bell (#198): /api/notifications polled every
 * 60 s while visible, plus live `notify:new` via PlatformShell.pushNotification.
 * Left of the bell, a chat icon → social.html with the unread-DM badge (#370): `dmUnread` rides the
 * same /api/notifications poll; the chat page pushes fresher counts via PlatformShell.setDmUnread.
 */

'use strict';

(function () {
  const t = (key, vars) => (typeof window.t === 'function' ? window.t(key, vars) : key);
  const SPRITE = '/assets/icons/phosphor-sprite.svg?v=1d6d0a18'; // ?v=: /assets is immutable-cached
  // Mockup nav (Chơi / Phòng / Giải đấu are the lobby's three screens, B195).
  const ITEMS = [
    { id: 'lobby', href: '/index.html', key: 'shell.lobby' },
    { id: 'rooms', href: '/index.html#rooms', key: 'shell.rooms' },
    { id: 'tournaments', href: '/index.html#tournaments', key: 'tabs.tournaments' },
    { id: 'rankings', href: '/rankings.html', key: 'lobby.rankings' },
    { id: 'clubs', href: '/clubs.html', key: 'lobby.clubs' },
    { id: 'learn', href: '/puzzles', key: 'shell.learn' },
  ];
  const TABS = [
    { id: 'lobby', href: '/index.html', icon: 'ph-bold-house', key: 'shell.lobby' },
    { id: 'rooms', href: '/index.html#rooms', icon: 'ph-regular-door-open', key: 'shell.rooms' },
    { id: 'rankings', href: '/rankings.html', icon: 'ph-regular-crown-simple', key: 'lobby.rankings' },
    { id: 'tournaments', href: '/index.html#tournaments', icon: 'ph-regular-trophy', key: 'shell.tournaments_short' },
    { id: 'me', href: '/login.html', icon: 'ph-regular-user-circle', key: 'shell.me' },
  ];
  const CATS = ['caro', 'standard', 'freestyle', 'renju'];

  /** The member's most-played rating, e.g. "Caro VN 1612"; '' when unrated. */
  function bestRating(ratings) {
    let best = null;
    for (const c of CATS) {
      const r = ratings && ratings[c];
      if (r && (!best || r.games > best.r.games)) best = { c, r };
    }
    return best ? t('rankings.cat_' + best.c) + ' ' + Math.round(best.r.rating) : '';
  }

  function link(it, active, label) {
    const a = el('a', label);
    a.href = it.href;
    a.dataset.tab = it.id;
    if (it.id === active) { a.className = 'is-active'; a.setAttribute('aria-current', 'page'); }
    return a;
  }

  function el(tag, text, cls) {
    const n = document.createElement(tag);
    if (text !== undefined) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  }

  /** Sun glyph for the colour-mode button (the sprite has no sun/moon): ring + 8 rays, stroke-drawn. */
  function sunIcon() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('width', '18');
    svg.setAttribute('height', '18');
    svg.setAttribute('viewBox', '0 0 256 256');
    svg.setAttribute('aria-hidden', 'true');
    const g = document.createElementNS(ns, 'g');
    g.setAttribute('fill', 'none');
    g.setAttribute('stroke', 'currentColor');
    g.setAttribute('stroke-width', '16');
    g.setAttribute('stroke-linecap', 'round');
    const ring = document.createElementNS(ns, 'circle');
    ring.setAttribute('cx', '128'); ring.setAttribute('cy', '128'); ring.setAttribute('r', '56');
    g.appendChild(ring);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const ray = document.createElementNS(ns, 'line');
      ray.setAttribute('x1', (128 + 84 * Math.cos(a)).toFixed(1)); ray.setAttribute('y1', (128 + 84 * Math.sin(a)).toFixed(1));
      ray.setAttribute('x2', (128 + 104 * Math.cos(a)).toFixed(1)); ray.setAttribute('y2', (128 + 104 * Math.sin(a)).toFixed(1));
      g.appendChild(ray);
    }
    svg.appendChild(g);
    return svg;
  }

  function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('width', '18');
    svg.setAttribute('height', '18');
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', SPRITE + '#' + name);
    svg.appendChild(use);
    return svg;
  }

  function initials(name) {
    return String(name || '?').trim().slice(0, 2).toUpperCase();
  }

  // ── Notification bell (#198 slice 2) ──
  const bell = { items: [], unread: 0, btn: null, badge: null, panel: null };
  const notifListeners = [];

  /** The notifications page (social.js) shows the same list the bell holds — one fetch, one poll. */
  const notifications = {
    onChange(fn) { notifListeners.push(fn); fn(bell.items, bell.unread); },
    text: (n) => {
      const vars = { name: n.payload && n.payload.from ? n.payload.from.displayName : '' };
      if (n.payload && n.payload.club) vars.club = n.payload.club.name;
      if (n.payload && n.payload.roomName) vars.room = n.payload.roomName;
      if (n.payload && n.payload.event) { // B450 reminder: title + start time in the viewer's clock
        vars.event = n.payload.event.title;
        vars.time = new Date(n.payload.event.startsAt).toLocaleTimeString(document.documentElement.lang || undefined, { hour: '2-digit', minute: '2-digit' });
      }
      return t('notif.' + n.type, vars);
    },
    /** Inline answer buttons for notifications you act on (F443 room_invite), else null. */
    actions: (n) => (n.type === 'room_invite' && n.payload && n.payload.inviteId ? inviteActions(n) : null),
    /** Page change after accepting; a seam so tests can observe it. */
    go: (url) => window.location.assign(url),
    target: (n) => notifTarget(n),
    markRead: (id) => markRead(id),
    /** Refetch now — e.g. reading a DM thread deletes its `dm` row server-side; don't wait for the 60 s poll. */
    refresh: () => refreshBell(),
  };

  /**
   * Accept / Decline for a room invite (F443). Accept → the room page, where the normal join makes you a
   * spectator (no seat). 404 = the invite is gone (expired / server restarted / host left): say so, mark read.
   * State per invite (busy / error / gone) lives here, not in the DOM: a poll or live push re-renders the
   * panel mid-request and must neither unlock a pending Accept nor wipe its refusal (F444). Clicks only
   * lock the buttons in place (a re-render would drop keyboard focus); the result re-renders once.
   */
  const inviteState = new Map(); // inviteId → { busy?, err?, gone? }
  function inviteActions(n) {
    const id = n.payload.inviteId;
    const st = inviteState.get(id) || {};
    const path = '/api/room-invites/' + encodeURIComponent(id);
    const box = el('div', undefined, 'pbell__acts');
    if (st.gone) { box.append(el('span', t('notif.room_gone'), 'pbell__err')); return box; }
    const mk = (act, key, cls) => {
      const b = el('button', t(key), 'pbell__act pbtn ' + cls);
      b.type = 'button';
      b.dataset.act = act;
      b.disabled = !!st.busy;
      return b;
    };
    const ok = mk('accept', 'notif.room_accept', 'pbtn--primary');
    const no = mk('decline', 'notif.room_decline', '');
    const err = el('span', st.err || '', 'pbell__err');
    err.setAttribute('role', 'status');
    const begin = () => { inviteState.set(id, { busy: true }); ok.disabled = true; no.disabled = true; err.textContent = ''; };
    const settle = (next) => { if (next) inviteState.set(id, next); else inviteState.delete(id); renderBell(); };
    const fail = async (res) => {
      const body = res ? await res.json().catch(() => ({})) : {};
      settle({ err: body.error || t('notif.room_error') });
    };
    ok.addEventListener('click', async () => {
      begin();
      let res = null;
      try { res = await fetch(path + '/accept', { method: 'POST', credentials: 'same-origin' }); } catch (_) { /* offline */ }
      if (res && res.ok) {
        const body = await res.json().catch(() => ({}));
        if (body.roomId) return notifications.go('/room.html?id=' + encodeURIComponent(body.roomId));
      }
      if (res && res.status === 404) { settle({ gone: true }); return markRead(n.id); }
      return fail(res);
    });
    no.addEventListener('click', async () => {
      begin();
      let res = null;
      try { res = await fetch(path, { method: 'DELETE', credentials: 'same-origin' }); } catch (_) { /* offline */ }
      if (res && res.ok) { inviteState.delete(id); return refreshBell(); }
      return fail(res);
    });
    box.append(ok, no, err);
    return box;
  }

  /**
   * Small live toast for shell pages (the room page has its own in chat-ui.js, which these pages do not load);
   * same `.toast` classes from main.css. Used by socket-client for room invites (F444).
   */
  function toast(message, type = 'info', duration = 4000) {
    let stack = document.getElementById('toast-stack');
    if (!stack) {
      stack = el('div', undefined, 'toast-stack');
      stack.id = 'toast-stack';
      stack.setAttribute('aria-live', 'polite');
      document.body.appendChild(stack);
    }
    const item = el('div', message, 'toast toast--' + type);
    item.style.animationDelay = '0s, ' + Math.max(duration - 400, 0) + 'ms';
    stack.appendChild(item);
    setTimeout(() => { if (item.parentNode) item.remove(); }, duration);
    while (stack.children.length > 5) stack.removeChild(stack.firstChild);
  }

  /** Club notifications open the channel they are about (B447: chat ones land on trò-chuyện). */
  const CLUB_HASH = { club_request: '#ch=requests', club_mention: '#ch=chat', club_all: '#ch=chat', club_pin: '#ch=chat', club_poll: '#ch=chat', club_event: '#ch=events' };

  function notifTarget(n) {
    const from = n.payload && n.payload.from;
    if (n.type === 'friend_accepted' && from) return '/u/' + encodeURIComponent(from.username);
    if (n.type === 'challenge_accepted' && n.payload && n.payload.roomId) return '/room.html?id=' + encodeURIComponent(n.payload.roomId);
    if (n.type.startsWith('club_') && n.payload && n.payload.club) return '/c/' + encodeURIComponent(n.payload.club.slug) + (CLUB_HASH[n.type] || '');
    if (n.type === 'dm' && from) return '/social.html#dm=' + encodeURIComponent(from.username);
    return '/social.html';
  }

  function renderBell() {
    for (const fn of notifListeners) fn(bell.items, bell.unread);
    if (!bell.btn) return;
    bell.badge.textContent = bell.unread > 99 ? '99+' : String(bell.unread);
    bell.badge.hidden = bell.unread === 0;
    bell.btn.setAttribute('aria-label', t('notif.title') + (bell.unread ? ' (' + bell.unread + ')' : ''));
    bell.panel.replaceChildren();
    const head = el('div', undefined, 'pbell__head');
    const readAll = el('button', t('notif.read_all'), 'pbell__link');
    readAll.type = 'button';
    readAll.disabled = bell.unread === 0;
    readAll.addEventListener('click', () => markRead(null));
    head.append(el('b', t('notif.title')), readAll);
    bell.panel.appendChild(head);
    if (!bell.items.length) bell.panel.appendChild(el('p', t('notif.empty'), 'pbell__empty'));
    for (const n of bell.items.slice(0, 8)) {
      const acts = notifications.actions(n);
      if (acts) { // not a link: the row's own buttons answer it
        const row = el('div', undefined, 'pbell__item pbell__item--invite' + (n.read ? '' : ' is-unread'));
        row.append(el('span', notifications.text(n)), acts);
        bell.panel.appendChild(row);
        continue;
      }
      const a = el('a', notifications.text(n), 'pbell__item' + (n.read ? '' : ' is-unread'));
      a.href = notifTarget(n);
      a.addEventListener('click', () => { if (!n.read) markRead(n.id); });
      bell.panel.appendChild(a);
    }
    const all = el('a', t('notif.open_social'), 'pbell__all');
    all.href = '/social.html#notifs'; // #370: the chat page's notifications view
    bell.panel.appendChild(all);
  }

  function markRead(id) {
    fetch('/api/notifications/read', {
      method: 'POST', credentials: 'same-origin', keepalive: true, // the click also navigates away: don't let unload abort it
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(id == null ? {} : { id }),
    }).then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (!d) return;
      bell.items.forEach((n) => { if (id == null || n.id === id) n.read = true; });
      bell.unread = d.unread;
      renderBell();
    }).catch(() => { /* next poll fixes it */ });
  }

  /**
   * One round trip for what every member page's nav needs (B269): /api/shell =
   * { me, admin, notifications }. api-early.js may already have it in flight
   * (index.html). Parsed once and kept SHELL_TTL ms so the page's own script can
   * reuse `me` (fetchMe) instead of asking /api/rankings/me again.
   */
  const SHELL_TTL = 15000;
  let shellP = null;
  let shellAt = 0;
  function loadShell() {
    if (shellP && Date.now() - shellAt < SHELL_TTL) return shellP;
    const u = window.GvnSession && window.GvnSession.getUser && window.GvnSession.getUser();
    if (!u || u.isGuest) return Promise.resolve(null);
    const init = { credentials: 'same-origin' };
    shellAt = Date.now();
    shellP = (window.GvnEarly ? window.GvnEarly.fetch('/api/shell', init) : fetch('/api/shell', init))
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    return shellP;
  }

  /** Drop-in for `fetch('/api/rankings/me', …)`: Response-like from the shell payload, else a real fetch. */
  function fetchMe() {
    return loadShell().then((b) => (b && b.me
      ? { ok: true, status: 200, json: () => Promise.resolve(b.me) }
      : fetch('/api/rankings/me', { credentials: 'same-origin' })));
  }

  let bellPrimed = false;
  function refreshBell() {
    if (document.hidden) return Promise.resolve();
    // First call rides the shell payload; every later poll hits /api/notifications.
    const first = bellPrimed ? Promise.resolve(null) : (bellPrimed = true, loadShell().then((b) => (b && b.notifications) || null));
    return first
      .then((pre) => pre || fetch('/api/notifications', { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)))
      .then((d) => { if (d) { bell.items = d.items; bell.unread = d.unread; renderBell(); if (typeof d.dmUnread === 'number') setDmUnread(d.dmUnread); } })
      .catch(() => { /* offline: keep what we have */ });
  }

  /** Live push from the socket (`notify:new`): put it on top without a refetch. */
  function pushNotification(n) {
    if (!bell.btn || !n) return;
    bell.items = [n].concat(bell.items.filter((x) => x.id !== n.id));
    bell.unread = typeof n.unread === 'number' ? n.unread : bell.unread + 1;
    renderBell();
  }

  // ── Chat icon (#370) ──
  const chat = { link: null, badge: null, unread: 0 };

  function setDmUnread(n) {
    chat.unread = Math.max(0, n | 0);
    if (!chat.link) return;
    chat.badge.textContent = chat.unread > 99 ? '99+' : String(chat.unread);
    chat.badge.hidden = chat.unread === 0;
    chat.link.setAttribute('aria-label', t('shell.chat') + (chat.unread ? ' (' + chat.unread + ')' : ''));
  }

  function mountChat(right, active) {
    const a = el('a', undefined, 'pnav__mode pbell__btn pchat__btn');
    a.href = '/social.html';
    if (active === 'social') a.setAttribute('aria-current', 'page');
    a.appendChild(icon('ph-regular-chat-circle'));
    const badge = el('span', '0', 'pbell__badge');
    badge.hidden = true;
    a.appendChild(badge);
    right.appendChild(a);
    Object.assign(chat, { link: a, badge });
    setDmUnread(chat.unread);
  }

  function mountBell(right) {
    const wrap = el('div', undefined, 'pbell');
    const btn = el('button', undefined, 'pnav__mode pbell__btn');
    btn.type = 'button';
    btn.setAttribute('aria-haspopup', 'true');
    btn.setAttribute('aria-expanded', 'false');
    btn.appendChild(icon('ph-regular-bell'));
    const badge = el('span', '0', 'pbell__badge');
    badge.hidden = true;
    btn.appendChild(badge);
    const panel = el('div', undefined, 'pbell__panel');
    panel.hidden = true;
    const toggle = (open) => {
      panel.hidden = !open;
      btn.setAttribute('aria-expanded', String(open));
      if (open) refreshBell();
    };
    btn.addEventListener('click', (e) => { e.stopPropagation(); toggle(panel.hidden); });
    document.addEventListener('click', (e) => { if (!wrap.contains(e.target)) toggle(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) { toggle(false); btn.focus(); } });
    wrap.append(btn, panel);
    right.appendChild(wrap);
    Object.assign(bell, { btn, badge, panel });
    renderBell();
    refreshBell();
    if (!bell.timer) bell.timer = setInterval(refreshBell, 60000);
    startPresenceBeat();
  }

  // Site-wide presence (#372) for pages without a socket: members post active/away every 20s; the
  // server drops a user whose beats stop (tab closed). Socket pages report over the socket as well —
  // the server treats "present" as a union, so the two never disagree.
  let beatTimer = null;
  let beatAway = null;
  // #487: one server-side beat slot per tab, so a hidden tab's 'away' never overrides a visible one.
  // Kept in sessionStorage (per tab, survives page-to-page navigation): a fresh id per page load would
  // leave the previous page's 'active' slot alive for the TTL after the tab is hidden.
  const beatTab = (() => {
    try {
      let id = sessionStorage.getItem('gvn_beat_tab');
      if (!id) { id = Math.random().toString(36).slice(2, 12) || 't'; sessionStorage.setItem('gvn_beat_tab', id); }
      return id;
    } catch (_) { return ''; } // storage blocked: shared slot, the pre-#487 behaviour
  })();
  let edgeTimer = null;
  // mode: 'first' always sends; 'tick' = the 20s heartbeat (silent once away was reported);
  // 'edge' = focus/blur/visibility — sends only when active/away actually flipped (the server
  // rate-limits per member, and a 429 would silently drop us offline).
  function beat(mode) {
    const away = document.hidden || !document.hasFocus();
    if (mode === 'edge' && away === beatAway) return;
    if (mode === 'tick' && away && beatAway === true) return;
    beatAway = away;
    fetch('/api/presence', {
      method: 'POST', credentials: 'same-origin', keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ presence: away ? 'away' : 'active', tab: beatTab }),
    }).then((r) => (r && r.status === 200 && !away ? r.json() : null))
      .then((d) => { if (d && Array.isArray(d.assignments)) goToAssignment(d.assignments); })
      .catch(() => { /* offline: the server expires us */ });
  }
  /** #562: an auto-queue match is waiting — same redirect rule as the socket path (GvnSession.assignedMatchUrl). */
  function goToAssignment(list) {
    const S = window.GvnSession;
    if (!S || !S.assignedMatchUrl) return;
    for (const a of list) {
      const url = S.assignedMatchUrl(a);
      if (!url) continue;
      toast(t('tournaments.match_assigned_toast', { name: (a && a.opponentName) || '' }));
      notifications.go(url);
      return;
    }
  }
  function startPresenceBeat() {
    if (beatTimer) return;
    // Not on the page-load critical path (B269: one nav request): first beat shortly after load.
    setTimeout(() => beat('first'), 3000);
    beatTimer = setInterval(() => beat('tick'), 20000);
    // blur + visibilitychange fire together on a tab switch: coalesce into one report.
    const edge = () => { clearTimeout(edgeTimer); edgeTimer = setTimeout(() => beat('edge'), 250); };
    document.addEventListener('visibilitychange', edge);
    window.addEventListener('blur', edge);
    window.addEventListener('focus', edge);
  }

  const chip = { av: null, name: '' };

  /** Show `url` (or initials when null) on the nav chip — called on load and right after an avatar change. */
  function setMyAvatar(url) {
    if (!chip.av) return;
    chip.av.textContent = url ? '' : initials(chip.name);
    chip.av.style.backgroundImage = url ? 'url("' + url + '")' : '';
  }

  /** User chip + dropdown (B211): Hồ sơ · Bạn bè & tin nhắn · Cài đặt · Quản trị (staff) · Đăng xuất; guests get Cài đặt · Tạo tài khoản. */
  function mountAccount(right, user) {
    const member = !user.isGuest;
    const wrap = el('div', undefined, 'pnav__acct');
    const me = el('button', undefined, 'pnav__me');
    me.type = 'button';
    me.setAttribute('aria-haspopup', 'true');
    me.setAttribute('aria-expanded', 'false');
    me.setAttribute('aria-label', t('shell.account_menu'));
    const name = el('span', undefined, 'pnav__name');
    const av = el('span', initials(user.displayName), 'pav');
    chip.av = av;
    chip.name = user.displayName;
    name.append(user.displayName);   // chip = avatar + name only; rating lives in the menu header
    me.append(av, name, icon('ph-regular-caret-down'));

    const menu = el('div', undefined, 'pnav__menu');
    menu.hidden = true;
    menu.setAttribute('role', 'menu');
    const sub = el('small', member ? t('shell.unrated') : t('nav.guest_badge'));
    const who = el('div', user.displayName, 'pnav__who');
    who.append(sub);
    menu.append(who);
    const item = (tag, iconName, label, href) => {
      const n = el(tag, undefined, 'pnav__item');
      if (href) n.href = href; else n.type = 'button';
      n.setAttribute('role', 'menuitem');
      n.append(icon(iconName), el('span', label));
      return n;
    };
    // Opened from a room → Settings shows a floating "back to room" button; elsewhere it adds nothing.
    const settingsHref = () => (/^(?:\/en)?\/room(\.html)?$/.test(location.pathname)
      ? '/settings.html?return=' + encodeURIComponent(location.pathname + location.search) : '/settings.html');
    const profile = member ? item('a', 'ph-regular-user-circle', t('shell.menu_profile'), '#') : null;
    const social = member ? item('a', 'ph-regular-chat-circle', t('shell.menu_social'), '/social.html') : null; // #233: the only text entry to Bạn bè
    const admin = member ? item('a', 'ph-regular-shield-check', t('shell.menu_admin'), '/admin') : null;
    if (admin) { admin.hidden = true; admin.classList.add('pnav__item--staff'); }
    menu.append(...[profile, social, item('a', 'ph-regular-gear-six', t('gset.title'), settingsHref()), admin, el('hr')].filter(Boolean));
    if (member) {
      const out = item('button', 'ph-regular-sign-out', t('gset.btn_logout'));
      out.addEventListener('click', async () => {
        out.disabled = true;
        const ok = window.GvnSession && window.GvnSession.logout ? await window.GvnSession.logout() : false;
        if (ok) window.location.replace('/login.html'); else out.disabled = false;
      });
      menu.appendChild(out);
    } else {
      menu.appendChild(item('a', 'ph-regular-user-plus', t('gset.btn_create_account'), '/login.html'));
    }

    const toggle = (open) => {
      menu.hidden = !open;
      me.setAttribute('aria-expanded', String(open));
    };
    me.addEventListener('click', (e) => { e.stopPropagation(); toggle(menu.hidden); });
    document.addEventListener('click', (e) => { if (!wrap.contains(e.target)) toggle(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) { toggle(false); me.focus(); } });
    wrap.append(me, menu);
    right.appendChild(wrap);
    if (!member) return;

    fetchMe()
      .then((r) => (r.ok ? r.json() : null))
      .then((m) => {
        if (!m) return;
        sub.textContent = bestRating(m.ratings) || t('shell.unrated');
        setMyAvatar(m.avatarUrl);
        if (m.username) {
          profile.href = '/u/' + encodeURIComponent(m.username);
          const tab = document.querySelector('.ptabbar a[data-tab="me"]');
          if (tab) { tab.setAttribute('href', profile.getAttribute('href')); tab.removeAttribute('aria-disabled'); }
        }
      })
      .catch(() => { /* chip stays inert */ });
    loadShell()
      .then((b) => (b ? b.admin : fetch('/api/admin/me', { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null))))
      .then((a) => { if (a && Array.isArray(a.permissions) && a.permissions.includes('admin.access')) admin.hidden = false; })
      .catch(() => { /* no staff entry */ });
  }

  function build(active) {
    const host = document.getElementById('pl-shell');
    if (!host) return;
    host.replaceChildren();

    const nav = el('header', undefined, 'pnav');
    const brand = el('a', undefined, 'pnav__brand');
    brand.href = '/index.html';
    // typographic logo: wordmark only, no icon mark; "3CR" carries the brand colour
    const word = el('span', 'Play', 'pnav__word');
    word.appendChild(el('b', '3CR'));
    brand.append(word);

    const links = el('nav', undefined, 'pnav__links');
    links.setAttribute('aria-label', t('shell.nav'));
    for (const it of ITEMS) links.appendChild(link(it, active, t(it.key)));

    const right = el('div', undefined, 'pnav__right');
    const mode = el('button', undefined, 'pnav__mode');
    mode.type = 'button';
    mode.setAttribute('aria-label', t('shell.toggle_mode'));
    mode.appendChild(sunIcon());
    mode.addEventListener('click', () => {
      if (window.setColorMode && window.getColorMode) window.setColorMode(window.getColorMode() === 'light' ? 'dark' : 'light');
    });
    const user = window.GvnSession && window.GvnSession.getUser && window.GvnSession.getUser();
    // Mockup order: [mode] [chat] [bell] [me ▾]. Settings lives in the chip menu (B211), not a gear.
    right.appendChild(mode);
    if (user && !user.isGuest) { mountChat(right, active); mountBell(right); }
    if (user) {
      mountAccount(right, user);
    } else {
      const login = el('a', t('shell.login'), 'pnav__login');
      login.href = '/login.html';
      right.appendChild(login);
    }

    nav.append(brand, links, right);

    const tabbar = el('nav', undefined, 'ptabbar');
    tabbar.setAttribute('aria-label', t('shell.nav_mobile'));
    for (const it of TABS) {
      const a = link(it, active);
      // #452: inert until /me gives /u/<name> — '#' resolves to /# (lobby) under <base href="/">
      if (it.id === 'me' && user && !user.isGuest) { a.removeAttribute('href'); a.setAttribute('aria-disabled', 'true'); }
      a.append(icon(it.icon), el('span', t(it.key)));
      tabbar.appendChild(a);
    }
    host.append(nav, tabbar);
    document.body.classList.add('pshell');
    wireSwipe();
    arrivalSlide();
  }

  /** Move the active marker without rebuilding (lobby's Chơi ↔ Giải đấu tab switch). */
  function setActive(active) {
    document.querySelectorAll('.pnav__links a, .ptabbar a').forEach((a) => {
      const on = a.dataset.tab === active;
      a.classList.toggle('is-active', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  }

  // ── #421: phone swipe between the tab-bar pages (Sảnh ↔ Phòng ↔ Xếp hạng ↔ Giải đấu ↔ Tôi) ──
  // The page follows the finger once the gesture locks horizontal; on release it either slides
  // off and the next/previous tab opens (past 30 % of the width, or a flick), or springs back.
  // No wrap: past the first/last tab the drag only rubber-bands. Only while the tab bar is shown and
  // the active page is one of its tabs. Gestures that belong to something else are left alone:
  // inputs, the board, horizontal scrollers (live strip, brackets, tables), open dialogs, the OS
  // back-gesture edges, zoom. What moves: <main>'s visible children, via the `translate` property
  // (pages' own transform animations keep running; fixed docks keep the viewport as containing block).
  const SWIPE = { lock: 10, commit: 0.3, flickMin: 40, flick: 0.4, edge: 24, resist: 0.25 };
  const SWIPE_KEY = 'pswipe'; // sessionStorage: direction for the arrival slide on the next page
  const NO_SWIPE = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], canvas, .gboard, [data-no-swipe], dialog, [role="dialog"], [aria-modal="true"]';

  /** True when the touch starts inside something that scrolls sideways itself. */
  function inHScroller(node) {
    for (let n = node; n && n !== document.body && n.nodeType === 1; n = n.parentElement) {
      if (n.scrollWidth > n.clientWidth + 1) {
        const ox = getComputedStyle(n).overflowX;
        if (ox === 'auto' || ox === 'scroll') return true;
      }
    }
    return false;
  }

  /** The tab link a swipe goes to, or null. dir = +1 (next, finger moved left) / -1 (previous). */
  function swipeTarget(dir) {
    const bar = document.querySelector('.ptabbar');
    if (!bar || !bar.getClientRects().length) return null; // desktop: bar is display:none
    const tabs = [...bar.querySelectorAll('a[data-tab]')];
    const i = tabs.findIndex((a) => a.classList.contains('is-active'));
    if (i < 0) return null; // clubs/learn/social/settings: not a tab-bar page
    const to = tabs[i + dir];
    if (!to) return null;
    const href = to.getAttribute('href');
    return href && href !== '#' ? to : null; // Tôi before /me answered
  }

  const reducedMotion = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  function motion() {
    const cs = getComputedStyle(document.documentElement);
    return {
      dur: parseFloat(cs.getPropertyValue('--pswipe-dur')) || 240,
      ease: cs.getPropertyValue('--pswipe-ease').trim() || 'ease-out',
      inShift: parseFloat(cs.getPropertyValue('--pswipe-in')) || 0.3, // arrival starts this fraction of the width away
    };
  }

  /** The parts of the page that move: visible children of <main>. */
  function panes() {
    const main = document.querySelector('main');
    return main ? [...main.children].filter((c) => !c.hidden && c.getClientRects().length) : [];
  }

  /** Drop every swipe offset/animation (spring-back done, same-page switch, back from bfcache). */
  function resetPanes() {
    const main = document.querySelector('main');
    if (!main) return;
    for (const c of main.children) {
      c.style.translate = '';
      if (c.getAnimations) c.getAnimations().forEach((a) => { if (a.id === 'pswipe') a.cancel(); });
    }
  }

  /** Animate the panes from x0 to x1 px; fill forwards (the caller resets). Calls done() at the end. */
  function movePanes(list, x0, x1, dur, ease, done) {
    if (!list.length || typeof list[0].animate !== 'function' || reducedMotion() || dur <= 0) { done(); return; }
    let left = list.length;
    for (const c of list) {
      c.style.translate = '';
      const a = c.animate([{ translate: x0 + 'px 0' }, { translate: x1 + 'px 0' }], { duration: dur, easing: ease, fill: 'forwards' });
      a.id = 'pswipe';
      a.onfinish = a.oncancel = () => { if (--left === 0) done(); };
    }
  }

  /** Arrival: the new page's content slides in from the side the finger pushed it from. */
  function slideIn(dir) {
    if (reducedMotion()) return;
    const m = motion();
    const list = panes();
    movePanes(list, dir * window.innerWidth * m.inShift, 0, m.dur, m.ease, () => list.forEach((c) => c.getAnimations && c.getAnimations().forEach((a) => { if (a.id === 'pswipe') a.cancel(); })));
  }

  /** Released past the threshold: slide the page off, then open the tab. */
  function commitSwipe(to, dir, x) {
    const m = motion();
    const w = window.innerWidth;
    const bare = (p) => p.replace(/^\/en(?=\/|$)/, '') || '/'; // #548: '/en/' and '/' are the same lobby
    const samePage = bare(new URL(to.href, location.href).pathname) === bare(location.pathname);
    const rest = Math.max(0, 1 - Math.abs(x) / w); // remaining distance → shorter settle
    movePanes(panes(), x, -dir * w, Math.max(120, Math.round(m.dur * rest)), m.ease, () => {
      if (!samePage) {
        try { sessionStorage.setItem(SWIPE_KEY, JSON.stringify({ dir, at: Date.now() })); } catch (_) { /* no slide */ }
        to.click(); // the page stays slid off until the next one paints (pageshow resets it on Back)
        return;
      }
      to.click(); // lobby screens switch by hash
      resetPanes();
      slideIn(dir);
    });
  }

  function wireSwipe() {
    if (document.__pswipe) return; // one set of document listeners, even if the shell module loads twice
    document.__pswipe = true;
    let g = null;
    const follow = (x) => { for (const c of g.panes) c.style.translate = x ? x + 'px 0' : ''; };
    const springBack = (s, x) => {
      const m = motion();
      movePanes(s.panes, x, 0, m.dur, m.ease, resetPanes);
    };
    document.addEventListener('touchstart', (e) => {
      g = null;
      if (e.touches.length !== 1) return;
      const p = e.touches[0];
      const w = window.innerWidth;
      if (p.clientX < SWIPE.edge || p.clientX > w - SWIPE.edge) return;
      if (window.visualViewport && window.visualViewport.scale > 1.01) return;
      const tgt = e.target;
      if (tgt.closest && tgt.closest(NO_SWIPE)) return;
      // lobby modals stay in the DOM hidden by CSS (no `hidden`): only a visible one blocks
      if ([...document.querySelectorAll('dialog[open], [aria-modal="true"]')].some((m) => m.getClientRects().length)) return;
      if (inHScroller(tgt)) return;
      const t = Date.now();
      g = { x: p.clientX, y: p.clientY, lock: false, dx: 0, lx: p.clientX, lt: t, v: 0 };
    }, { passive: true });
    // Not passive: once the gesture is ours, preventDefault keeps the page from also scrolling.
    document.addEventListener('touchmove', (e) => {
      if (!g) return;
      const p = e.touches[0];
      const dx = p.clientX - g.x, dy = p.clientY - g.y;
      if (!g.lock) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE.lock) return;
        const sel = window.getSelection && window.getSelection();
        if (Math.abs(dy) >= Math.abs(dx) || e.cancelable === false || (sel && String(sel))) { g = null; return; } // a scroll
        g.next = swipeTarget(1);
        g.prev = swipeTarget(-1);
        if (!g.next && !g.prev) { g = null; return; } // not a tab page / desktop
        g.lock = true;
        g.reduce = reducedMotion();
        g.panes = g.reduce ? [] : panes();
      }
      if (e.cancelable) e.preventDefault();
      const t = Date.now();
      if (t > g.lt) { g.v = 0.6 * ((p.clientX - g.lx) / (t - g.lt)) + 0.4 * g.v; g.lx = p.clientX; g.lt = t; }
      g.dx = dx;
      const to = dx < 0 ? g.next : g.prev;
      follow(to ? dx : dx * SWIPE.resist); // no tab that way: rubber band
    }, { passive: false });
    document.addEventListener('touchend', (e) => {
      const s = g;
      g = null;
      if (!s || !s.lock) return;
      const x = e.changedTouches[0].clientX - s.x;
      const dir = x < 0 ? 1 : -1;
      const to = dir > 0 ? s.next : s.prev;
      const far = Math.abs(x) >= SWIPE.commit * window.innerWidth;
      const flick = Math.abs(x) >= SWIPE.flickMin && Math.abs(s.v) >= SWIPE.flick && Math.sign(s.v) === Math.sign(x);
      if (to && (far || flick)) commitSwipe(to, dir, to ? x : x * SWIPE.resist);
      else springBack(s, to ? x : x * SWIPE.resist);
    }, { passive: true });
    document.addEventListener('touchcancel', () => {
      const s = g;
      g = null;
      if (s && s.lock) springBack(s, s.dx);
    }, { passive: true });
    // Back/forward cache restores the page as it was left: slid off. Put it back.
    window.addEventListener('pageshow', (e) => { if (e.persisted) resetPanes(); });
  }

  /** Arrival half of a cross-page swipe: slide in once, only if the swipe was just now. */
  function arrivalSlide() {
    let v = null;
    try { v = JSON.parse(sessionStorage.getItem(SWIPE_KEY) || 'null'); sessionStorage.removeItem(SWIPE_KEY); } catch (_) { return; }
    if (v && (v.dir === 1 || v.dir === -1) && Date.now() - v.at < 4000) slideIn(v.dir);
  }

  /** Avatar circle: image if the member has one, else initials. cls e.g. 'pav--xl pav--sq'. */
  function avatar(url, name, cls, ident) {
    const a = el('span', url ? '' : (ident && ident.tag) || initials(name), 'pav' + (cls ? ' ' + cls : '') + (!url && ident && ident.color ? ' pav--c-' + ident.color : ''));
    if (url) a.style.backgroundImage = 'url("' + url + '")';
    a.setAttribute('aria-hidden', 'true');
    return a;
  }

  /** Ticket meta line (ticket-rows.md): one <span> per fact, spaced by CSS gap — never a joined "a · b" string. */
  function meta(parts) {
    const box = el("div", undefined, "prow__m prow__meta");
    for (const p of [].concat(parts)) if (p) box.appendChild(el("span", p));
    return box;
  }

  window.PlatformShell = { _swipeTarget: swipeTarget, build, setActive, initials, avatar, meta, icon, pushNotification, toast, setMyAvatar, setDmUnread, notifications, fetchMe };
})();
