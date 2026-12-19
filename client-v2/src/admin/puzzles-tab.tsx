/** puzzles-tab.tsx — "Duyệt puzzle" tab (perm puzzle.review), parity with client/js/puzzles-review.js. */
import { useEffect, useRef, useState } from 'preact/hooks';
import PuzzleBoardModule from '@shared/js/puzzle-board.js';
import CoordsModule from '@shared/js/coords.js';
import { t } from '../i18n';
import { confirmDialog } from '../confirm-dialog';
import { BoardRenderer } from '../v1';
import type { BoardApi, Cell } from '../types';
import { adminApiError, adminFetch } from './shared';
import { Button } from '../ui';

const PuzzleBoard = PuzzleBoardModule as unknown as {
  state(size: number, stones: unknown[], toMove: string, extra: Cell[], opts?: object): object;
  name(p: { title: string; number?: number | null }): string;
};
const Coords = CoordsModule as unknown as {
  label(x: number, y: number, size: number): string;
};

const LEVELS = ['easy', 'medium', 'hard', 'expert'] as const;

interface Verdict { status: 'verified' | 'breaks' | 'unchecked'; step?: number; reason?: string }
interface ReviewPuzzle {
  id: string;
  title: string;
  number?: number | null;
  prompt?: string;
  rule: string;
  mode: string;
  level: string;
  boardSize: number;
  toMove: string;
  stones: Array<{ x: number; y: number; color: string }>;
  tags: string[];
  author?: { displayName: string } | null;
  duplicates?: number;
  answers: Cell[][];
  verification?: Verdict[];
}
interface RenameItem {
  puzzleId: string;
  oldTitle: string;
  newTitle: string;
  number?: number | null;
  by: { displayName: string };
  createdAt: string;
}

function verdictText(v: Verdict | undefined): string | null {
  if (!v) return null;
  if (v.status === 'verified') return t('puzzles.rv_v_verified', { n: v.step ?? 0 });
  if (v.status === 'breaks') return t(`puzzles.rv_v_breaks_${v.reason ?? ''}`, { n: v.step ?? 0 });
  return t('puzzles.rv_v_unchecked');
}

const isFlagged = (p: ReviewPuzzle) => (p.verification || []).some((v) => v.status === 'breaks');

export function PuzzlesTab({ onCount }: { onCount?: (n: number) => void }) {
  const [queue, setQueue] = useState<ReviewPuzzle[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [errMsg, setErrMsg] = useState('');
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [previewLine, setPreviewLine] = useState<Cell[]>([]);
  const [level, setLevel] = useState('easy');
  const [note, setNote] = useState('');
  const [result, setResult] = useState<{ msg: string; good: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [renames, setRenames] = useState<RenameItem[]>([]);
  const [renameTotal, setRenameTotal] = useState(0);

  const boardHostRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<BoardApi | null>(null);
  // Open puzzles on every page (#649); `queue` holds only the loaded page.
  const totalRef = useRef(0);
  const current = queue.find((p) => p.id === currentId) ?? null;

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await adminFetch<{ puzzles?: ReviewPuzzle[]; pagination?: { total: number }; code?: string; error?: string }>('GET', '/api/puzzles/review');
        if (!alive) return;
        if (!res.ok) {
          setErrMsg(res.status === 401 ? t('puzzles.login_to_submit') : adminApiError(res.data, 'puzzles.error'));
          return;
        }
        const list = res.data.puzzles ?? [];
        setQueue(list);
        totalRef.current = res.data.pagination?.total ?? list.length;
        onCount?.(totalRef.current);
        if (list.length) {
          setCurrentId(list[0]!.id);
          setLevel(list[0]!.level);
        }
        setLoaded(true);
      } catch {
        if (alive) setErrMsg(t('puzzles.error'));
        return;
      }
      try {
        const r = await adminFetch<{ renames?: RenameItem[]; pagination?: { total: number } }>('GET', '/api/puzzles/renames');
        if (!alive || !r.ok) return;
        setRenames(r.data.renames ?? []);
        setRenameTotal(r.data.pagination?.total ?? 0);
      } catch { /* secondary log */ }
    })();
    return () => { alive = false; };
  }, []);

  // Imperative BoardRenderer mount (same pattern as replay.tsx).
  useEffect(() => {
    const host = boardHostRef.current;
    if (!host || !current) return undefined;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.id = 'rv-canvas';
    host.replaceChildren(svg);
    const b = new BoardRenderer(svg, { boardSize: current.boardSize, clickMode: 'single' });
    boardRef.current = b;
    const drawNow = () => {
      (b as any).boardSize = current.boardSize;
      b.resize();
      b.setState(PuzzleBoard.state(current.boardSize, current.stones, current.toMove, previewLine, { interactive: false }));
    };
    const raf = requestAnimationFrame(drawNow);
    const onResize = () => drawNow();
    window.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      b.destroy?.();
      host.replaceChildren();
      if (boardRef.current === b) boardRef.current = null;
    };
  }, [current?.id]);

  // Redraw when previewLine changes without re-creating BoardRenderer.
  useEffect(() => {
    const b = boardRef.current;
    if (!b || !current) return;
    b.setState(PuzzleBoard.state(current.boardSize, current.stones, current.toMove, previewLine, { interactive: false }));
  }, [previewLine]);

  function selectPuzzle(p: ReviewPuzzle) {
    setCurrentId(p.id);
    setPreviewLine([]);
    setLevel(p.level);
    setNote('');
    setResult(null);
  }

  function advanceAfterRemove(removedId: string) {
    totalRef.current = Math.max(0, totalRef.current - 1);
    onCount?.(totalRef.current);
    setQueue((prev) => {
      const next = prev.filter((p) => p.id !== removedId);
      if (next.length) {
        setCurrentId(next[0]!.id);
        setLevel(next[0]!.level);
      } else {
        setCurrentId(null);
      }
      return next;
    });
    setPreviewLine([]);
    setNote('');
    setResult(null);
  }

  async function decide(decision: 'approve' | 'reject') {
    if (!current || busy) return;
    const trimmed = note.trim();
    if (decision === 'reject' && !trimmed) {
      setResult({ msg: t('puzzles.rv_note_required'), good: false });
      return;
    }
    setBusy(true);
    try {
      const res = await adminFetch('POST', `/api/puzzles/${encodeURIComponent(current.id)}/review`, {
        decision, level, note: trimmed,
      });
      if (!res.ok) { setResult({ msg: adminApiError(res.data, 'puzzles.error'), good: false }); return; }
      advanceAfterRemove(current.id);
    } catch {
      setResult({ msg: t('puzzles.error'), good: false });
    } finally {
      setBusy(false);
    }
  }

  async function removePuzzle() {
    if (!current || busy) return;
    if (!(await confirmDialog({ message: t('puzzles.delete_confirm', { title: current.title }), danger: true }))) return;
    setBusy(true);
    try {
      const res = await adminFetch('DELETE', `/api/puzzles/${encodeURIComponent(current.id)}`);
      if (!res.ok && res.status !== 404) {
        setResult({ msg: adminApiError(res.data, 'puzzles.delete_error'), good: false });
        return;
      }
      advanceAfterRemove(current.id);
    } catch {
      setResult({ msg: t('puzzles.delete_error'), good: false });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="adm-puzzles" role="tabpanel" data-testid="adm-puzzles">
      {loaded && <p id="rv-total" class="muted small">{t('puzzles.rv_pending', { n: queue.length })}</p>}
      {errMsg && <p id="rv-msg" class="pnote" role="alert">{errMsg}</p>}
      {loaded && !errMsg && !queue.length && <p id="rv-msg" class="pnote">{t('puzzles.rv_empty')}</p>}
      {loaded && !errMsg && (
        <div id="rv-view" class="pz-review">
          <div id="rv-list" class="prows prows--tickets">
            {queue.map((p) => (
              <button
                key={p.id}
                type="button"
                class={`prow pz-rv-row${current?.id === p.id ? ' is-active' : ''}`}
                onClick={() => selectPuzzle(p)}
              >
                <b>{PuzzleBoard.name(p)}</b>
                <span class="pbadge">{t(`puzzles.level_${p.level}`)}</span>
                {!!p.duplicates && <span class="pbadge pz-dup">{t('puzzles.rv_dup_badge', { n: p.duplicates })}</span>}
                {isFlagged(p) && <span class="pbadge pz-dup">{t('puzzles.rv_v_flag_badge')}</span>}
              </button>
            ))}
          </div>
          {current && (
            <div id="rv-detail" class="pz-solve">
              <div class="pz-solve__board ppanel" ref={boardHostRef} />
              <div class="pz-solve__side ppanel">
                <h2 id="rv-title" class="pz-title">{PuzzleBoard.name(current)}</h2>
                <div id="rv-meta" class="pz-meta">
                  <span class="muted small">{t(`puzzles.rule_${current.rule}`)} · {current.boardSize}×{current.boardSize} · {t(`puzzles.mode_${current.mode}`)}</span>
                  {current.tags.map((tg) => <span key={tg} class="pbadge">{t(`puzzles.tag_${tg}`)}</span>)}
                  <small class="muted">{t('puzzles.by', { name: current.author ? current.author.displayName : '?' })}</small>
                </div>
                <p id="rv-prompt" class="pz-prompt">{current.prompt || ''}</p>
                {!!current.duplicates && <p id="rv-dup" class="pnote">{t('puzzles.rv_duplicates', { n: current.duplicates })}</p>}
                <p class="muted small">{t('puzzles.rv_answers')}</p>
                <div id="rv-answers" class="pz-moves">
                  {current.answers.map((a, i) => {
                    const v = current.verification?.[i];
                    const vt = verdictText(v);
                    return (
                      <button key={i} type="button" class="pchip" onClick={() => setPreviewLine(a)}>
                        {`${i + 1}. ${a.map((c) => Coords.label(c.x, c.y, current.boardSize)).join(', ')}`}
                        {vt && v && <small class={`pz-verdict pz-verdict--${v.status}`}>{` · ${vt}`}</small>}
                      </button>
                    );
                  })}
                </div>
                {isFlagged(current) && <p id="rv-verify" class="pnote pz-dup">{t('puzzles.rv_v_flag')}</p>}
                <form id="rv-form" class="pform" onSubmit={(e) => e.preventDefault()}>
                  <label for="rv-level">{t('puzzles.f_level')}</label>
                  <select id="rv-level" value={level} onChange={(e) => setLevel(e.currentTarget.value)}>
                    {LEVELS.map((l) => <option key={l} value={l}>{t(`puzzles.level_${l}`)}</option>)}
                  </select>
                  <label for="rv-note">{t('puzzles.rv_note')}</label>
                  <textarea id="rv-note" rows={2} maxLength={200} value={note} onInput={(e) => setNote(e.currentTarget.value)} />
                  {result && <p id="rv-result" class={`pz-result ${result.good ? 'is-right' : 'is-wrong'}`} role="status">{result.msg}</p>}
                  <div class="pactions">
                    <Button id="rv-approve" variant="primary" disabled={busy} onClick={() => void decide('approve')}>{t('puzzles.approve')}</Button>
                    <Button id="rv-reject" variant="ghost" disabled={busy} onClick={() => void decide('reject')}>{t('puzzles.reject')}</Button>
                    <Button id="rv-delete" variant="ghost" disabled={busy} onClick={() => void removePuzzle()}>{t('puzzles.delete')}</Button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}
      {renames.length > 0 && (
        <div id="rv-renames">
          <h2 class="pz-rn__h">{t('puzzles.rn_h')}</h2>
          <div id="rn-list" class="prows prows--tickets">
            {renames.map((r, i) => (
              <div key={`${r.puzzleId}-${i}`} class="prow pz-rn">
                <span class="muted pz-rn__old">{r.oldTitle}</span>
                <span class="muted">→</span>
                <a href={`/puzzle/${encodeURIComponent(r.puzzleId)}`}>{PuzzleBoard.name({ title: r.newTitle, number: r.number })}</a>
                <small class="muted">{`${t('puzzles.by', { name: r.by.displayName })} · ${new Date(r.createdAt).toLocaleString()}`}</small>
              </div>
            ))}
          </div>
          {renameTotal > renames.length && <p id="rn-more" class="muted small">{t('puzzles.rn_more', { n: renameTotal - renames.length })}</p>}
        </div>
      )}
    </section>
  );
}
