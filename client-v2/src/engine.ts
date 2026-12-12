/** engine.ts — the tab's EngineManager, wired to the real socket, worker and page lifecycle. */
import { effect, untracked } from '@preact/signals';
import { EngineManager, type StopReason } from './engine-manager';
import { engineRun } from './metrics';
import { route } from './router';
import { getClient, onClient, onDisconnect, request } from './socket';

export const engine = new EngineManager({
  // Loaded on first use: no page pays for the engine until it is asked for. The worker keeps its v1 URL, the only
  // path whose CSP may compile WASM.
  createHost: async (onState) => {
    if (!getClient()?.socket) throw new Error('NO_SOCKET');
    const { EngineHost } = await import('@shared/js/engine/engine-host.js');
    const sock = getClient()?.socket;
    if (!sock) throw new Error('NO_SOCKET');
    return new EngineHost(sock, { onState });
  },
  request,
  locks: navigator.locks,
});

/** Position the lab page analyses when there is no finished game (server/v2/engine-access.js). */
export const LAB = 'lab';

const place = () => `${route.value.name}:${route.value.query.get('id') ?? ''}:${route.value.query.get('source') ?? ''}`;
let last = place();
let target: string | null = null;
let targetPly: number | undefined;
let resume = false; // the lease died with the socket: ask for a new one after the reconnect

const stop = (reason: StopReason) => {
  resume = false;
  if (reason === 'route' || reason === 'game' || reason === 'socket') { target = null; targetPly = undefined; }
  engine.dispose(reason);
};

/** Start the engine if needed, then analyse. `gameId` = a saved (finished) game, or LAB. */
export async function runEngine(gameId: string, takeover = false, ply?: number): Promise<void> {
  target = gameId;
  targetPly = ply;
  if (engine.active && engine.targetGameId !== gameId) engine.dispose('route');
  if (!engine.active && !(await engine.start(gameId, takeover))) return;
  const r = await engine.analyze(ply);
  if (r) engineRun.value = { variant: r.variant, threads: r.threads, nps: r.stats?.nps ?? 0, depth: r.best?.depth ?? 0, loadMs: engine.loadMs };
}

effect(() => {
  const now = place();
  if (now === last) return;
  last = now;
  untracked(() => stop('route'));
});

document.addEventListener('visibilitychange', () => { if (document.hidden) stop('hidden'); });

/** A live game of mine started: the server ends the lease too. */
export const stopForGame = (): void => stop('game');

onDisconnect(() => {
  stop('socket');
});

onClient((c) => {
  c.on('disconnect', () => { if (engine.active) { engine.dispose('socket'); resume = true; } });
  c.on('session:me', () => {
    if (!resume || !target) return;
    resume = false;
    void runEngine(target, false, targetPly);
  });
});
