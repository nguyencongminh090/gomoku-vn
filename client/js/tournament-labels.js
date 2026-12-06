'use strict';

/**
 * tournament-labels.js — the tournament list (tournaments.js) and the detail page (tournament-detail.js)
 * read times the same way: "Hôm nay 19:30", "còn 25 phút", "10 phút + 5 giây", "14/12" + "Chủ nhật" (#539).
 *
 * UMD, like escape-utils.js: a classic <script> in index.html and tournament.html attaches it to
 * `globalThis.TournamentLabels`; Jest `require()`s it. Labels go through the page's global `t()` at call time.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.TournamentLabels = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const tr = (key, vars) => globalThis.t(key, vars);
  const pad = (n) => String(n).padStart(2, '0');
  function sameDay(a, b) { return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate(); }

  /** "Hôm nay 19:30" / "Ngày mai 19:30" / "14/12 lúc 19:30"; '' for no or a bad time. */
  function whenLabel(iso, now = new Date()) {
    const d = new Date(iso);
    if (!iso || isNaN(d.getTime())) return '';
    const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    const tomorrow = new Date(now); tomorrow.setDate(now.getDate() + 1);
    if (sameDay(d, now)) return tr('tournaments.when_today', { time: hm });
    if (sameDay(d, tomorrow)) return tr('tournaments.when_tomorrow', { time: hm });
    return tr('tournaments.when_date', { date: `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`, time: hm });
  }

  /** "còn 25 phút" / "còn 3 giờ" / "còn 2 ngày"; '' once the time has passed. */
  function leftLabel(iso, now = Date.now()) {
    const ms = Date.parse(iso) - now;
    if (!(ms > 0)) return '';
    const min = Math.ceil(ms / 60_000);
    if (min < 60) return tr('tournaments.left_minutes', { n: min });
    const h = Math.round(min / 60);
    if (h < 48) return tr('tournaments.left_hours', { n: h });
    return tr('tournaments.left_days', { n: Math.round(h / 24) });
  }

  /** Time control from { timerMode, timerSeconds, timerIncrementSeconds } (list summary or ruleSet). */
  function timeControlLabel(x) {
    const s = x && x.timerSeconds;
    if (!s) return '';
    if (x.timerMode === 'blitz') {
      const inc = x.timerIncrementSeconds || 0;
      return s % 60 === 0 ? tr('tournaments.tc_blitz', { m: s / 60, inc }) : tr('tournaments.tc_blitz_s', { s, inc });
    }
    if (x.timerMode === 'per_game') return s % 60 === 0 ? tr('home.per_game', { m: s / 60 }) : tr('home.per_game_s', { s });
    if (x.timerMode === 'per_move') return tr('home.per_move', { s });
    return '';
  }

  /** True when a startsAt value carries an explicit time (ISO timestamp), not a bare 'YYYY-MM-DD' day. */
  function hasTime(iso) {
    return typeof iso === 'string' && iso.includes('T') && !isNaN(Date.parse(iso));
  }

  /** Local 'YYYY-MM-DD' key for grouping: converts ISO timestamps to local day; keeps bare days as-is. */
  function localDayKey(v) {
    if (hasTime(v)) {
      const d = new Date(v);
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    }
    return /^\d{4}-\d{2}-\d{2}/.test(v || '') ? v.slice(0, 10) : '';
  }

  /** Local "HH:MM" for an ISO timestamp; '' for a bare day or bad value. */
  function timeLabel(iso) {
    if (!hasTime(iso)) return '';
    const d = new Date(iso);
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  /** "14/12" + "Chủ nhật" for a 'YYYY-MM-DD' day or ISO timestamp (converted to local day); null for no date. */
  function dayParts(ymd) {
    const key = localDayKey(ymd);
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
    if (!m) return null;
    const d = new Date(+m[1], +m[2] - 1, +m[3]);
    const lang = typeof globalThis.getLanguage === 'function' && globalThis.getLanguage() === 'en' ? 'en-US' : 'vi-VN';
    let weekday = d.toLocaleDateString(lang, { weekday: 'long' });
    if (lang === 'vi-VN') weekday = weekday.charAt(0).toUpperCase() + weekday.slice(1).toLowerCase(); // sentence case: "Chủ nhật"
    return { date: `${m[3]}/${m[2]}`, weekday };
  }

  return { whenLabel, leftLabel, timeControlLabel, dayParts, hasTime, localDayKey, timeLabel };
});
