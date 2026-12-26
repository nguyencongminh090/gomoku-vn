// #731: ask for the socket ticket from the page's head, while the app's own script is still loading. On a slow link
// each of the two takes a round trip or more, and the socket cannot open before both are here.
// server/v2/shell.js adds this file for signed-in visitors. SocketClient._ticket() picks the answer up; without a usable
// one it asks by itself, as it always did.
(function() {
  try {
    // The app is already running, or it will not open a socket (signed out, old token to exchange first, kicked).
    if (window.__gvnSharedClient || !localStorage.getItem('gvn_user') || localStorage.getItem('gvn_token')
      || sessionStorage.getItem('gvn_kicked_notice')) return;
    // A ticket is bound to its route: make the same choice as SocketClient.directRoute().
    var off = Number(sessionStorage.getItem('gvn_sock_off'));
    var direct = /(?:^|;\s*)gvn_sock=/.test(document.cookie) && !(off && Date.now() - off < 15 * 60 * 1000);
    var route = direct ? 'direct' : 'cf';
    var res = fetch('/api/socket-ticket', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ route: route }), signal: AbortSignal.timeout ? AbortSignal.timeout(12000) : undefined,
    });
    res.catch(function() {}); // _ticket() asks again
    window.__gvnTicket = { route: route, at: Date.now(), res: res };
  } catch (e) { /* storage blocked: the app asks */ }
})();
