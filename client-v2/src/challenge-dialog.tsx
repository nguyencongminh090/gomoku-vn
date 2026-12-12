/**
 * challenge-dialog.tsx — v1's "Thách đấu" modal (client/js/challenge-modal.js, #222), same DOM and classes (#604 mimic (b)):
 * friend picker (GET /api/friends, online first) → settings (board, rule, opening, wall/portal, clock, games, stake) →
 * POST /api/challenges. With `to` the picker is skipped (profile, club). The server re-validates; its message is shown.
 * Styles: v1 platform.css (.pcrop, .pchal), in the entry sheet.
 */
import { createPortal } from 'preact/compat';
import { useEffect, useRef, useState } from 'preact/hooks';
import PresenceViewModule from '@shared/js/presence-view.js';
import { serverMessage, t } from './i18n';
import type { Coded } from './types';
import { Avatar } from './ui';

export interface ChallengeTarget { username: string; displayName: string; avatarUrl?: string | null }
interface Friend extends ChallengeTarget { st?: { c?: string; a?: number; k?: string } }

type Desc = { state: string; key: string; tone: string; glyph: string };
type PresenceApi = { describe(st: unknown): Desc; stOfRow(row: unknown): unknown; isOnline(row: unknown): boolean };
// UMD: CJS exports in a bundle, else window.PresenceView.
const PV = ((PresenceViewModule as unknown as PresenceApi | undefined)?.describe ? PresenceViewModule : (window as any).PresenceView) as PresenceApi | undefined;
const onlineOf = (p: Friend) => (PV ? PV.isOnline(p) : !!(p.st?.c === 'on' && !p.st?.a));
function statusOf(p: Friend): { desc: Desc; label: string } {
  const desc = PV ? PV.describe(PV.stOfRow(p))
    : (onlineOf(p) ? { state: 'online', key: 'challenge.online', tone: 'ok', glyph: 'fill' } : { state: 'offline', key: 'challenge.offline', tone: 'off', glyph: 'hollow' });
  return { desc, label: desc.state === 'offline' ? t('challenge.offline') : t(desc.key) };
}

const BOARD_SIZES = [15, 17, 19, 20];
const RULES = ['freestyle', 'standard', 'caro', 'renju'];
const TIMER_MODES: Array<[string, string]> = [['per_move', 'modal.per_move'], ['per_game', 'modal.per_game'], ['blitz', 'modal.blitz']];
const OPENINGS = ['taraguchi10', 'yamaguchi'];
const GAMES = [1, 3, 5];
const MAX_GAMES = 99;

let uid = 0;
/** v1 seg(): a radio row. */
function Seg({ name, label, options, value, onChange, disabled = [] }: {
  name: string; label: string; options: Array<[string, string]>; value: string; onChange: (v: string) => void; disabled?: string[];
}) {
  const id = useRef(`pchal-${name}-${++uid}`).current;
  return (
    <div class="pchal__row">
      <span class="pchal__label" id={id}>{label}</span>
      <div class="pchal__seg" role="radiogroup" aria-labelledby={id}>
        {options.map(([v, text]) => (
          <label key={v}>
            <input type="radio" name={id} value={v} checked={v === value} disabled={disabled.includes(v)} onChange={() => onChange(v)} />
            <span>{text}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

function Num({ label, value, min, max, step, onInput, disabled, unit = true, hidden }: {
  label: string; value: number; min: number; max: number; step: number; onInput: (n: number) => void; disabled?: boolean; unit?: boolean; hidden?: boolean;
}) {
  return (
    <label class="pchal__num" hidden={hidden}>
      <span class="pchal__label">{label}</span>
      <input type="number" min={min} max={max} step={step} value={value} disabled={disabled} onInput={(e) => onInput(parseInt(e.currentTarget.value, 10) || 0)} />
      <span class="pnote" hidden={!unit}>{t('modal.time_unit')}</span>
    </label>
  );
}

function Picker({ onPick, onCancel }: { onPick: (f: Friend) => void; onCancel: () => void }) {
  const [friends, setFriends] = useState<Friend[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [q, setQ] = useState('');
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => {
    search.current?.focus();
    const ac = new AbortController();
    fetch('/api/friends', { credentials: 'same-origin', signal: ac.signal })
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((d: { friends?: Friend[] }) => setFriends(d.friends ?? []))
      .catch((e) => { if ((e as Error).name !== 'AbortError') setFailed(true); });
    return () => ac.abort();
  }, []);
  const needle = q.trim().toLowerCase();
  const shown = (friends ?? [])
    .filter((f) => !needle || f.displayName.toLowerCase().includes(needle) || f.username.toLowerCase().includes(needle))
    .sort((a, b) => Number(onlineOf(b)) - Number(onlineOf(a)) || a.displayName.localeCompare(b.displayName));
  const note = failed ? t('friends.error') : friends === null ? t('challenge.loading')
    : friends.length ? (shown.length ? '' : t('challenge.no_match')) : t('social.none_friends');
  return (
    <>
      <h2 class="ph2" id="pchal-title">{t('challenge.pick_title')}</h2>
      <input ref={search} type="search" class="pchal__search" placeholder={t('challenge.search')} aria-label={t('challenge.search')}
        value={q} onInput={(e) => setQ(e.currentTarget.value)} />
      <p class="pnote">{note}</p>
      <div class="pchal__list" role="list">
        {shown.map((f) => {
          const s = statusOf(f);
          return (
            <button key={f.username} type="button" class="prow pchal__friend" {...({ role: 'listitem' } as object)} onClick={() => onPick(f)}>
              <Avatar url={f.avatarUrl ?? null} name={f.displayName} small />
              <span class="prow__body"><span class="prow__t">{f.displayName}</span><span class="prow__m">{s.label}</span></span>
              <span class={`pres-dot pres-dot--${s.desc.tone} pres-dot--${s.desc.glyph} pchal__pd`} aria-hidden="true" />
            </button>
          );
        })}
      </div>
      <div class="pform__row pcrop__actions"><button type="button" class="pbtn pbtn--ghost" onClick={onCancel}>{t('modal.btn_cancel')}</button></div>
    </>
  );
}

function Settings({ friend, initialRule, onBack, onCancel, onSent }: { initialRule?: string; friend: ChallengeTarget; onBack?: () => void; onCancel: () => void; onSent: () => void }) {
  const [mode, setMode] = useState('rated');
  const [board, setBoard] = useState(17);
  const [rule, setRule] = useState(initialRule ?? 'freestyle');
  const [opening, setOpening] = useState('none');
  const [wall, setWall] = useState(false);
  const [portal, setPortal] = useState(false);
  const [timer, setTimer] = useState('per_move');
  const [secs, setSecs] = useState(60);
  const [inc, setInc] = useState(0);
  const [games, setGames] = useState('1');
  const [custom, setCustom] = useState(7);
  const [stake, setStake] = useState('none');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const first = useRef<HTMLFormElement>(null);
  useEffect(() => { first.current?.querySelector<HTMLInputElement>('input[type=radio]')?.focus(); }, []);

  // v1 sync(): Renju openings need Renju 15x15; an opening plays on a plain board; increment only in blitz; stake needs rated.
  const renju15 = rule === 'renju' && board === 15;
  const open = !renju15 && OPENINGS.includes(opening) ? 'none' : opening;
  const plain = open !== 'none';
  const rated = mode === 'rated';
  const stakeNow = rated ? stake : 'none';

  async function submit(e: Event) {
    e.preventDefault();
    if (busy) return;
    const openingRule = OPENINGS.includes(open) && renju15 ? open : null;
    const settings = {
      boardSize: board, winningRule: rule, ranked: rated,
      ruleSwap2: open === 'swap2' && !openingRule, openingRule,
      ruleWall: plain ? false : wall, rulePortal: plain ? false : portal,
      timerMode: timer, timerSeconds: secs, timerIncrementSeconds: timer === 'blitz' ? inc : 0,
    };
    setBusy(true);
    setNote('');
    try {
      const res = await fetch('/api/challenges', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: friend.username, settings, games: games === 'custom' ? custom : Number(games), stake: stakeNow }),
      });
      const body = await res.json().catch(() => ({})) as Coded;
      if (!res.ok) { setNote(res.status === 403 && !body.error ? t('challenge.members_only') : (serverMessage(body) || t('friends.error'))); return; }
      onSent();
    } catch { setNote(t('friends.error')); } finally { setBusy(false); }
  }

  return (
    <>
      <h2 class="ph2" id="pchal-title">{t('challenge.modal_title', { name: friend.displayName })}</h2>
      <form ref={first} class="pchal__form" noValidate onSubmit={submit}>
        <div class="prow pchal__who"><Avatar url={friend.avatarUrl ?? null} name={friend.displayName} small /><div class="prow__body"><div class="prow__t">{friend.displayName}</div></div></div>
        <Seg name="mode" label={t('modal.mode')} options={[['rated', t('room.mode_rated')], ['friendly', t('room.mode_friendly')]]} value={mode} onChange={setMode} />
        <Seg name="board" label={t('modal.board_size')} options={BOARD_SIZES.map((n) => [String(n), `${n}×${n}`])} value={String(board)} onChange={(v) => setBoard(Number(v))} />
        <Seg name="rule" label={t('modal.win_rule')} options={RULES.map((r) => [r, t(`rule.${r}`)])} value={rule}
          onChange={(v) => { setRule(v); if (v === 'renju') setBoard(15); }} />
        <Seg name="open" label={t('modal.opening')} options={[['none', t('rule.none')], ['swap2', 'Swap2'], ...OPENINGS.map((o): [string, string] => [o, t(`rule.opening_${o}`)])]}
          value={open} onChange={setOpening} disabled={renju15 ? [] : OPENINGS} />
        <div class="pchal__row">
          <span class="pchal__label">{t('modal.special_rules')}</span>
          <div class="pchal__seg">
            <label class="pchal__check"><input type="checkbox" checked={!plain && wall} disabled={plain} onChange={(e) => setWall(e.currentTarget.checked)} /><span>{t('modal.rule_wall')}</span></label>
            <label class="pchal__check"><input type="checkbox" checked={!plain && portal} disabled={plain} onChange={(e) => setPortal(e.currentTarget.checked)} /><span>{t('modal.rule_portal')}</span></label>
          </div>
        </div>
        <Seg name="timer" label={t('modal.timer_mode')} options={TIMER_MODES.map(([v, k]) => [v, t(k)])} value={timer} onChange={setTimer} />
        <div class="pchal__row pchal__pair">
          <Num label={t('modal.time_label')} value={secs} min={5} max={3600} step={5} onInput={setSecs} />
          <Num label={t('modal.time_plus')} value={timer === 'blitz' ? inc : 0} min={0} max={600} step={1} onInput={setInc} disabled={timer !== 'blitz'} />
        </div>
        <Seg name="games" label={t('challenge.games')}
          options={[...GAMES.map((n): [string, string] => [String(n), n === 1 ? t('challenge.one_game') : t('challenge.best_of', { n })]), ['custom', t('challenge.custom')]]}
          value={games} onChange={setGames} />
        <Num label={t('challenge.custom_n')} value={custom} min={1} max={MAX_GAMES} step={1} onInput={setCustom} unit={false} hidden={games !== 'custom'} />
        <Seg name="stake" label={t('challenge.stake')} options={[['none', t('rule.none')], ['swap', t('challenge.stake_swap')]]} value={stakeNow} onChange={setStake} disabled={rated ? [] : ['swap']} />
        <p class="pnote pchal__hint" hidden={stakeNow !== 'swap'}>{t('challenge.stake_hint')}</p>
        <p class="pnote pchal__status" role="status">{note}</p>
        <div class="pform__row pcrop__actions">
          {onBack && <button type="button" class="pbtn pbtn--ghost" onClick={onBack}>{t('challenge.back')}</button>}
          <button type="button" class="pbtn pbtn--ghost" onClick={onCancel}>{t('modal.btn_cancel')}</button>
          <button type="submit" class="pbtn pbtn--primary" disabled={busy} data-testid="challenge-send">{t('challenge.send')}</button>
        </div>
      </form>
    </>
  );
}

/** onSent gets the opponent's display name (null when not known). Escape closes; focus returns to the opener. */
export function ChallengeDialog({ to, initialRule, onSent, onClose }: { initialRule?: string; to?: ChallengeTarget; onSent: (name: string | null) => void; onClose: () => void }) {
  const [friend, setFriend] = useState<ChallengeTarget | null>(to ?? null);
  const prevFocus = useRef<Element | null>(document.activeElement);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); onClose(); } };
    document.addEventListener('keydown', onKey, true);
    const back = prevFocus.current as HTMLElement | null;
    return () => { document.removeEventListener('keydown', onKey, true); back?.focus?.(); };
  }, [onClose]);
  // On <body>, as v1 appends it: inside the page, page rules such as profile.css `.pf-acts .pnote` restyle it.
  return createPortal(
    <div class="pcrop pchal" data-testid="challenge-dialog" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div class="pcrop__dlg pchal__dlg" role="dialog" aria-modal="true" aria-labelledby="pchal-title">
        {friend
          ? <Settings key={friend.username} friend={friend} initialRule={initialRule} onBack={to ? undefined : () => setFriend(null)} onCancel={onClose}
              onSent={() => { onClose(); onSent(friend.displayName); }} />
          : <Picker onPick={setFriend} onCancel={onClose} />}
      </div>
    </div>,
    document.body,
  );
}
