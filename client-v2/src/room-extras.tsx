/**
 * room-extras.tsx — what client/room.html has around the board and rail (#600): the rules of this table (#376), the QR
 * invite, the move list tab (#216), chat bubbles and passing lines (#368/#369), the quick-match end screen (#365).
 */
import { effect, signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from './i18n';
import { movesView } from './room-dom';
import { qrSvg } from './room-kit';
import * as store from './room-store';
import { me } from './socket';
import type { RoomData, RoomSettings, RoomUser, ScoreEntry } from './types';
import { Avatar, Icon } from './ui';

const myId = () => me.value?.userId ?? '';

// ── Phone layout switch (= room-stage.js PHONE_MQ) ──────────────────────────

const phoneMq = typeof window.matchMedia === 'function' ? window.matchMedia('(max-width: 768px)') : null;
export const isPhone = signal(!!phoneMq?.matches);
phoneMq?.addEventListener?.('change', () => { isPhone.value = phoneMq.matches; });

export function Dialog({ title, testid, onClose, children }: { title: string; testid: string; onClose: () => void; children: ComponentChildren }) {
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('keydown', key); opener?.focus(); };
  }, []);
  return (
    <div class="v2-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div class="v2-dialog" role="dialog" aria-modal="true" aria-label={title} data-testid={testid}>
        <header class="v2-row"><h2>{title}</h2><button type="button" class="pbtn" aria-label={t('common.close_x')} onClick={onClose}>×</button></header>
        {children}
      </div>
    </div>
  );
}

export function QrDialog({ code, url, onClose }: { code: string; url: string; onClose: () => void }) {
  const [svg, setSvg] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => { let live = true; void qrSvg(url).then((s) => { if (live) setSvg(s); }); return () => { live = false; }; }, [url]);
  const copy = async () => { try { await navigator.clipboard.writeText(url); setCopied(true); } catch { /* no clipboard */ } };
  return (
    <Dialog title={t('room.qr_title')} testid="qr" onClose={onClose}>
      <b class="v2-qr__code">{code}</b>
      {/* qrcode-generator's own markup; the text is the room URL */}
      <div class="v2-qr__img" dangerouslySetInnerHTML={{ __html: svg }} />
      <p class="v2-muted">{t('room.qr_hint')}</p>
      <button type="button" class="pbtn pbtn--primary" onClick={copy}>{t(copied ? 'room.code_copied' : 'room.link_copy')}</button>
    </Dialog>
  );
}

// ── Rules of this table (= room-ui.js renderRules) ──────────────────────────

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

export function RulesLine({ r, rated }: { r: RoomData; rated: boolean }) {
  const [open, setOpen] = useState(false);
  const list = activeRules(r.settings);
  return (
    <>
      <button type="button" class="v2-rules" data-testid="rules-open" aria-haspopup="dialog" title={t('room.rules_open')} onClick={() => setOpen(true)}>
        <span class={`v2-pill v2-pill--${rated ? 'rated' : 'friendly'}`} data-testid="mode">{t(rated ? 'room.mode_rated' : 'room.mode_friendly')}</span>
        {list.map((x) => <span key={x.id} class="v2-pill">{x.name}</span>)}
        <Icon name="ph-regular-info" />
      </button>
      {open && (
        <Dialog title={t('rules.title')} testid="rules" onClose={() => setOpen(false)}>
          {list.map((x) => (
            <section key={x.id} data-rule={x.id}>
              <h3 class="v2-rules__h">{x.name} <span class="v2-pill">{t(`rules.kind_${x.kind}`)}</span></h3>
              <p>{t(`rules.${x.id}_desc`)}</p>
              {RULE_EXAMPLES[x.id] && (
                <div class="v2-rex">
                  <span class="v2-rex__cells" aria-hidden="true">{RULE_EXAMPLES[x.id]!.cells.map((c, i) => <span key={i}>{c === 'x' ? '✕' : c === 'o' ? '○' : ''}</span>)}</span>
                  <span class={RULE_EXAMPLES[x.id]!.ok ? 'v2-rex__ok' : 'v2-err'}>{RULE_EXAMPLES[x.id]!.ok ? '✓' : '✗'} {t(`rules.ex_${x.id}`)}</span>
                </div>
              )}
            </section>
          ))}
        </Dialog>
      )}
    </>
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

/** Big head-to-head of the two seats, result dots, crosstable. `left` / `right` follow the seat cards. */
export function ScoreHero({ r, left, right }: { r: RoomData; left: RoomUser | undefined; right: RoomUser | undefined }) {
  const { rows, cells } = buildCross(r);
  const log = r.gameLog ?? [];
  if (!rows.length && !log.length && store.game.value?.status !== 'ongoing') return null;
  const cell = left && right ? cells.get(`${left.userId}|${right.userId}`) : undefined;
  const pair = left && right ? log.filter((g) => [left, right].every((u) => g.players.some((p) => p.userId === u.userId))) : [];
  const dots = pair.slice(-DOTS_MAX).map((g) => (g.winnerId === 'draw' ? 'd' : g.winnerId === right!.userId ? 'r' : 'l'));
  const future = left && right && r.matchMax ? Math.max(0, r.matchMax - pair.length) : 0;
  const side = (u: RoomUser | undefined) => (
    <div class="v2-hero__p">{u && <Avatar url={u.avatarUrl} name={u.displayName} />}<b>{u?.displayName ?? '—'}</b></div>
  );
  return (
    <section class="v2-hero" data-testid="score-hero">
      <div class="v2-hero__top">{side(left)}<span class="v2-hero__num">{cell?.w ?? 0}–{cell?.l ?? 0}</span>{side(right)}</div>
      {(dots.length > 0 || future > 0) && (
        <div class="v2-hero__dots">{[...dots, ...Array<string>(future).fill('')].map((c, i) => <span key={i} class={`v2-dot${c ? ` v2-dot--${c}` : ''}`} />)}</div>
      )}
      {rows.length > 0 && (
        <div class="v2-cross">
          <table data-testid="crosstable">
            <thead><tr><th /><th />{rows.map((_, i) => <th key={i}>{i + 1}</th>)}<th>{t('room.cross_pts')}</th></tr></thead>
            <tbody>{rows.map((p, i) => (
              <tr key={p.userId}><td>{i + 1}</td><td class="v2-cross__name">{p.name || '—'}</td>
                {rows.map((q) => { const c = cells.get(`${p.userId}|${q.userId}`); return <td key={q.userId}>{q.userId === p.userId ? '—' : c ? `${c.w}–${c.l}` : ''}</td>; })}
                <td><b>{Number.isInteger(p.pts) ? p.pts : p.pts.toFixed(1)}</b></td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// ── Moves tab ───────────────────────────────────────────────────────────────

/** Preact renders the list empty and never looks inside; room-store writes each move into it. */
export function Moves() {
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => store.bindMoves(movesView(list.current!, list.current!, () => t('room.moves_empty'))), []);
  return <ol ref={list} class="v2-moves" data-testid="moves" />;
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

/** A seated player's last line, next to their seat card. */
export function Bubble({ userId, decode }: { userId: string; decode: (s: string) => string }) {
  const [text, setText] = useState('');
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const off = onChatLine((l) => {
      if (l.sys || l.fromId !== userId) return;
      setText(decode(l.text));
      clearTimeout(timer);
      timer = setTimeout(() => setText(''), BUBBLE_MS);
    });
    return () => { off(); clearTimeout(timer); setText(''); };
  }, [userId]);
  return text ? <span class="v2-bubble" data-testid="bubble" aria-hidden="true">{text}</span> : null;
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
  return <ul class="v2-passing" aria-hidden="true" data-testid="passing">{items.map((x) => <li key={x.id}>{x.from && <b>{x.from}</b>} {x.text}</li>)}</ul>;
}

// ── Quick match (#365 = room-ui.js renderMatchEndModal) ─────────────────────

export function MatchEnd({ r, countdown }: { r: RoomData; countdown: ComponentChildren }) {
  const self = r.users.find((u) => u.userId === myId());
  const played = r.matchGames ?? 0;
  // The first game readies itself (room-store autoReady): nothing to ask before it.
  if (!self?.slot || r.state === 'playing' || !(played > 0 || store.game.value?.status === 'finished')) return null;
  const max = r.matchMax || 1;
  const done = played >= max;
  return (
    <div class="v2-box" data-testid="match-end">
      <p><b>{done ? t('match_end.done_title', { max }) : t('match_end.title', { n: played, max })}</b></p>
      {countdown && <p>{t('match_end.countdown_label')} {countdown}</p>}
      <div class="v2-row">
        {!done && !self.ready && <button type="button" class="pbtn pbtn--primary" data-testid="ready" onClick={store.ready}>{t('match_end.again', { n: played + 1, max })}</button>}
        <button type="button" class="pbtn" data-testid="match-home" onClick={store.leaveRoom}>{t('match_end.home')}</button>
      </div>
      {!done && self.ready && <p>{t('match_end.waiting')}</p>}
    </div>
  );
}
