/**
 * engine-manager.ts — the one owner of the engine in this tab, outside Preact (planning.md § EngineManager).
 *
 *   idle → loading → ready ⇄ searching,  any → disposed → (start again) loading
 *
 * One engine per browser: an exclusive Web Lock held from start() until dispose(). "Run it here" steals the lock and
 * takes the server lease; the other tab's lock request then rejects and that tab disposes itself.
 * The worker, the lease and the files belong to v1's EngineHost, which is used as it is: its dispose() cancels a
 * running start(), terminates the worker and gives the lease back (`engine:release`, #587).
 */
import { signal } from '@preact/signals';
import type { Cell } from './types';

export type EngineState = 'idle' | 'loading' | 'ready' | 'searching' | 'disposed';
export type StopReason = 'route' | 'user' | 'hidden' | 'stolen' | 'socket' | 'server' | 'game';
export interface AnalysisResult {
  gameId?: string;
  ply: number; variant: string; threads: number;
  best: { line: Cell[]; depth: number; winrateBlack: number | null; mateIn: number | null; mateUnknown?: '+M*' | '-M*' | null } | null;
  stats: { totalNodes?: number; timeMs?: number; nps?: number | null } | null;
}
export type Selection = { mode: 'nodes' | 'time'; preset: 'fast' | 'medium' | 'high'; source?: string };
export type Seat = 'BLACK' | 'WHITE';
export interface Evidence {
  color: Seat | null; actor: Seat | null; choices: number; terminal: 0 | 0.5 | 1 | null;
  rule: string; skipped?: boolean; beforeAssignment?: boolean;
}
export interface Reading { replayId?: string; evidence?: Evidence; ply: number; total: number; winrateBlack: number | null; reached: boolean; stats: { totalNodes: number; timeMs: number; reason: string } | null; build: string; variant: string }
export interface Host {
  state: string; leaseId: string | null; variant: string | null; worker: unknown; WorkerCtor: unknown;
  start(o: { purpose: string; gameId: string; takeover?: boolean }): Promise<{ ok: boolean; code?: string; leaseId?: string }>;
  dispose(): void;
}
export interface EngineDeps {
  createHost(onState: (s: string) => void): Promise<Host> | Host;
  /** Acked emit; rejects on timeout. */
  request(ev: string, data: object, timeoutMs: number): Promise<any>;
  locks?: Pick<LockManager, 'request'>;
}

export const ENGINE_LOCK = 'play3cr-engine';
export const OTHER_TAB = 'ENGINE_LEASE_HELD'; // the server's own code for the same situation
const ANALYZE_TIMEOUT_MS = 20_000;            // server: 8 s search + stop grace

export class EngineManager {
  readonly state = signal<EngineState>('idle');
  readonly error = signal<string | null>(null);
  readonly stopReason = signal<StopReason | null>(null);
  readonly result = signal<AnalysisResult | null>(null);
  readonly gameId = signal<string | null>(null);
  loadMs = 0;
  private host: Host | null = null;
  private run = 0;                     // one per start(); a stale one must not touch anything
  private releaseLock: (() => void) | null = null;
  private lockDone: Promise<void> = Promise.resolve();

  constructor(private deps: EngineDeps) {}

  get active(): boolean { return this.state.value === 'loading' || this.state.value === 'ready' || this.state.value === 'searching'; }
  get variant(): string | null { return this.host?.variant ?? null; }
  get targetGameId(): string | null { return this.gameId.value; }

  /** → true when the engine is ready for `gameId`. */
  async start(gameId: string, takeover = false, selection?: Selection): Promise<boolean> {
    if (this.active) return false;
    const run = ++this.run;
    const t0 = performance.now();
    this.error.value = null;
    this.stopReason.value = null;
    this.result.value = null;
    this.gameId.value = gameId;
    this.state.value = 'loading';
    if (!(await this.lock(run, takeover))) return this.fail(run, OTHER_TAB);
    if (run !== this.run) return false;
    let host: Host;
    try {
      host = await this.deps.createHost((s) => {
        if (run !== this.run) { if (s === 'loading') this.drop(host); } // abandoned while the lease was being asked for
        else if (s === 'ended' && this.host === host && this.state.value !== 'loading') this.dispose('server');
      });
    } catch { return this.fail(run, 'ENGINE_LOAD_FAILED'); }
    if (run !== this.run) return false;
    this.host = host;
    let r: { ok: boolean; code?: string; leaseId?: string };
    try {
      r = await host.start({ purpose: selection ? 'accuracy' : 'analysis', gameId, takeover, ...selection });
    } catch {
      r = { ok: false, code: 'ENGINE_LOAD_FAILED' };
    }
    if (run !== this.run) { this.drop(host); return false; }
    if (!r.ok) return this.fail(run, r.code ?? 'ENGINE_ERROR');
    this.loadMs = Math.round(performance.now() - t0);
    this.state.value = 'ready';
    return true;
  }

  async checkGame(gameId: string, selection: Selection, progress: (n: number) => void): Promise<Reading[] | null> {
    if (!await this.start(gameId, false, selection)) return null;
    const run = this.run;
    const readings: Reading[] = [];
    this.state.value = 'searching';
    try {
      do {
        const r = await this.deps.request('v2:accuracy', { gameId, leaseId: this.host?.leaseId }, 315000);
        if (run !== this.run) return null;
        const first = readings[0];
        if (!r?.ok || r.ply !== readings.length || !Number.isInteger(r.total) || r.total <= r.ply || r.total > 484
            || (first && (r.replayId !== first.replayId || r.total !== first.total || r.build !== first.build || r.variant !== first.variant
              || r.evidence?.rule !== first.evidence?.rule))) {
          this.error.value = r?.code ?? 'ENGINE_ERROR';
          return null;
        }
        readings.push(r);
        progress(readings.length);
      } while (readings.length < readings[0]!.total);
      return readings;
    } catch {
      if (run === this.run) this.error.value = 'ENGINE_TIMEOUT';
      return null;
    } finally {
      if (run === this.run) this.dispose('user');
    }
  }

  async analyze(ply?: number): Promise<AnalysisResult | null> {
    if (this.state.value !== 'ready' || !this.host) return null;
    const run = this.run;
    this.state.value = 'searching';
    let r: any;
    try {
      r = await this.deps.request('v2:analyze', { leaseId: this.host.leaseId, gameId: this.gameId.value, ply }, ANALYZE_TIMEOUT_MS);
    } catch { r = { ok: false, code: 'ENGINE_TIMEOUT' }; }
    if (run !== this.run || this.state.value !== 'searching') return null;
    this.state.value = 'ready';
    if (!r?.ok) { this.error.value = r?.code ?? 'ENGINE_ERROR'; return null; }
    this.error.value = null;
    const res: AnalysisResult = { ...r, gameId: this.gameId.value ?? undefined };
    this.result.value = res;
    return res;
  }

  /** Free the worker, the lease and the lock. Safe in any state, any number of times. */
  dispose(reason: StopReason): void {
    const clearContext = reason === 'route' || reason === 'game' || reason === 'socket';
    if (clearContext) {
      this.result.value = null;
      this.error.value = null;
      this.gameId.value = null;
    }
    if (!this.active) {
      if (clearContext) {
        this.stopReason.value = null;
        this.state.value = 'idle';
      }
      return;
    }
    this.run++;
    this.stopReason.value = reason;
    this.cleanUp();
    this.state.value = 'disposed';
  }

  private fail(run: number, code: string): false {
    if (run !== this.run) return false;
    this.run++;
    this.cleanUp();
    this.error.value = code;
    this.state.value = 'idle';
    return false;
  }

  private cleanUp(): void {
    const host = this.host;
    this.host = null;
    if (host) this.drop(host);
    this.releaseLock?.();
    this.releaseLock = null;
  }

  private drop(host: Host): void {
    host.dispose();
  }

  /** Resolves once the lock is ours (or false). The lock itself is held until releaseLock(). */
  private async lock(run: number, steal: boolean): Promise<boolean> {
    const locks = this.deps.locks;
    if (!locks) return true; // the server still refuses a second tab (ENGINE_LEASE_HELD)
    await this.lockDone;
    if (run !== this.run) return false;
    return new Promise((resolve) => {
      let acquired = false;
      let done: Promise<unknown>;
      try {
        done = locks.request(ENGINE_LOCK, steal ? { steal: true } : { ifAvailable: true }, (lock) => {
          if (!lock) { resolve(false); return undefined; }
          if (run !== this.run) { resolve(true); return undefined; } // disposed while waiting: let it go at once
          acquired = true;
          return new Promise<void>((release) => { this.releaseLock = release; resolve(true); });
        }).catch((e: unknown) => {
          const name = (e as { name?: string } | null)?.name;
          if (name === 'AbortError') {
            resolve(false);
            if (acquired && run === this.run) this.dispose('stolen');
            return;
          }
          // Web Locks blocked/unavailable (e.g. SecurityError): fall back to server ENGINE_LEASE_HELD.
          if (!acquired) resolve(true);
        });
      } catch {
        resolve(true);
        return;
      }
      this.lockDone = done.then(() => {}, () => {});
    });
  }
}
