'use strict';

/**
 * schedule-picker.js — the match-time picker inside tournament.html's time modals (#551):
 * quick chips (now / +1 h / tonight 20:00 / tomorrow 20:00), split native date + time inputs,
 * a live read-back line and an inline "pick a time" error.
 *
 * UMD like tournament-labels.js: a classic <script> attaches `globalThis.SchedulePicker`; Jest `require()`s it.
 * Markup contract (one block per modal): [data-sched] holding [data-sched-quick="now|plus1h|tonight|tomorrow"]
 * buttons, input[data-sched-date], input[data-sched-time], [data-sched-preview]. Labels go through the global `t()`.
 * Times are LOCAL: 'YYYY-MM-DDTHH:MM' parsed by Date is local time, the ISO sent to the server is UTC.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SchedulePicker = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const tr = (key, vars) => globalThis.t(key, vars);
  const pad = (n) => String(n).padStart(2, '0');
  const EVENING_HOUR = 20;

  /** { date: 'YYYY-MM-DD', time: 'HH:MM' } in local time. */
  function toParts(d) {
    return {
      date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
      time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
    };
  }

  /** Local date + time strings → Date, or null when either is missing/invalid. */
  function partsToDate(date, time) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !/^\d{2}:\d{2}/.test(time || '')) return null;
    const d = new Date(`${date}T${time.slice(0, 5)}`);
    return isNaN(d.getTime()) ? null : d;
  }

  /** The quick choices for `now`. After 20:00 `tonight` is null and `plus2h` takes its slot (always 4 chips). */
  function quickTimes(now = new Date()) {
    const base = new Date(now); base.setSeconds(0, 0);
    const plus1h = new Date(base.getTime() + 60 * 60_000);
    plus1h.setMinutes(Math.ceil(plus1h.getMinutes() / 5) * 5); // 21:03 → 21:05, rolls over the hour
    const plus2h = new Date(plus1h.getTime() + 60 * 60_000);
    const tonight = new Date(base); tonight.setHours(EVENING_HOUR, 0, 0, 0);
    const tomorrow = new Date(tonight); tomorrow.setDate(tomorrow.getDate() + 1);
    const evening = tonight > base;
    return { now: base, plus1h, tonight: evening ? tonight : null, plus2h: evening ? null : plus2h, tomorrow };
  }

  function weekdayDate(d) {
    const lang = typeof globalThis.getLanguage === 'function' && globalThis.getLanguage() === 'en' ? 'en-US' : 'vi-VN';
    let weekday = d.toLocaleDateString(lang, { weekday: 'long' });
    if (lang === 'vi-VN') weekday = weekday.charAt(0).toUpperCase() + weekday.slice(1).toLowerCase(); // "Thứ bảy"
    return { weekday, date: `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}` };
  }

  /** Read-back for the preview line: { main, sub, past } or null for no time. */
  function describe(d, now = new Date()) {
    if (!d) return null;
    const { weekday, date } = weekdayDate(d);
    const main = tr('sched.preview', { weekday, date, time: `${pad(d.getHours())}:${pad(d.getMinutes())}` });
    const ms = d.getTime() - now.getTime();
    if (ms > 60_000) {
      const left = globalThis.TournamentLabels ? globalThis.TournamentLabels.leftLabel(d.toISOString(), now.getTime()) : '';
      return { main, sub: left, past: false };
    }
    if (ms > -2 * 60_000) return { main, sub: tr('sched.right_now'), past: false };
    return { main, sub: tr('sched.past'), past: true };
  }

  const els = (root) => ({
    date: root.querySelector('[data-sched-date]'),
    time: root.querySelector('[data-sched-time]'),
    preview: root.querySelector('[data-sched-preview]'),
    chips: Array.from(root.querySelectorAll('[data-sched-quick]')),
  });

  function render(root, now = new Date()) {
    const e = els(root);
    const d = partsToDate(e.date.value, e.time.value);
    const q = quickTimes(now);
    e.chips.forEach((chip) => {
      const at = q[chip.dataset.schedQuick];
      chip.hidden = !at;
      if (chip.dataset.schedQuick === 'tonight' || chip.dataset.schedQuick === 'tomorrow') {
        chip.textContent = tr(`sched.quick_${chip.dataset.schedQuick}`, { time: `${pad(EVENING_HOUR)}:00` });
      }
      // "now" never stays pressed: the clock moves on, the chip is an action, not a state.
      const on = !!(at && d && chip.dataset.schedQuick !== 'now' && at.getTime() === d.getTime());
      chip.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    root.classList.remove('sched--error');
    e.date.removeAttribute('aria-invalid');
    e.time.removeAttribute('aria-invalid');
    const info = describe(d, now);
    if (!info) {
      e.preview.innerHTML = '<span class="sched__main sched__main--empty"></span>';
      e.preview.firstChild.textContent = tr('sched.empty');
      return;
    }
    root.classList.toggle('sched--past', info.past);
    e.preview.innerHTML = `<span class="sched__main"></span>${info.sub ? '<span class="sched__sub"></span>' : ''}`;
    e.preview.querySelector('.sched__main').textContent = info.main;
    if (info.sub) e.preview.querySelector('.sched__sub').textContent = info.sub;
  }

  function set(root, d) {
    const e = els(root);
    const p = toParts(d);
    e.date.value = p.date;
    e.time.value = p.time;
    render(root);
  }

  /** Wire one [data-sched] block (idempotent). */
  function mount(root) {
    if (!root || root.dataset.schedMounted) return;
    root.dataset.schedMounted = '1';
    const e = els(root);
    e.chips.forEach((chip) => chip.addEventListener('click', () => {
      const at = quickTimes()[chip.dataset.schedQuick];
      if (at) set(root, at);
    }));
    e.date.addEventListener('input', () => {
      if (e.date.value && !e.time.value) e.time.value = `${pad(EVENING_HOUR)}:00`; // a date alone still reads as a time
      render(root);
    });
    e.time.addEventListener('input', () => {
      if (e.time.value && !e.date.value) e.date.value = toParts(new Date()).date;
      render(root);
    });
    render(root);
  }

  /** Clear the block back to "no time picked". */
  function reset(root) {
    const e = els(root);
    e.date.value = '';
    e.time.value = '';
    root.classList.remove('sched--past');
    render(root);
  }

  /** ISO string of the picked time, or null (and the inline error shown, focus on the empty field). */
  function value(root, { showError = true } = {}) {
    const e = els(root);
    const d = partsToDate(e.date.value, e.time.value);
    if (d) return d.toISOString();
    if (showError) {
      root.classList.add('sched--error');
      e.preview.innerHTML = '<span class="sched__main sched__main--error"></span>'; // announced by the polite preview region
      e.preview.firstChild.textContent = tr('tdetail.err_missing_time');
      if (!e.date.value) e.date.setAttribute('aria-invalid', 'true');
      if (!e.time.value) e.time.setAttribute('aria-invalid', 'true');
      (e.date.value ? e.time : e.date).focus();
    }
    return null;
  }

  return { toParts, partsToDate, quickTimes, describe, mount, reset, value, set };
});
