/**
 * home-rooms.ts — v1's "Phòng" screen (#604): client/index.html's #panel-tables markup, drawn and kept live by v1's
 * own renderer (client/js/rooms-h.js). The node is built once per socket client and re-attached on the next visit:
 * rooms-h binds window listeners it cannot give back.
 */
import '@shared/js/room-rules-guide.js';
import '@shared/js/rooms-h.js';
import { t } from '../i18n';
import { navigate, roomPath } from '../router';
import { me } from '../socket';
import type { SocketClientApi } from '../types';

const w = window as any;
const SPRITE = '/assets/icons/phosphor-sprite.svg';
const icon = (name: string, cls = 'icon') => `<svg class="${cls}" width="18" height="18" aria-hidden="true"><use href="${SPRITE}#${name}"></use></svg>`;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const avatar = (url: string | null | undefined, name: string, cls: string) => (url
  ? `<span class="pav ${cls}" aria-hidden="true" style="background-image:url('${esc(encodeURI(url))}')"></span>`
  : `<span class="pav ${cls}" aria-hidden="true">${esc(String(name || '?').trim().slice(0, 2).toUpperCase())}</span>`);

const search = (id: string) => `<span class="sr-only" data-i18n="rooms.search"></span><input id="${id}" type="search" data-i18n-placeholder="rooms.search" autocomplete="off" />`;

const MARKUP = `
<div class="rooms-bar">
  <h1 class="rooms-bar__h" data-i18n="shell.rooms"></h1>
  <div class="rooms-bar__stats"><span class="vstat"><i aria-hidden="true"></i><b id="rooms-n-online">0</b><span data-i18n="rooms.online"></span></span>
  <span class="vstat vstat--play"><i aria-hidden="true"></i><b id="rooms-n-playing">0</b><span data-i18n="rooms.playing"></span></span></div>
  <button type="button" class="rooms-bar__people" id="rooms-people" aria-haspopup="dialog" aria-controls="rooms-sheet"><span class="rooms-faces" id="rooms-faces" aria-hidden="true"></span><span><span data-i18n="rooms.people"></span><span class="sr-only"> <span data-i18n="rooms.people_sr"></span></span></span></button>
  <button type="button" class="vbtn vbtn--primary rooms-bar__new" id="btn-create" data-create-room data-testid="open-create-modal">${icon('ph-regular-plus-circle')}<span data-i18n="rooms.new"></span></button>
</div>
<div class="rooms-cols" id="rooms-cols">
  <section class="rooms-rail" id="rooms-rail" aria-labelledby="rooms-rail-h" data-testid="online-roster">
    <header class="rooms-rail__head">
      <div class="rooms-rail__t"><h2 id="rooms-rail-h" data-i18n="rooms.rail_title"></h2><span class="rooms-rail__sub" id="rooms-rail-sub"></span></div>
      <button type="button" class="vicon-btn" id="rooms-rail-toggle" aria-expanded="true" aria-controls="rooms-rail">${icon('ph-regular-arrow-left', 'icon icon--md')}</button>
    </header>
    <label class="vsearch rooms-rail__search">${icon('ph-regular-magnifying-glass')}${search('rooms-q')}</label>
    <ul class="vroster rooms-rail__list" id="rooms-roster" data-online-roster></ul>
  </section>
  <section class="rooms-main-col" aria-labelledby="rtab-freestyle">
    <div class="rooms-rule-bar">
      <button type="button" id="rooms-tabs-more" class="vtab" aria-controls="rooms-tabs" aria-expanded="false"><span></span>${icon('ph-regular-caret-down')}</button>
      <div class="vtabs rooms-tabs" id="rooms-tabs" role="tablist" data-i18n-aria="rooms.tabs_aria"></div>
    </div>
    <div id="rooms-main" role="tabpanel">
      <div class="rooms-tools"><b class="rooms-tools__n" id="rooms-n-tables"></b><label class="rooms-sort"><span data-i18n="rooms.sort"></span><select class="vselect" id="rooms-sort"></select></label></div>
      <div id="room-list" class="rooms-grid" aria-live="off"></div>
      <button type="button" class="vmore rooms-more" id="rooms-more" hidden></button>
    </div>
    <section class="rg rooms-rg" id="rooms-rules" role="tabpanel" aria-labelledby="rtab-rules" tabindex="0" hidden></section>
  </section>
</div>
<div class="vsheet" id="rooms-sheet" role="dialog" aria-modal="true" aria-labelledby="rooms-sheet-h" hidden>
  <div class="vsheet__scrim" data-sheet-close></div>
  <div class="vsheet__panel"><span class="vsheet__grip" aria-hidden="true"></span>
    <header class="vsheet__head"><div><h2 id="rooms-sheet-h"></h2><p id="rooms-sheet-sub"></p></div>
      <button type="button" class="vicon-btn" data-sheet-close data-i18n-aria="modal.close">${icon('ph-regular-x', 'icon icon--md')}</button></header>
    <div class="vsheet__body">
      <label class="vsearch">${icon('ph-regular-magnifying-glass')}${search('rooms-sheet-q')}</label>
      <ul class="vroster" id="rooms-sheet-list" data-online-roster></ul>
    </div>
  </div>
</div>`;

export interface RosterPick { userId: string; displayName: string }
export interface RoomsHooks { openCreate(rule: string | null): void; openUser(u: RosterPick): void }
interface RoomsApi { rule(): string; setOnline(n: number): void; refreshRoster(): void; render(): void }
interface Screen { el: HTMLElement; api: RoomsApi; hooks: RoomsHooks }

let cached: (Screen & { client: SocketClientApi }) | null = null;

function translate(el: HTMLElement): void {
  for (const n of el.querySelectorAll<HTMLElement>('[data-i18n]')) n.textContent = t(n.dataset.i18n!);
  for (const n of el.querySelectorAll<HTMLInputElement>('[data-i18n-placeholder]')) n.placeholder = t(n.dataset.i18nPlaceholder!);
  for (const n of el.querySelectorAll<HTMLElement>('[data-i18n-aria]')) n.setAttribute('aria-label', t(n.dataset.i18nAria!));
}

function build(client: SocketClientApi): Screen {
  const el = document.createElement('div');
  el.className = 'tab-panel is-active';
  el.id = 'panel-tables';
  el.innerHTML = MARKUP;
  translate(el);
  const screen = { el, hooks: { openCreate() {}, openUser() {} } as RoomsHooks } as unknown as Screen;
  // rooms-h reads its root with querySelector, so the node works before it is in the document.
  screen.api = w.RoomsH.create({
    root: el,
    client,
    t, avatar, icon, me: () => ({ userId: me.value?.userId, isGuest: me.value?.isGuest }),
    openCreate: (rule: string) => screen.hooks.openCreate(rule),
  });
  const pick = (e: Event) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('[data-online-roster] [data-user-id]');
    if (row) screen.hooks.openUser({ userId: row.dataset.userId!, displayName: row.getAttribute('aria-label') ?? '' });
    return !!row;
  };
  el.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const join = target.closest<HTMLElement>('[data-action="joinRoom"]');
    if (join) navigate(roomPath(join.dataset.arg!));
    else if (target.closest('[data-create-room]')) screen.hooks.openCreate(screen.api.rule());
    else pick(e);
  });
  el.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && pick(e)) e.preventDefault(); });
  window.addEventListener('langchange', () => translate(el));
  return screen;
}

/** Puts the screen into `host`, joins the lobby channel of its rule tab, and returns how to leave it. */
export function attachRooms(host: HTMLElement, client: SocketClientApi, hooks: RoomsHooks): { setOnline(n: number): void; detach(): void } {
  // Object.assign, not a spread: build()'s listeners read `hooks` from the very object attachRooms writes to.
  if (cached?.client !== client) cached = Object.assign(build(client), { client });
  const screen = cached!;
  screen.hooks = hooks;
  host.append(screen.el);
  const subscribe = () => client.emit('lobby:subscribe', { rule: screen.api.rule() });
  const onVis = () => { if (document.hidden) client.emit('lobby:unsubscribe'); else subscribe(); };
  const onConnect = () => { if (!document.hidden) subscribe(); };
  window.addEventListener('rooms:rule', subscribe);
  document.addEventListener('visibilitychange', onVis);
  (client as any).socket?.on('connect', onConnect);
  screen.api.render();
  subscribe();
  return {
    setOnline: (n) => screen.api.setOnline(n),
    detach() {
      window.removeEventListener('rooms:rule', subscribe);
      document.removeEventListener('visibilitychange', onVis);
      (client as any).socket?.off?.('connect', onConnect);
      client.emit('lobby:unsubscribe');
      document.body.classList.remove('rooms-sheet-open');
      const sheet = screen.el.querySelector<HTMLElement>('#rooms-sheet');
      if (sheet) sheet.hidden = true;
      screen.el.remove();
    },
  };
}
