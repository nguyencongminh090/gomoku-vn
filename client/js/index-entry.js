// session.js and socket-client.js are NOT imported here: index.html loads them as
// classic <head> scripts so the socket handshake can start during parsing
// (TODO.md #145). Importing them here as well would evaluate both files a second
// time under a different specifier — the #51 duplicate-socket bug, by another route.
//
// audio-manager.js and escape-utils.js are UMD modules — see the comment in
// room-entry.js for why they load as classic <script> tags in index.html
// instead of an ES import here (a bare side-effect import of a CJS-shaped
// file never runs in a production Vite build).
//
// #549: static here = what both the lobby and the signed-out landing need, plus every module that
// hooks DOMContentLoaded / load (i18n, ui-mode, settings-panel, pwa-install) — those events don't wait
// for a dynamic import. The session-only graph (lobby.js asks requireAuth and opens the socket) loads
// from lobby-entry.js, only when landing-gate.js found a believed session. No GvnLanding (gate script
// missing) → lobby, i.e. the old behaviour.
import './i18n.js?v=db595e42';
import './ui-mode.js?v=3e1ff171';
import './settings-panel.js?v=4f7ecd46';
import './platform-shell.js?v=1b25a264';
import './pwa-install.js';

if (window.GvnLanding && window.GvnLanding.isPublic) import('./public-landing.js?v=aee7e1ce');
else import('./lobby-entry.js?v=65049936');
