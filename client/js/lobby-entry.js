// #549: the signed-in lobby graph, split out of index-entry.js so a signed-out visitor never
// evaluates it (lobby.js calls requireAuth() and opens the socket). Loaded by index-entry.js with
// import() when landing-gate.js found a believed session; index.html modulepreloads every file here.
// None of these hooks DOMContentLoaded/load (that would miss it after an import()); private-chat.js
// checks document.readyState.
import './lobby.js?v=5ff4cee6';
import './private-chat.js?v=c8feee3d';
import './tournaments.js?v=e09ca487';
import './room-rules-guide.js?v=69333b4f';
import './lobby-home.js?v=25b277f9';
import './home-lamp.js?v=bbe72945';
