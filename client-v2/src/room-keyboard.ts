/**
 * room-keyboard.ts — the room's chat field against a phone keyboard: = client/js/room.js #218 + #485 (#604 (d)).
 * Plain DOM, no component renders: the elements are read when an event fires, so it holds across re-mounts of the input.
 */
// #485: iOS only shrinks the visual viewport (the layout, so .room and the dock, stay under the keyboard), and
// iOS 26 floats the ^ v ✓ bar + URL pill over what is left. --kb lifts the dock above both (room-arena.css).
const IOS_FLOATING_BAR = 96; // px, read off an iPhone screenshot; not exposed by any API

export function bindRoomKeyboard(): () => void {
  const root = document.documentElement;
  let kb = 0;
  const field = () => document.getElementById('chat-input');
  const drop = () => {
    kb = 0;
    document.body.classList.remove('kb-up');
    root.style.removeProperty('--kb');
    root.style.removeProperty('--kb-vis');
  };
  /** Returns true while the dock is lifted by hand. */
  const sync = (): boolean => {
    const vv = window.visualViewport;
    const dock = document.getElementById('rdock');
    const input = field();
    const ua = navigator.userAgent;
    // iOS only: Android keeps the #218 path below. scale: pinch-zoom is not a keyboard.
    // clientHeight too: iOS may shrink innerHeight along with the keyboard.
    const up = !!(/iP(hone|ad|od)/.test(ua) && vv && dock && input && document.activeElement === input && vv.scale <= 1.01
      && window.matchMedia('(max-width: 768px)').matches
      && Math.max(root.clientHeight, window.innerHeight) - vv.height > 150);
    if (!up) { drop(); return false; }
    document.body.classList.add('kb-up');
    const floating = !/Version\/(1\d|[1-9])\./.test(ua); // iOS <= 18: opaque bar
    const visible = vv!.height - (floating ? IOS_FLOATING_BAR : 0);
    // Measured from where the dock really is, so it holds however far iOS panned and never stacks.
    kb = Math.max(0, Math.round(kb + dock!.getBoundingClientRect().bottom - (vv!.offsetTop + visible)));
    root.style.setProperty('--kb', `${kb}px`);
    root.style.setProperty('--kb-vis', `${Math.round(visible)}px`);
    return true;
  };
  // #218: on phones the document never scrolls (.room is the scroller), so a shrunk viewport leaves the field off screen.
  const keepInView = () => {
    const input = field();
    if (sync() || !input || document.activeElement !== input) return;
    const bar = input.closest('.chat-input') || input;
    if (typeof bar.scrollIntoView === 'function') bar.scrollIntoView({ block: 'end', inline: 'nearest' });
  };
  const focusMoved = (e: Event) => { if ((e.target as Element).id === 'chat-input') sync(); };
  const vv = window.visualViewport;
  const resized: EventTarget = vv || window;
  resized.addEventListener('resize', keepInView);
  vv?.addEventListener('scroll', sync);
  document.addEventListener('focus', focusMoved, true);
  document.addEventListener('blur', focusMoved, true);
  return () => {
    resized.removeEventListener('resize', keepInView);
    vv?.removeEventListener('scroll', sync);
    document.removeEventListener('focus', focusMoved, true);
    document.removeEventListener('blur', focusMoved, true);
    drop();
  };
}
