'use strict';

/**
 * landing-gate.js — decide, before first paint, whether index.html shows the lobby or the public
 * landing (#549, features/public-landing). index.html only; a classic <head> script after session.js
 * and above every stylesheet (same reason as socket-early.js).
 *
 * Same test as `requireAuth()`: `hasBelievedSession()` (a legacy token counts). Positive class:
 * `html.gvn-session` shows the lobby; without it (signed out, or no JS — a crawler reading the raw
 * HTML) the landing shows. socket-early.js and index-entry.js read `GvnLanding.isPublic` so a
 * signed-out visitor starts no socket, no fetch and never evaluates lobby.js (which would bounce
 * to login.html). Same content for every visitor without a session: no user-agent checks.
 */
(function (global) {
  const session = global.GvnSession;
  const believed = !!(session && session.hasBelievedSession && session.hasBelievedSession());
  if (believed) global.document.documentElement.classList.add('gvn-session');
  global.GvnLanding = { isPublic: !believed };
})(window);
