/**
 * #539 slice 3 — "Quanh bạn" (Swiss / Round Robin: my row with two above and two below, clamped at the ends)
 * and the bracket canvas: Nhánh thắng / Nhánh thua / Chung kết tabs, the phone round pager (default round,
 * prev/next, disabled ends, state kept across re-renders) and the same-section wire links (data-from).
 * Wire geometry and the desktop/phone switch are CSS layout: jsdom has no layout, checked in the browser pass.
 *
 * @jest-environment jsdom
 * @jest-environment-options {"url": "http://localhost/tournament.html?id=t1"}
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { generateBracket } = require('../../server/managers/tournament/pairing/doubleElim');

const BODY_HTML = fs.readFileSync(path.join(__dirname, '..', 'tournament.html'), 'utf8').match(/<body[^>]*>([\s\S]*)<\/body>/i)[1];
let sock;

function setup(userId) {
  document.body.innerHTML = BODY_HTML;
  window.GvnSession = { requireAuth: jest.fn(), getUser: jest.fn(() => ({ userId, displayName: 'X', isGuest: false })) };
  window.t = jest.fn((key, p) => (p ? `${key}:${Object.values(p).join(',')}` : key));
  window.TournamentLabels = require('../js/tournament-labels.js');
  window.SchedulePicker = require('../js/schedule-picker.js');
  window.EscapeUtils = { escapeAttr: (s) => String(s).replace(/"/g, '&quot;') };
  window.fetch = jest.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ games: [], pagination: {} }) }));
  window.HTMLElement.prototype.scrollIntoView = jest.fn();
  window.SocketClient = class {
    constructor() { this._h = {}; sock = this; }
    emit() {}
    on(ev, cb) { (this._h[ev] = this._h[ev] || []).push(cb); }
    bindStatusBanner() {}
    trigger(ev, p) { (this._h[ev] || []).forEach((cb) => cb(p)); }
  };
  jest.resetModules();
  require('../js/tournament-detail.js');
}

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const E = (n, o = {}) => ({ entryId: `e${n}`, userId: `u${n}`, displayName: `P${n}`, isGuest: false, seed: n, finalRank: null, withdrawn: false, ...o });
const entries8 = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => E(n));
const T = (format, o = {}) => ({ tournamentId: 't1', name: 'Cup', format, organizerId: 'u9', organizerName: 'Org', status: 'active',
  totalRounds: 7, currentRoundIndex: 7, entries: entries8, ruleSet: {}, ...o });
const detail = (tournament, pairings = []) => sock.trigger('tournament:detail', { tournament, pairings });

// Entry eN gets (8 - N) completed byes: scores 7, 6, … 0, so the ranking is e1 … e8 with ranks 1 … 8.
let pc = 0;
const bye = (entryId, round) => ({ pairingId: `b${++pc}`, roundIndex: round, bracketMatchId: null, player1EntryId: entryId, player2EntryId: null,
  state: 'Completed', result: { winnerEntryId: entryId, reason: 'bye' }, seriesScore: null, games: [], readyPlayers: [], pairedAt: `2026-12-0${round}T00:00:00Z` });
const ladder = () => entries8.flatMap((e, i) => Array.from({ length: 7 - i }, (_, r) => bye(e.entryId, r + 1)));
const aroundNames = () => $$('#around-list li .tm4-name').map((el) => el.textContent.trim());

describe('"Quanh bạn": two above, two below, clamped', () => {
  test.each([
    ['leader: self and the four below', 'u1', ['P1', 'P2', 'P3', 'P4', 'P5'], 'P1'],
    ['middle: two above, two below', 'u5', ['P3', 'P4', 'P5', 'P6', 'P7'], 'P5'],
    ['second: one above, three below', 'u2', ['P1', 'P2', 'P3', 'P4', 'P5'], 'P2'],
    ['last: the four above and self', 'u8', ['P4', 'P5', 'P6', 'P7', 'P8'], 'P8'],
  ])('%s', (_, user, names, me) => {
    setup(user);
    detail(T('swiss'), ladder());
    expect($('#around').hidden).toBe(false);
    expect(aroundNames()).toEqual(names);
    expect($('#around-list li.is-me .tm4-name').textContent.trim()).toBe(me);
    expect($('#around-sub').textContent).toBe(`tdetail.around_sub:${me.slice(1)},8`);
    expect($('#around-list li.is-me .tm4-around__pts').textContent).toBe(`tdetail.around_points:${8 - Number(me.slice(1))}`);
  });

  test('round robin gets it too, with fewer than five players it shows everyone', () => {
    setup('u2');
    detail(T('round_robin', { entries: entries8.slice(0, 3) }), []);
    expect(aroundNames()).toHaveLength(3);
    expect($('#around-list li.is-me .tm4-name').textContent.trim()).toBe('P2');
  });

  test.each([
    ['spectator', 'u99', T('swiss')],
    ['draft', 'u1', T('swiss', { status: 'draft' })],
    ['double elimination', 'u1', T('double_elim', { bracket: generateBracket(entries8.map((e) => e.entryId)) })],
  ])('hidden for a %s', (_, user, tour) => {
    setup(user);
    detail(tour, []);
    expect($('#around').hidden).toBe(true);
    expect($$('#detail-anchors a').map((a) => a.getAttribute('href'))).not.toContain('#around');
  });

  test('withdrawn players keep their row with a tag; the full-table button opens the standings', () => {
    setup('u3');
    detail(T('swiss', { entries: entries8.map((e) => (e.entryId === 'e4' ? { ...e, withdrawn: true } : e)) }), ladder());
    expect($$('#around-list li')[3].textContent).toContain('tdetail.withdrawn_tag');
    expect($('#bracket-more').open).toBe(false); // playing participant: path first, standings closed
    $('#around-full').click();
    expect($('#bracket-more').open).toBe(true);
  });
});

describe('double elimination canvas: tabs, round pager, wires', () => {
  const bracket = generateBracket(entries8.map((e) => e.entryId));
  const seat = (s) => bracket.playersBySeed[s.seed - 1];
  // Winners round 1 played (slot A wins every match); nothing else yet.
  const w1 = bracket.winners[0].map((def, i) => ({ pairingId: `w${i}`, roundIndex: null, bracketMatchId: def.id, player1EntryId: seat(def.slotA), player2EntryId: seat(def.slotB),
    state: 'Completed', result: { winnerEntryId: seat(def.slotA), reason: 'win' }, seriesScore: null, games: [], readyPlayers: [], pairedAt: '2026-12-01T00:00:00Z' }));
  const de = () => T('double_elim', { bracket });
  const onTitle = (pane) => $(`[data-br-pane="${pane}"] .bracket__col.is-on .bracket__col-title`).textContent;
  const pager = (pane) => $(`[data-br-pane="${pane}"] [data-pager]`);

  test('opens on the tab and round of my unfinished match; ends disable the buttons', () => {
    setup('u1');
    detail(de(), w1);
    expect($$('[data-br-tab]').map((b) => [b.dataset.brTab, b.getAttribute('aria-selected')])).toEqual([['w', 'true'], ['l', 'false'], ['f', 'false']]);
    expect($('[data-br-pane="w"]').hidden).toBe(false);
    expect($('[data-br-pane="l"]').hidden).toBe(true);
    expect(onTitle('w')).toBe('tdetail.round_word 2');
    expect(pager('w').querySelector('.tm4-pager__label').textContent).toBe('tdetail.round_word 2');
    pager('w').querySelector('[data-pg="1"]').click();
    expect(onTitle('w')).toBe('tdetail.round_word 3');
    expect(pager('w').querySelector('[data-pg="1"]').disabled).toBe(true);
    expect(pager('w').querySelector('[data-pg="-1"]').disabled).toBe(false);
    expect(pager('w').querySelectorAll('.tm4-pager__dots i.on')).toHaveLength(1);
    pager('w').querySelector('[data-pg="-1"]').click();
    pager('w').querySelector('[data-pg="-1"]').click();
    expect(onTitle('w')).toBe('tdetail.round_word 1');
    expect(pager('w').querySelector('[data-pg="-1"]').disabled).toBe(true);
  });

  test('tab and round survive a re-render (a pairings patch rewrites the container)', () => {
    setup('u1');
    detail(de(), w1);
    pager('w').querySelector('[data-pg="1"]').click(); // round 3
    $('[data-br-tab="l"]').click();
    expect($('[data-br-pane="l"]').hidden).toBe(false);
    detail(de(), w1);
    expect($('[data-br-tab="l"]').getAttribute('aria-selected')).toBe('true');
    expect($('[data-br-pane="w"]').hidden).toBe(true);
    expect(onTitle('w')).toBe('tdetail.round_word 3');
  });

  test('arrow keys move between tabs', () => {
    setup('u1');
    detail(de(), w1);
    $('[data-br-tab="w"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect($('[data-br-tab="f"]').getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe($('[data-br-tab="f"]'));
  });

  test('a spectator opens on the first round with an unfinished match', () => {
    setup('u99');
    detail(de(), []);
    expect(onTitle('w')).toBe('tdetail.round_word 1');
  });

  test('wires link a match only to same-section matches whose winner feeds it', () => {
    setup('u1');
    detail(de(), w1);
    const mids = new Set($$('[data-br-pane="w"] [data-mid]').map((s) => s.dataset.mid));
    const w2 = $$('[data-br-pane="w"] .bracket__col')[1].querySelectorAll('[data-from]');
    expect(w2.length).toBe(bracket.winners[1].length);
    for (const s of w2) {
      const from = s.dataset.from.split(' ');
      expect(from).toHaveLength(2);
      from.forEach((id) => expect(mids.has(id)).toBe(true));
    }
    // Losers round 1 is fed only by winners-bracket losers: no wire inside the losers pane.
    expect($$('[data-br-pane="l"] .bracket__col')[0].querySelectorAll('[data-from]')).toHaveLength(0);
    expect($$('[data-br-pane="l"] .bracket__col')[1].querySelectorAll('[data-from]').length).toBeGreaterThan(0);
    expect($('[data-zoom-tools]').hidden).toBe(true); // jsdom has no layout: no overflow, no zoom tools
  });
});

describe('swiss rounds pager', () => {
  test('opens on the latest round and keeps the chosen one across re-renders', () => {
    setup('u1');
    detail(T('swiss'), ladder());
    const titles = () => $$('[data-canvas="s"] .bracket__col-title').map((e) => e.textContent);
    expect(titles()[0]).toBe('tdetail.round_word 1');
    expect($('[data-canvas="s"] .bracket__col.is-on .bracket__col-title').textContent).toBe('tdetail.round_word 7');
    $('[data-pager="s"] [data-pg="-1"]').click();
    detail(T('swiss'), ladder());
    expect($('[data-canvas="s"] .bracket__col.is-on .bracket__col-title').textContent).toBe('tdetail.round_word 6');
  });
});
