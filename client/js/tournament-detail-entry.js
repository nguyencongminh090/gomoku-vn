// session.js is loaded as a classic <head> script in tournament.html before
// api-early.js (#564), so it is not imported again here (same rule as index-entry.js).
// escape-utils.js is a UMD module — see the comment in room-entry.js for why
// it loads as a classic <script> tag in tournament.html instead of an ES
// import here.
import './i18n.js?v=2d441765';
import './ui-mode.js?v=3e1ff171';
import './settings-panel.js?v=4f7ecd46';
import './platform-shell.js?v=1b25a264';
import './socket-client.js?v=c8a17c58';
import './tournament-detail.js?v=0ff1da1d';
