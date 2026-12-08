/** metrics.ts — numbers the prototype is judged on; /v2/lab shows them. Memory only, nothing is sent anywhere. */
import { signal } from '@preact/signals';

export interface EngineRun { variant: string; threads: number; nps: number; depth: number; loadMs: number }
export const moveAckMs: number[] = [];
export const movePaintMs: number[] = [];
export const engineRun = signal<EngineRun | null>(null);
export const ready = signal<Record<string, number>>({});

/** First time `name` is on screen, in ms since this document started loading. */
export function markReady(name: string): void {
  if (ready.value[name] !== undefined) return;
  performance.mark(`v2:${name}`);
  ready.value = { ...ready.value, [name]: Math.round(performance.now()) };
}

export function percentile(xs: number[], p: number): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)] ?? null;
}
