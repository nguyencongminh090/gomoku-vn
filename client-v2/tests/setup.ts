/**
 * Preact runs useEffect callbacks after the next paint: requestAnimationFrame, or a 35 ms timeout, whichever fires first
 * (preact/hooks afterNextFrame). The tests wait for those effects with fixed 20-25 ms real-timer flushes, so on a loaded
 * machine (the whole suite = 25 jsdom workers) the effect could land after the flush and a test saw "not subscribed yet".
 * Run the effects on the next macrotask instead: deterministic, and still works with fake timers.
 */
import { options } from 'preact';

options.requestAnimationFrame = (cb: () => void) => { setTimeout(cb, 0); };

// jsdom has no modal dialogs. Like a browser: `open` flips at once, "close" fires after close() has returned.
if (typeof HTMLDialogElement !== 'undefined' && !HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { if (!this.open) return; this.removeAttribute('open'); setTimeout(() => this.dispatchEvent(new Event('close')), 0); };
}
