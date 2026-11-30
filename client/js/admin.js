/**
 * admin.js — staff console shell (R8 #205), page /admin. Asks GET /api/admin/me which tabs the
 * caller may see (the server still gates every queue call) and starts each tab's module the first
 * time it is shown. Tab = location.hash (#puzzles | #reports | #cheat | #integrity | #users | #news).
 */

'use strict';

(function () {
  const t = (key, vars) => (typeof window.t === 'function' ? window.t(key, vars) : key);
  const $ = (id) => document.getElementById(id);
  const TABS = { clubs: () => window.AdminClubs, puzzles: () => window.PuzzlesReview, reports: () => window.AdminReports, users: () => window.AdminUsers, cheat: () => window.AdminCheat, integrity: () => window.AdminIntegrity, news: () => window.AdminNews };

  // Open-queue counts on the tab labels. Users has no queue.
  const COUNT_URL = { puzzles: '/api/puzzles/review', cheat: '/api/admin/cheat-reports?page=1' };

  window.AdminPager = function pager(host, pg, go) {
    host.replaceChildren();
    if (!pg || pg.totalPages <= 1) return;
    const mk = (tag, text, cls) => { const n = document.createElement(tag); n.textContent = text; if (cls) n.className = cls; return n; };
    const prev = mk('button', t('rankings.prev'), 'pbtn');
    const next = mk('button', t('rankings.next'), 'pbtn');
    prev.type = next.type = 'button';
    prev.disabled = pg.page <= 1;
    next.disabled = pg.page >= pg.totalPages;
    prev.addEventListener('click', () => go(pg.page - 1));
    next.addEventListener('click', () => go(pg.page + 1));
    host.append(prev, mk('span', pg.page + ' / ' + pg.totalPages), next);
  };

  function setCount(tab, n) {
    let badge = tab.querySelector('.ptab__n');
    if (!badge) { badge = document.createElement('span'); badge.className = 'ptab__n'; tab.appendChild(badge); }
    badge.textContent = ' (' + n + ')';
  }

  function loadCounts(tabs) {
    for (const b of tabs) {
      const url = COUNT_URL[b.dataset.tab];
      if (!url) continue;
      fetch(url, { credentials: 'same-origin' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => { if (d && d.pagination) setCount(b, d.pagination.total); })
        .catch(() => { /* label stays plain */ });
    }
  }

  function show(name) {
    for (const key of Object.keys(TABS)) {
      const on = key === name;
      $('adm-' + key).hidden = !on;
      $('adm-tab-' + key).setAttribute('aria-selected', on ? 'true' : 'false');
    }
    TABS[name]().init();
  }

  function message(text) {
    const m = $('adm-msg');
    m.hidden = false;
    m.textContent = text;
  }

  async function init() {
    window.PlatformShell.build('admin'); // no nav item of its own (mockup highlights none)
    let me;
    try {
      const res = await fetch('/api/admin/me', { credentials: 'same-origin' });
      if (res.status === 401 || res.status === 403) return message(t('admin.login'));
      me = await res.json();
    } catch (err) {
      return message(t('admin.error'));
    }
    $('adm-role').textContent = t('admin.role_' + me.role);
    const allowed = [...document.querySelectorAll('#adm-tabs [data-perm]')].filter((b) => b.dataset.perm.split(' ').some((p) => me.permissions.includes(p))); // space-separated = any of
    if (!allowed.length) return message(t('admin.forbidden'));
    for (const b of allowed) {
      b.hidden = false;
      b.addEventListener('click', () => { location.hash = b.dataset.tab; });
    }
    $('adm-tabs').hidden = false;
    loadCounts(allowed);
    const fromHash = () => {
      const want = location.hash.slice(1);
      show(allowed.some((b) => b.dataset.tab === want) ? want : allowed[0].dataset.tab);
    };
    window.addEventListener('hashchange', fromHash);
    fromHash();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
