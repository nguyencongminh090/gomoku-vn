'use strict';

/**
 * settings-panel.js — Global Settings entry point, shared by every
 * authenticated page (index.html, room.html, history.html).
 *
 * Replaces what used to be separate topnav icon buttons (
 * language, logout) with a single gear icon that opens one panel.
 * Consolidates logic that was previously split across inline page scripts,
 * ui-mode.js's switcher UI, and i18n.js's createLangSwitcher, and adds a
 * Sound toggle + default placement-mode control that had no UI anywhere
 * despite already being fully implemented (audio-manager.js, room.js).
 *
 * Mounted once per page load; injects its own trigger button into
 * `.topnav__right` so no page needs to hand-author the markup.
 */

(function(global) {
  const CLICK_MODE_KEY = 'gomoku_click_mode';

  function T(key, vars) {
    return typeof global.t === 'function' ? global.t(key, vars) : key;
  }

  // ── User info ────────────────────────────────────────────────────────────
  // This used to be a second, near-identical copy of socket-client.js's JWT
  // decode. Both are gone (TODO.md #68): the credential is an HttpOnly cookie
  // now, so there is nothing to decode, and both call sites read the one
  // shared cache in session.js instead. Keeping two copies of identity logic
  // was the single most likely way for this change to go wrong — fix one,
  // forget the other.
  function getUserInfo() {
    return global.GvnSession.getUser();
  }

  // Logout is a network call now (the session lives server-side), so it can
  // fail. On failure the user is still signed in and must be told so, rather
  // than being sent to the login page as though it had worked.
  async function logout(ev) {
    const btn = ev && ev.currentTarget;
    if (btn) btn.disabled = true;
    const ok = await global.GvnSession.logout();
    if (ok) {
      global.location.replace('login.html');
      return;
    }
    if (btn) {
      btn.disabled = false;
      btn.textContent = T('gset.btn_logout_failed');
    }
  }

  // ── Sound ───────────────────────────────────────────────────────────────
  function isSoundOn() {
    return !(global.audioManager && global.audioManager.isMuted);
  }

  function setSoundOn(on) {
    if (global.audioManager) global.audioManager.setMute(!on);
  }

  // Per-kind volume, 0-100 (%). Kinds: move | tick | message (AudioManager.CHANNELS).
  function getVolume(ch) {
    const am = global.audioManager;
    return am && am.getChannelVolume ? Math.round(am.getChannelVolume(ch) * 100) : 100;
  }

  function setVolume(ch, pct) {
    const am = global.audioManager;
    if (am && am.setChannelVolume) am.setChannelVolume(ch, Number(pct) / 100);
  }

  function previewVolume(ch) {
    const am = global.audioManager;
    if (am && am.preview) am.preview(ch);
  }

  const VOLUME_KINDS = [['move', 'settings.vol_move'], ['tick', 'settings.vol_tick'], ['message', 'settings.vol_message']];

  // One labelled 0-100 range input; live value text; plays a sample on release.
  function volumeSlider(ch, labelText, cls) {
    const input = document.createElement('input');
    input.type = 'range';
    input.min = '0'; input.max = '100'; input.step = '5';
    input.value = String(getVolume(ch));
    input.className = cls || 'gset-range';
    input.dataset.volume = ch;
    input.setAttribute('aria-label', labelText);
    const out = document.createElement('output');
    out.className = 'gset-range__val';
    out.textContent = input.value + '%';
    input.addEventListener('input', () => { out.textContent = input.value + '%'; setVolume(ch, input.value); });
    input.addEventListener('change', () => previewVolume(ch));
    const wrap = document.createElement('span');
    wrap.className = 'gset-range-wrap';
    wrap.append(input, out);
    return wrap;
  }

  function volumeRow(ch, labelText) {
    const row = document.createElement('div');
    row.className = 'gset-row';
    const label = document.createElement('span');
    label.className = 'gset-row__label';
    label.textContent = labelText;
    row.append(label, volumeSlider(ch, labelText));
    return row;
  }

  // ── Default placement mode (personal default; the active room's own
  //    Settings tab remains authoritative for a game already in progress) ──
  function getClickMode() {
    const v = localStorage.getItem(CLICK_MODE_KEY);
    return v === 'single' ? 'single' : 'double';
  }

  function setClickMode(mode) {
    try { localStorage.setItem(CLICK_MODE_KEY, mode); } catch (e) { /* private mode */ }
    // Live-sync an already-open room (see room-ui.js's 'clickmodechange'
    // listener), matching how ui-mode.js/i18n.js already broadcast changes.
    global.dispatchEvent(new CustomEvent('clickmodechange', { detail: { mode } }));
  }

  // Exported so pages without their own RoomState-style store (e.g.
  // tournament-match.js — TODO.md #55) can read the same setting instead of
  // duplicating the 'gomoku_click_mode' localStorage key a 3rd time.
  global.getClickMode = getClickMode;

  // ── Board display mode (Paper/Stone) — TODO.md #74. Previously only
  // changeable from room.html's own in-room Settings tab (room-ui.js:320-324),
  // so tournament-match.html (which has no Settings tab at all — that tab's
  // other controls are tournament-fixed and shouldn't be editable mid-match)
  // had no way to change it. Reads/writes the same 'play3cr_board_display'
  // key room-ui.js already uses, so this is one more writer of an existing
  // setting, not a second parallel one. ──
  // Since #216 the look lives in window.BoardPrefs (board.js); the legacy key is
  // kept in sync by it, so this still works on pages without board.js.
  function getDisplayMode() {
    if (global.BoardPrefs) return global.BoardPrefs.get().theme;
    const v = localStorage.getItem('play3cr_board_display');
    return v === 'stone' ? 'stone' : 'paper';
  }

  function setDisplayMode(mode) {
    const value = mode === 'stone' ? 'stone' : 'paper';
    if (global.BoardPrefs) global.BoardPrefs.set({ theme: value });
    else try { localStorage.setItem('play3cr_board_display', value); } catch (e) { /* private mode */ }
    // Live-sync an already-open room/tournament-match board, same pattern as
    // 'clickmodechange' above.
    global.dispatchEvent(new CustomEvent('displaymodechange', { detail: { mode: value } }));
  }

  // ── Panel DOM ───────────────────────────────────────────────────────────
  let overlayEl = null;

  function segment(options, activeValue, onPick) {
    const wrap = document.createElement('div');
    wrap.className = 'gset-segment seg-track';
    options.forEach(([value, label]) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'gset-segment__opt' + (value === activeValue ? ' is-active' : '');
      btn.textContent = label;
      btn.setAttribute('aria-pressed', String(value === activeValue));
      btn.addEventListener('click', () => onPick(value));
      wrap.appendChild(btn);
    });
    return wrap;
  }

  function toggleRow(labelText, checked, onChange) {
    const row = document.createElement('div');
    row.className = 'gset-row';

    const label = document.createElement('span');
    label.className = 'gset-row__label';
    label.textContent = labelText;

    const toggle = document.createElement('label');
    toggle.className = 'gset-toggle';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('aria-label', labelText);
    input.checked = checked;
    input.addEventListener('change', () => onChange(input.checked));
    const slider = document.createElement('span');
    slider.className = 'gset-toggle__slider';
    toggle.appendChild(input);
    toggle.appendChild(slider);

    row.appendChild(label);
    row.appendChild(toggle);
    return row;
  }

  function group(titleText, children) {
    const section = document.createElement('section');
    section.className = 'gset-group';
    const title = document.createElement('div');
    title.className = 'gset-group__title';
    title.textContent = titleText;
    section.appendChild(title);
    children.forEach(child => section.appendChild(child));
    return section;
  }

  function renderPanel() {
    const body = document.createElement('div');
    body.className = 'gset-panel__body';

    // Appearance: colour mode (dark | light) — B173
    const modeRow = document.createElement('div');
    modeRow.className = 'gset-row';
    const modeLabel = document.createElement('span');
    modeLabel.className = 'gset-row__label';
    modeLabel.textContent = T('gset.color_mode');
    modeRow.appendChild(modeLabel);
    modeRow.appendChild(segment(
      [['dark', T('gset.mode_dark')], ['light', T('gset.mode_light')]],
      global.getColorMode ? global.getColorMode() : 'dark',
      (value) => { if (global.setColorMode) global.setColorMode(value); renderInto(overlayEl.querySelector('.gset-panel__body')); }
    ));

    // Appearance: skin (arena | zen | bento) — #180
    const skinRow = document.createElement('div');
    skinRow.className = 'gset-row';
    const skinLabel = document.createElement('span');
    skinLabel.className = 'gset-row__label';
    skinLabel.textContent = T('gset.skin');
    skinRow.appendChild(skinLabel);
    skinRow.appendChild(segment(
      [['arena', T('gset.skin_arena')], ['zen', T('gset.skin_zen')], ['bento', T('gset.skin_bento')]],
      global.getSkin ? global.getSkin() : 'arena',
      (value) => { if (global.setSkin) global.setSkin(value); renderInto(overlayEl.querySelector('.gset-panel__body')); }
    ));

    body.appendChild(group(T('gset.appearance'), [skinRow, modeRow]));

    // Language
    const langRow = document.createElement('div');
    langRow.className = 'gset-row';
    const langLabel = document.createElement('span');
    langLabel.className = 'gset-row__label';
    langLabel.textContent = T('gset.language');
    langRow.appendChild(langLabel);
    langRow.appendChild(segment(
      [['vi', T('gset.lang_vi')], ['en', T('gset.lang_en')]],
      typeof global.getLanguage === 'function' ? global.getLanguage() : 'vi',
      (value) => {
        if (typeof global.setLanguage === 'function') global.setLanguage(value);
        renderInto(overlayEl.querySelector('.gset-panel__body'));
        overlayEl.querySelector('.gset-panel__title').textContent = T('gset.title');
      }
    ));
    body.appendChild(group(T('gset.language'), [langRow]));

    // Game: sound + board display mode + default placement mode
    body.appendChild(group(T('gset.game'), [
      toggleRow(T('settings.sound'), isSoundOn(), (on) => setSoundOn(on)),
      ...VOLUME_KINDS.map(([ch, key]) => volumeRow(ch, T(key))),
      (() => {
        const row = document.createElement('div');
        row.className = 'gset-row';
        const label = document.createElement('span');
        label.className = 'gset-row__label';
        label.textContent = T('gset.display_mode');
        row.appendChild(label);
        row.appendChild(segment(
          [['paper', T('settings.display_paper')], ['stone', T('settings.display_stone')]],
          getDisplayMode(),
          (value) => { setDisplayMode(value); renderInto(overlayEl.querySelector('.gset-panel__body')); }
        ));
        return row;
      })(),
      (() => {
        const row = document.createElement('div');
        row.className = 'gset-row';
        const label = document.createElement('span');
        label.className = 'gset-row__label';
        label.textContent = T('gset.click_mode_default');
        row.appendChild(label);
        row.appendChild(segment(
          [['single', T('settings.click_single')], ['double', T('settings.click_double')]],
          getClickMode(),
          (value) => { setClickMode(value); renderInto(overlayEl.querySelector('.gset-panel__body')); }
        ));
        return row;
      })(),
    ]));

    // Account
    const userInfo = getUserInfo();
    const accountChildren = [];
    if (userInfo) {
      const userRow = document.createElement('div');
      userRow.className = 'gset-account__user';
      const name = document.createElement('span');
      name.className = 'gset-account__name';
      name.textContent = userInfo.displayName || '';
      userRow.appendChild(name);
      if (userInfo.isGuest) {
        const badge = document.createElement('span');
        badge.className = 'topnav__badge';
        badge.textContent = T('nav.guest_badge');
        userRow.appendChild(badge);
      }
      accountChildren.push(userRow);

      if (userInfo.isGuest) {
        const hint = document.createElement('div');
        hint.className = 'gset-account__hint';
        hint.textContent = T('gset.guest_hint');
        accountChildren.push(hint);
      }

      const actions = document.createElement('div');
      actions.className = 'gset-account__actions';
      if (userInfo.isGuest) {
        const createAcct = document.createElement('a');
        createAcct.href = 'login.html';
        createAcct.className = 'gset-btn gset-btn--primary';
        createAcct.textContent = T('gset.btn_create_account');
        actions.appendChild(createAcct);
      }
      const logoutBtn = document.createElement('button');
      logoutBtn.type = 'button';
      logoutBtn.className = 'gset-btn gset-btn--secondary';
      logoutBtn.textContent = T('gset.btn_logout');
      logoutBtn.addEventListener('click', logout);
      actions.appendChild(logoutBtn);
      accountChildren.push(actions);
    }
    if (accountChildren.length) {
      body.appendChild(group(T('gset.account'), accountChildren));
    }

    return body;
  }

  function renderInto(oldBody) {
    const newBody = renderPanel();
    oldBody.replaceWith(newBody);
  }

  function buildOverlay() {
    const overlay = document.createElement('div');
    overlay.className = 'gset-overlay';
    overlay.id = 'gset-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', T('gset.title'));

    const panel = document.createElement('div');
    panel.className = 'gset-panel';

    const header = document.createElement('div');
    header.className = 'gset-panel__header';
    const title = document.createElement('div');
    title.className = 'gset-panel__title';
    title.textContent = T('gset.title');
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'gset-panel__close';
    closeBtn.setAttribute('aria-label', T('modal.close'));
    closeBtn.innerHTML = '&#10005;';
    closeBtn.addEventListener('click', closePanel);
    header.appendChild(title);
    header.appendChild(closeBtn);

    panel.appendChild(header);
    panel.appendChild(renderPanel());
    overlay.appendChild(panel);

    overlay.addEventListener('click', (e) => { if (e.target === overlay) closePanel(); });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && overlay.classList.contains('visible')) closePanel();
    });

    document.body.appendChild(overlay);
    return overlay;
  }

  function openPanel() {
    if (!overlayEl) overlayEl = buildOverlay();
    // Refresh content each time so it reflects state changed elsewhere
    // (e.g. UI density or language changed on another tab).
    overlayEl.querySelector('.gset-panel__title').textContent = T('gset.title');
    renderInto(overlayEl.querySelector('.gset-panel__body'));
    overlayEl.classList.add('visible');
  }

  function closePanel() {
    if (overlayEl) overlayEl.classList.remove('visible');
  }

  function mountTrigger() {
    const right = document.querySelector('.topnav__right');
    if (!right) return;
    const btn = document.createElement('button');
    btn.id = 'btn-settings';
    btn.type = 'button';
    btn.className = 'topnav__btn topnav__btn--icon';
    btn.setAttribute('aria-label', T('gset.title'));
    btn.title = T('gset.title');
    btn.innerHTML = '<svg class="icon" style="font-size: 20px;"><use href="assets/icons/phosphor-sprite.svg?v=1d6d0a18#ph-regular-gear-six"></use></svg>';
    btn.addEventListener('click', openPanel);
    right.appendChild(btn);
  }

  document.addEventListener('DOMContentLoaded', mountTrigger);

  global.openSettingsPanel = openPanel;

  // The /settings.html page (B211) drives the same stores, so it shares these accessors instead of re-implementing them.
  global.GvnSettings = { getClickMode, setClickMode, getDisplayMode, setDisplayMode, isSoundOn, setSoundOn, getVolume, setVolume, previewVolume, volumeSlider, VOLUME_KINDS };

})(window);
