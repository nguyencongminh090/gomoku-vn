// #549: the signed-in lobby graph, split out of index-entry.js so a signed-out visitor never
// evaluates it (lobby.js calls requireAuth() and opens the socket). Loaded by index-entry.js with
// import() when landing-gate.js found a believed session; index.html modulepreloads every file here.
// None of these hooks DOMContentLoaded/load (that would miss it after an import()); private-chat.js
// checks document.readyState.
import './lobby.js?v=d5db7da1';
import './private-chat.js?v=ff18f2d5';
import './tournaments.js?v=f08810e6';
import './room-rules-guide.js?v=69333b4f';
import './lobby-home.js?v=8af24a35';
import './home-lamp.js?v=bbe72945';
