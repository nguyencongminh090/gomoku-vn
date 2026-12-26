/**
 * settings.tsx — /settings parity with client/settings.html (+ settings.js, settings-page.js, settings-board.js).
 * Tabs: Hồ sơ (members) | Giao diện | Cài đặt | Tài khoản. Preferences go through the same v1 stores as v1 and the
 * in-room panel (ui-mode.js cookie/localStorage, BoardPrefs, AudioManager, `gomoku_click_mode`), so a change here
 * is the same change there. Language also updates the play3cr_lang cookie and the URL prefix without a reload.
 */
import '@shared/css/settings-panel.css';
import { myChip } from '../nav';
import '@shared/js/ui-mode.js';
import '@shared/js/settings-board.js';
import '@shared/js/avatar-crop.js';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { lang, setLang, t } from '../i18n';
import { navigate, profilePath, route, switchPrefix } from '../router';
import { logout, me } from '../socket';
import { Avatar, Button, Icon, Link, Row, Seg, Switch, Tile } from '../ui';
import { getClickMode, setClickMode } from '../click-mode';
import { GvnSession } from '../v1';
import { COUNTRIES, countryOptions } from '../countries';

const w = window as any;
const TABS = ['profile', 'look', 'game', 'account'] as const;
type Tab = typeof TABS[number];
const TAB_ICON: Record<Tab, string> = { profile: 'user-circle', look: 'paint-brush', game: 'sliders-horizontal', account: 'user-gear' };
const ic = (n: string) => <Icon name={`ph-regular-${n}`} />;
const AUDIENCE: Record<string, string[]> = { whoCanDm: ['everyone', 'friends', 'nobody'], whoCanChallenge: ['everyone', 'friends', 'nobody'], whoCanFriend: ['everyone', 'nobody'] };
const ROOM_RETURN = /^\/room(\.html)?(\?[^#\\\s]*)?$/;

interface Privacy { country?: string; city?: string; hideHistory?: boolean; hideBio?: boolean; hideOnline?: boolean; [k: string]: unknown }
interface OwnProfile { username: string; displayName: string; frameTier?: number; avatarUrl: string | null; bio?: string | null; privacy?: Privacy }

// ── Giao diện ───────────────────────────────────────────────────────────────

function BoardLook() {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => { if (host.current) w.SettingsBoard?.mount(host.current); }, []);
  return <div ref={host} style={{ display: 'contents' }} />; // the editor's tile is a sibling of the other tiles in the bento grid
}

function LookTab() {
  const [, bump] = useState(0);
  const rerender = () => bump((n) => n + 1);
  useEffect(() => {
    window.addEventListener('colormodechange', rerender);
    return () => window.removeEventListener('colormodechange', rerender);
  }, []);
  const pickLang = (l: string) => {
    if (l !== 'vi' && l !== 'en') return;
    switchPrefix(l);
    void setLang(l);
  };
  return (
    <>
      <Tile icon="paint-brush" title={t('settings.tab_look')} span="wide">
        <Row icon="swatches" label={t('settings.row_skin')}>
          <Seg variant="track" options={[['arena', t('gset.skin_arena')], ['zen', t('gset.skin_zen')], ['bento', t('gset.skin_bento')]]}
            active={w.getSkin?.() ?? 'arena'} onPick={(v) => { w.setSkin?.(v); rerender(); }} />
        </Row>
        <Row icon="circle-half" label={t('settings.row_mode')}>
          <Seg variant="track" options={[['light', t('gset.mode_light'), 'sun'], ['dark', t('gset.mode_dark'), 'moon']]}
            active={w.getColorMode?.() ?? 'dark'} onPick={(v) => { w.setColorMode?.(v); rerender(); }} />
        </Row>
        <Row icon="translate" label={t('gset.language')}>
          <Seg variant="track" options={[['vi', 'VI'], ['en', 'EN']]} active={lang.value} onPick={pickLang} />
        </Row>
      </Tile>
      <BoardLook />
    </>
  );
}

// ── Cài đặt (input + sound) ─────────────────────────────────────────────────

const VOLUMES: Array<[string, string]> = [['move', 'settings.vol_move'], ['tick', 'settings.vol_tick'], ['message', 'settings.vol_message']];

function audioManager(): any { return w.audioManager ?? null; }

function GameTab() {
  const [, bump] = useState(0);
  const [loaded, setLoaded] = useState(!!audioManager());
  useEffect(() => {
    if (audioManager()) return;
    void import('@shared/js/audio-manager.js').then((m: any) => {
      const C = m.default ?? w.audioManager?.constructor;
      if (C && typeof C.MOVE_SAMPLE_URL === 'string' && !C.MOVE_SAMPLE_URL.startsWith('/')) C.MOVE_SAMPLE_URL = '/' + C.MOVE_SAMPLE_URL;
      setLoaded(true);
    }, () => {});
  }, []);
  const am = audioManager();
  const setClick = (mode: string) => { setClickMode(mode); bump((n) => n + 1); };
  return (
    <>
      <Tile icon="cursor-click" title={t('settings.tile_input')} span="half">
        <Row icon="cursor-click" label={t('gset.click_mode_default')} hint={t('settings.row_click_hint')}>
          <Seg variant="track" options={[['single', t('settings.click_single')], ['double', t('settings.click_double')]]} active={getClickMode()} onPick={setClick} />
        </Row>
      </Tile>
      <Tile icon="speaker-high" title={t('settings.sound')} span="half">
        <Row icon="speaker-high" label={t('settings.sound')}>
          <Switch label={t('settings.sound')} checked={!(am && am.isMuted)} onChange={(on) => { am?.setMute(!on); bump((n) => n + 1); }} />
        </Row>
        {loaded && am && VOLUMES.map(([ch, key]) => {
          const pct = Math.round(am.getChannelVolume(ch) * 100);
          return (
            <Row key={ch} icon="sliders-horizontal" label={t(key)}>
              <span class="gset-range-wrap">
                <input type="range" class="psrange" min={0} max={100} step={5} value={pct} aria-label={t(key)} data-volume={ch}
                  onInput={(e) => { am.setChannelVolume(ch, Number(e.currentTarget.value) / 100); bump((n) => n + 1); }}
                  onChange={() => am.preview?.(ch)} />
                <output class="gset-range__val">{pct}%</output>
              </span>
            </Row>
          );
        })}
      </Tile>
    </>
  );
}

// ── Tài khoản ───────────────────────────────────────────────────────────────

function AccountTab() {
  const user = me.value ?? GvnSession.getUser();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function out() {
    setBusy(true);
    if (await logout()) { navigate('/login', { replace: true }); return; }
    setBusy(false);
    setFailed(true);
  }
  return (
    <Tile icon="user-gear" title={t('settings.tab_account')} span="half">
      {!user && (
        <Row icon="user-circle" label={t('settings.login_hint')}>
          <Button to="/login" variant="primary" icon="user-plus">{t('shell.login')}</Button>
        </Row>
      )}
      {user?.isGuest && (
        <Row icon="user-circle" hint={t('gset.guest_hint')}
          label={<span class="psrow__who"><span>{user.displayName}</span><span class="ptag">{t('nav.guest_badge')}</span></span>}>
          <Button to="/login?tab=register" variant="primary" icon="user-plus">{t('gset.btn_create_account')}</Button>
        </Row>
      )}
      {user && !user.isGuest && (
        <Row icon="user-circle" label={t('settings.signed_in_as', { name: user.displayName })}>
          <Button variant="danger" icon="sign-out" disabled={busy} data-testid="st-logout" onClick={() => void out()}>
            {failed ? t('gset.btn_logout_failed') : t('gset.btn_logout')}
          </Button>
        </Row>
      )}
    </Tile>
  );
}

// ── Hồ sơ (members) ─────────────────────────────────────────────────────────

const crop = (): { open(f: File, o: { onError: (m: string) => void }): Promise<Blob | null> } | undefined => w.AvatarCrop;

function ProfileTab({ setStatus }: { setStatus: (s: string) => void }) {
  const [p, setP] = useState<OwnProfile | null>(null);
  const [form, setForm] = useState<Privacy & { bio: string; whoCanDm: string; whoCanChallenge: string; whoCanFriend: string }>(
    { bio: '', whoCanDm: 'everyone', whoCanChallenge: 'everyone', whoCanFriend: 'everyone' });
  const [saved, setSaved] = useState('');
  const fill = (d: OwnProfile) => {
    const pr = d.privacy ?? {};
    setP(d);
    setForm({
      bio: d.bio ?? '', country: pr.country ?? '', city: pr.city ?? '', hideHistory: !!pr.hideHistory, hideBio: !!pr.hideBio, hideOnline: !!pr.hideOnline,
      whoCanDm: (pr.whoCanDm as string) || 'everyone', whoCanChallenge: (pr.whoCanChallenge as string) || 'everyone', whoCanFriend: (pr.whoCanFriend as string) || 'everyone',
    });
  };
  async function load() {
    try {
      const who = await fetch('/api/rankings/me', { credentials: 'same-origin' });
      if (who.status === 401 || who.status === 403) { navigate('/login', { replace: true }); return; }
      if (who.status >= 500) throw new Error(`HTTP ${who.status}`); // #730: a busy server says nothing about the account
      const m = who.ok ? await who.json() as { username?: string } : null;
      if (!m?.username) { setStatus(t('settings.members_only')); return; }
      const res = await fetch(`/api/profile/${encodeURIComponent(m.username)}`, { credentials: 'same-origin' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setStatus('');
      fill(await res.json() as OwnProfile);
    } catch { setStatus(t('profile.error')); }
  }
  useEffect(() => { void load(); }, []);

  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  async function save(e: Event) {
    e.preventDefault();
    try {
      const res = await fetch('/api/profile', {
        method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bio: form.bio, country: form.country ?? '', city: form.city ?? '', hideHistory: !!form.hideHistory, hideBio: !!form.hideBio, hideOnline: !!form.hideOnline,
          whoCanDm: form.whoCanDm, whoCanChallenge: form.whoCanChallenge, whoCanFriend: form.whoCanFriend }),
      });
      setSaved(t(res.ok ? 'profile.saved' : 'profile.error'));
      if (res.ok) void load();
    } catch { setSaved(t('profile.error')); }
  }
  async function upload(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    setSaved('');
    let body: Blob | File | null = file;
    const editor = crop();
    if (editor) { body = await editor.open(file, { onError: (m) => setSaved(m) }); if (!body) return; }
    const res = await fetch('/api/profile/avatar', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': body.type || 'application/octet-stream' }, body });
    if (res.ok) {
      const d = await res.json() as { avatarUrl: string | null };
      setP((cur) => (cur ? { ...cur, avatarUrl: d.avatarUrl } : cur));
      myChip.value = { ...myChip.value, avatarUrl: d.avatarUrl };
    }
    else setSaved(t('profile.avatar_error'));
  }
  async function removeAvatar() {
    const res = await fetch('/api/profile/avatar', { method: 'DELETE', credentials: 'same-origin' });
    if (res.ok) {
      setP((cur) => (cur ? { ...cur, avatarUrl: null } : cur));
      myChip.value = { ...myChip.value, avatarUrl: null };
    }
  }
  if (!p) return null;
  const opts = countryOptions(lang.value);
  return (
    <form class="pform pbento" data-testid="st-form" onSubmit={save}>
      <div class="ptile ptile--avatar">
        <h2 class="ptile__h">{ic('camera')}<span>{t('settings.tile_avatar')}</span></h2>
        <Avatar frameTier={p.frameTier} url={p.avatarUrl} name={p.displayName} cls="pav--xl" />
        <div class="pbento__btns">
          <label class="pbtn pbtn--primary" for="st-file">{ic('camera')}<span>{t('profile.avatar_upload')}</span></label>
          <input type="file" id="st-file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => void upload(e)} />
          <Button variant="ghost" icon="trash" data-testid="st-avatar-remove" onClick={() => void removeAvatar()}>{t('profile.avatar_remove')}</Button>
        </div>
        <p class="pnote">{t('profile.avatar_hint')}</p>
      </div>
      <div class="ptile ptile--bio">
        <h2 class="ptile__h"><label for="st-bio">{ic('quotes')}<span>{t('profile.bio_label')}</span></label><span class="pcount" aria-hidden="true">{form.bio.length}/280</span></h2>
        <textarea id="st-bio" maxLength={280} rows={3} placeholder={t('common.max_280')} value={form.bio} onInput={(e) => set({ bio: e.currentTarget.value })} />
      </div>
      <div class="ptile ptile--place">
        <h2 class="ptile__h">{ic('map-pin')}<span>{t('settings.tile_place')}</span></h2>
        <div class="ptile__two">
          <div class="pfield"><label for="st-country">{ic('globe')}<span>{t('settings.country')}</span></label>
            <select id="st-country" value={form.country ?? ''} onChange={(e) => set({ country: e.currentTarget.value })}>
              <option value="">{t('settings.country_none')}</option>
              {opts.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
            </select></div>
          <div class="pfield"><label for="st-city">{ic('map-pin')}<span>{t('settings.city')}</span></label>
            <input id="st-city" maxLength={40} autocomplete="off" value={form.city ?? ''} onInput={(e) => set({ city: e.currentTarget.value })} /></div>
        </div>
      </div>
      <div class="ptile ptile--priv">
        <h2 class="ptile__h">{ic('lock')}<span>{t('settings.privacy')}</span></h2>
        <label class="pcheck">{ic('clock-counter-clockwise')}<span>{t('profile.hide_history')}</span><input type="checkbox" id="st-hide-history" checked={!!form.hideHistory} onChange={(e) => set({ hideHistory: e.currentTarget.checked })} /></label>
        <label class="pcheck">{ic('quotes')}<span>{t('profile.hide_bio')}</span><input type="checkbox" id="st-hide-bio" checked={!!form.hideBio} onChange={(e) => set({ hideBio: e.currentTarget.checked })} /></label>
        <label class="pcheck">{ic('user-circle-dashed')}<span>{t('settings.hide_online')}</span><input type="checkbox" id="st-hide-online" checked={!!form.hideOnline} onChange={(e) => set({ hideOnline: e.currentTarget.checked })} /></label>
        <p class="pnote">{t('settings.fairplay_note')}</p>
      </div>
      <div class="ptile ptile--contact">
        <h2 class="ptile__h">{ic('users-three')}<span>{t('settings.tile_contact')}</span></h2>
        {([['whoCanDm', 'chat-circle', 'settings.who_dm'], ['whoCanChallenge', 'boxing-glove', 'settings.who_challenge'], ['whoCanFriend', 'user-plus', 'settings.who_friend']] as const).map(([key, icon, label]) => (
          <div class="paud" key={key}>
            <span class="paud__lab" id={`lab-${key}`}>{ic(icon)}<span>{t(label)}</span></span>
            <div class="paudseg seg-track" role="radiogroup" aria-labelledby={`lab-${key}`} data-aud={key}>
              {AUDIENCE[key]!.map((v) => (
                <label key={v}><input type="radio" name={key} value={v} checked={form[key] === v} onChange={() => set({ [key]: v })} /><span>{t(`settings.aud_${v}`)}</span></label>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div class="pform__row pset__save">
        <Button type="submit" variant="primary" icon="check" data-testid="st-save">{t('profile.save')}</Button>
        <Button variant="ghost" icon="arrow-counter-clockwise" onClick={() => { fill(p); setSaved(''); }}>{t('settings.cancel')}</Button>
        <Button to={profilePath(p.username)} variant="ghost" icon="eye">{t('settings.view_profile')}</Button>
        <span class="pnote" role="status">{saved}</span>
      </div>
    </form>
  );
}

const BACK_POS_KEY = 'gvn_back_pos';
interface BackPos { side: 'l' | 'r'; y: number }

/**
 * v1 settings-page.js makeDraggable: the button may cover a control, so it can be dragged; on release it snaps to
 * the nearest side edge and the place is kept for the session. A drag never counts as a click.
 */
function makeDraggable(btn: HTMLElement): () => void {
  const M = 12, SIZE = 48;
  const clampY = (y: number) => {
    const top = (document.querySelector<HTMLElement>('.pnav')?.offsetHeight ?? 0) + M;
    const bar = document.querySelector<HTMLElement>('.ptabbar')?.offsetHeight ?? 0; // 0 when hidden; it is fixed, so offsetParent can't tell
    return Math.min(Math.max(y, top), Math.max(top, window.innerHeight - bar - SIZE - M));
  };
  const move = (x: number, y: number) => Object.assign(btn.style, { right: 'auto', bottom: 'auto', left: `${x}px`, top: `${clampY(y)}px` });
  let pos: BackPos | null = null;
  const place = () => { if (pos) move(pos.side === 'l' ? M : window.innerWidth - SIZE - M, pos.y); };
  try {
    const v = JSON.parse(sessionStorage.getItem(BACK_POS_KEY) ?? 'null') as BackPos | null;
    if (v && (v.side === 'l' || v.side === 'r') && Number.isFinite(v.y)) pos = v;
  } catch { /* blocked storage or a broken value */ }
  place();

  let start: { x: number; y: number; left: number; top: number; id: number } | null = null;
  let moved = false;
  const down = (e: PointerEvent) => {
    if (e.button > 0 || e.isPrimary === false) return; // a second finger must not take over the drag
    const r = btn.getBoundingClientRect();
    start = { x: e.clientX, y: e.clientY, left: r.left, top: r.top, id: e.pointerId };
    moved = false;
    btn.setPointerCapture?.(e.pointerId); // keep receiving moves when the pointer outruns the 48px button
  };
  const drag = (e: PointerEvent) => {
    if (!start || e.pointerId !== start.id) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (!moved && Math.hypot(dx, dy) < 6) return;
    moved = true;
    btn.classList.add('is-dragging');
    move(Math.min(Math.max(start.left + dx, 0), window.innerWidth - SIZE), start.top + dy);
  };
  const end = (e: PointerEvent) => {
    if (!start || e.pointerId !== start.id) return;
    start = null;
    if (!moved) return;
    if (e.type === 'pointercancel') moved = false; // no click follows
    btn.classList.remove('is-dragging');
    pos = { side: parseFloat(btn.style.left) + SIZE / 2 < window.innerWidth / 2 ? 'l' : 'r', y: parseFloat(btn.style.top) };
    place();
    try { sessionStorage.setItem(BACK_POS_KEY, JSON.stringify(pos)); } catch { /* blocked storage */ }
  };
  // Capture phase: runs before Link's own handler, which leaves a defaultPrevented click alone.
  const click = (e: MouseEvent) => { if (moved) e.preventDefault(); moved = false; };
  const key = () => { moved = false; }; // a drag that got no click must not swallow keyboard activation
  const noNativeDrag = (e: Event) => e.preventDefault();

  btn.addEventListener('pointerdown', down);
  btn.addEventListener('pointermove', drag);
  btn.addEventListener('pointerup', end);
  btn.addEventListener('pointercancel', end);
  btn.addEventListener('click', click, true);
  btn.addEventListener('keydown', key);
  btn.addEventListener('dragstart', noNativeDrag);
  window.addEventListener('resize', place);
  return () => {
    btn.removeEventListener('pointerdown', down);
    btn.removeEventListener('pointermove', drag);
    btn.removeEventListener('pointerup', end);
    btn.removeEventListener('pointercancel', end);
    btn.removeEventListener('click', click, true);
    btn.removeEventListener('keydown', key);
    btn.removeEventListener('dragstart', noNativeDrag);
    window.removeEventListener('resize', place);
  };
}

/** ?return=<room path>: a back-to-room button. Room paths only (no "//", scheme or backslash → no open redirect). */
function BackToRoom() {
  const r = route.value.query.get('return');
  const shown = !!r && ROOM_RETURN.test(r);
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const btn = host.current?.firstElementChild as HTMLElement | null | undefined;
    return btn ? makeDraggable(btn) : undefined;
  }, [shown]);
  if (!r || !shown) return null;
  return <div ref={host} style={{ display: 'contents' }}><Link to={r} class="pset__back" aria-label={t('settings.back_room')}>{ic('arrow-left')}</Link></div>;
}

export function Settings() {
  const user = me.value ?? GvnSession.getUser();
  const guest = !user || user.isGuest;
  // v1 sends a visitor without a session to the login page (#604 E2).
  useLayoutEffect(() => { if (!me.value && !GvnSession.hasBelievedSession()) navigate('/login', { replace: true }); }, []);
  const visible = TABS.filter((id) => !(guest && id === 'profile'));
  const fromHash = (location.hash || '').slice(1) as Tab;
  const [tab, setTab] = useState<Tab>(visible.includes(fromHash) ? fromHash : visible[0]!);
  const [status, setStatus] = useState('');
  const select = (name: Tab, focus = false) => {
    setTab(name);
    history.replaceState(null, '', `${location.pathname}${location.search}#${name}`);
    if (focus) queueMicrotask(() => document.getElementById(`tab-${name}`)?.focus());
  };
  const current = visible.includes(tab) ? tab : visible[0]!;
  return (
    <main class="papp pset" role="main">
      <div class="pintro">
        <h1>{t('settings.page_title')}</h1>
        <p class="pnote" role="status">{status}</p>
      </div>
      <div class="ptabs ui-tabs--folder pset__tabs" role="tablist" onKeyDown={(e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        const i = visible.indexOf(current);
        select(visible[(i + (e.key === 'ArrowRight' ? 1 : visible.length - 1)) % visible.length]!, true);
      }}>
        {visible.map((id) => (
          <button key={id} type="button" class="ptab" role="tab" id={`tab-${id}`} aria-controls={`p-${id}`} aria-selected={id === current}
            tabIndex={id === current ? 0 : -1} onClick={() => select(id)}>
            {ic(TAB_ICON[id])}<span>{t(`settings.tab_${id === 'game' ? 'game' : id}`)}</span>
          </button>
        ))}
      </div>
      {TABS.map((id) => (
        <section key={id} class="ppanel pset__panel" role="tabpanel" id={`p-${id}`} aria-labelledby={`tab-${id}`} hidden={id !== current}>
          {id === 'profile' && !guest && <ProfileTab setStatus={setStatus} />}
          {id === 'look' && <LookTab />}
          {id === 'game' && <GameTab />}
          {id === 'account' && <AccountTab />}
        </section>
      ))}
      <BackToRoom />
    </main>
  );
}

export default Settings;
