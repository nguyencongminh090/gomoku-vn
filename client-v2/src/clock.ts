/**
 * clock.ts — the room clock, outside Preact: it writes to the two bound clock elements itself.
 * Same clock as client/js/room-socket.js applyTimerSync/tickLocal (#165 shave, #169 monotonic clamp); every formula
 * comes from the shared timer-sync-core.js, so v2 and /diag describe the clock v1 runs.
 */
import { TimerSyncCore } from './v1';
import type { Side, TimerSync } from './types';

const TIME_GRANTED_MARGIN_MS = 2000; // = room-socket.js

export interface ClockView { text: HTMLElement; card: HTMLElement; turnClass?: string; lowClass?: string }

export function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec)); // = RoomUI.formatClock
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export class RoomClock {
  values: Record<Side, number> = { black: 0, white: 0 };
  deadline: number | null = null;
  active: Side | null = null;
  halfRttMs = 0;
  /** Live game: only then is a side "to move" or "low on time". */
  live = false;
  /** Called after each local 1 s tick (the room's last-10-s beep). Never renders anything. */
  onTick: (() => void) | null = null;
  private offset = 0;
  private shave = 0;
  private clamp: number | null = null;
  private clampSide: Side | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private views = new Map<Side, ClockView>();
  /** Own move in flight (#155): my clock frozen, the opponent's running from the same snapshot. */
  private predicted: { to: Side; snapshot: Record<Side, number>; at: number } | null = null;

  serverNow(): number { return Date.now() + this.offset; }

  bind(side: Side, view: ClockView): () => void {
    this.views.set(side, view);
    this.paint();
    return () => { if (this.views.get(side) === view) this.views.delete(side); };
  }

  /** A bare server stamp (room:joined / room:updated): fixes the offset before any game clock exists (#170). */
  serverTime(t: unknown): void {
    if (typeof t === 'number' && Number.isFinite(t)) this.offset = TimerSyncCore.clockOffsetMs(t, Date.now());
  }

  rtt(ms: number): void {
    const next = TimerSyncCore.halfRttEma(this.halfRttMs, ms);
    if (next !== null) this.halfRttMs = next;
  }

  sync(s: TimerSync | null | undefined): void {
    if (!s) return;
    this.offset = TimerSyncCore.clockOffsetMs(s.serverTime, Date.now());
    this.shave = s.running ? TimerSyncCore.displayShaveSec(this.halfRttMs, this.shave) : 0;
    const same = s.activeColor === this.clampSide;
    const granted = same && this.deadline !== null && s.deadline !== null && s.deadline > this.deadline + TIME_GRANTED_MARGIN_MS;
    if (!s.running || !same || granted) this.clamp = null;
    const raw = s[s.activeColor];
    const shown = s.running ? this.clamped(s.activeColor, Math.max(0, raw - this.shave)) : Math.max(0, raw);
    this.values = { black: s.black, white: s.white, [s.activeColor]: shown };
    this.active = s.activeColor;
    this.deadline = s.deadline;
    this.predicted = null;
    this.stop();
    this.paint();
    if (s.running && s.deadline) this.timer = setInterval(() => this.tick(), 1000);
  }

  set(v: { black: number; white: number } | null | undefined): void {
    if (v) { this.values = { black: v.black, white: v.white }; this.paint(); }
  }

  predict(to: Side | null): void {
    if (to) {
      this.refresh();
      this.predicted = { to, snapshot: { ...this.values }, at: Date.now() };
    } else this.predicted = null;
    this.paint();
  }

  stop(): void { if (this.timer) clearInterval(this.timer); this.timer = null; }

  reset(): void {
    this.stop();
    Object.assign(this, { values: { black: 0, white: 0 }, deadline: null, active: null, live: false, shave: 0, clamp: null, clampSide: null, predicted: null });
    this.paint();
  }

  /** Recompute the running side from its deadline. */
  refresh(): void {
    if (this.deadline === null || !this.active) return;
    const left = TimerSyncCore.compensatedRemainingSec(this.deadline, this.serverNow(), this.halfRttMs);
    this.values = { ...this.values, [this.active]: this.clamped(this.active, left) };
  }

  private tick(): void {
    this.refresh();
    this.paint();
    this.onTick?.();
    if (this.active && this.values[this.active] <= 0) this.stop(); // the server decides the timeout
  }

  private clamped(side: Side, sec: number): number {
    const v = side === this.clampSide && this.clamp !== null ? Math.min(sec, this.clamp) : sec;
    this.clamp = v;
    this.clampSide = side;
    return v;
  }

  paint(): void {
    const p = this.predicted;
    const turn = this.live ? (p ? p.to : this.active) : null;
    for (const [side, v] of this.views) {
      const sec = !p ? this.values[side]
        : side === p.to ? Math.max(0, p.snapshot[side] - (Date.now() - p.at) / 1000) : p.snapshot[side];
      const text = formatClock(sec);
      if (v.text.textContent !== text) v.text.textContent = text;
      v.card.classList.toggle(v.turnClass ?? 'is-turn', turn === side);
      v.card.classList.toggle(v.lowClass ?? 'is-low', this.live && sec <= 10);
    }
  }
}
