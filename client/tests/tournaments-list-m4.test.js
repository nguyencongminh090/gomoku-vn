/**
 * #539 — lobby tournament list, M4 "Hành trình": next-match hero from /api/home, sections (mine / open by
 * start day / running / finished), one-tap register with an undo toast, and the create form.
 * js/tournaments.js is an ES module; the lobby.js import is swapped for a stub.
 * (Replaces the B210 "Của CLB" suite: that filter was removed with the M4 list, user decision 2026-12-03.)
 *
 * @jest-environment jsdom
 */

'use strict';

const fs = require('fs');
const path = require('path');

const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const BODY = read('index.html').match(/<body[^>]*>([\s\S]*)<\/body>/i)[1].replace(/<script[\s\S]*?<\/script>/g, '');
const SRC = read('js/tournaments.js').replace(/^import [^\n]*lobby\.js[^\n]*\n/m, 'const { client, setHeroTournamentCount } = window.__lobbyStub;\n');

const ME = { userId: 'u', isGuest: false, displayName: 'Z' };
const T = (id, o = {}) => ({
  tournamentId: id, name: 'Cup ' + id, format: 'swiss', organizerId: 'o', organizerName: 'Org', playerCount: 2, maxPlayers: null,
  registrationOpen: true, status: 'draft', entryUserIds: [], clubSlug: null, clubName: null, startsAt: null, endsAt: null,
  timerMode: 'blitz', timerSeconds: 600, timerIncrementSeconds: 5, winningRule: 'caro', boardSize: 15, champion: null, ...o,
});
const flush = () => new Promise((r) => setTimeout(r, 0));
let handlers;
let emit;

async function boot({ user = ME, list = [], matches = [], homeOk = true, screen = true } = {}) {
  document.body.innerHTML = BODY;
  window.t = (k, v) => k + (v ? JSON.stringify(v) : '');
  window.EscapeUtils = require('../js/escape-utils.js');
  window.TournamentLabels = require('../js/tournament-labels.js');
  window.GvnSession = { getUser: () => user };
  window.alert = jest.fn();
  handlers = {};
  emit = jest.fn();
  window.__lobbyStub = { setHeroTournamentCount: jest.fn(), client: { on: (ev, fn) => { handlers[ev] = fn; }, emit } };
  global.fetch = jest.fn(() => Promise.resolve({ ok: homeOk, json: () => Promise.resolve({ myMatches: matches }) }));
  if (screen) document.getElementById('panel-tournaments').classList.add('is-active');
  window.eval(SRC);
  handlers['tournament:list']({ tournaments: list });
  await flush(); await flush();
}

const ids = (sel) => [...document.querySelectorAll(`${sel} .tm4-item`)].map((n) => n.dataset.tournamentId);
const item = (id) => document.querySelector(`.tm4-item[data-tournament-id="${id}"]`);
const toast = () => document.getElementById('t-toast');
const patch = (upserts) => handlers['tournament:list_patch']({ upserts, removed: [] });

describe('sections', () => {
  const LIST = [
    T('reg', { entryUserIds: ['u'], startsAt: '2026-12-10' }),
    T('org', { organizerId: 'u', startsAt: '2026-12-11' }),
    T('b', { startsAt: '2026-12-14' }),
    T('a', { startsAt: '2026-12-07' }),
    T('a2', { name: 'Alpha', startsAt: '2026-12-07' }),
    T('nodate'),
    T('run', { status: 'active' }),
    T('runme', { status: 'active', entryUserIds: ['u'] }),
    T('won', { status: 'completed', champion: { name: 'Huy <b>', userId: 'x' }, endsAt: '2026-11-20' }),
    T('cx', { status: 'cancelled', endsAt: '2026-11-01' }),
  ];

  it('splits the list into mine, open (by start day, undated last), running and finished', async () => {
    await boot({ list: LIST });
    expect(ids('#t-mine')).toEqual(['reg', 'org', 'runme']);
    expect(ids('#t-open')).toEqual(['a2', 'a', 'b', 'nodate']); // 07/12 (two, by name), 14/12, then no date
    const days = [...document.querySelectorAll('#t-open .tm4-day__d')].map((d) => d.textContent);
    expect(days[0]).toMatch(/^07\/12/);
    expect(days[2]).toBe('tournaments.no_date');
    expect(document.querySelectorAll('#t-open .tm4-day')).toHaveLength(3); // one row per day, not per tournament
    expect(ids('#t-running')).toEqual(['run']);
    expect(document.getElementById('t-running-n').textContent).toBe('tournaments.n_tournaments{"n":1}');
    expect(ids('#t-done')).toEqual(['won', 'cx']);
    expect(document.getElementById('t-running').open).toBe(false); // collapsed by default
    expect(document.getElementById('tournament-list').hidden).toBe(true);
  });

  it('mine rows say how I am in it; finished rows name the champion as text; cancelled says so', async () => {
    await boot({ list: LIST });
    expect(item('reg').textContent).toContain('tournaments.status_registered');
    expect(item('org').textContent).toContain('tournaments.status_organizer_short');
    expect(item('runme').textContent).toContain('tournaments.filter_active');
    expect(item('won').querySelector('.tm4-champ').textContent).toBe('Huy <b>');
    expect(item('won').querySelector('.tm4-champ b')).toBeNull();
    expect(item('cx').textContent).toContain('tournaments.status_cancelled');
    expect(item('org').querySelector('[data-action]')).toBeNull(); // organizer tools live in the detail page now
  });

  it('facts: format, time control, players; separate spans, never a joined "·" string', async () => {
    await boot({ list: [T('x', { playerCount: 3, maxPlayers: 8 }), T('pm', { timerMode: 'per_move', timerSeconds: 30 })] });
    const facts = item('x').querySelector('.tm4-facts');
    expect(facts.children.length).toBe(3);
    expect(facts.textContent).toContain('tournaments.tc_blitz{"m":10,"inc":5}');
    expect(facts.textContent).toContain('3/8');
    expect(facts.textContent).not.toContain(' · ');
    expect(item('pm').textContent).toContain('home.per_move{"s":30}');
  });

  it('empty list shows the empty state and hides every section', async () => {
    await boot({ list: [] });
    expect(document.getElementById('tournament-list').hidden).toBe(false);
    for (const id of ['t-mine', 't-open', 't-running', 't-done']) expect(document.getElementById(id).hidden).toBe(true);
  });

  it('running rows carry the live match count grouped from live_matches:list', async () => {
    await boot({ list: [T('run', { status: 'active' }), T('quiet', { status: 'active' })] });
    handlers['live_matches:list']({ matches: [{ tournamentId: 'run' }, { tournamentId: 'run' }, { tournamentId: 'zzz' }] });
    expect(item('run').textContent).toContain('tournaments.live_count{"n":2}');
    expect(item('quiet').textContent).not.toContain('live_count');
    expect(ids('#t-running')).toEqual(['run', 'quiet']); // busiest first
  });
});

describe('open rows: register button, limits (#246), team, signed out', () => {
  it('full / closed / team / open', async () => {
    await boot({ list: [
      T('open', { playerCount: 3, maxPlayers: 8 }),
      T('full', { playerCount: 4, maxPlayers: 4, registrationOpen: false }),
      T('late', { registrationOpen: false }),
      T('team', { format: 'team', teamCount: 1 }),
    ] });
    expect(item('open').querySelector('[data-action="register"]')).not.toBeNull();
    expect(item('full').querySelector('[data-action="register"]')).toBeNull();
    expect(item('full').textContent).toContain('tournaments.status_full');
    expect(item('late').textContent).toContain('tournaments.status_reg_closed');
    expect(item('team').querySelector('[data-action="register"]')).toBeNull();
    expect(item('team').querySelector('a.tm4-btn').getAttribute('href')).toBe('tournament.html?id=team');
  });

  it('signed out: no register button and no /api/home request', async () => {
    await boot({ user: null, list: [T('open')] });
    expect(item('open').querySelector('[data-action="register"]')).toBeNull();
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

describe('one filled button per view', () => {
  const primaries = () => document.querySelectorAll('#panel-tournaments .tm4-btn--primary');

  it('no next match: the first open Đăng ký is primary, the rest tonal', async () => {
    await boot({ list: [T('b', { startsAt: '2026-12-14' }), T('a', { startsAt: '2026-12-07' })] });
    expect(primaries()).toHaveLength(1);
    expect(item('a').querySelector('[data-action="register"]').classList.contains('tm4-btn--primary')).toBe(true);
    expect(item('b').querySelector('[data-action="register"]').classList.contains('tm4-btn--tonal')).toBe(true);
    expect(document.getElementById('t-nomatch').hidden).toBe(false);
  });

  it('with a next match the hero owns the only primary', async () => {
    const soon = new Date(Date.now() + 25 * 60_000).toISOString();
    await boot({ list: [T('a')], matches: [{ tournamentId: 'm', tournamentName: 'Blitz', pairingId: 'p1', opponent: 'Lê Thu Trang', state: 'Ready', agreedTime: soon, deadline: null }] });
    expect(primaries()).toHaveLength(1);
    expect(primaries()[0].hasAttribute('data-next-primary')).toBe(true);
    expect(item('a').querySelector('[data-action="register"]').classList.contains('tm4-btn--tonal')).toBe(true);
  });
});

describe('next-match hero (/api/home myMatches)', () => {
  const M = (o) => ({ tournamentId: 't9', tournamentName: 'Giải <i>X</i>', pairingId: 'p9', opponent: 'Lê Thu Trang', state: 'Negotiating', agreedTime: null, deadline: new Date(Date.now() + 5 * 3_600_000).toISOString(), ...o });
  const primary = () => document.querySelector('#t-next [data-next-primary]');

  it('Ready: when + time left, Sẵn sàng hands over to the detail page (?ready=), which owns check-in', async () => {
    const soon = new Date(Date.now() + 25 * 60_000).toISOString();
    await boot({ matches: [M({ state: 'Ready', agreedTime: soon })] });
    expect(global.fetch).toHaveBeenCalledWith('/api/home', expect.objectContaining({ credentials: 'same-origin' }));
    expect(document.getElementById('t-next').hidden).toBe(false);
    expect(primary().textContent).toBe('tdetail.btn_ready');
    expect(primary().getAttribute('href')).toBe('tournament.html?id=t9&ready=p9');
    // #542: the click (not the URL) carries the check-in intent the detail page requires.
    sessionStorage.clear();
    primary().addEventListener('click', (e) => e.preventDefault());
    primary().click();
    const it = JSON.parse(sessionStorage.getItem('gvn_tournament_ready_intent'));
    expect(it).toMatchObject({ tournamentId: 't9', pairingId: 'p9' });
    expect(Date.now() - it.ts).toBeLessThan(1000);
    expect(document.getElementById('t-next').textContent).toContain('tournaments.left_minutes{"n":25}');
    expect(document.getElementById('t-next').textContent).toContain('tournaments.when_');
    expect(document.querySelector('#t-next i')).toBeNull(); // tournament name is text
    expect(emit).not.toHaveBeenCalledWith('tournament:ready', expect.anything()); // never from the lobby
  });

  it.each([
    ['InProgress', 'tdetail.btn_enter_match', 'tournament-match.html?tournamentId=t9&pairingId=p9'],
    ['Negotiating', 'tdetail.btn_report', 'tournament.html?id=t9&report=p9'],
    ['Paired', 'tdetail.btn_report', 'tournament.html?id=t9&report=p9'],
    ['Reported', 'tournaments.next_view_time', 'tournament.html?id=t9&pairing=p9'],
  ])('%s → %s', async (state, label, href) => {
    await boot({ matches: [M({ state })] });
    expect(primary().textContent).toBe(label);
    expect(primary().getAttribute('href')).toBe(href);
  });

  it('#561 auto-queue: a waiting match offers no "report", only the path; an assigned one says so', async () => {
    await boot({ matches: [M({ state: 'Negotiating', autoQueue: true })] });
    expect(primary().textContent).toBe('tournaments.next_path');
    expect(primary().getAttribute('href')).toBe('tournament.html?id=t9');
    expect(document.getElementById('t-next').textContent).toContain('tdetail.auto_waiting');
    expect(document.querySelectorAll('#t-next .tm4-quiet')).toHaveLength(0); // no duplicate path link
    await boot({ matches: [M({ state: 'Ready', autoQueue: true, agreedTime: new Date().toISOString() })] });
    expect(primary().textContent).toBe('tdetail.btn_ready');
    expect(document.getElementById('t-next').textContent).toContain('tdetail.auto_assigned');
  });

  it('picks in progress over ready, ready over negotiating; finished states never show', async () => {
    const at = (min) => new Date(Date.now() + min * 60_000).toISOString();
    await boot({ matches: [
      M({ pairingId: 'neg', state: 'Negotiating' }),
      M({ pairingId: 'late', state: 'Ready', agreedTime: at(90) }),
      M({ pairingId: 'early', state: 'Ready', agreedTime: at(30) }),
      M({ pairingId: 'walk', state: 'Walkover' }),
    ] });
    expect(primary().getAttribute('href')).toContain('ready=early');
    await boot({ matches: [M({ pairingId: 'neg', state: 'Negotiating' }), M({ pairingId: 'live', state: 'InProgress' })] });
    expect(primary().getAttribute('href')).toContain('pairingId=live');
    await boot({ matches: [M({ state: 'Walkover' }), M({ state: 'DoubleNoShow' }), M({ state: 'Cancelled' }), M({ state: 'OrganizerAdjusted' })] });
    expect(document.getElementById('t-next').hidden).toBe(true);
    expect(document.getElementById('t-nomatch').hidden).toBe(false);
  });

  it('guests: no request, no hero, no "no match" line', async () => {
    await boot({ user: { userId: 'g', isGuest: true, displayName: 'G' }, matches: [M({ state: 'InProgress' })] });
    expect(global.fetch).not.toHaveBeenCalled();
    expect(document.getElementById('t-next').hidden).toBe(true);
    expect(document.getElementById('t-nomatch').hidden).toBe(true);
  });

  it('loads only when the tournaments screen is shown', async () => {
    await boot({ screen: false, matches: [M({ state: 'InProgress' })] });
    expect(global.fetch).not.toHaveBeenCalled();
    document.getElementById('panel-tournaments').classList.add('is-active');
    await flush(); await flush(); await flush();
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(document.getElementById('t-next').hidden).toBe(false);
  });
});

describe('one-tap register + undo toast', () => {
  it('register → no toast until the list shows me entered → toast with Hoàn tác → undo unregisters', async () => {
    await boot({ list: [T('a', { startsAt: '2026-12-07' })] });
    item('a').querySelector('[data-action="register"]').click();
    expect(emit).toHaveBeenCalledWith('tournament:register', { tournamentId: 'a' });
    expect(item('a').querySelector('[data-action="register"]').getAttribute('aria-disabled')).toBe('true');
    expect(toast().hidden).toBe(true); // never optimistic

    patch([T('a', { startsAt: '2026-12-07', entryUserIds: ['u'], playerCount: 3 })]);
    expect(toast().hidden).toBe(false);
    expect(document.getElementById('t-toast-text').textContent).toBe('tournaments.toast_registered{"name":"Cup a"}');
    expect(document.getElementById('t-toast-undo').hidden).toBe(false);
    expect(ids('#t-mine')).toEqual(['a']);
    expect(window.alert).not.toHaveBeenCalled();

    document.getElementById('t-toast-undo').click();
    expect(emit).toHaveBeenCalledWith('tournament:unregister', { tournamentId: 'a' });
    patch([T('a', { startsAt: '2026-12-07', entryUserIds: [] })]);
    expect(document.getElementById('t-toast-text').textContent).toBe('tournaments.toast_unregistered{"name":"Cup a"}');
    expect(document.getElementById('t-toast-undo').hidden).toBe(true);
    expect(ids('#t-open')).toEqual(['a']);
  });

  it('#561 auto-queue: one-tap register asks to accept the tradeoff first', async () => {
    await boot({ list: [T('a', { startsAt: '2026-12-07', playMode: 'autoQueue' }), T('s', { startsAt: '2026-12-07', playMode: 'scheduled' })] });
    window.confirm = jest.fn(() => false);
    item('a').querySelector('[data-action="register"]').click();
    expect(window.confirm).toHaveBeenCalledWith('tdetail.auto_register_confirm');
    expect(emit).not.toHaveBeenCalledWith('tournament:register', { tournamentId: 'a' });
    window.confirm.mockReturnValue(true);
    item('a').querySelector('[data-action="register"]').click();
    expect(emit).toHaveBeenCalledWith('tournament:register', { tournamentId: 'a' });
    window.confirm.mockClear();
    item('s').querySelector('[data-action="register"]').click();
    expect(window.confirm).not.toHaveBeenCalled();
    expect(emit).toHaveBeenCalledWith('tournament:register', { tournamentId: 's' });
  });

  it('keyboard: focus survives the re-render, lands on Hoàn tác once registered, and back on Đăng ký after undo', async () => {
    await boot({ list: [T('a', { startsAt: '2026-12-07' }), T('b', { startsAt: '2026-12-08' })] });
    const reg = (id) => item(id).querySelector('[data-action="register"]');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
    reg('a').focus();
    reg('a').click();
    expect(document.activeElement).toBe(reg('a')); // the busy button is re-rendered, focus follows it
    handlers['live_matches:list']({ matches: [] }); // an unrelated re-render keeps focus too
    expect(document.activeElement).toBe(reg('a'));
    patch([T('a', { startsAt: '2026-12-07', entryUserIds: ['u'] })]);
    expect(document.activeElement).toBe(document.getElementById('t-toast-undo'));
    document.getElementById('t-toast-undo').click();
    patch([T('a', { startsAt: '2026-12-07', entryUserIds: [] })]);
    expect(document.activeElement).toBe(reg('a'));
  });

  it('pointer: registering does not pull focus into the toast (it would hold the toast open)', async () => {
    await boot({ list: [T('a')] });
    document.dispatchEvent(new Event('pointerdown'));
    item('a').querySelector('[data-action="register"]').click();
    patch([T('a', { entryUserIds: ['u'] })]);
    expect(document.activeElement).not.toBe(document.getElementById('t-toast-undo'));
  });

  it('a refused register shows the reason in the toast (no alert) and gives the button back', async () => {
    await boot({ list: [T('a')] });
    item('a').querySelector('[data-action="register"]').click();
    handlers['tournament:error']({ code: 'TOURNAMENT_FULL', message: 'Giải đấu đã đủ người chơi.' });
    expect(window.alert).not.toHaveBeenCalled();
    expect(toast().hidden).toBe(false);
    expect(document.getElementById('t-toast-text').textContent).toBe('Giải đấu đã đủ người chơi.'); // no err.tournament_full key → server text
    expect(document.getElementById('t-toast-undo').hidden).toBe(true);
    expect(item('a').querySelector('[data-action="register"]').hasAttribute('aria-disabled')).toBe(false);
  });

  it('the toast closes after 5 s, and holds while the pointer is on it', async () => {
    await boot({ list: [T('a')] });
    jest.useFakeTimers();
    try {
      item('a').querySelector('[data-action="register"]').click();
      patch([T('a', { entryUserIds: ['u'] })]);
      toast().dispatchEvent(new Event('pointerenter'));
      jest.advanceTimersByTime(8000);
      expect(toast().hidden).toBe(false);
      toast().dispatchEvent(new Event('pointerleave'));
      jest.advanceTimersByTime(5000);
      expect(toast().hidden).toBe(true);
    } finally { jest.useRealTimers(); }
  });

  it('no answer within 10 s gives the button back', async () => {
    await boot({ list: [T('a')] });
    jest.useFakeTimers();
    try {
      item('a').querySelector('[data-action="register"]').click();
      jest.advanceTimersByTime(10_001);
      expect(item('a').querySelector('[data-action="register"]').hasAttribute('aria-disabled')).toBe(false);
    } finally { jest.useRealTimers(); }
  });
});

describe('create form (kept from B210/#246/B460)', () => {
  it('sends maxPlayers / registrationClosesAt (null when blank)', async () => {
    await boot();
    document.getElementById('t-max-players').value = '16';
    document.getElementById('t-reg-closes-at').value = '2026-12-31';
    document.getElementById('modal-tournament-confirm').click();
    const call = emit.mock.calls.find((c) => c[0] === 'tournament:create');
    expect(call).toBeDefined();
    expect(call[1].ruleSet.maxPlayers).toBe(16);
    expect(call[1].ruleSet.registrationClosesAt).toBe('2026-12-31');
  });

  it('#544 selects: Renju → 15×15, Taraguchi only there, Blitz unlocks increment, ruleSet read from selects', async () => {
    await boot();
    const set = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('change')); };
    const tar = () => [...document.getElementById('tor-select').options].find((o) => o.value === 'taraguchi10');
    expect(tar().disabled).toBe(true);
    set('twr-select', 'renju');
    expect(document.getElementById('tbs-select').value).toBe('15');
    expect(tar().disabled).toBe(false);
    set('tor-select', 'taraguchi10');
    expect(document.getElementById('t-rule-wall').disabled).toBe(true);
    expect(document.getElementById('t-timer-increment').disabled).toBe(true);
    set('ttm-select', 'blitz');
    expect(document.getElementById('t-timer-increment').disabled).toBe(false);
    document.getElementById('t-timer-increment').value = '2';
    document.getElementById('modal-tournament-confirm').click();
    const call = emit.mock.calls.find((c) => c[0] === 'tournament:create');
    expect(call[1]).toMatchObject({ format: 'swiss', ruleSet: { boardSize: 15, winningRule: 'renju', openingRule: 'taraguchi10', ruleWall: false, timerMode: 'blitz', timerIncrementSeconds: 2, seriesMode: 'fixedCount' } });
  });

  it('team format creation', async () => {
    await boot();
    const tf = document.getElementById('tf-select');
    tf.value = 'team';
    tf.dispatchEvent(new Event('change'));
    expect(document.getElementById('t-team-options').hidden).toBe(false);
    document.getElementById('t-board-count').value = '4';
    document.getElementById('t-team-rounds').value = '3';
    document.getElementById('modal-tournament-confirm').click();
    const call = emit.mock.calls.find((c) => c[0] === 'tournament:create');
    expect(call[1]).toMatchObject({ format: 'team', ruleSet: { boardCount: 4, teamRounds: 3, seriesMode: 'single', maxPlayers: null, playMode: 'scheduled' } });
    expect(document.getElementById('t-play-mode-row').hidden).toBe(true); // #561: team is always scheduled
  });

  describe('#561 play mode', () => {
    const set = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('change')); };
    const create = () => {
      document.getElementById('modal-tournament-confirm').click();
      return emit.mock.calls.find((c) => c[0] === 'tournament:create');
    };

    it('defaults to scheduled: warning hidden, end date and scheduling window shown', async () => {
      await boot();
      expect(document.getElementById('tpm-select').value).toBe('scheduled');
      expect(document.getElementById('t-play-mode-warning').hidden).toBe(true);
      expect(document.getElementById('t-ends-at-wrap').hidden).toBe(false);
      expect(document.getElementById('t-scheduling-window-wrap').hidden).toBe(false);
      expect(create()[1].ruleSet).toMatchObject({ playMode: 'scheduled', schedulingWindowMs: 48 * 3600 * 1000 });
    });

    it('auto: shows the tradeoff, hides end date + scheduling window and sends null for both', async () => {
      await boot();
      document.getElementById('t-ends-at').value = '2026-12-31';
      document.getElementById('t-scheduling-hours').value = '24';
      set('tpm-select', 'autoQueue');
      expect(document.getElementById('t-play-mode-warning').hidden).toBe(false);
      expect(document.getElementById('t-play-mode-warning').textContent).toMatch(/10/);
      expect(document.getElementById('t-ends-at-wrap').hidden).toBe(true);
      expect(document.getElementById('t-scheduling-window-wrap').hidden).toBe(true);
      expect(create()[1].ruleSet).toMatchObject({ playMode: 'autoQueue', endsAt: null, schedulingWindowMs: null });
    });

    it('switching from auto back to scheduled or team restores end date and scheduling window', async () => {
      await boot();
      set('tpm-select', 'autoQueue');
      expect(document.getElementById('t-scheduling-window-wrap').hidden).toBe(true);
      expect(document.getElementById('t-ends-at-wrap').hidden).toBe(true);
      set('tf-select', 'team');
      expect(document.getElementById('t-scheduling-window-wrap').hidden).toBe(false);
      expect(document.getElementById('t-ends-at-wrap').hidden).toBe(false);
      set('tf-select', 'swiss');
      expect(document.getElementById('t-scheduling-window-wrap').hidden).toBe(true);
      set('tpm-select', 'scheduled');
      expect(document.getElementById('t-scheduling-window-wrap').hidden).toBe(false);
      expect(document.getElementById('t-ends-at-wrap').hidden).toBe(false);
    });

    it('auto round robin needs no end date (the #550 rule is for scheduled only)', async () => {
      await boot();
      set('tf-select', 'round_robin');
      set('tpm-select', 'autoQueue');
      const call = create();
      expect(window.alert).not.toHaveBeenCalled();
      expect(call[1]).toMatchObject({ format: 'round_robin', ruleSet: { playMode: 'autoQueue' } });
    });

    it('scheduled round robin still requires the end date', async () => {
      await boot();
      set('tf-select', 'round_robin');
      expect(create()).toBeUndefined();
      expect(window.alert).toHaveBeenCalledWith('tournaments.rr_end_required');
    });
  });

  describe('scheduled start time (auto-start)', () => {
    const create = () => {
      document.getElementById('modal-tournament-confirm').click();
      return emit.mock.calls.find((c) => c[0] === 'tournament:create');
    };

    it('combines date + time into UTC ISO startsAt when both are set', async () => {
      await boot();
      document.getElementById('t-starts-at').value = '2030-08-15';
      document.getElementById('t-starts-at-time').value = '19:30';
      const call = create();
      expect(window.alert).not.toHaveBeenCalled();
      expect(call[1].ruleSet.startsAt).toBe(new Date('2030-08-15T19:30').toISOString());
    });

    it('rejects setting start time without start date', async () => {
      await boot();
      document.getElementById('t-starts-at').value = '';
      document.getElementById('t-starts-at-time').value = '19:30';
      expect(create()).toBeUndefined();
      expect(window.alert).toHaveBeenCalledWith('tournaments.start_date_required');
    });

    it('rejects a start date + time in the past', async () => {
      await boot();
      document.getElementById('t-starts-at').value = '2020-01-01';
      document.getElementById('t-starts-at-time').value = '10:00';
      expect(create()).toBeUndefined();
      expect(window.alert).toHaveBeenCalledWith('tournaments.start_time_past');
    });

    it('shows local start time in draft list item facts', async () => {
      const iso = new Date(2030, 7, 15, 19, 30).toISOString();
      await boot({ list: [T('timed', { startsAt: iso })] });
      expect(item('timed').querySelector('.tm4-facts').textContent).toContain('19:30');
    });
  });
});
