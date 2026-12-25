/**
 * club-msg-actions.tsx — club chat message actions (#699; v1 client/js/club.js, B476): the toolbar with its ⋯ button, the
 * desktop menu, the phone sheet behind a 450 ms hold, the modal sheet shell and their keyboard rules. Chat owns the state and the actions.
 */
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import type { Msg } from './club-util';
import { decode, ic } from './club-util';
import { t } from './i18n';
import { Avatar } from './ui';

type Ref<T> = { current: T | null };

/** The same query club.css uses to reduce the toolbar to ⋯. */
export const coarse = () => !!window.matchMedia?.('(hover: none), (pointer: coarse)').matches;

export const copyText = (m: Msg) => (m.kind === 'challenge' ? '' : decode(m.text));
const canEdit = (m: Msg) => !!m.mine && m.kind === 'text';

type Item = [act: string, icon: string, label: string, danger?: boolean];

/** Menu / sheet items for this viewer and this message. */
export function actionsFor(m: Msg, canDelete: boolean): Item[] {
  const list: Item[] = [];
  if (canEdit(m)) list.push(['edit', 'pencil-simple', t('clubs.act_edit_msg')]);
  if (copyText(m)) list.push(['copy', 'copy', t('clubs.act_copy')]);
  if (copyText(m) && coarse()) list.push(['select', 'text-align-left', t('clubs.act_select')]);
  if (!m.mine) list.push(['report', 'flag', t('clubs.act_report')]);
  if (canDelete) list.push(['delete', 'trash', t(m.mine ? 'clubs.act_delete' : 'clubs.act_delete_staff'), true]);
  return list;
}

/** Arrows, Home and End move focus through `items`; returns the new index, or -1 for any other key. */
function rove(e: KeyboardEvent, items: HTMLElement[], prev: string, next: string): number {
  if (![prev, next, 'Home', 'End'].includes(e.key) || !items.length) return -1;
  const at = items.indexOf(document.activeElement as HTMLElement);
  const i = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : (at + (e.key === next ? 1 : -1) + items.length) % items.length;
  items[i]!.focus();
  e.preventDefault();
  return i;
}

/** One toolbar per row, one tab stop per row (APG toolbar). Touch shows only ⋯. */
export function Tools({ m, canDelete, menuOpen, onAct, onMore }: { m: Msg; canDelete: boolean; menuOpen: boolean; onAct: (act: string) => void; onMore: () => void }) {
  const list: Item[] = [];
  if (canEdit(m)) list.push(['edit', 'pencil-simple', t('clubs.act_edit')]);
  if (!m.mine) list.push(['report', 'flag', t('clubs.act_report')]);
  if (canDelete) list.push(['delete', 'trash', t('clubs.act_delete'), true]);
  const touch = coarse();
  const onKeyDown = (e: KeyboardEvent) => {
    if (touch) return;
    const items = [...(e.currentTarget as HTMLElement).querySelectorAll('button')];
    const i = rove(e, items, 'ArrowLeft', 'ArrowRight');
    if (i >= 0) items.forEach((b, j) => { b.tabIndex = j === i ? 0 : -1; });
  };
  return (
    <div class="cb-tools" role="toolbar" aria-label={t('clubs.msg_actions_of', { name: m.displayName })} onKeyDown={onKeyDown}>
      {list.map(([act, icon, label, danger], j) => <button key={act} type="button" class={`cl-ib${danger ? ' cl-ib--danger' : ''}`} data-act={act} tabIndex={!touch && j === 0 ? 0 : -1} aria-label={label} title={label} onClick={() => onAct(act)}>{ic(icon)}</button>)}
      <button key="more" type="button" class="cl-ib cb-tools__more" data-act="more" tabIndex={touch || !list.length ? 0 : -1} aria-haspopup="menu" aria-expanded={menuOpen} aria-label={t('clubs.msg_actions')} title={t('clubs.msg_actions')} onClick={onMore}>{ic('dots-three')}</button>
    </div>
  );
}

const Items = ({ items, onAct }: { items: Item[]; onAct: (act: string) => void }) => (
  <>{items.map(([act, icon, label, danger]) => <button key={act} type="button" role="menuitem" tabIndex={-1} class={`cb-act${danger ? ' cb-act--danger' : ''}`} data-act={act} onClick={() => onAct(act)}>{ic(icon)}{label}</button>)}</>
);

/** Desktop ⋯ menu (APG menu button); flips up when the stream would clip it. */
export function Menu({ items, stream, onAct, onClose }: { items: Item[]; stream: Ref<HTMLElement>; onAct: (act: string) => void; onClose: (focusBack: boolean) => void }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current!;
    if (stream.current && el.getBoundingClientRect().bottom > stream.current.getBoundingClientRect().bottom - 8) el.classList.add('cb-menu--up');
    el.querySelector('button')?.focus();
  }, []);
  useEffect(() => {
    const outside = (e: Event) => { if (!(e.target as Element).closest('.cb-menu, .cb-tools__more')) onClose(false); };
    document.addEventListener('click', outside);
    return () => document.removeEventListener('click', outside);
  }, []);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { onClose(true); e.preventDefault(); return; }
    if (e.key === 'Tab') { onClose(false); return; }
    rove(e, [...box.current!.querySelectorAll('button')], 'ArrowUp', 'ArrowDown');
  };
  return <div ref={box} class="cb-menu" role="menu" aria-label={t('clubs.msg_actions')} onKeyDown={onKeyDown}><Items items={items} onAct={onAct} /></div>;
}

/** Author + text, quoted in the three sheets. */
export function Quote({ m, id }: { m: Msg; id?: string }) {
  const text = m.kind === 'challenge' ? t('clubs.sys_challenge', { name: m.displayName, to: m.meta?.to?.displayName ?? '' }) : decode(m.text);
  return (
    <div class="cb-quote" id={id}>
      <Avatar cls="cb-quote__av" frameTier={m.frameTier} url={m.avatarUrl ?? null} name={m.displayName} />
      <div><b>{m.displayName}</b><p>{text}</p></div>
    </div>
  );
}

/** Close a sheet because an action took it (its "close" event then does nothing). Call before any focus(): the page behind a modal dialog is inert. */
export function shut(dlg: HTMLDialogElement | null): boolean {
  if (!dlg?.open) return false;
  dlg.dataset.taken = '1';
  dlg.close();
  return true;
}

/** A modal .cb-sheet, mounted only while open. Esc, Android back, a backdrop tap and box.close() all end in onDismiss. */
export function Sheet({ id, cls, labelledBy, box, focus, held, onShown, onDismiss, children }: { id: string; cls?: string; labelledBy: string; box: Ref<HTMLDialogElement>; focus?: string; held?: boolean; onShown?: (dlg: HTMLDialogElement) => void; onDismiss: () => void; children: ComponentChildren }) {
  // `held`: the finger that held a row is still down when the sheet appears under it, and its lifting may click here: until
  // a press starts inside the sheet, a pointer click is that one (keyboard activation has detail 0). A backdrop tap closes
  // only when it also started on the backdrop.
  const pressed = useRef(!held);
  const downOnBackdrop = useRef(false);
  useLayoutEffect(() => {
    const dlg = box.current!;
    dlg.showModal();
    onShown?.(dlg);
    ((focus && dlg.querySelector<HTMLElement>(focus)) || dlg).focus();
  }, []);
  return (
    <dialog ref={box} id={id} class={cls ? `cb-sheet ${cls}` : 'cb-sheet'} tabIndex={-1} aria-labelledby={labelledBy}
      onClose={(e) => { if (!e.currentTarget.dataset.taken) onDismiss(); }}
      onPointerDown={(e) => { pressed.current = true; downOnBackdrop.current = e.target === e.currentTarget; }}
      onClickCapture={(e) => { if (!pressed.current && e.detail > 0) { e.preventDefault(); e.stopPropagation(); } }}
      onClick={(e) => { if (e.target === e.currentTarget && downOnBackdrop.current) e.currentTarget.close(); downOnBackdrop.current = false; }}>
      {children}
    </dialog>
  );
}

/** Phone sheet with the row's actions. */
export function ActionSheet({ m, items, byKeyboard, box, stream, onAct, onDismiss }: { m: Msg; items: Item[]; byKeyboard: boolean; box: Ref<HTMLDialogElement>; stream: Ref<HTMLElement>; onAct: (act: string) => void; onDismiss: () => void }) {
  const keepRowInView = (dlg: HTMLDialogElement) => {
    const top = dlg.getBoundingClientRect().top;
    const bottom = stream.current?.querySelector(`.cb-chat__msg[data-id="${m.id}"]`)?.getBoundingClientRect().bottom ?? 0;
    if (top > 0 && bottom > top - 12) stream.current!.scrollTop += bottom - (top - 12);
  };
  return (
    // touch: focus the sheet itself (no ring on an item); keyboard / screen reader: the first item
    <Sheet id="cb-sheet-actions" labelledBy="cb-sheet-actions-h" box={box} focus={byKeyboard ? '.cb-act' : undefined} held={!byKeyboard} onShown={keepRowInView} onDismiss={onDismiss}>
      <div class="cb-sheet__in">
        <div class="cb-sheet__grip" />
        <h3 class="cl-sr" id="cb-sheet-actions-h">{t('clubs.msg_actions')}</h3>
        <Quote m={m} id="cb-sheet-quote" />
        <div class="cb-sheet__list" id="cb-sheet-list" role="menu" aria-labelledby="cb-sheet-actions-h"
          onKeyDown={(e) => { rove(e, [...e.currentTarget.querySelectorAll('button')], 'ArrowUp', 'ArrowDown'); }}><Items items={items} onAct={onAct} /></div>
      </div>
    </Sheet>
  );
}

/** A 450 ms touch hold (cancelled by > 8 px of movement, scroll or pointercancel) or contextmenu opens a row's actions. */
export function useHold(log: Ref<HTMLElement>, stream: Ref<HTMLElement>, openSheet: (id: number) => void, openMenu: (id: number) => void) {
  useEffect(() => {
    const el = log.current!;
    const scroller = stream.current!;
    let hold: { x: number; y: number; timer: ReturnType<typeof setTimeout> } | null = null;
    const cancel = () => { if (hold) { clearTimeout(hold.timer); hold = null; } };
    const rowOf = (e: Event) => (e.target as Element).closest<HTMLElement>('.cb-chat__msg:not(.is-selecting)');
    const down = (e: PointerEvent) => {
      const row = rowOf(e);
      if (!row || e.pointerType !== 'touch' || (e.target as Element).closest('button, a, .cb-menu')) return;
      cancel();
      hold = { x: e.clientX, y: e.clientY, timer: setTimeout(() => { hold = null; openSheet(Number(row.dataset.id)); navigator.vibrate?.(10); }, 450) };
    };
    const move = (e: PointerEvent) => { if (hold && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 8) cancel(); };
    const context = (e: Event) => {
      const row = rowOf(e); // "select text" rows, links and a desktop text selection keep the native menu
      if (!row || (e.target as Element).closest('a') || (!coarse() && String(window.getSelection() ?? ''))) return;
      e.preventDefault();
      cancel();
      (coarse() ? openSheet : openMenu)(Number(row.dataset.id));
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', cancel);
    el.addEventListener('pointercancel', cancel);
    el.addEventListener('contextmenu', context);
    scroller.addEventListener('scroll', cancel, { passive: true });
    return () => {
      cancel();
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', cancel);
      el.removeEventListener('pointercancel', cancel);
      el.removeEventListener('contextmenu', context);
      scroller.removeEventListener('scroll', cancel);
    };
  }, []);
}
