/**
 * puzzles_editor.tsx — /puzzles/new & /puzzles/new?id=<id>: puzzle authoring editor (F595).
 *
 * Parity with client/puzzle-editor.html + puzzle-editor.js:
 * - Lazy-loaded chunk (never bundled into main shell).
 * - 5 board tools (AUTO alternating stones, WALL, PORTAL pairs, ERASE, ANSWER), live debounced setup text import.
 * - 3-step ARIA tablist (Setup → Info → Answers) with keyboard navigation and hidden-tab validation jump.
 * - Warns before SPA route navigation (registerNavGuard) and tab unload (beforeunload) when edits are unsaved.
 * - Cleans up BoardRenderer click handlers, coordinate transforms, timers, and resize listeners on unmount.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../i18n';
import { confirmDialog } from '../confirm-dialog';
import {
  Coords,
  isMemberUser,
  MAX_PORTALS,
  MAX_TAGS,
  PUZZLE_LEVELS,
  PUZZLE_MODES,
  PUZZLE_RULES,
  PUZZLE_SIZES,
  PUZZLE_TAGS,
  puzzleApiError,
  PuzzleBoard,
  type PuzzleDetail,
  type PuzzleLevel,
  type PuzzleMode,
  type PuzzlePortal,
  type PuzzleRule,
  type PuzzleSize,
  type PuzzleStone,
  type PuzzleTag,
} from '../puzzle-kit';
import { navigate, registerNavGuard, route } from '../router';
import { me } from '../socket';
import type { BoardApi, Cell, Color } from '../types';
import { Button, Icon, Link } from '../ui';
import { BoardRenderer } from '../v1';

type ToolId = 'AUTO' | 'WALL' | 'PORTAL' | 'ERASE' | 'ANSWER';
type StepId = 1 | 2 | 3;

const IMPORT_DEBOUNCE_MS = 300;
const TOOLS: ReadonlyArray<readonly [ToolId, string, string]> = [
  ['AUTO', 'puzzles.tool_auto', 'ph-regular-shuffle'],
  ['WALL', 'puzzles.tool_wall', 'ph-regular-circle-half'],
  ['PORTAL', 'puzzles.tool_portal', 'ph-regular-door-open'],
  ['ERASE', 'puzzles.tool_erase', 'ph-regular-eraser'],
  ['ANSWER', 'puzzles.tool_answer', 'ph-regular-target'],
];
const STEP_NEXT: Record<1 | 2, string> = {
  1: 'puzzles.step_next_info',
  2: 'puzzles.step_next_answers',
};

const cellKey = (x: number, y: number): string => `${x},${y}`;

interface BoardData {
  stones: Map<string, Color>;
  placed: string[];
  walls: Map<string, Cell>;
  portals: PuzzlePortal[];
  pendingPortal: Cell | null;
}

function emptyBoard(): BoardData {
  return { stones: new Map(), placed: [], walls: new Map(), portals: [], pendingPortal: null };
}

function cloneBoard(b: BoardData): BoardData {
  return {
    stones: new Map(b.stones),
    placed: [...b.placed],
    walls: new Map(b.walls),
    portals: b.portals.map((p) => ({ a: { ...p.a }, b: { ...p.b } })),
    pendingPortal: b.pendingPortal ? { ...b.pendingPortal } : null,
  };
}

function toStoneList(stones: Map<string, Color>): PuzzleStone[] {
  return [...stones.entries()].map(([k, color]) => {
    const [x, y] = k.split(',').map(Number);
    return { x: x!, y: y!, color };
  });
}

function impliedToMoveOf(stones: Map<string, Color>): Color | null {
  let b = 0;
  for (const c of stones.values()) if (c === 'BLACK') b += 1;
  const w = stones.size - b;
  return b === w ? 'BLACK' : b === w + 1 ? 'WHITE' : null;
}

function autoColorOf(stones: Map<string, Color>): Color {
  let b = 0;
  for (const c of stones.values()) if (c === 'BLACK') b += 1;
  return b > stones.size - b ? 'WHITE' : 'BLACK';
}

function lastPlacedOf(board: BoardData): Cell | null {
  for (let i = board.placed.length - 1; i >= 0; i--) {
    const k = board.placed[i]!;
    if (board.stones.has(k)) {
      const [x, y] = k.split(',').map(Number);
      return { x: x!, y: y! };
    }
  }
  return null;
}

function clearCellOn(b: BoardData, x: number, y: number): void {
  const k = cellKey(x, y);
  b.stones.delete(k);
  b.walls.delete(k);
  b.portals = b.portals.filter((p) => cellKey(p.a.x, p.a.y) !== k && cellKey(p.b.x, p.b.y) !== k);
  if (b.pendingPortal && cellKey(b.pendingPortal.x, b.pendingPortal.y) === k) b.pendingPortal = null;
}

export default function PuzzlesEditor() {
  const editIdParam = route.value.query.get('id') ?? '';
  const member = isMemberUser(me.value);

  const [ready, setReady] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [editStatus, setEditStatus] = useState<string>('pending');
  const [loadError, setLoadError] = useState<string>(() => (member ? '' : t('puzzles.login_to_submit')));

  const [step, setStep] = useState<StepId>(1);
  const [tool, setTool] = useState<ToolId>('AUTO');
  const [size, setSize] = useState<PuzzleSize>(15);
  const [rule, setRule] = useState<PuzzleRule>('freestyle');
  const [toMove, setToMove] = useState<Color>('BLACK');
  const [level, setLevel] = useState<PuzzleLevel>('medium');
  const [mode, setMode] = useState<PuzzleMode>('sequence');
  const [title, setTitle] = useState('');
  const [titleInvalid, setTitleInvalid] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [tags, setTags] = useState<Set<PuzzleTag>>(() => new Set());
  const [answers, setAnswers] = useState<string[]>(['']);
  const [activeAnswer, setActiveAnswer] = useState(0);
  const [importTextVal, setImportTextVal] = useState('');
  const [importErr, setImportErr] = useState('');
  const [boardData, setBoardData] = useState<BoardData>(emptyBoard);
  const [result, setResult] = useState<{ msg: string; good: boolean } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const dirtyRef = useRef(false);
  const boardHostRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<BoardApi | null>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const tabRefs = useRef<Record<StepId, HTMLButtonElement | null>>({ 1: null, 2: null, 3: null });
  const importTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const redirectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const markDirty = () => { dirtyRef.current = true; };

  // Keep latest state in a ref for imperative BoardRenderer click handler and debounced import.
  const latestRef = useRef({ tool, size, toMove, mode, answers, activeAnswer, boardData });
  latestRef.current = { tool, size, toMove, mode, answers, activeAnswer, boardData };

  // Unsaved-changes guard for both SPA route navigation and browser unload/refresh.
  useEffect(() => {
    // The modal is async: block this navigation, ask, and on "leave" go again past the guard.
    const offGuard = registerNavGuard((to) => {
      if (!dirtyRef.current) return true;
      void confirmDialog({ message: t('v2.puzzle_unsaved_leave'), danger: true }).then((ok) => {
        if (ok) { dirtyRef.current = false; navigate(to, { force: true }); }
      });
      return false;
    });
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!dirtyRef.current) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      offGuard();
      window.removeEventListener('beforeunload', onBeforeUnload);
      if (importTimerRef.current) { clearTimeout(importTimerRef.current); importTimerRef.current = null; }
      if (redirectTimerRef.current) { clearTimeout(redirectTimerRef.current); redirectTimerRef.current = null; }
    };
  }, []);

  // Initialize editor (create or load existing puzzle when ?id= is present).
  useEffect(() => {
    dirtyRef.current = false;
    setResult(null);
    setImportTextVal('');
    setImportErr('');
    setTitleInvalid(false);
    setSubmitting(false);
    setStep(1);
    setTool('AUTO');

    if (!member) {
      setReady(false);
      setEditId(null);
      setLoadError(t('puzzles.login_to_submit'));
      return undefined;
    }

    setLoadError('');

    if (!editIdParam) {
      setEditId(null);
      setEditStatus('pending');
      setSize(15);
      setRule('freestyle');
      setToMove('BLACK');
      setLevel('medium');
      setMode('sequence');
      setTitle('');
      setPrompt('');
      setTags(new Set());
      setAnswers(['']);
      setActiveAnswer(0);
      setBoardData(emptyBoard());
      setReady(true);
      return undefined;
    }

    const ac = new AbortController();
    setReady(false);
    (async () => {
      try {
        const res = await fetch(`/api/puzzles/${encodeURIComponent(editIdParam)}`, {
          credentials: 'same-origin',
          signal: ac.signal,
        });
        const data = await res.json().catch(() => ({})) as { puzzle?: PuzzleDetail; code?: string };
        if (!res.ok || !data.puzzle) {
          if (!ac.signal.aborted) setLoadError(puzzleApiError(data, t('puzzles.error'), t));
          return;
        }
        const p = data.puzzle;
        const sz = (PUZZLE_SIZES as readonly number[]).includes(p.boardSize) ? (p.boardSize as PuzzleSize) : 15;
        const stones = new Map<string, Color>(p.stones.map((s) => [cellKey(s.x, s.y), s.color]));
        const walls = new Map<string, Cell>((p.walls ?? []).map((c) => [cellKey(c.x, c.y), { x: c.x, y: c.y }]));
        const portals = (p.portals ?? []).map((q) => ({ a: { ...q.a }, b: { ...q.b } }));
        const ans = (p.answers ?? []).map((line) => line.map((c) => Coords.label(c.x, c.y, sz)).join(', '));
        setEditId(p.id);
        setEditStatus(p.status);
        setSize(sz);
        setRule(p.rule);
        setToMove(p.toMove);
        setLevel(p.level);
        setMode(p.mode);
        setTitle(p.title);
        setPrompt(p.prompt ?? '');
        setTags(new Set((p.tags ?? []).filter((tg): tg is PuzzleTag => (PUZZLE_TAGS as readonly string[]).includes(tg))));
        setAnswers(ans.length ? ans : ['']);
        setActiveAnswer(0);
        setBoardData({ stones, placed: [...stones.keys()], walls, portals, pendingPortal: null });
        dirtyRef.current = false;
        setReady(true);
      } catch {
        if (!ac.signal.aborted) setLoadError(t('puzzles.error'));
      }
    })();

    return () => { ac.abort(); };
  }, [member, editIdParam]);

  const paintBoard = (b: BoardApi | null) => {
    if (!b) return;
    const cur = latestRef.current;
    const isAnswer = cur.tool === 'ANSWER';
    const activeCells = isAnswer ? (Coords.parseList(cur.answers[cur.activeAnswer] ?? '', cur.size) ?? []) : [];
    const st = PuzzleBoard.state(cur.size, toStoneList(cur.boardData.stones), cur.toMove, activeCells, {
      interactive: true,
      walls: [...cur.boardData.walls.values()],
      portals: cur.boardData.portals,
      myColor: cur.tool === 'AUTO' ? autoColorOf(cur.boardData.stones) : cur.toMove,
    });
    if (!isAnswer) st.lastMove = lastPlacedOf(cur.boardData);
    b.setState(st);
  };

  const handleCellClick = (x: number, y: number) => {
    const cur = latestRef.current;
    const k = cellKey(x, y);
    if (cur.tool === 'ANSWER') {
      const hasPortal = cur.boardData.portals.some((p) => (p.a.x === x && p.a.y === y) || (p.b.x === x && p.b.y === y));
      if (cur.boardData.stones.has(k) || cur.boardData.walls.has(k) || hasPortal) return;
      const label = Coords.label(x, y, cur.size);
      const idx = cur.activeAnswer;
      setAnswers((prev) => {
        const next = [...prev];
        const existing = (next[idx] ?? '').trim();
        next[idx] = cur.mode === 'final_move' ? label : (existing ? `${existing}, ` : '') + label;
        return next;
      });
      markDirty();
      return;
    }

    const next = cloneBoard(cur.boardData);
    if (cur.tool === 'ERASE') {
      clearCellOn(next, x, y);
    } else if (cur.tool === 'WALL') {
      const had = next.walls.has(k);
      clearCellOn(next, x, y);
      if (!had) next.walls.set(k, { x, y });
    } else if (cur.tool === 'PORTAL') {
      const first = next.pendingPortal;
      if (first && (first.x !== x || first.y !== y)) {
        clearCellOn(next, x, y);
        if (next.portals.length < MAX_PORTALS) next.portals.push({ a: first, b: { x, y } });
        next.pendingPortal = null;
      } else if (first) {
        next.pendingPortal = null;
      } else {
        clearCellOn(next, x, y);
        next.pendingPortal = { x, y };
      }
    } else if (cur.tool === 'AUTO') {
      clearCellOn(next, x, y);
      next.stones.set(k, autoColorOf(next.stones));
      next.placed = next.placed.filter((p) => p !== k).concat([k]);
      const implied = impliedToMoveOf(next.stones);
      if (implied) setToMove(implied);
    }
    markDirty();
    setBoardData(next);
  };

  const cellClickRef = useRef(handleCellClick);
  cellClickRef.current = handleCellClick;

  // Imperative BoardRenderer mount + full cleanup on unmount.
  useEffect(() => {
    const host = boardHostRef.current;
    if (!ready || !host) return undefined;

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.id = 'ed-canvas';
    host.replaceChildren(svg);

    const b = new BoardRenderer(svg, {
      boardSize: latestRef.current.size,
      clickMode: 'single',
      clickOccupied: true,
      onCellClick: (x: number, y: number) => cellClickRef.current(x, y),
    });
    boardRef.current = b;

    const onResize = () => { b.resize(); paintBoard(b); };
    window.addEventListener('resize', onResize);
    const raf = requestAnimationFrame(() => { b.resize(); paintBoard(b); });

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      b.destroy?.();
      host.replaceChildren();
      if (boardRef.current === b) boardRef.current = null;
    };
  }, [ready]);

  // Repaint board whenever board data, tool, size, side to move, or active answer changes.
  useEffect(() => {
    const b = boardRef.current;
    if (!ready || !b) return;
    if (b.boardSize !== size) {
      b.boardSize = size;
      b.resize();
    }
    paintBoard(b);
  }, [ready, boardData, tool, size, toMove, answers, activeAnswer]);

  const handleSizeChange = (nextSize: PuzzleSize) => {
    markDirty();
    setSize(nextSize);
    setBoardData((prev) => {
      const next = cloneBoard(prev);
      for (const k of [...next.stones.keys()]) {
        const [x, y] = k.split(',').map(Number);
        if (x! >= nextSize || y! >= nextSize) next.stones.delete(k);
      }
      const inside = (c: Cell) => c.x < nextSize && c.y < nextSize;
      for (const [k, c] of [...next.walls]) if (!inside(c)) next.walls.delete(k);
      next.portals = next.portals.filter((p) => inside(p.a) && inside(p.b));
      next.pendingPortal = null;
      return next;
    });
  };

  const applyImportText = (raw: string) => {
    const curSize = latestRef.current.size;
    const out = Coords.parseSetup(raw, curSize);
    if (out.bad.length) {
      setImportErr(t('puzzles.import_bad_token', { token: out.bad.slice(0, 6).join(', '), size: curSize }));
      return;
    }
    setImportErr('');
    if (!out.stones.length && !out.walls.length && !out.portals.length) return;
    const stones = new Map<string, Color>(out.stones.map((c) => [cellKey(c.x, c.y), c.color]));
    const placed = out.stones.map((c) => cellKey(c.x, c.y));
    const walls = new Map<string, Cell>(out.walls.map((c) => [cellKey(c.x, c.y), c]));
    setBoardData({ stones, placed, walls, portals: out.portals, pendingPortal: null });
    const implied = impliedToMoveOf(stones);
    if (implied) setToMove(implied);
  };

  const handleImportInput = (raw: string) => {
    setImportTextVal(raw);
    markDirty();
    if (importTimerRef.current) clearTimeout(importTimerRef.current);
    importTimerRef.current = setTimeout(() => {
      importTimerRef.current = null;
      applyImportText(raw);
    }, IMPORT_DEBOUNCE_MS);
  };

  const selectTool = (id: ToolId) => {
    setTool(id);
    setBoardData((prev) => (prev.pendingPortal ? { ...prev, pendingPortal: null } : prev));
    if (id === 'ANSWER') setStep(3);
  };

  const toggleTag = (tg: PuzzleTag) => {
    markDirty();
    setTags((prev) => {
      const next = new Set(prev);
      if (next.has(tg)) next.delete(tg);
      else if (next.size < MAX_TAGS) next.add(tg);
      return next;
    });
  };

  const handleTabKeyDown = (k: StepId, e: KeyboardEvent) => {
    const map: Record<string, StepId> = {
      ArrowRight: ((k % 3) + 1) as StepId,
      ArrowLeft: (((k + 1) % 3) + 1) as StepId,
      Home: 1,
      End: 3,
    };
    const to = map[e.key];
    if (!to) return;
    e.preventDefault();
    setStep(to);
    tabRefs.current[to]?.focus();
  };

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    if (submitting) return;
    setResult(null);

    const parsedAnswers: Cell[][] = [];
    for (const line of answers) {
      if (!line.trim()) continue;
      const cells = Coords.parseList(line, size);
      if (!cells) {
        setResult({ msg: t('err.puzzle_moves_invalid'), good: false });
        return;
      }
      parsedAnswers.push(cells);
    }

    if (!title.trim()) {
      setStep(2);
      setTitleInvalid(true);
      setResult({ msg: t('err.puzzle_title_invalid'), good: false });
      requestAnimationFrame(() => titleInputRef.current?.focus());
      return;
    }

    setTitleInvalid(false);
    setSubmitting(true);
    const body = {
      title,
      prompt,
      rule,
      boardSize: size,
      toMove,
      mode,
      level,
      tags: [...tags],
      stones: toStoneList(boardData.stones),
      layout: { walls: [...boardData.walls.values()], portals: boardData.portals },
      answers: parsedAnswers,
    };

    try {
      const res = await fetch(editId ? `/api/puzzles/${encodeURIComponent(editId)}` : '/api/puzzles', {
        method: editId ? 'PUT' : 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({})) as { code?: string };
      if (res.ok) {
        dirtyRef.current = false;
        setResult({ msg: t('puzzles.submitted'), good: true });
        redirectTimerRef.current = setTimeout(() => {
          redirectTimerRef.current = null;
          navigate('/puzzles/mine', { force: true });
        }, 900);
        return;
      }
      setResult({ msg: puzzleApiError(data, t('puzzles.error'), t), good: false });
    } catch {
      setResult({ msg: t('puzzles.error'), good: false });
    }
    setSubmitting(false);
  };

  let blackCount = 0;
  for (const c of boardData.stones.values()) if (c === 'BLACK') blackCount += 1;
  const whiteCount = boardData.stones.size - blackCount;

  return (
    <div class="pz-page">
      <main class="papp" role="main">
        <p class="pz-back">
          <Link to="/puzzles/mine" class="mback">
            <Icon name="ph-regular-arrow-left" />
            <span>{t('puzzles.mine_back')}</span>
          </Link>
        </p>

        <div class="pintro">
          <h1 id="ed-h1" class="pz-title">{editId ? t('puzzles.edit_h1') : t('puzzles.editor_h1')}</h1>
        </div>

        <p id="ed-error" class="pnote" hidden={!loadError}>{loadError}</p>

        {ready && (
          <div id="ed-view" class="pz-solve">
            <div class="pz-ed-board">
              <div ref={boardHostRef} class="pz-solve__board" />
              <div class="mseg" id="ed-tools" role="group" aria-label={t('puzzles.tool_group')}>
                {TOOLS.map(([id, key, ic]) => (
                  <button
                    key={id}
                    type="button"
                    class="mseg__opt"
                    data-tool={id}
                    aria-pressed={String(tool === id) as 'true' | 'false'}
                    onClick={() => selectTool(id)}
                  >
                    <Icon name={ic} />
                    {t(key)}
                  </button>
                ))}
              </div>
            </div>

            <form id="ed-form" class="pform pz-panel pz-editor" autocomplete="off" noValidate onSubmit={handleSubmit}>
              <div id="ed-steps" class="mseg" role="tablist" aria-label={t('puzzles.step_group')}>
                {([
                  [1, 'puzzles.step_setup'],
                  [2, 'puzzles.step_info'],
                  [3, 'puzzles.step_answers'],
                ] as const).map(([k, key]) => (
                  <button
                    key={k}
                    ref={(el) => { tabRefs.current[k] = el; }}
                    type="button"
                    role="tab"
                    id={`ed-tab-${k}`}
                    class="mseg__opt"
                    data-step={String(k)}
                    aria-controls={`ed-step-${k}`}
                    aria-selected={String(step === k) as 'true' | 'false'}
                    tabIndex={step === k ? 0 : -1}
                    onClick={() => setStep(k)}
                    onKeyDown={(e) => handleTabKeyDown(k, e)}
                  >{t(key)}</button>
                ))}
              </div>

              <div id="ed-step-1" class="pz-ed-step" role="tabpanel" aria-labelledby="ed-tab-1" hidden={step !== 1}>
                <div>
                  <label for="ed-import">{t('puzzles.import_label')}</label>
                  <textarea
                    id="ed-import"
                    rows={2}
                    maxLength={2000}
                    spellcheck={false}
                    aria-describedby="ed-import-help ed-import-err"
                    aria-invalid={importErr ? 'true' : undefined}
                    placeholder="h8 i9 h10 | wall: a1 a2 | portal: b2 c3"
                    value={importTextVal}
                    onInput={(e) => handleImportInput(e.currentTarget.value)}
                  />
                  <p id="ed-import-help" class="pz-help">{t('puzzles.import_help')}</p>
                  <p id="ed-import-err" class="pz-field-err" role="alert" hidden={!importErr}>{importErr}</p>
                </div>

                <div id="ed-count" class="pz-row" aria-live="polite">
                  <span class="pz-tag">
                    <span class="pz-dot pz-dot--BLACK" aria-hidden="true" />
                    {t('puzzles.counts_black', { n: blackCount })}
                  </span>
                  <span class="pz-tag">
                    <span class="pz-dot pz-dot--WHITE" aria-hidden="true" />
                    {t('puzzles.counts_white', { n: whiteCount })}
                  </span>
                  <span class="pz-tag">{t('puzzles.counts_need', { side: t(`puzzles.side_${toMove}`) })}</span>
                </div>

                <div class="pform__row">
                  <div>
                    <label for="ed-rule">{t('puzzles.filter_rule')}</label>
                    <select id="ed-rule" value={rule} onChange={(e) => { markDirty(); setRule(e.currentTarget.value as PuzzleRule); }}>
                      {PUZZLE_RULES.map((r) => <option key={r} value={r}>{t(`puzzles.rule_${r}`)}</option>)}
                    </select>
                  </div>
                  <div>
                    <label for="ed-size">{t('puzzles.f_size')}</label>
                    <select id="ed-size" value={String(size)} onChange={(e) => handleSizeChange(Number(e.currentTarget.value) as PuzzleSize)}>
                      {PUZZLE_SIZES.map((s) => <option key={s} value={String(s)}>{String(s)}</option>)}
                    </select>
                  </div>
                  <div>
                    <label for="ed-tomove">{t('puzzles.f_tomove')}</label>
                    <select id="ed-tomove" value={toMove} onChange={(e) => { markDirty(); setToMove(e.currentTarget.value as Color); }}>
                      {(['BLACK', 'WHITE'] as const).map((c) => <option key={c} value={c}>{t(`puzzles.side_${c}`)}</option>)}
                    </select>
                  </div>
                </div>
              </div>

              <div id="ed-step-2" class="pz-ed-step" role="tabpanel" aria-labelledby="ed-tab-2" hidden={step !== 2}>
                <div>
                  <label for="ed-title">{t('puzzles.f_title')}</label>
                  <input
                    ref={titleInputRef}
                    id="ed-title"
                    maxLength={60}
                    required
                    value={title}
                    aria-invalid={titleInvalid ? 'true' : undefined}
                    onInput={(e) => {
                      markDirty();
                      setTitle(e.currentTarget.value);
                      if (titleInvalid) setTitleInvalid(false);
                    }}
                  />
                </div>
                <div>
                  <label for="ed-prompt">{t('puzzles.f_prompt')}</label>
                  <textarea
                    id="ed-prompt"
                    rows={2}
                    maxLength={280}
                    value={prompt}
                    onInput={(e) => { markDirty(); setPrompt(e.currentTarget.value); }}
                  />
                </div>
                <div>
                  <label for="ed-level">{t('puzzles.f_level')}</label>
                  <select id="ed-level" value={level} onChange={(e) => { markDirty(); setLevel(e.currentTarget.value as PuzzleLevel); }}>
                    {PUZZLE_LEVELS.map((l) => <option key={l} value={l}>{t(`puzzles.level_${l}`)}</option>)}
                  </select>
                </div>
                <div>
                  <label>{t('puzzles.f_tags')}</label>
                  <div id="ed-tags" class="pz-chips">
                    {PUZZLE_TAGS.map((tg) => (
                      <button
                        key={tg}
                        type="button"
                        class="pz-chip"
                        aria-pressed={String(tags.has(tg)) as 'true' | 'false'}
                        onClick={() => toggleTag(tg)}
                      >{t(`puzzles.tag_${tg}`)}</button>
                    ))}
                  </div>
                </div>
              </div>

              <div id="ed-step-3" class="pz-ed-step" role="tabpanel" aria-labelledby="ed-tab-3" hidden={step !== 3}>
                <div>
                  <label for="ed-mode">{t('puzzles.f_mode')}</label>
                  <select id="ed-mode" value={mode} onChange={(e) => { markDirty(); setMode(e.currentTarget.value as PuzzleMode); }}>
                    {PUZZLE_MODES.map((m) => <option key={m} value={m}>{t(`puzzles.mode_${m}`)}</option>)}
                  </select>
                </div>
                <div>
                  <label>{t('puzzles.f_answers')}</label>
                  <p class="pz-help" id="ed-answers-help">
                    {t(mode === 'final_move' ? 'puzzles.answers_help_final' : 'puzzles.answers_help_seq')}
                  </p>
                </div>
                <div id="ed-answers" class="pz-answers">
                  {answers.map((text, i) => (
                    <div key={i} class="pform__row">
                      <input
                        type="text"
                        maxLength={400}
                        placeholder="H8, J9"
                        aria-label={t('puzzles.answer_n', { n: i + 1 })}
                        class={`pz-answer${i === activeAnswer ? ' is-active' : ''}`}
                        value={text}
                        onFocus={() => setActiveAnswer(i)}
                        onInput={(e) => {
                          markDirty();
                          const val = e.currentTarget.value;
                          setAnswers((prev) => prev.map((line, idx) => (idx === i ? val : line)));
                        }}
                      />
                      {answers.length > 1 && (
                        <Button
                          variant="soft-danger" iconOnly
                          aria-label={t('puzzles.remove_answer')}
                          onClick={() => {
                            markDirty();
                            setAnswers((prev) => {
                              const next = prev.filter((_, idx) => idx !== i);
                              setActiveAnswer((cur) => Math.min(cur, next.length - 1));
                              return next;
                            });
                          }}
                        >
                          <Icon name="ph-regular-trash" />
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
                <Button
                  id="ed-add-answer"
                  small
                  onClick={() => {
                    markDirty();
                    setAnswers((prev) => {
                      const next = [...prev, ''];
                      setActiveAnswer(next.length - 1);
                      return next;
                    });
                  }}
                >
                  <Icon name="ph-regular-plus-circle" />
                  <span>{t('puzzles.add_answer')}</span>
                </Button>
              </div>

              <p id="ed-edit-note" class="pnote" hidden={!editId || editStatus === 'pending'}>{t('puzzles.edit_requeue')}</p>
              <p
                id="ed-result"
                class={`pz-result${result ? (result.good ? ' is-right' : ' is-wrong') : ''}`}
                role="status"
                hidden={!result}
              >{result?.msg ?? ''}</p>

              <div class="pz-ed-foot">
                <Button to="/puzzles/mine" variant="quiet">{t('modal.btn_cancel')}</Button>
                <Button
                  id="ed-next"
                  variant="primary"
                  hidden={step === 3}
                  onClick={() => setStep((s) => (s < 3 ? ((s + 1) as StepId) : 3))}
                >{step === 1 || step === 2 ? t(STEP_NEXT[step]) : ''}</Button>
                <Button type="submit" id="ed-submit" variant="primary" hidden={step !== 3} disabled={submitting}>
                  <Icon name="ph-regular-paper-plane-tilt" />
                  <span>{t('puzzles.submit')}</span>
                </Button>
              </div>
            </form>
          </div>
        )}
      </main>
    </div>
  );
}
