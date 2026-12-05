/**
 * #551 — schedule-time picker in tournament.html's time modals: quick chips ("Bây giờ" = current time),
 * split date + time inputs, read-back line, inline missing-time error, unchanged socket payload.
 *
 * @jest-environment jsdom
 * @jest-environment-options {"url": "http://localhost/tournament.html?id=t1"}
 */

'use strict';

const fs = require('fs');
const path = require('path');
const SP = require('../js/schedule-picker.js');

const BODY_HTML = fs.readFileSync(path.join(__dirname, '..', 'tournament.html'), 'utf8').match(/<body[^>]*>([\s\S]*)<\/body>/i)[1];

beforeAll(() => {
  window.t = (key, p) => (p ? `${key}:${Object.values(p).join(',')}` : key);
  window.TournamentLabels = require('../js/tournament-labels.js');
});

describe('pure helpers', () => {
  test('quickTimes: now to the minute, +1 h rounded up to 5 min, tonight/tomorrow at 20:00', () => {
    const q = SP.quickTimes(new Date(2026, 11, 5, 14, 3, 27));
    expect(SP.toParts(q.now)).toEqual({ date: '2026-12-05', time: '14:03' });
    expect(SP.toParts(q.plus1h)).toEqual({ date: '2026-12-05', time: '15:05' });
    expect(SP.toParts(q.tonight)).toEqual({ date: '2026-12-05', time: '20:00' });
    expect(SP.toParts(q.tomorrow)).toEqual({ date: '2026-12-06', time: '20:00' });
  });

  test('quickTimes: +1 h rolls over the hour; no "tonight" once 20:00 has passed', () => {
    const q = SP.quickTimes(new Date(2026, 11, 5, 20, 58));
    expect(SP.toParts(q.plus1h)).toEqual({ date: '2026-12-05', time: '22:00' });
    expect(q.tonight).toBeNull();
    expect(SP.toParts(q.plus2h)).toEqual({ date: '2026-12-05', time: '23:00' });
    expect(SP.toParts(q.tomorrow)).toEqual({ date: '2026-12-06', time: '20:00' });
  });

  test('partsToDate reads local time and rejects partial input', () => {
    expect(SP.partsToDate('2026-12-05', '20:00').getTime()).toBe(new Date(2026, 11, 5, 20, 0).getTime());
    expect(SP.partsToDate('2026-12-05', '')).toBeNull();
    expect(SP.partsToDate('', '20:00')).toBeNull();
  });

  test('describe: future → time left, ~now → right now, past → flagged', () => {
    const now = new Date(2026, 11, 5, 14, 0);
    expect(SP.describe(new Date(2026, 11, 5, 17, 0), now)).toMatchObject({ sub: 'tournaments.left_hours:3', past: false });
    expect(SP.describe(new Date(2026, 11, 5, 14, 0), now)).toMatchObject({ sub: 'sched.right_now', past: false });
    expect(SP.describe(new Date(2026, 11, 5, 9, 0), now)).toMatchObject({ sub: 'sched.past', past: true });
  });
});

describe('in the report-time modal', () => {
  let emitted;
  let sock;
  beforeEach(() => {
    jest.useFakeTimers({ now: new Date(2026, 11, 5, 14, 3, 27), doNotFake: ['nextTick', 'setImmediate'] });
    document.body.innerHTML = BODY_HTML;
    window.GvnSession = { requireAuth: jest.fn(), getUser: jest.fn(() => ({ userId: 'u2', displayName: 'X', isGuest: false })) };
    window.SchedulePicker = SP;
    window.EscapeUtils = { escapeAttr: (s) => String(s) };
    window.fetch = jest.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ games: [], pagination: {} }) }));
    window.HTMLElement.prototype.scrollIntoView = jest.fn();
    emitted = [];
    window.SocketClient = class {
      constructor() { this._h = {}; sock = this; }
      emit(ev, p) { emitted.push([ev, p]); }
      on(ev, cb) { (this._h[ev] = this._h[ev] || []).push(cb); }
      bindStatusBanner() {}
      trigger(ev, p) { (this._h[ev] || []).forEach((cb) => cb(p)); }
    };
    jest.resetModules();
    require('../js/tournament-detail.js');
  });
  afterEach(() => jest.useRealTimers());

  const root = () => document.querySelector('#modal-report-time [data-sched]');
  const chip = (k) => root().querySelector(`[data-sched-quick="${k}"]`);
  const submit = () => document.getElementById('btn-submit-report-time').click();

  test('every time modal has the picker; no datetime-local left', () => {
    expect(document.querySelectorAll('[data-sched]')).toHaveLength(3);
    expect(document.querySelector('input[type="datetime-local"]')).toBeNull();
  });

  test('"Bây giờ" fills the current date + time and the read-back says right now', () => {
    chip('now').click();
    expect(root().querySelector('[data-sched-date]').value).toBe('2026-12-05');
    expect(root().querySelector('[data-sched-time]').value).toBe('14:03');
    expect(root().querySelector('[data-sched-preview]').textContent).toContain('sched.right_now');
    expect(chip('now').getAttribute('aria-pressed')).toBe('false');
  });

  test('a quick chip shows as pressed while its time is the picked one', () => {
    chip('tonight').click();
    expect(chip('tonight').getAttribute('aria-pressed')).toBe('true');
    expect(root().querySelector('[data-sched-time]').value).toBe('20:00');
    root().querySelector('[data-sched-time]').value = '20:30';
    root().querySelector('[data-sched-time]').dispatchEvent(new Event('input'));
    expect(chip('tonight').getAttribute('aria-pressed')).toBe('false');
  });

  test('always four chips: "+2 giờ" replaces "Tối nay" after 20:00', () => {
    const visible = () => [...root().querySelectorAll('[data-sched-quick]')].filter((c) => !c.hidden).map((c) => c.dataset.schedQuick);
    expect(visible()).toEqual(['now', 'plus1h', 'tonight', 'tomorrow']);
    jest.setSystemTime(new Date(2026, 11, 5, 21, 10));
    SP.reset(root());
    expect(visible()).toEqual(['now', 'plus1h', 'plus2h', 'tomorrow']);
  });

  test('no time: inline error, no alert, nothing emitted', () => {
    window.alert = jest.fn();
    submit();
    expect(window.alert).not.toHaveBeenCalled();
    expect(root().classList.contains('sched--error')).toBe(true);
    expect(root().querySelector('[data-sched-preview]').textContent).toBe('tdetail.err_missing_time');
    expect(root().querySelector('[data-sched-date]').getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(root().querySelector('[data-sched-date]'));
    expect(emitted.filter(([ev]) => ev === 'tournament:report_time')).toHaveLength(0);
  });

  test('picked time is sent as the same UTC ISO payload', () => {
    chip('tomorrow').click();
    submit();
    const sent = emitted.find(([ev]) => ev === 'tournament:report_time');
    expect(sent[1].proposedTime).toBe(new Date(2026, 11, 6, 20, 0).toISOString());
  });
});
