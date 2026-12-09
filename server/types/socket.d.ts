// Fields our middleware / SocketHandler.js attach to Socket.IO sockets, for per-file @ts-check.
import 'socket.io';

declare module 'socket.io' {
  interface Socket {
    user: { userId: string; displayName: string; isGuest?: boolean; [key: string]: any };
    /** Set by the single-session eviction (state.js) while the old socket drains. */
    _evicted?: boolean;
    [key: string]: any;
  }
}
