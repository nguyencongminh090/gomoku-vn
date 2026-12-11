/**
 * room-extras.tsx — what client/room.html has around the board and rail (#600), with v1's markup (#604): the QR invite,
 * the score hero (#369), the move list (#216), chat bubbles and passing lines (#368/#369), the rules of the table (#376).
 */
import { effect, signal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import { lang, t } from './i18n';
import { movesView } from './room-dom';
import { qrSvg } from './room-kit';
import { getClickMode, setClickMode } from './click-mode';
import * as store from './room-store';
import type { RoomData, RoomSettings, RoomUser, ScoreEntry } from './types';

// ── Phone layout switch (= room-stage.js PHONE_MQ) ──────────────────────────

const phoneMq = typeof window.matchMedia === 'function' ? window.matchMedia('(max-width: 768px)') : null;
export const isPhone = signal(!!phoneMq?.matches);
phoneMq?.addEventListener?.('change', () => { isPhone.value = phoneMq.matches; });

// ── Faces (= room-ui.js avatarInner): the uploaded picture, else initials ───

const AVATAR_URL = /^\/api\/profile\/avatar\/[\w-]+\.webp\?v=\d+$/;
export function initials(name: string | undefined): string {
  const parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
  return (parts.length > 1 ? parts[0]![0]! + parts[parts.length - 1]![0]! : (parts[0] || '?').slice(0, 2)).toUpperCase();
}
export function Face({ user }: { user: { displayName?: string; avatarUrl?: string | null } }) {
  const [broken, setBroken] = useState<string | null>(null);
  const url = user.avatarUrl;
  if (!url || url === broken || !AVATAR_URL.test(url)) return <>{initials(user.displayName)}</>;
  return <img class="seatcard__img" src={url} alt="" onError={() => setBroken(url)} />;
}

// ── QR invite (= room-ui.js openQrModal) ────────────────────────────────────

export function QrDialog({ code, url, onClose }: { code: string; url: string; onClose: () => void }) {
  const [svg, setSvg] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => { let live = true; void qrSvg(url).then((s) => { if (live) setSvg(s); }); return () => { live = false; }; }, [url]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, []);
  const copy = async () => { try { await navigator.clipboard.writeText(url); setCopied(true); } catch { /* no clipboard */ } };
  return (
    <div class="modal-overlay visible" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div class="modal room-qr" role="dialog" aria-modal="true" aria-label={t('room.qr_title')} data-testid="qr">
        <div class="room-qr__code">{code}</div>
        {/* qrcode-generator's own markup; the text is the room URL */}
        <div class="room-qr__img" dangerouslySetInnerHTML={{ __html: svg }} />
        <div class="room-qr__hint">{t('room.qr_hint')}</div>
        <div class="room-qr__actions">
          <button type="button" class="btn-primary" onClick={copy}>{t(copied ? 'room.code_copied' : 'room.link_copy')}</button>
          <button type="button" class="btn-secondary" onClick={onClose}>{t('common.close_x')}</button>
        </div>
      </div>
    </div>
  );
}

// ── Rules of this table (= room-ui.js activeRules / renderRules) ────────────

const WIN_RULES = ['freestyle', 'standard', 'caro', 'renju'];
const RULE_EXAMPLES: Record<string, { cells: string[]; ok: boolean }> = {
  freestyle: { cells: ['', 'x', 'x', 'x', 'x', 'x', 'x', ''], ok: true },
  standard: { cells: ['', 'x', 'x', 'x', 'x', 'x', 'x', ''], ok: false },
  caro: { cells: ['o', 'x', 'x', 'x', 'x', 'x', 'o'], ok: false },
  renju: { cells: ['', 'x', 'x', 'x', 'x', 'x', 'x', ''], ok: false },
};

export function activeRules(s: RoomSettings): Array<{ id: string; name: string; kind: string }> {
  const win = WIN_RULES.includes(s.winningRule ?? '') ? s.winningRule! : 'freestyle';
  const list = [{ id: win, name: t(`rule.${win}`), kind: 'win' }];
  if (s.ruleWall) list.push({ id: 'wall', name: t('room.rule_wall'), kind: 'variant' });
  if (s.rulePortal) list.push({ id: 'portal', name: t('room.rule_portal'), kind: 'variant' });
  if (s.ruleSwap2) list.push({ id: 'swap2', name: 'Swap2', kind: 'opening' });
  if (s.openingRule) list.push({ id: s.openingRule, name: t(`rule.opening_${s.openingRule}`), kind: 'opening' });
  return list;
}

/** The mode the server enforces (RatingService.isRatedSetup): a ranked room with a guest seated is friendly. */
export const isRated = (r: RoomData, liveRated: boolean | undefined): boolean =>
  liveRated ?? (r.settings.ranked !== false && !r.users.some((u) => u.slot && u.isGuest));

/** #414: facts are separate pills; the hidden ", " keeps a screen reader from running the words together. */
export function Pills({ names, cls = '' }: { names: string[]; cls?: string }) {
  return <>{names.map((n, i) => <>{i > 0 && <span class="rsr">, </span>}<span class={`rpill${cls}`}>{n}</span></>)}</>;
}

export function guidePathFor(settings: RoomSettings): string {
  const pre = lang.value === 'en' ? '/en' : '';
  if (settings.winningRule === 'renju') return `${pre}/guides/renju`;
  if (settings.ruleWall || settings.rulePortal) return `${pre}/guides/wall-portal`;
  return `${pre}/guides/caro-rules`;
}

export function RulesBody({ settings }: { settings: RoomSettings }) {
  return (
    <div id="rules-pop-body">
      {activeRules(settings).map((x) => {
        const ex = RULE_EXAMPLES[x.id];
        return (
          <section key={x.id} class="rules-pop__rule" data-rule={x.id}>
            <h3><span>{x.name}</span><span class={`rules-pop__kind rules-pop__kind--${x.kind}`}>{t(`rules.kind_${x.kind}`)}</span></h3>
            <p>{t(`rules.${x.id}_desc`)}</p>
            {ex && (
              <div class="rex">
                <span class="rex__cells" aria-hidden="true">{ex.cells.map((c, i) => <span key={i} class={`rex__c${c ? ` rex__c--${c}` : ''}`}>{c === 'x' ? '✕' : c === 'o' ? '○' : ''}</span>)}</span>
                <span class={`rex__verdict rex__verdict--${ex.ok ? 'ok' : 'no'}`}>{ex.ok ? '✓' : '✗'} {t(`rules.ex_${x.id}`)}</span>
              </div>
            )}
          </section>
        );
      })}
      <p class="rules-pop__more">
        <a href={guidePathFor(settings)} target="_blank" rel="noopener">{t('rules.full_guide')}</a>
      </p>
    </div>
  );
}

// ── Score hero (= room-stage.js buildCross / renderScores, #369) ────────────

interface Standing { userId: string; name?: string; win: number; loss: number; pts: number }
const DOTS_MAX = 10;

/** Everyone who finished a game at this table, best first, and each pair's head-to-head. */
export function buildCross(r: RoomData): { rows: Standing[]; cells: Map<string, { w: number; l: number }> } {
  const pairs: Array<Array<ScoreEntry | undefined>> = (r.scoreHistory ?? []).map((h) => h.players ?? []);
  const cur = Object.entries(r.scoreTable ?? {}).map(([userId, e]) => ({ ...e, userId }));
  if (cur.length) pairs.push(cur);
  const people = new Map<string, Standing>();
  const cells = new Map<string, { w: number; l: number }>();
  for (const [x, y] of pairs) {
    if (!x?.userId || !y?.userId) continue;
    for (const p of [x, y]) {
      const o = people.get(p.userId!) ?? { userId: p.userId!, name: p.name, win: 0, loss: 0, pts: 0 };
      o.name = p.name || o.name;
      o.win += p.win ?? 0; o.loss += p.loss ?? 0; o.pts += (p.win ?? 0) + (p.draw ?? 0) / 2;
      people.set(o.userId, o);
    }
    cells.set(`${x.userId}|${y.userId}`, { w: x.win ?? 0, l: y.win ?? 0 });
    cells.set(`${y.userId}|${x.userId}`, { w: y.win ?? 0, l: x.win ?? 0 });
  }
  const rows = [...people.values()].sort((p, q) => q.pts - p.pts || q.win - p.win || p.loss - q.loss || String(p.name ?? '').localeCompare(String(q.name ?? '')));
  return { rows, cells };
}

/** Big head-to-head of the two seats, result dots, crosstable. `left` / `right` follow the seat cards. Stays empty (CSS
 *  then shows the card's "no games yet" line) until there is something to say. */
export function ScoreHero({ r, left, right }: { r: RoomData; left: RoomUser | undefined; right: RoomUser | undefined }) {
  const { rows, cells } = buildCross(r);
  const log = r.gameLog ?? [];
  if (!rows.length && !log.length && store.game.value?.status !== 'ongoing') return <div class="score-hero" id="score-hero" data-testid="score-hero" />;
  const cell = left && right ? cells.get(`${left.userId}|${right.userId}`) : undefined;
  const pair = left && right ? log.filter((g) => [left, right].every((u) => g.players.some((p) => p.userId === u.userId))) : [];
  const dots = pair.slice(-DOTS_MAX).map((g) => (g.winnerId === 'draw' ? 'd' : g.winnerId === right!.userId ? 'r' : 'l'));
  const future = left && right && r.matchMax ? Math.max(0, r.matchMax - pair.length) : 0;
  const side = (u: RoomUser | undefined) => (
    <div class="score-hero__p"><span class="score-hero__av">{u && <Face user={u} />}</span><span class="score-hero__name">{u?.displayName ?? '—'}</span></div>
  );
  const seated = new Set([left?.userId, right?.userId]);
  return (
    <div class="score-hero" id="score-hero" data-testid="score-hero">
      <div class="score-hero__top">{side(left)}<span class="score-hero__num">{cell?.w ?? 0}–{cell?.l ?? 0}</span>{side(right)}</div>
      {(dots.length > 0 || future > 0) && (
        <div class="score-dots">{[...dots, ...Array<string>(future).fill('')].map((c, i) => <span key={i} class={`score-dot${c ? ` score-dot--${c}` : ''}`} />)}</div>
      )}
      {rows.length > 0 && (
        <div class="score-games-wrap">
          <table class="score-games" data-testid="crosstable">
            <thead><tr><th /><th />{rows.map((_, i) => <th key={i}>{i + 1}</th>)}<th>{t('room.cross_pts')}</th></tr></thead>
            <tbody>{rows.map((p, i) => (
              <tr key={p.userId} class={seated.has(p.userId) ? 'score-games__now' : undefined}><td>{i + 1}</td><td class="score-games__name">{p.name || '—'}</td>
                {rows.map((q) => { const c = cells.get(`${p.userId}|${q.userId}`); return <td key={q.userId}>{q.userId === p.userId ? '—' : c ? `${c.w}–${c.l}` : ''}</td>; })}
                <td class="score-games__w">{Number.isInteger(p.pts) ? p.pts : p.pts.toFixed(1)}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── Moves tab ───────────────────────────────────────────────────────────────

/** Preact renders both lists empty and never looks inside; room-store writes each move into them. */
export function Moves() {
  const list = useRef<HTMLOListElement>(null);
  const grid = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const pane = list.current!.parentElement!;
    return store.bindMoves(movesView(list.current!, pane, () => t('room.moves_empty'), grid.current!));
  }, []);
  return <div class="v2-contents" data-testid="moves"><ol ref={list} class="moves" id="moves-list" /><ol ref={grid} class="moves-grid" id="moves-grid" /></div>;
}

// ── Chat on the stage (= room-stage.js onChat): bubbles and passing lines ───

const BUBBLE_MS = 4000;
const FLY_MS = 8000;
const FLY_MAX = 3;

/** Calls `on` for each chat line that arrives after mount. */
export function onChatLine(on: (l: store.ChatLine) => void): () => void {
  let seen = store.chat.peek();
  return effect(() => {
    const lines = store.chat.value;
    const prev = seen;
    seen = lines;
    const last = lines[lines.length - 1];
    if (last && lines !== prev && last !== prev[prev.length - 1]) on(last);
  });
}

/** Where a bubble goes (= room-stage.js showBubble): beside or under its seat card, in the fixed speech layer. */
function bubblePlace(card: Element, top: boolean): { cls: string; style: Record<string, string> } {
  const r = card.getBoundingClientRect();
  const px = (n: number) => `${Math.round(n)}px`;
  if (!isPhone.peek()) {
    const b = document.getElementById('board-area-shell')?.getBoundingClientRect();
    const side = !!(b && b.width && r.right <= b.left + 1);
    return {
      cls: `speech ${side ? 'speech--side' : 'speech--top'}${top ? '' : ' speech--mine'}`,
      style: side ? { top: px(r.top + 14), left: px(r.right - 24) } : { top: px(r.bottom + 8), left: px(r.left + 12) },
    };
  }
  return top ? { cls: 'speech speech--top', style: { top: px(r.bottom + 8), left: px(r.left + 12) } }
    : { cls: 'speech speech--top speech--right speech--mine', style: { top: px(r.bottom + 8), right: px(window.innerWidth - r.right + 12) } };
}

/** A seated player's last line, next to their seat card. */
export function Bubble({ userId, top, decode }: { userId: string; top: boolean; decode: (s: string) => string }) {
  const [line, setLine] = useState<{ text: string; cls: string; style: Record<string, string> } | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const off = onChatLine((l) => {
      if (l.sys || l.fromId !== userId) return;
      const card = document.querySelector(top ? '.seatcard--top' : '.seatcard--bottom');
      if (!card) return;
      setLine({ text: decode(l.text), ...bubblePlace(card, top) });
      clearTimeout(timer);
      timer = setTimeout(() => setLine(null), BUBBLE_MS);
    });
    return () => { off(); clearTimeout(timer); setLine(null); };
  }, [userId, top]);
  return line ? <div class={line.cls} style={line.style} data-testid="bubble" data-user={userId}>{line.text}</div> : null;
}

/** Spectators' lines rise from the board's corner; system lines too while the chat list is out of sight. */
export function Passing({ chatHidden, decode }: { chatHidden: boolean; decode: (s: string) => string }) {
  const [items, setItems] = useState<Array<{ id: number; from: string; text: string }>>([]);
  const hidden = useRef(chatHidden);
  hidden.current = chatHidden;
  useEffect(() => {
    let n = 0;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const off = onChatLine((l) => {
      if (l.sys ? !hidden.current : !!store.room.peek()?.users.find((u) => u.userId === l.fromId)?.slot) return;
      const id = ++n;
      setItems((v) => [...v.slice(1 - FLY_MAX), { id, from: l.from ?? '', text: l.sys ? l.text : decode(l.text) }]);
      timers.add(setTimeout(() => setItems((v) => v.filter((x) => x.id !== id)), FLY_MS));
    });
    return () => { off(); timers.forEach(clearTimeout); };
  }, []);
  return (
    <div class="stage__fly" id="stage-fly" data-testid="passing">
      {items.map((x) => <div key={x.id} class="fly">{x.from && <span class="fly__av">{initials(x.from)}</span>}<span class="fly__text">{x.from && <b>{x.from}</b>} {x.text}</span></div>)}
    </div>
  );
}

export const CONFIRM_MS = 3000;
export type Armed = { what: 'draw' | 'resign'; until: number } | null;

/** Draw and resign take two taps (#216): the first arms for CONFIRM_MS, the second sends. */
export function useArmed() {
  const [armed, setArmed] = useState<Armed>(null);
  const [, setNow] = useState(0);
  useEffect(() => {
    if (!armed) return undefined;
    const id = setInterval(() => { if (Date.now() >= armed.until) setArmed(null); else setNow(Date.now()); }, 250);
    return () => clearInterval(id);
  }, [armed]);
  const tap = (what: 'draw' | 'resign', send: () => void) => {
    if (armed?.what === what && Date.now() < armed.until) { setArmed(null); send(); }
    else setArmed({ what, until: Date.now() + CONFIRM_MS });
  };
  return { armed, tap };
}

// ── Phone dock: 1 tap / 2 taps to place (#620) ──────────────────────────────

export function ClickModeButton() {
  const single = getClickMode() === 'single';
  const name = (one: boolean) => t(one ? 'settings.click_single' : 'settings.click_double');
  const label = `${t('gset.click_mode_default')}: ${name(single)}`;
  // The new mode, named above the button for a moment: a shell toast would cover the clocks.
  const [hint, setHint] = useState('');
  useEffect(() => {
    if (!hint) return undefined;
    const id = setTimeout(() => setHint(''), 1500);
    return () => clearTimeout(id);
  }, [hint]);
  const toggle = () => { setClickMode(single ? 'double' : 'single'); setHint(name(!single)); };
  return <button type="button" class="rdock__btn rdock__btn--click" data-testid="click-mode" data-hint={hint || undefined} title={label} aria-label={label} onClick={toggle}>{single ? '1×' : '2×'}</button>;
}
