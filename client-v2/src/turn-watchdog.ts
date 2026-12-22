/**
 * turn-watchdog.ts — recovery from a lost move broadcast, shared by room-store and tmatch-store (#154, #669).
 *
 * The move the waiting player misses is the only event that would reveal the gap, so the client asks for the
 * state once a fraction of the watched clock has run in silence. It must fire before the stuck player's own
 * timeout (docs/knowledge/realtime-reliability-resync.md, rule 12).
 */
import type { RoomClock } from './clock';

const MOVE_CONFIRM_TIMEOUT_MS = 2500;
const WAIT_FRACTION = 0.75;
const WAIT_CEILING_MS = 83500;
const WATCHDOG_MIN_MS = 3000;
const WATCHDOG_FLOOR_MS = 15000;
const WATCHDOG_MAX_BACKOFF = 5;

export function turnWatchdog({ clock, waiting, resync }: {
  clock: RoomClock;
  /** A key of the position while I wait on someone else in a live game, else null. */
  waiting: () => string | null;
  resync: () => void;
}) {
  let confirmTimer: ReturnType<typeof setTimeout> | undefined;
  let turnTimer: ReturnType<typeof setTimeout> | undefined;
  let fires = 0;
  let lastFire = '';
  let lastReturn = 0;

  const arm = (): void => {
    clearTimeout(turnTimer);
    if (waiting() === null || clock.deadline === null) return;
    const wait = Math.min((clock.deadline - clock.serverNow()) * WAIT_FRACTION, WAIT_CEILING_MS);
    const floor = fires ? WATCHDOG_FLOOR_MS * 2 ** Math.min(fires - 1, WATCHDOG_MAX_BACKOFF) : WATCHDOG_MIN_MS;
    turnTimer = setTimeout(() => {
      const key = waiting();
      if (key === null) return;
      const sig = `${key}|${clock.deadline}`;
      fires = sig === lastFire ? fires + 1 : 1;
      lastFire = sig;
      resync();
      arm();
    }, Math.max(floor, wait));
  };

  return {
    arm,
    /** Progress arrived: the next wait starts without backoff. */
    settled(): void { fires = 0; },
    /** My move was accepted but its broadcast has not arrived. */
    expectConfirm(pending: () => boolean): void {
      clearTimeout(confirmTimer);
      if (pending()) confirmTimer = setTimeout(() => { if (pending()) resync(); }, MOVE_CONFIRM_TIMEOUT_MS);
    },
    confirmed(): void { clearTimeout(confirmTimer); },
    /** Back on the tab: a hidden tab's timers are throttled. */
    returned(live: boolean): void {
      if (document.hidden || !live || Date.now() - lastReturn < 1000) return;
      lastReturn = Date.now();
      resync();
    },
    stop(): void {
      clearTimeout(turnTimer);
      clearTimeout(confirmTimer);
      fires = 0;
    },
  };
}
