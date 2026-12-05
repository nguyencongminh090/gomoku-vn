// #549 (features/public-landing): index.html for a visitor with no believed session. The landing
// markup is static in index.html (crawlers read it without JS); this only builds the shared nav and
// wires "Play now as guest". No socket, no lobby fetch. Loaded by index-entry.js after i18n.js.
'use strict';

const T = (key) => (window.t ? window.t(key) : key);

if (window.PlatformShell) window.PlatformShell.build('lobby');
// the phone nav floats over the photo hero, as on the signed-in home (#418, home-hero.css)
document.body.classList.add('is-home');

const guestBtn = document.getElementById('pland-guest');
const errEl = document.getElementById('pland-err');

function showError(key) {
  if (!errEl) return;
  errEl.textContent = T(key);
  errEl.hidden = false;
}

/** Same call as login.html's guest button (login.js): POST /api/auth/guest → completeLogin. */
export async function playAsGuest() {
  if (!guestBtn || guestBtn.disabled) return;
  guestBtn.disabled = true;
  if (errEl) errEl.hidden = true;
  try {
    const res = await fetch('/api/auth/guest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: '{}',
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data) {
      window.GvnSession.completeLogin(data.user);
      return;
    }
    showError('login.err_guest_fail');
  } catch {
    showError('login.err_network');
  }
  guestBtn.disabled = false;
}

if (guestBtn) guestBtn.addEventListener('click', playAsGuest);
