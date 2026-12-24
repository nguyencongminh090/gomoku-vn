/**
 * Preact runs useEffect callbacks after the next paint: requestAnimationFrame, or a 35 ms timeout, whichever fires first
 * (preact/hooks afterNextFrame). The tests wait for those effects with fixed 20-25 ms real-timer flushes, so run them as a
 * microtask: render (itself a microtask) and effects both finish before any timer can fire, however loaded the machine is.
 * A setTimeout(0) here is not enough: it is queued at commit, after the test's flush timer, so a render slower than the
 * flush let the flush win (#676). A Promise, not queueMicrotask, so fake timers cannot intercept it.
 */
import { options } from 'preact';

options.requestAnimationFrame = (cb: () => void) => { void Promise.resolve().then(cb); };

// jsdom has no modal dialogs. Like a browser: `open` flips at once, "close" fires after close() has returned.
if (typeof HTMLDialogElement !== 'undefined' && !HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { if (!this.open) return; this.removeAttribute('open'); setTimeout(() => this.dispatchEvent(new Event('close')), 0); };
}
