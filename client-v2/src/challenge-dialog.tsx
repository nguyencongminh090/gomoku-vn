/**
 * challenge-dialog.tsx — "Thách đấu" from a profile or the Social page (POST /api/challenges, as v1's challenge-modal.js).
 * Rule, board, clock, rated/friendly and number of games; the server re-validates and its message is shown as-is.
 * Not here yet: Swap2 / wall / portal / Renju openings and the Elo stake (the lobby's quick challenge has the same cut).
 */
import '@v1/css/components.css';
import './modal.css';
import { useEffect, useState } from 'preact/hooks';
import { serverMessage, t } from './i18n';
import type { Coded } from './types';

export interface ChallengeTarget { username: string; displayName: string }
const RULES = ['freestyle', 'standard', 'caro', 'renju'] as const;
const BOARDS = [15, 17, 19, 20];
const GAMES = [1, 3, 5];

export function ChallengeDialog({ to, onSent, onClose }: { to?: ChallengeTarget; onSent: (name: string) => void; onClose: () => void }) {
  const [friends, setFriends] = useState<ChallengeTarget[]>([]);
  const [target, setTarget] = useState<string>(to?.username ?? '');
  const [rule, setRule] = useState<string>('freestyle');
  const [board, setBoard] = useState(17);
  const [ranked, setRanked] = useState(true);
  const [timerMode, setTimerMode] = useState('per_move');
  const [seconds, setSeconds] = useState(60);
  const [inc, setInc] = useState(0);
  const [games, setGames] = useState(1);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (to) return;
    const ac = new AbortController();
    fetch('/api/friends', { credentials: 'same-origin', signal: ac.signal })
      .then((r) => (r.ok ? r.json() : { friends: [] }))
      .then((d: { friends?: ChallengeTarget[] }) => setFriends(d.friends ?? []))
      .catch(() => {});
    return () => ac.abort();
  }, [to]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function submit(e: Event) {
    e.preventDefault();
    if (busy) return;
    if (!target) { setErr(t('challenge.pick_title')); return; }
    setBusy(true);
    setErr('');
    try {
      const res = await fetch('/api/challenges', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: target,
          settings: {
            boardSize: board, winningRule: rule, ranked, ruleSwap2: false, ruleWall: false, rulePortal: false,
            timerMode, timerSeconds: seconds, timerIncrementSeconds: timerMode === 'blitz' ? inc : 0,
          },
          games, stake: 'none',
        }),
      });
      const body = await res.json().catch(() => ({})) as Coded;
      if (!res.ok) { setErr(serverMessage(body) || t('friends.error')); return; }
      onSent(to?.displayName ?? friends.find((f) => f.username === target)?.displayName ?? target);
      onClose();
    } catch { setErr(t('friends.error')); } finally { setBusy(false); }
  }

  return (
    <div class="v2-modal-bg" role="dialog" aria-modal="true" aria-labelledby="v2-chd-title" data-testid="challenge-dialog"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form class="v2-modal" onSubmit={submit}>
        <div class="v2-modal__head"><h2 id="v2-chd-title">{to ? `${t('challenge.btn')} ${to.displayName}` : t('challenge.pick_title')}</h2>
          <button type="button" class="pbtn" aria-label={t('common.close_x')} onClick={onClose}>×</button></div>
        {err && <p class="v2-error" role="alert">{err}</p>}
        {!to && (
          <label class="v2-modal__field">{t('challenge.pick_title')}
            <select name="to" value={target} onChange={(e) => setTarget(e.currentTarget.value)}>
              <option value="" />
              {friends.map((f) => <option key={f.username} value={f.username}>{f.displayName}</option>)}
            </select>
          </label>
        )}
        <label class="v2-modal__field">{t('modal.win_rule')}
          <select name="rule" value={rule} onChange={(e) => setRule(e.currentTarget.value)}>
            {RULES.map((r) => <option key={r} value={r}>{t(`rankings.cat_${r}`)}</option>)}
          </select>
        </label>
        <div class="v2-modal__pair">
          <label class="v2-modal__field">{t('modal.board_size')}
            <select name="board" value={String(board)} onChange={(e) => setBoard(Number(e.currentTarget.value))}>
              {BOARDS.map((n) => <option key={n} value={n}>{n}×{n}</option>)}
            </select>
          </label>
          <label class="v2-modal__field">{t('challenge.games')}
            <select name="games" value={String(games)} onChange={(e) => setGames(Number(e.currentTarget.value))}>
              {GAMES.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        </div>
        <label class="v2-modal__check"><input type="checkbox" name="ranked" checked={ranked} onChange={(e) => setRanked(e.currentTarget.checked)} /><span>{t('challenge.rated')}</span></label>
        <label class="v2-modal__field">{t('modal.timer_mode')}
          <select name="timerMode" value={timerMode} onChange={(e) => setTimerMode(e.currentTarget.value)}>
            <option value="per_move">{t('modal.per_move')}</option>
            <option value="per_game">{t('modal.per_game')}</option>
            <option value="blitz">{t('modal.blitz')}</option>
          </select>
        </label>
        <div class="v2-modal__pair">
          <label class="v2-modal__field">{t('modal.time_label')} ({t('modal.time_unit')})
            <input type="number" min={5} max={3600} step={5} value={seconds} onInput={(e) => setSeconds(Number(e.currentTarget.value))} />
          </label>
          <label class="v2-modal__field">{t('modal.time_plus')} ({t('modal.time_unit')})
            <input type="number" min={0} max={600} value={timerMode === 'blitz' ? inc : 0} disabled={timerMode !== 'blitz'} onInput={(e) => setInc(Number(e.currentTarget.value))} />
          </label>
        </div>
        <div class="v2-modal__acts">
          <button type="button" class="pbtn" onClick={onClose}>{t('modal.btn_cancel')}</button>
          <button type="submit" class="pbtn pbtn--primary" disabled={busy} data-testid="challenge-send">{t('challenge.btn')}</button>
        </div>
      </form>
    </div>
  );
}
