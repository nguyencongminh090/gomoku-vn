/**
 * puzzles_play.tsx — /puzzle/<id>: solve one puzzle (F595, parity with client/puzzle.html + puzzle.js).
 *
 * View-only board while solving (answers entered via coordinates, H8 or 122). Once solved or out of tries,
 * the board unlocks for free study with alternating stones and reset-to-initial. Imperative BoardRenderer
 * cleans up click handlers, coordinate listeners, and resize listener on unmount or puzzle switch.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../i18n';
import {
  Coords,
  isMemberUser,
  puzzleApiError,
  PuzzleBoard,
  type PuzzleAttempt,
  type PuzzleAttemptsResponse,
  type PuzzleDetail,
  type PuzzleSolveResponse,
  type PuzzleSolver,
  type PuzzleSolversResponse,
  type PuzzleStone,
} from '../puzzle-kit';
import { profilePath, puzzlePath, route } from '../router';
import { me } from '../socket';
import type { BoardApi, Cell, Color } from '../types';
import { Avatar, Icon, Link } from '../ui';
import { SeedSummary } from '../seed';
import { BoardRenderer } from '../v1';

interface ResultBanner {
  kind: 'right' | 'wrong';
  text: string;
  withCheck?: boolean;
}

function nextStudyColor(stones: PuzzleStone[]): Color {
  const b = stones.filter((s) => s.color === 'BLACK').length;
  return b > stones.length - b ? 'WHITE' : 'BLACK';
}

export default function PuzzlesPlay() {
  const puzzleId = route.value.query.get('id') ?? '';
  const cachedUser = me.value;

  const [puzzle, setPuzzle] = useState<PuzzleDetail | null>(null);
  const [error, setError] = useState('');
  const [member, setMember] = useState<boolean>(() => isMemberUser(cachedUser));
  const [moves, setMoves] = useState<Cell[]>([]);
  const [inputText, setInputText] = useState('');
  const [study, setStudy] = useState<PuzzleStone[]>([]);
  const [solved, setSolved] = useState(false);
  const [attemptsLeft, setAttemptsLeft] = useState<number | null>(null);
  const [attemptsUsed, setAttemptsUsed] = useState<number | null>(null);
  const [result, setResult] = useState<ResultBanner | null>(null);
  const [showLogin, setShowLogin] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [history, setHistory] = useState<PuzzleAttempt[]>([]);
  const [solvers, setSolvers] = useState<PuzzleSolversResponse | null>(null);

  const boardHostRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<BoardApi | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const mountedRef = useRef(true);
  const puzzleIdRef = useRef(puzzleId);
  puzzleIdRef.current = puzzleId;

  const exploring = solved || attemptsLeft === 0;

  // Keep latest click handler state in refs so BoardRenderer callback never goes stale.
  const stateRef = useRef({ puzzle, moves, study, exploring });
  stateRef.current = { puzzle, moves, study, exploring };

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const loadSolvers = async (id: string, signal?: AbortSignal) => {
    try {
      const res = await fetch(`/api/puzzles/${encodeURIComponent(id)}/solvers`, { credentials: 'same-origin', signal });
      if (!res.ok) return;
      const data = await res.json() as PuzzleSolversResponse;
      if (mountedRef.current && puzzleIdRef.current === id) setSolvers(data);
    } catch { /* optional panel */ }
  };

  const loadHistory = async (id: string, isMem: boolean, signal?: AbortSignal) => {
    if (!isMem) return;
    try {
      const res = await fetch(`/api/puzzles/${encodeURIComponent(id)}/attempts`, { credentials: 'same-origin', signal });
      if (!res.ok) return;
      const data = await res.json() as PuzzleAttemptsResponse;
      if (!mountedRef.current || puzzleIdRef.current !== id) return;
      if (data.attemptsLeft !== undefined) setAttemptsLeft(data.attemptsLeft);
      if (typeof data.attemptsUsed === 'number') setAttemptsUsed(data.attemptsUsed);
      setHistory(data.attempts ?? []);
    } catch { /* optional panel */ }
  };

  // Fetch puzzle details, member status, solvers, and attempt history on puzzleId change.
  useEffect(() => {
    setPuzzle(null);
    setError('');
    setMoves([]);
    setInputText('');
    setStudy([]);
    setSolved(false);
    setAttemptsLeft(null);
    setAttemptsUsed(null);
    setResult(null);
    setShowLogin(false);
    setSubmitting(false);
    setHistory([]);
    setSolvers(null);

    if (!puzzleId) {
      setError(t('err.puzzle_not_found'));
      return undefined;
    }

    const ac = new AbortController();
    const prevTitle = document.title;

    (async () => {
      try {
        const res = await fetch(`/api/puzzles/${encodeURIComponent(puzzleId)}`, {
          credentials: 'same-origin',
          signal: ac.signal,
        });
        const data = await res.json().catch(() => ({})) as { puzzle?: PuzzleDetail; code?: string };
        if (!res.ok || !data.puzzle) {
          if (!ac.signal.aborted) setError(puzzleApiError(data, t('puzzles.error'), t));
          return;
        }
        const p = data.puzzle;

        let isMem = isMemberUser(cachedUser);
        if (!cachedUser) {
          try {
            const meRes = await fetch('/api/rankings/me', { credentials: 'same-origin', signal: ac.signal });
            if (meRes.ok) {
              const m = await meRes.json().catch(() => ({})) as { userId?: string };
              isMem = !!m.userId && !String(m.userId).startsWith('guest_');
            }
          } catch { isMem = false; }
        }
        if (ac.signal.aborted) return;

        const isSolved = !!p.solved;
        setMember(isMem);
        setPuzzle(p);
        setSolved(isSolved);
        setAttemptsLeft(p.attemptsLeft === undefined ? null : p.attemptsLeft);
        setAttemptsUsed(typeof p.attemptsUsed === 'number' ? p.attemptsUsed : null);
        setShowLogin(!isMem && !isSolved);
        if (isSolved) {
          setResult({ kind: 'right', text: t('puzzles.already_solved') });
        }
        document.title = t('seo.title_puzzle', { name: PuzzleBoard.name(p) });

        void loadSolvers(p.id, ac.signal);
        void loadHistory(p.id, isMem, ac.signal);
      } catch {
        if (!ac.signal.aborted) setError(t('puzzles.error'));
      }
    })();

    return () => {
      ac.abort();
      document.title = prevTitle;
    };
  }, [puzzleId, cachedUser?.userId, cachedUser?.isGuest]);

  const handleBoardClick = (c: Cell) => {
    const cur = stateRef.current;
    if (!cur.puzzle || !cur.exploring) return;
    const allStones: PuzzleStone[] = [
      ...cur.puzzle.stones,
      ...cur.moves.map((m) => ({ x: m.x, y: m.y, color: cur.puzzle!.toMove })),
      ...cur.study,
    ];
    const blocked: Cell[] = [
      ...(cur.puzzle.walls ?? []),
      ...(cur.puzzle.portals ?? []).flatMap((p) => [p.a, p.b]),
    ];
    if (allStones.some((s) => s.x === c.x && s.y === c.y) || blocked.some((s) => s.x === c.x && s.y === c.y)) return;
    const color = nextStudyColor(allStones);
    setStudy((prev) => [...prev, { x: c.x, y: c.y, color }]);
  };

  const clickRef = useRef(handleBoardClick);
  clickRef.current = handleBoardClick;

  // Imperative BoardRenderer mount + full cleanup on unmount or puzzle switch.
  useEffect(() => {
    const host = boardHostRef.current;
    if (!puzzle || !host) return undefined;

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.id = 'pz-canvas';
    host.replaceChildren(svg);

    const b = new BoardRenderer(svg, {
      boardSize: puzzle.boardSize,
      clickMode: 'single',
      onCellClick: (x: number, y: number) => clickRef.current({ x, y }),
    });
    boardRef.current = b;

    const pushState = () => {
      const cur = stateRef.current;
      if (!cur.puzzle) return;
      const allStones: PuzzleStone[] = [
        ...cur.puzzle.stones,
        ...cur.moves.map((m) => ({ x: m.x, y: m.y, color: cur.puzzle!.toMove })),
        ...cur.study,
      ];
      const st = PuzzleBoard.state(cur.puzzle.boardSize, allStones, cur.puzzle.toMove, [], {
        interactive: cur.exploring,
        walls: cur.puzzle.walls,
        portals: cur.puzzle.portals,
        myColor: cur.exploring ? nextStudyColor(allStones) : cur.puzzle.toMove,
      });
      const last = cur.study.length ? cur.study[cur.study.length - 1] : cur.moves[cur.moves.length - 1];
      st.lastMove = last ? { x: last.x, y: last.y } : null;
      b.setState(st);
    };

    const onResize = () => { b.resize(); pushState(); };
    window.addEventListener('resize', onResize);
    const raf = requestAnimationFrame(() => { b.resize(); pushState(); });

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      b.destroy?.();
      host.replaceChildren();
      if (boardRef.current === b) boardRef.current = null;
    };
  }, [puzzle?.id, puzzle?.boardSize]);

  // Repaint board imperatively when moves, study stones, or unlock state change.
  useEffect(() => {
    const b = boardRef.current;
    if (!puzzle || !b) return;
    const allStones: PuzzleStone[] = [
      ...puzzle.stones,
      ...moves.map((m) => ({ x: m.x, y: m.y, color: puzzle.toMove })),
      ...study,
    ];
    const st = PuzzleBoard.state(puzzle.boardSize, allStones, puzzle.toMove, [], {
      interactive: exploring,
      walls: puzzle.walls,
      portals: puzzle.portals,
      myColor: exploring ? nextStudyColor(allStones) : puzzle.toMove,
    });
    const last = study.length ? study[study.length - 1] : moves[moves.length - 1];
    st.lastMove = last ? { x: last.x, y: last.y } : null;
    b.setState(st);
  }, [puzzle, moves, study, exploring]);

  const applyTyped = (): Cell[] | null => {
    if (!puzzle) return null;
    const text = (inputRef.current ? inputRef.current.value : inputText).trim();
    if (!text) {
      setMoves([]);
      setResult(null);
      return [];
    }
    const cells = Coords.parseList(text, puzzle.boardSize);
    const blocked: Cell[] = [
      ...(puzzle.walls ?? []),
      ...(puzzle.portals ?? []).flatMap((p) => [p.a, p.b]),
    ];
    const occupied = (c: Cell) =>
      puzzle.stones.some((s) => s.x === c.x && s.y === c.y) || blocked.some((s) => s.x === c.x && s.y === c.y);
    const distinct = !!cells && new Set(cells.map((c) => `${c.x},${c.y}`)).size === cells.length;
    if (!cells || !distinct || cells.some(occupied) || (puzzle.mode === 'final_move' && cells.length !== 1)) {
      setResult({ kind: 'wrong', text: t('err.puzzle_moves_invalid') });
      return null;
    }
    setMoves(cells);
    setInputText(cells.map((m) => Coords.label(m.x, m.y, puzzle.boardSize)).join(', '));
    setResult(null);
    return cells;
  };

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    if (!puzzle || exploring || submitting) return;
    const cells = applyTyped();
    if (!cells || !cells.length) return;
    if (!member) {
      setShowLogin(true);
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`/api/puzzles/${encodeURIComponent(puzzle.id)}/solve`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ moves: cells.map((m) => Coords.label(m.x, m.y, puzzle.boardSize)) }),
      });
      const data = await res.json().catch(() => ({})) as PuzzleSolveResponse;
      if (!mountedRef.current || puzzleIdRef.current !== puzzleId) return;
      if (!res.ok) {
        setResult({
          kind: 'wrong',
          text: data.code === 'PUZZLE_ATTEMPTS_EXCEEDED' ? t('puzzles.attempts_none') : puzzleApiError(data, t('puzzles.error'), t),
        });
        if (data.code === 'PUZZLE_ATTEMPTS_EXCEEDED') setAttemptsLeft(0);
        else if (data.attemptsLeft !== undefined) setAttemptsLeft(data.attemptsLeft);
        if (typeof data.attemptsUsed === 'number') setAttemptsUsed(data.attemptsUsed);
      } else if (data.correct) {
        setSolved(true);
        setResult({ kind: 'right', text: t('puzzles.correct'), withCheck: true });
        if (data.attemptsLeft !== undefined) setAttemptsLeft(data.attemptsLeft);
        if (typeof data.attemptsUsed === 'number') setAttemptsUsed(data.attemptsUsed);
      } else {
        setResult({ kind: 'wrong', text: t('puzzles.wrong') });
        if (data.attemptsLeft !== undefined) setAttemptsLeft(data.attemptsLeft);
        if (typeof data.attemptsUsed === 'number') setAttemptsUsed(data.attemptsUsed);
      }
      void loadHistory(puzzle.id, member);
      void loadSolvers(puzzle.id);
    } catch {
      if (mountedRef.current) setResult({ kind: 'wrong', text: t('puzzles.error') });
    } finally {
      if (mountedRef.current) setSubmitting(false);
    }
  };

  const handleClear = () => {
    setMoves([]);
    setInputText('');
    setResult(null);
  };

  const handleReset = () => {
    setStudy([]);
    setMoves([]);
    setInputText('');
  };

  const pos = puzzle?.position;

  return (
    <div class="pz-page">
      <main class="papp" role="main">
        <p class="pz-back">
          <Link to="/puzzles" class="mback">
            <Icon name="ph-regular-arrow-left" />
            <span>{t('puzzles.back')}</span>
          </Link>
        </p>

        <div id="pz-error" class="pnote" hidden={!error}>{error}</div>
        {!puzzle && <SeedSummary />}

        {puzzle && (
          <div id="pz-view" class={`pz-solve${exploring ? ' is-open' : ''}`}>
            <div ref={boardHostRef} class="pz-solve__board" />

            <div class="pz-solve__side pz-panel">
              <header>
                {pos && (
                  <p id="pz-position" class="pz-eyebrow">
                    {t('puzzles.position', { n: pos.index, m: pos.total, level: t(`puzzles.level_${puzzle.level}`) })}
                  </p>
                )}
                <h1 id="pz-title" class="pz-title">{PuzzleBoard.name(puzzle)}</h1>
                <div id="pz-meta" class="pz-meta pz-row">
                  <span class={`pz-tag pz-tag--lv-${puzzle.level}`}>{t(`puzzles.level_${puzzle.level}`)}</span>
                  <span class="pz-tag">{t(`puzzles.rule_${puzzle.rule}`)}</span>
                  <span class="pz-tag">{`${puzzle.boardSize}×${puzzle.boardSize}`}</span>
                  {(puzzle.tags ?? []).map((tg) => <span key={tg} class="pz-tag">{t(`puzzles.tag_${tg}`)}</span>)}
                  {puzzle.author && <small class="pz-help">{t('puzzles.by', { name: puzzle.author.displayName })}</small>}
                </div>
              </header>

              <ol class="pz-steps">
                <li id="pz-step-read" class="pz-step is-done">
                  <div class="pz-stack">
                    <h2 class="pz-step__h">{t('puzzles.step_read')}</h2>
                    <p id="pz-prompt" class="pz-prompt">{puzzle.prompt ?? ''}</p>
                    <p id="pz-turn" class="pz-turn">
                      <span class={`pz-dot pz-dot--${puzzle.toMove}`} aria-hidden="true" />
                      {t(puzzle.toMove === 'BLACK' ? 'puzzles.black_to_move' : 'puzzles.white_to_move')}
                    </p>
                  </div>
                </li>

                <li id="pz-step-answer" class={`pz-step${exploring ? ' is-done' : ' is-on'}`}>
                  <div class="pz-stack">
                    <h2 class="pz-step__h">{t('puzzles.step_answer')}</h2>
                    <p id="pz-lock" class="pz-lock" hidden={exploring}>
                      <Icon name="ph-regular-lock" />
                      <span>{t('puzzles.board_locked')}</span>
                    </p>
                    <div id="pz-moves" class="pz-moves pz-row" aria-live="polite">
                      {moves.length === 0
                        ? <span class="pz-help">{t('puzzles.no_moves')}</span>
                        : moves.map((m, i) => (
                          <span key={`${m.x},${m.y}-${i}`} class="pz-tag">
                            {`${i + 1}. ${Coords.label(m.x, m.y, puzzle.boardSize)}`}
                          </span>
                        ))}
                    </div>
                    <form id="pz-form" class="pz-form" autocomplete="off" hidden={exploring} onSubmit={handleSubmit}>
                      <label class="pz-label" for="pz-input" id="pz-input-label">
                        {t(puzzle.mode === 'final_move' ? 'puzzles.enter_final' : 'puzzles.enter_sequence')}
                      </label>
                      <input
                        ref={inputRef}
                        id="pz-input"
                        type="text"
                        maxLength={200}
                        spellcheck={false}
                        placeholder={t('puzzles.input_ph')}
                        value={inputText}
                        onInput={(e) => setInputText(e.currentTarget.value)}
                      />
                      <div class="pactions">
                        <button type="submit" id="pz-submit" class="mbtn mbtn--primary" disabled={exploring || submitting}>
                          <Icon name="ph-regular-check-circle" />
                          <span>{t('puzzles.check')}</span>
                        </button>
                        <button
                          type="button"
                          id="pz-clear"
                          class="mtbtn mtbtn--danger"
                          disabled={exploring || (!moves.length && !inputText.trim())}
                          onClick={handleClear}
                        >{t('puzzles.clear')}</button>
                      </div>
                    </form>
                    <p id="pz-attempts" class="pz-help" hidden={!member || solved || attemptsLeft === null}>
                      {member && !solved && attemptsLeft !== null
                        ? t(attemptsLeft ? 'puzzles.attempts_left' : 'puzzles.attempts_none', { n: attemptsLeft })
                        : ''}
                    </p>
                    <p
                      id="pz-result"
                      class={`pz-result${result ? (result.kind === 'right' ? ' is-right' : ' is-wrong') : ''}`}
                      role="status"
                      hidden={!result}
                    >
                      {result?.withCheck && <Icon name="ph-regular-check-circle" />}
                      {result?.text ?? ''}
                    </p>
                    <p id="pz-login" class="pnote" hidden={!showLogin}>{t('puzzles.login_needed')}</p>
                  </div>
                </li>

                <li id="pz-step-explore" class={`pz-step${exploring ? ' is-on' : ''}`}>
                  <div class="pz-stack">
                    <h2 class="pz-step__h">{t('puzzles.step_explore')}</h2>
                    <p id="pz-explore-locked" class="pz-help" hidden={exploring}>{t('puzzles.step_explore_locked')}</p>
                    <p id="pz-explore-note" class="pz-help" hidden={!exploring}>{t('puzzles.explore_note')}</p>
                    <div class="pactions">
                      <div id="pz-next" class="pactions" hidden={!solved}>
                        <Link
                          id="pz-next-link"
                          to={pos?.nextId ? puzzlePath(pos.nextId) : '/puzzles'}
                          class="mbtn mbtn--primary"
                        >{pos?.nextId ? t('puzzles.next') : t('puzzles.more')}</Link>
                      </div>
                      <button
                        type="button"
                        id="pz-reset"
                        class="mtbtn"
                        hidden={!exploring}
                        disabled={!study.length && !moves.length}
                        onClick={handleReset}
                      >
                        <Icon name="ph-regular-arrow-counter-clockwise" />
                        <span>{t('puzzles.reset_board')}</span>
                      </button>
                    </div>
                  </div>
                </li>
              </ol>

              <div class="pz-stats">
                <div id="pz-stat-tries" class="pz-stat" hidden={!member || attemptsUsed === null}>
                  <b id="pz-tries-n">{attemptsUsed === null ? '' : String(attemptsUsed)}</b>
                  <span>{t('puzzles.stat_tries')}</span>
                </div>
                <div id="pz-stat-solvers" class="pz-stat" hidden={!solvers}>
                  <b id="pz-solvers-n">{solvers ? String(solvers.total) : ''}</b>
                  <span>{t('puzzles.stat_solvers')}</span>
                </div>
              </div>

              <section id="pz-history" hidden={!history.length}>
                <h2 class="small">{t('puzzles.my_attempts')}</h2>
                <div id="pz-history-list" class="pz-moves pz-row">
                  {history.map((a, idx) => (
                    <span key={idx} class={`pz-tag ${a.correct ? 'pz-tag--ok' : 'pz-tag--rejected'}`}>
                      {`${a.moves.map((m) => Coords.label(m.x, m.y, puzzle.boardSize)).join(', ')} `}
                      <b>{t(a.correct ? 'puzzles.attempt_right' : 'puzzles.attempt_wrong')}</b>
                    </span>
                  ))}
                </div>
              </section>

              <section id="pz-solvers" hidden={!solvers}>
                <h2 class="small" id="pz-solvers-h">{solvers ? t('puzzles.solvers_h', { n: solvers.total }) : ''}</h2>
                <div id="pz-solvers-list">
                  {solvers && (solvers.solvers.length === 0
                    ? <span class="muted small">{t('puzzles.solvers_none')}</span>
                    : solvers.solvers.map((s: PuzzleSolver) => (
                      <div key={s.username} class="prow">
                        <Avatar url={s.avatarUrl} name={s.displayName} small />
                        <Link to={profilePath(s.username)} class="prow__link">{s.displayName}</Link>
                        <span class="muted small">{t('puzzles.solver_tries', { n: s.tries })}</span>
                      </div>
                    )))}
                </div>
              </section>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
