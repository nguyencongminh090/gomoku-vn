/**
 * Create-room modal (Arena) — rated/friendly choice maps onto room.settings.ranked.
 * @jest-environment jsdom
 */
'use strict';
const fs = require('fs');
const path = require('path');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

describe('create-room modal: rated / friendly', () => {
  const html = read('index.html');
  const lobby = read('js/lobby.js');
  const i18n = read('js/i18n.js');

  test('modal has a roomMode select (rated default), inside the create modal', () => {
    document.body.innerHTML = html.match(/<body[^>]*>([\s\S]*)<\/body>/i)[1];
    const sel = document.getElementById('rm-select');
    expect(sel.tagName).toBe('SELECT');
    expect(sel.name).toBe('roomMode');
    expect(sel.value).toBe('rated');
    expect([...sel.options].map((o) => o.value)).toEqual(['rated', 'friendly']);
    expect(document.getElementById('modal-create').contains(sel)).toBe(true);
  });

  test('lobby.js submits and restores `ranked`', () => {
    expect(lobby).toMatch(/ranked, playerScope,\s*ruleWall/);
    expect(lobby).toMatch(/pick\('roomMode'\)/);
    expect(lobby).toMatch(/s\.ranked === false \? 'friendly' : 'rated'/);
  });

  test.each(['modal.mode', 'modal.mode_rated_desc', 'modal.mode_friendly_desc', 'modal.mode_guest_note', 'modal.win_rule', 'modal.opening'])(
    'i18n key %s exists in vi and en', (k) => {
      expect(i18n.split(`'${k}':`).length - 1).toBe(2);
    });
});

describe('create-room modal: dropdowns + remembered settings (F402)', () => {
  const lobby = read('js/lobby.js');
  const html = read('index.html');
  const DEFAULTS = { boardSize: 19, winningRule: 'freestyle', ranked: true, playerScope: 'all', ruleWall: false, rulePortal: false, ruleSwap2: false, openingRule: null, timerMode: 'per_move', timerSeconds: 60, timerIncrementSeconds: 0 };
  const LITE = { ...DEFAULTS, ruleWall: true };

  // Load the real helpers from lobby.js against the real form markup.
  function load({ guest = false, server = null, local = null, clubs = false } = {}) {
    document.body.innerHTML = html.match(/<body[^>]*>([\s\S]*)<\/body>/i)[1];
    const fn = (name) => {
      const m = lobby.match(new RegExp(`(?:async )?function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}\\n`));
      expect(m).not.toBeNull();
      return m[0];
    };
    const src = `const hintCalls = [];
      const pick = (name) => (document.querySelector(\`select[name="\${name}"]\`) || {}).value;
      let serverRoomDefaults = ${JSON.stringify(server)};
      const LAST_SETTINGS_KEY = 'k';
      const RENJU_OPENINGS = ['taraguchi10', 'yamaguchi'];
      const userInfo = { isGuest: ${guest} };
      let modalRule = null;
      let hasClubs = ${clubs};
      const t = (k) => k;
      ${fn('readLocalSettings')} ${fn('rememberedSettings')} ${fn('readFormSettings')} ${fn('applySettingsToForm')} ${fn('syncScopeOption')}
      function updateModeHint() { hintCalls.push(pick('roomMode')); }
      return { hintCalls, rememberedSettings, readFormSettings, applySettingsToForm, setHasClubs: (v) => { hasClubs = v; }, syncScopeOption };`;
    return new Function('LITE_DEFAULT_SETTINGS', 'localStorage', src)(LITE, { getItem: () => (local ? JSON.stringify(local) : null) });
  }

  test('every choice is a select; no radio pills left in the room modal', () => {
    document.body.innerHTML = html.match(/<body[^>]*>([\s\S]*)<\/body>/i)[1];
    const modal = document.getElementById('modal-create');
    for (const n of ['roomMode', 'playerScope', 'boardSize', 'winRule', 'openRule', 'timerMode']) {
      expect(modal.querySelector(`select[name="${n}"]`)).not.toBeNull();
    }
    expect(modal.querySelectorAll('input[type="radio"]').length).toBe(0);
    expect(modal.querySelectorAll('label[for]').length).toBeGreaterThan(0);
    modal.querySelectorAll('select').forEach((s) => expect(modal.querySelector(`label[for="${s.id}"]`)).not.toBeNull());
  });

  test('member: remembered server settings round-trip through the form', () => {
    const saved = { boardSize: 19, winningRule: 'caro', ranked: false, playerScope: 'all', ruleWall: false, rulePortal: false, ruleSwap2: true, openingRule: null, timerMode: 'blitz', timerSeconds: 180, timerIncrementSeconds: 2 };
    const h = load({ server: saved });
    h.applySettingsToForm(h.rememberedSettings());
    expect(h.readFormSettings()).toEqual(saved);
  });

  test('applying settings refreshes the mode hint (synthetic change does not bubble)', () => {
    const h = load({ server: { ranked: false } });
    h.applySettingsToForm(h.rememberedSettings());
    expect(h.hintCalls).toEqual(['friendly']);
  });

  test('Renju 15x15 + Taraguchi-10 round-trips; plain board forced (#427)', () => {
    const saved = { boardSize: 15, winningRule: 'renju', ranked: true, playerScope: 'all', ruleWall: false, rulePortal: false, ruleSwap2: false, openingRule: 'taraguchi10', timerMode: 'per_move', timerSeconds: 60, timerIncrementSeconds: 0 };
    const h = load({ server: { ...saved, ruleWall: true } });
    h.applySettingsToForm(h.rememberedSettings());
    expect(h.readFormSettings()).toEqual(saved);
  });

  test('a Renju opening on a non-Renju rule reads back as none (#427)', () => {
    const h = load({ server: { ...DEFAULTS, openingRule: 'yamaguchi' } });
    h.applySettingsToForm(h.rememberedSettings());
    expect(h.readFormSettings().openingRule).toBeNull();
  });

  test('member with nothing remembered → the fixed preset (19, wall)', () => {
    const h = load();
    h.applySettingsToForm(h.rememberedSettings());
    expect(h.readFormSettings()).toEqual(LITE);
  });

  test('guest: friendly always, but other settings come from this browser', () => {
    const h = load({ guest: true, local: { boardSize: 15, ranked: true, timerMode: 'per_game', timerSeconds: 300 } });
    expect(h.rememberedSettings()).toMatchObject({ boardSize: 15, timerMode: 'per_game', ranked: false });
    h.applySettingsToForm(h.rememberedSettings());
    expect(h.readFormSettings().ranked).toBe(false);
  });

  test('unknown stored values leave the select on a valid option', () => {
    const h = load({ server: { boardSize: 99, winningRule: 'nope', timerMode: 'x' } });
    h.applySettingsToForm(h.rememberedSettings());
    expect(h.readFormSettings()).toMatchObject({ boardSize: 19, winningRule: 'freestyle', timerMode: 'per_move' });
  });

  test('guest default is computed on each open, not once at init', () => {
    expect(lobby).toMatch(/function openModal\([^)]*\) \{[\s\S]*?rememberedSettings\(\)/);
    expect(lobby).toMatch(/userInfo\.isGuest\s*\? \{[^\n]*ranked: false/);
  });

  // F453: player scope "Everyone / Club members".
  const scopeSel = () => document.querySelector('select[name="playerScope"]');
  const clubsOpt = () => [...scopeSel().options].find((o) => o.value === 'clubs');
  const hint = () => document.getElementById('ps-hint').getAttribute('data-i18n');

  test('member in a club: "Club members" is enabled, round-trips and is remembered', () => {
    const h = load({ clubs: true, server: { ...DEFAULTS, playerScope: 'clubs' } });
    h.applySettingsToForm(h.rememberedSettings());
    expect(clubsOpt().disabled).toBe(false);
    expect(h.readFormSettings().playerScope).toBe('clubs');
    expect(hint()).toBe('modal.scope_clubs_desc');
  });

  test('clubless member: option disabled with the reason; a remembered "clubs" falls back to all', () => {
    const h = load({ clubs: false, server: { ...DEFAULTS, playerScope: 'clubs' } });
    h.applySettingsToForm(h.rememberedSettings());
    expect(clubsOpt().disabled).toBe(true);
    expect(scopeSel().value).toBe('all');
    expect(h.readFormSettings().playerScope).toBe('all');
    expect(hint()).toBe('modal.scope_need_club');
  });

  test('the late prefs answer unlocks the option without touching the player\'s picks', () => {
    const h = load({ clubs: false });
    h.applySettingsToForm(h.rememberedSettings());
    expect(clubsOpt().disabled).toBe(true);
    h.setHasClubs(true);
    h.syncScopeOption();
    expect(clubsOpt().disabled).toBe(false);
    expect(hint()).toBe('modal.scope_all_desc');
  });

  test('guest: always all, option disabled with the account reason (even with a stored "clubs")', () => {
    const h = load({ guest: true, clubs: true, local: { playerScope: 'clubs' } });
    expect(h.rememberedSettings().playerScope).toBe('all');
    h.applySettingsToForm(h.rememberedSettings());
    expect(clubsOpt().disabled).toBe(true);
    expect(h.readFormSettings().playerScope).toBe('all');
    expect(hint()).toBe('modal.scope_need_account');
  });

  test.each(['modal.player_scope', 'modal.scope_all', 'modal.scope_clubs', 'modal.scope_all_desc', 'modal.scope_clubs_desc',
    'modal.scope_need_club', 'modal.scope_need_account', 'room.seat_club_only', 'err.seat_club_only', 'rooms.scope_clubs'])(
    'i18n key %s exists in vi and en', (k) => {
      expect(read('js/i18n.js').split(`'${k}':`).length - 1).toBe(2);
    });
});

// #544: both create modals use the same controls, no Advanced disclosure, order board → time → rules.
describe('create modals in sync (#544)', () => {
  const html = read('index.html');
  const body = () => { document.body.innerHTML = html.match(/<body[^>]*>([\s\S]*)<\/body>/i)[1]; };
  const order = (modalId, ids) => {
    const modal = document.getElementById(modalId);
    const all = [...modal.querySelectorAll('[id]')].map((el) => el.id);
    return ids.map((id) => all.indexOf(id));
  };

  test('create room: no Advanced toggle, no Tạo nhanh, one confirm', () => {
    body();
    const modal = document.getElementById('modal-create');
    for (const id of ['modal-advanced', 'modal-advanced-toggle', 'btn-quick-match', 'modal-summary']) expect(document.getElementById(id)).toBeNull();
    expect(modal.querySelectorAll('.btn-confirm')).toHaveLength(1);
    expect(document.getElementById('modal-confirm')).not.toBeNull();
  });

  test.each([
    ['modal-create', ['room-name', 'rm-select', 'ps-select', 'bs-select', 'rule-wall', 'tm-select', 'timer-seconds', 'wr-select', 'or-select']],
    ['modal-create-tournament', ['tournament-name', 'tf-select', 'tbs-select', 't-rule-wall', 'ttm-select', 't-timer-seconds', 'twr-select', 'tor-select', 't-scheduling-hours']],
  ])('%s: board → time → rules order', (modalId, ids) => {
    body();
    const idx = order(modalId, ids);
    expect(idx).not.toContain(-1);
    expect([...idx].sort((a, b) => a - b)).toEqual(idx);
  });

  test('create tournament: every choice is a labelled select, no radio pills', () => {
    body();
    const modal = document.getElementById('modal-create-tournament');
    for (const n of ['tFormat', 'tBoardSize', 'tWinRule', 'tOpenRule', 'tTimerMode', 'tSeriesMode']) {
      const sel = modal.querySelector(`select[name="${n}"]`);
      expect(sel).not.toBeNull();
      expect(modal.querySelector(`label[for="${sel.id}"]`)).not.toBeNull();
    }
    expect(modal.querySelectorAll('input[type="radio"], .pill-group')).toHaveLength(0);
    expect(modal.querySelector('select[name="tBoardSize"]').value).toBe('17');
    expect(modal.querySelector('select[name="tFormat"]').value).toBe('swiss');
  });
});
