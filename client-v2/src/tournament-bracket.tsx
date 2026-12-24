/**
 * tournament-bracket.tsx — Standings and Bracket renderers for all 4 tournament formats:
 * Swiss (table + round columns), Round Robin (cross table), Double Elimination (bracket tree
 * with SVG wires, zoom, drag-pan & mobile round pager), and Team (standings + per-board breakdown).
 */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { t } from './i18n';
import { clubPath } from './router';
import {
  buildPairingLookup, computeLiveTeamStandings, computeStandings, fmtScore, isWalkoverReason,
  numberBracketMatches, pairingBetween, pairingsByMatchId, pairingWinner, placeMarks, resolveBracketView,
  slotPlaceholder,
  type BracketMatchDef, type ResolvedBracketMatch, type TournamentDetail, type TournamentEntry, type TournamentPairing,
} from './tournament-core';
import { Icon, Link } from './ui';

const ZOOMS = [0.5, 0.67, 0.8, 1];
const isPhoneViewport = () => typeof matchMedia === 'function' && matchMedia('(max-width: 860px)').matches;
const isOpenMatch = (r: ResolvedBracketMatch | undefined) => !!(r && r.a != null && r.b != null && r.winner === undefined);

function PlaceMark({ kind }: { kind: 'champion' | 'runner-up' | undefined }) {
  if (!kind) return null;
  const key = kind === 'champion' ? 'tdetail.cross_table_champion' : 'tdetail.cross_table_runner_up';
  return <span class={`tm4-place tm4-place--${kind}`}><Icon name="ph-regular-trophy" />{t(key)}</span>;
}

function Podium({ tour }: { tour: TournamentDetail }) {
  if (tour.status !== 'completed') return null;
  const champs = tour.entries.filter((e) => e.finalRank === 1);
  const runners = tour.entries.filter((e) => e.finalRank === 2);
  if (!champs.length && !runners.length) return null;
  return (
    <div class="podium">
      {champs.map((e) => (
        <span key={e.entryId} class="podium__item podium__item--champion">
          <Icon name="ph-regular-trophy" />
          <span class="podium__label">{t('tdetail.cross_table_champion')}</span>
          <strong>{e.displayName}</strong>
        </span>
      ))}
      {runners.map((e) => (
        <span key={e.entryId} class="podium__item podium__item--runner-up">
          <Icon name="ph-regular-trophy" />
          <span class="podium__label">{t('tdetail.cross_table_runner_up')}</span>
          <strong>{e.displayName}</strong>
        </span>
      ))}
    </div>
  );
}

function ClubCrest({ tag, color, name, cls = 'pav--sm' }: { tag?: string | null; color?: string | null; name: string; cls?: string }) {
  const label = tag || name.trim().slice(0, 2).toUpperCase() || '?';
  return <span class={`pav ${cls}`} style={color ? { background: `var(--club-${color}, ${color})` } : undefined} aria-hidden="true">{label}</span>;
}

function PartialNotice({ tour }: { tour: TournamentDetail }) {
  if (tour.status !== 'cancelled') return null;
  return <div class="dispute-notice"><Icon name="ph-regular-warning" /><span>{t('tdetail.standings_partial_notice')}</span></div>;
}

function BracketRow({
  entryId, placeholder, pairing, isWinner, isLoser, myEntryId, trackedEntry, entryName, onTrack,
}: {
  entryId: string | null | undefined;
  placeholder: string;
  pairing: TournamentPairing | undefined;
  isWinner: boolean;
  isLoser: boolean;
  myEntryId: string | null;
  trackedEntry: string | null;
  entryName: (id: string) => string;
  onTrack: (id: string | null) => void;
}) {
  if (entryId == null) {
    const text = entryId === null ? t('tdetail.bracket_bye') : placeholder;
    return <div class="bm__row bm__row--tbd"><span class="bm__name">{text}</span></div>;
  }
  const showScore = pairing && pairing.seriesScore && pairing.player2EntryId != null && ['InProgress', 'Completed', 'Walkover'].includes(pairing.state);
  const score = showScore ? fmtScore(pairing.seriesScore![entryId] || 0) : '';
  const cls = [
    'bm__row',
    isWinner ? 'is-winner' : '',
    isLoser ? 'is-loser' : '',
    myEntryId === entryId ? 'is-me' : '',
    trackedEntry === entryId ? 'is-tracked' : '',
  ].filter(Boolean).join(' ');
  return (
    <div class={cls} data-entry={entryId} onMouseEnter={() => onTrack(entryId)} onMouseLeave={() => onTrack(null)}>
      <span class="bm__name">{entryName(entryId)}</span>
      <span class="bm__score">{score}</span>
    </div>
  );
}

function BracketCard({
  label, a, b, winner, pairing, phA, phB, myEntryId, trackedEntry, entryName, onTrack, onOpenMatch,
}: {
  label: string;
  a: string | null | undefined;
  b: string | null | undefined;
  winner: string | null | undefined;
  pairing: TournamentPairing | undefined;
  phA?: string;
  phB?: string;
  myEntryId: string | null;
  trackedEntry: string | null;
  entryName: (id: string) => string;
  onTrack: (id: string | null) => void;
  onOpenMatch: (pairingId: string) => void;
}) {
  const live = pairing?.state === 'InProgress';
  const mine = !!(myEntryId && pairing && (pairing.player1EntryId === myEntryId || pairing.player2EntryId === myEntryId));
  const cls = ['bm', live ? 'is-live' : '', mine ? 'is-mine' : ''].filter(Boolean).join(' ');
  const done = winner != null;
  const clickable = !!(pairing && pairing.player2EntryId != null);
  return (
    <div
      class={cls}
      data-pairing={clickable ? pairing!.pairingId : undefined}
      role={clickable ? 'link' : undefined}
      tabIndex={clickable ? 0 : undefined}
      onClick={clickable ? () => onOpenMatch(pairing!.pairingId) : undefined}
      onKeyDown={clickable ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpenMatch(pairing!.pairingId); } } : undefined}
    >
      <div class="bm__id"><span>{label}</span>{live && <span class="bm__live">{t('tdetail.cross_table_live')}</span>}</div>
      <BracketRow entryId={a} placeholder={phA || '—'} pairing={pairing} isWinner={done && winner === a} isLoser={done && winner !== a && a != null} myEntryId={myEntryId} trackedEntry={trackedEntry} entryName={entryName} onTrack={onTrack} />
      <BracketRow entryId={b} placeholder={phB || '—'} pairing={pairing} isWinner={done && winner === b} isLoser={done && winner !== b && b != null} myEntryId={myEntryId} trackedEntry={trackedEntry} entryName={entryName} onTrack={onTrack} />
    </div>
  );
}

function offsetIn(el: HTMLElement, box: HTMLElement): { x: number; y: number } {
  let x = 0, y = 0;
  for (let n: HTMLElement | null = el; n && n !== box; n = n.offsetParent as HTMLElement | null) {
    x += n.offsetLeft;
    y += n.offsetTop;
  }
  return { x, y };
}

interface CanvasCol {
  title: string;
  merge?: boolean;
  matches: Array<{ open: boolean; mine: boolean }>;
  render: () => preact.ComponentChildren;
}

function BracketCanvas({ canvasKey, cols, tree = true, defaultOn }: { canvasKey: string; cols: CanvasCol[]; tree?: boolean; defaultOn: number }) {
  const [round, setRound] = useState(defaultOn);
  const [zoom, setZoom] = useState(1);
  const [overflow, setOverflow] = useState(false);
  const cvRef = useRef<HTMLDivElement>(null);
  const sizerRef = useRef<HTMLDivElement>(null);
  const colsRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const clampedRound = Math.max(0, Math.min(cols.length - 1, round));

  useEffect(() => {
    const draw = () => {
      const cv = cvRef.current;
      const sizer = sizerRef.current;
      const colsEl = colsRef.current;
      const svg = svgRef.current;
      if (!cv || !sizer || !colsEl || !svg) return;
      if (isPhoneViewport()) {
        colsEl.style.transform = '';
        sizer.style.width = '';
        sizer.style.height = '';
        setOverflow(false);
        return;
      }
      if (!colsEl.offsetWidth) return;
      let d = '', dMe = '';
      if (tree) {
        const card = (id: string) => colsEl.querySelector<HTMLElement>(`.bracket__slot[data-mid="${id}"] .bm`);
        colsEl.querySelectorAll<HTMLElement>('.bracket__slot[data-from]').forEach((slot) => {
          const to = slot.querySelector<HTMLElement>('.bm');
          if (!to) return;
          const p2 = offsetIn(to, colsEl);
          const x2 = p2.x, y2 = p2.y + to.offsetHeight / 2;
          for (const id of (slot.dataset.from || '').split(' ').filter(Boolean)) {
            const from = card(id);
            if (!from) continue;
            const p1 = offsetIn(from, colsEl);
            const x1 = p1.x + from.offsetWidth, y1 = p1.y + from.offsetHeight / 2, xm = Math.round((x1 + x2) / 2);
            const seg = `M${x1} ${y1}H${xm}V${y2}H${x2}`;
            if (from.querySelector('.bm__row.is-me') && to.querySelector('.bm__row.is-me')) dMe += seg; else d += seg;
          }
        });
      }
      svg.setAttribute('width', String(colsEl.scrollWidth));
      svg.setAttribute('height', String(colsEl.scrollHeight));
      svg.innerHTML = (d ? `<path d="${d}"/>` : '') + (dMe ? `<path class="is-me" d="${dMe}"/>` : '');
      const hasOverflow = colsEl.scrollWidth > cv.clientWidth + 1;
      setOverflow(hasOverflow);
      colsEl.style.transform = zoom === 1 ? '' : `scale(${zoom})`;
      sizer.style.width = zoom === 1 ? '' : `${Math.ceil(colsEl.scrollWidth * zoom)}px`;
      sizer.style.height = zoom === 1 ? '' : `${Math.ceil(colsEl.scrollHeight * zoom)}px`;
    };
    const rafId = requestAnimationFrame(draw);
    window.addEventListener('resize', draw);
    return () => { cancelAnimationFrame(rafId); window.removeEventListener('resize', draw); };
  }, [cols, zoom, tree, clampedRound]);

  const zIdx = ZOOMS.indexOf(zoom);

  return (
    <>
      <div class="tm4-pager" data-pager={canvasKey}>
        <button type="button" class="tm4-pager__btn" aria-label={t('tdetail.pager_prev')} disabled={clampedRound === 0} onClick={() => setRound((r) => Math.max(0, r - 1))}>
          <Icon name="ph-regular-caret-left" />
        </button>
        <div class="tm4-pager__mid">
          <b class="tm4-pager__label" aria-live="polite">{cols[clampedRound]?.title || ''}</b>
          <span class="tm4-pager__dots" aria-hidden="true">
            {cols.map((_, i) => <i key={i} class={i === clampedRound ? 'on' : undefined} />)}
          </span>
        </div>
        <button type="button" class="tm4-pager__btn" aria-label={t('tdetail.pager_next')} disabled={clampedRound >= cols.length - 1} onClick={() => setRound((r) => Math.min(cols.length - 1, r + 1))}>
          <Icon name="ph-regular-caret-right" />
        </button>
      </div>
      {(overflow || zoom !== 1) && (
        <div class="tm4-canvas__tools" data-zoom-tools>
          <button type="button" class="tm4-pager__btn" aria-label={t('tdetail.zoom_out')} disabled={zIdx <= 0} onClick={() => setZoom(ZOOMS[Math.max(0, zIdx - 1)]!)}>−</button>
          <button type="button" class="tm4-pager__btn" aria-label={t('tdetail.zoom_in')} disabled={zIdx >= ZOOMS.length - 1} onClick={() => setZoom(ZOOMS[Math.min(ZOOMS.length - 1, zIdx + 1)]!)}>+</button>
        </div>
      )}
      <div class="tm4-canvas" ref={cvRef} data-canvas={canvasKey}>
        <div class="tm4-canvas__sizer" ref={sizerRef}>
          <div class={`bracket__cols${tree ? ' tm4-canvas__tree' : ''}`} ref={colsRef}>
            {cols.map((c, i) => (
              <div key={i} class={`bracket__col${c.merge ? ' bracket__col--merge' : ''}${i === clampedRound ? ' is-on' : ''}`}>
                <div class="bracket__col-title">{c.title}</div>
                {c.render()}
              </div>
            ))}
            <svg class="tm4-wires" ref={svgRef} aria-hidden="true" />
          </div>
        </div>
      </div>
    </>
  );
}

function DoubleElimView({ tour, pairings, me, entryName, onOpenMatch }: {
  tour: TournamentDetail;
  pairings: TournamentPairing[];
  me: TournamentEntry | null;
  entryName: (id: string) => string;
  onOpenMatch: (pairingId: string) => void;
}) {
  const [tracked, setTracked] = useState<string | null>(null);
  const [tab, setTab] = useState<string | null>(null);

  const bracket = tour.bracket;
  const computed = useMemo(() => {
    if (!bracket || tour.status === 'draft') return null;
    const byMatch = pairingsByMatchId(pairings);
    const resolved = resolveBracketView(bracket, byMatch);
    const numbers = numberBracketMatches(bracket, resolved);
    return { byMatch, resolved, numbers };
  }, [bracket, tour.status, pairings]);

  if (!bracket || !computed) {
    return <div class="empty-tournaments"><span class="room-list__empty-text">{t('tdetail.bracket_not_started')}</span></div>;
  }
  const { byMatch, resolved, numbers } = computed;
  const myId = me?.entryId ?? null;

  const matchLabel = (def: BracketMatchDef, r: ResolvedBracketMatch) =>
    (r.a === null || r.b === null) ? t('tdetail.bracket_bye') : t('tdetail.bracket_match_n', { n: numbers.get(def.id) ?? '?' });

  const buildSectionCols = (rounds: BracketMatchDef[][]): CanvasCol[] => {
    const inSection = new Set(rounds.flat().map((d) => d.id));
    return rounds.map((round, i) => {
      const matches = round.map((def) => {
        const r = resolved.get(def.id)!;
        const p = byMatch.get(def.id);
        const mine = !!(myId && (r.a === myId || r.b === myId || (p && (p.player1EntryId === myId || p.player2EntryId === myId))));
        return { open: isOpenMatch(r), mine };
      });
      return {
        title: `${t('tdetail.round_word')} ${i + 1}`,
        merge: i < rounds.length - 1 && rounds[i + 1]!.length < round.length,
        matches,
        render: () => round.map((def, j) => {
          const r = resolved.get(def.id)!;
          const pos = j % 2 ? ' is-bottom' : ' is-top';
          if (r.a === null && r.b === null) return <div key={def.id} class={`bracket__slot is-empty${pos}`} />;
          const from = [def.slotA, def.slotB].filter((s) => s.type === 'winner' && s.matchId && inSection.has(s.matchId)).map((s) => s.matchId).join(' ');
          return (
            <div key={def.id} class={`bracket__slot${pos}`} data-mid={def.id} data-from={from || undefined}>
              <BracketCard
                label={matchLabel(def, r)}
                a={r.a} b={r.b} winner={r.winner}
                pairing={byMatch.get(def.id)}
                phA={slotPlaceholder(def.slotA, numbers)}
                phB={slotPlaceholder(def.slotB, numbers)}
                myEntryId={myId} trackedEntry={tracked} entryName={entryName}
                onTrack={setTracked} onOpenMatch={onOpenMatch}
              />
            </div>
          );
        }),
      };
    });
  };

  const panes: Array<[string, string, CanvasCol[]]> = [];
  const wCols = buildSectionCols(bracket.winners);
  if (wCols.length) panes.push(['w', t('tdetail.bracket_winners'), wCols]);
  const lCols = buildSectionCols(bracket.losers);
  if (lCols.length) panes.push(['l', t('tdetail.bracket_losers'), lCols]);
  if (bracket.grandFinal) {
    const gf = bracket.grandFinal;
    const g = resolved.get('GF')!;
    const reset = byMatch.get('GF_RESET');
    const cols: CanvasCol[] = [{
      title: t('tdetail.bracket_grand_final'),
      matches: [{ open: isOpenMatch(g), mine: !!(myId && (g.a === myId || g.b === myId)) }],
      render: () => (
        <div class="bracket__slot" data-mid="GF">
          <BracketCard
            label={matchLabel(gf, g)} a={g.a} b={g.b} winner={g.winner}
            pairing={byMatch.get('GF')}
            phA={slotPlaceholder(gf.slotA, numbers)} phB={slotPlaceholder(gf.slotB, numbers)}
            myEntryId={myId} trackedEntry={tracked} entryName={entryName}
            onTrack={setTracked} onOpenMatch={onOpenMatch}
          />
        </div>
      ),
    }];
    if (reset) {
      cols.push({
        title: t('tdetail.bracket_reset'),
        matches: [{ open: !pairingWinner(reset), mine: !!(myId && (reset.player1EntryId === myId || reset.player2EntryId === myId)) }],
        render: () => (
          <div class="bracket__slot">
            <BracketCard
              label={t('tdetail.bracket_reset')} a={reset.player1EntryId} b={reset.player2EntryId} winner={pairingWinner(reset)}
              pairing={reset} myEntryId={myId} trackedEntry={tracked} entryName={entryName}
              onTrack={setTracked} onOpenMatch={onOpenMatch}
            />
          </div>
        ),
      });
    }
    panes.push(['f', t('tdetail.bracket_final_tab'), cols]);
  }

  const keys = panes.map((p) => p[0]);
  const defaultTab = (() => {
    const has = (pred: (m: { open: boolean; mine: boolean }) => boolean) => panes.find((p) => p[2].some((c) => c.matches.some(pred)));
    return (has((m) => m.open && m.mine) || has((m) => m.open) || panes[panes.length - 1])?.[0] || 'w';
  })();
  const activeTab = tab && keys.includes(tab) ? tab : defaultTab;

  // Left/Right wrap, and focus follows the selection. Other keys pass through.
  const onTabKey = (e: KeyboardEvent) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const tabs = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    const next = tabs[(tabs.indexOf(e.target as HTMLButtonElement) + d + tabs.length) % tabs.length]!;
    setTab(next.dataset.brTab!);
    next.focus();
  };

  const defaultRoundOf = (cols: CanvasCol[]) => {
    const mine = cols.findIndex((c) => c.matches.some((m) => m.open && m.mine));
    if (mine >= 0) return mine;
    const open = cols.findIndex((c) => c.matches.some((m) => m.open));
    return open >= 0 ? open : Math.max(0, cols.length - 1);
  };

  return (
    <>
      <Podium tour={tour} />
      <div class="bracket tm4-br">
        {panes.length > 1 && (
          <div class="tm4-seg" role="tablist" aria-label={t('tdetail.sec_bracket')} onKeyDown={onTabKey}>
            {panes.map(([k, label]) => (
              <button key={k} type="button" role="tab" data-br-tab={k} aria-selected={k === activeTab ? 'true' : 'false'} tabIndex={k === activeTab ? 0 : -1} onClick={() => setTab(k)}>
                {label}
              </button>
            ))}
          </div>
        )}
        {panes.map(([k, , cols]) => (
          <div key={k} class="tm4-br__pane" data-br-pane={k} role="tabpanel" hidden={k !== activeTab}>
            {k === activeTab && <BracketCanvas canvasKey={k} cols={cols} defaultOn={defaultRoundOf(cols)} />}
          </div>
        ))}
      </div>
    </>
  );
}

function CrossTableView({ tour, pairings, me, entryName }: {
  tour: TournamentDetail;
  pairings: TournamentPairing[];
  me: TournamentEntry | null;
  entryName: (id: string) => string;
}) {
  const ranked = useMemo(() => computeStandings(tour.entries, pairings), [tour.entries, pairings]);
  const rankById = new Map(ranked.map((r) => [r.id, r]));
  const lookup = useMemo(() => buildPairingLookup(pairings), [pairings]);
  const entriesById = new Map(tour.entries.map((e) => [e.entryId, e]));
  const entries = ranked.map((r) => entriesById.get(r.id)).filter(Boolean) as TournamentEntry[];
  const marks = placeMarks(tour, ranked);

  const renderCell = (rowId: string, colId: string) => {
    if (rowId === colId) return <span class="cross-table__diag">—</span>;
    const p = pairingBetween(lookup, rowId, colId);
    if (!p) return <span class="cross-table__empty">–</span>;
    if (p.state === 'InProgress') return <span class="cross-table__live">{t('tdetail.cross_table_live')}</span>;
    if (p.state !== 'Completed' && p.state !== 'Walkover') return <span class="cross-table__empty">–</span>;
    if (p.result && isWalkoverReason(p.result.reason)) {
      const won = p.result.winnerEntryId === rowId;
      return won
        ? <span class="cross-table__win">{t('tdetail.cross_table_walkover_win')}</span>
        : <span class="cross-table__loss">{t('tdetail.cross_table_walkover_loss')}</span>;
    }
    if (p.seriesScore) {
      const mine = p.seriesScore[rowId] || 0;
      const theirs = p.seriesScore[colId] || 0;
      const cls = mine > theirs ? 'cross-table__win' : (mine < theirs ? 'cross-table__loss' : '');
      return <span class={cls}>{fmtScore(mine)}–{fmtScore(theirs)}</span>;
    }
    if (!p.result) return <span class="cross-table__empty">–</span>;
    if (p.result.winnerEntryId === null) return <span>0.5–0.5</span>;
    const won = p.result.winnerEntryId === rowId;
    return <span class={won ? 'cross-table__win' : 'cross-table__loss'}>{won ? '1–0' : '0–1'}</span>;
  };

  return (
    <>
      <PartialNotice tour={tour} />
      <div class="cross-table-wrap">
        <table class="cross-table">
          <thead>
            <tr>
              <th class="cross-table__name-col">{t('tdetail.th_player')}</th>
              {entries.map((e) => <th key={e.entryId}>{entryName(e.entryId)}</th>)}
              <th class="cross-table__total">{t('tdetail.th_score')}</th>
              <th class="cross-table__total">#</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((row) => {
              const r = rankById.get(row.entryId);
              const mark = marks.get(row.entryId);
              const cls = [me && row.entryId === me.entryId ? 'is-me' : '', mark ? `is-${mark}` : ''].filter(Boolean).join(' ');
              return (
                <tr key={row.entryId} class={cls}>
                  <th class="cross-table__name-col" scope="row">
                    <span class="tm4-name">{entryName(row.entryId)}</span>
                    <PlaceMark kind={mark} />
                  </th>
                  {entries.map((col) => <td key={col.entryId}>{renderCell(row.entryId, col.entryId)}</td>)}
                  <td class="cross-table__total tm4-num">{r ? fmtScore(r.score) : '0'}</td>
                  <td class="cross-table__total tm4-num">{r ? r.rank : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

function TeamStandingsView({ tour, pairings, me }: { tour: TournamentDetail; pairings: TournamentPairing[]; me: TournamentEntry | null }) {
  const liveTeams = useMemo(() => computeLiveTeamStandings(tour, pairings), [tour, pairings]);
  if (!liveTeams.length) {
    return <div class="empty-tournaments"><span class="room-list__empty-text">{t('tdetail.team_standings_empty')}</span></div>;
  }
  const isCompleted = tour.status === 'completed';
  const tiedFirst = liveTeams.length === 2 && liveTeams[0]!.score === liveTeams[1]!.score;

  return (
    <>
      <PartialNotice tour={tour} />
      <div class="team-table-wrap">
        <table class="standings-table" id="team-standings-table">
          <thead>
            <tr>
              <th>#</th>
              <th>{t('tdetail.team_th_club')}</th>
              <th style={{ textAlign: 'right' }}>{t('tdetail.team_th_wins')}</th>
              <th style={{ textAlign: 'right' }}>{t('tdetail.team_th_draws')}</th>
              <th style={{ textAlign: 'right' }}>{t('tdetail.team_th_losses')}</th>
              <th style={{ textAlign: 'right' }}>{t('tdetail.th_score')}</th>
            </tr>
          </thead>
          <tbody>
            {liveTeams.map((tm) => {
              const isMyTeam = !!(me && tm.roster.some((r) => r.entryId === me.entryId));
              const badge = isCompleted
                ? (tiedFirst ? t('tdetail.team_tied_first') : (tm.liveRank === 1 ? t('tdetail.team_champion') : ''))
                : '';
              return (
                <tr key={tm.teamId} class={isMyTeam ? 'is-me' : undefined}>
                  <td class="rank-cell">{tm.liveRank}</td>
                  <td class="name-cell">
                    <span class="pairing-card__side">
                      <ClubCrest tag={tm.clubTag} color={tm.clubColor} name={tm.clubName} />
                      <Link to={clubPath(tm.clubSlug)}>{tm.clubName}</Link>
                      {badge && <span class="team-rank-pill">{badge}</span>}
                    </span>
                  </td>
                  <td class="num-cell">{tm.wins}</td>
                  <td class="num-cell">{tm.draws}</td>
                  <td class="num-cell">{tm.losses}</td>
                  <td class="num-cell"><strong>{fmtScore(tm.score)}</strong></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div class="team-grid" id="team-boards-breakdown" style={{ marginTop: '18px' }}>
        {liveTeams.map((tm) => (
          <div key={tm.teamId} class="team-box">
            <div class="team-box__top">
              <div class="team-box__club">
                <ClubCrest tag={tm.clubTag} color={tm.clubColor} name={tm.clubName} />
                <span>{tm.clubName}</span>
              </div>
              <span class="team-rank-pill">{t('tdetail.team_points', { n: fmtScore(tm.score) })}</span>
            </div>
            <div class="team-roster-list">
              {tm.roster.map((r) => (
                <div key={r.entryId} class={`team-roster-row${me && me.entryId === r.entryId ? ' is-me' : ''}`}>
                  <div class="team-roster-row__left">
                    <span class="team-roster-row__board">{t('tdetail.team_board', { n: r.boardNumber })}</span>
                    <span class="team-roster-row__name">{r.displayName}</span>
                  </div>
                  <div class="team-roster-row__meta">
                    <span>{t('tdetail.team_wins', { n: r.wins })}</span>
                    <span>{t('tdetail.team_draws', { n: r.draws })}</span>
                    <span>{t('tdetail.team_losses', { n: r.losses })}</span>
                    <strong>{t('tdetail.team_points', { n: fmtScore(r.score) })}</strong>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

function SwissStandingsView({ tour, pairings, me, entryName, onOpenMatch }: {
  tour: TournamentDetail;
  pairings: TournamentPairing[];
  me: TournamentEntry | null;
  entryName: (id: string) => string;
  onOpenMatch: (pairingId: string) => void;
}) {
  const [tracked, setTracked] = useState<string | null>(null);
  const ranked = useMemo(() => computeStandings(tour.entries, pairings), [tour.entries, pairings]);
  const marks = placeMarks(tour, ranked);
  const withdrawnIds = new Set(tour.entries.filter((e) => e.withdrawn).map((e) => e.entryId));

  const swissCols: CanvasCol[] = useMemo(() => {
    const byRound = new Map<number, TournamentPairing[]>();
    for (const p of pairings) {
      const idx = p.roundIndex ?? 0;
      if (!byRound.has(idx)) byRound.set(idx, []);
      byRound.get(idx)!.push(p);
    }
    return Array.from(byRound.keys()).sort((a, b) => a - b).map((idx) => {
      const list = [...byRound.get(idx)!].sort((a, b) => (a.pairedAt < b.pairedAt ? -1 : 1));
      return {
        title: `${t('tdetail.round_word')} ${idx}`,
        matches: [],
        render: () => list.map((p, i) => (
          <div key={p.pairingId} class="bracket__slot">
            {p.player2EntryId == null
              ? <BracketCard label={t('tdetail.bracket_bye')} a={p.player1EntryId} b={null} winner={p.player1EntryId} pairing={p} phB={t('tdetail.bracket_bye')} myEntryId={me?.entryId ?? null} trackedEntry={tracked} entryName={entryName} onTrack={setTracked} onOpenMatch={onOpenMatch} />
              : <BracketCard label={t('tdetail.bracket_board', { n: i + 1 })} a={p.player1EntryId} b={p.player2EntryId} winner={pairingWinner(p)} pairing={p} myEntryId={me?.entryId ?? null} trackedEntry={tracked} entryName={entryName} onTrack={setTracked} onOpenMatch={onOpenMatch} />}
          </div>
        )),
      };
    });
  }, [pairings, me, tracked, entryName, onOpenMatch]);

  return (
    <>
      <PartialNotice tour={tour} />
      <div class="cross-table-wrap">
        <table class="standings-table">
          <thead>
            <tr>
              <th>#</th>
              <th>{t('tdetail.th_player')}</th>
              <th style={{ textAlign: 'right' }}>{t('tdetail.th_score')}</th>
              <th style={{ textAlign: 'right' }}>{t('tdetail.th_buchholz')}</th>
              <th style={{ textAlign: 'right' }}><span class="tm4-th-full">{t('tdetail.th_sb')}</span><abbr class="tm4-th-short" title={t('tdetail.th_sb')}>SB</abbr></th>
            </tr>
          </thead>
          <tbody>
            {ranked.map((row) => {
              const mark = marks.get(row.id);
              const cls = [me && row.id === me.entryId ? 'is-me' : '', mark ? `is-${mark}` : ''].filter(Boolean).join(' ');
              return (
                <tr key={row.id} class={cls}>
                  <td class="rank-cell tm4-num">{row.rank}</td>
                  <td class="name-cell">
                    {entryName(row.id)}
                    <PlaceMark kind={mark} />
                    {withdrawnIds.has(row.id) && <> <span class="badge badge--withdrawn">{t('tdetail.withdrawn_tag')}</span></>}
                  </td>
                  <td class="num-cell">{row.score.toFixed(1)}</td>
                  <td class="num-cell">{row.buchholz.toFixed(1)}</td>
                  <td class="num-cell">{row.sonnebornBerger.toFixed(1)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Podium tour={tour} />
      {swissCols.length > 0 && (
        <div class="bracket bracket--swiss tm4-br">
          <div class="round-group__title">{t('tdetail.bracket_swiss_title')}</div>
          <BracketCanvas canvasKey="s" cols={swissCols} tree={false} defaultOn={swissCols.length - 1} />
        </div>
      )}
    </>
  );
}

export function TournamentStandings({ tour, pairings, me, entryName, onOpenMatch }: {
  tour: TournamentDetail;
  pairings: TournamentPairing[];
  me: TournamentEntry | null;
  entryName: (id: string) => string;
  onOpenMatch: (pairingId: string) => void;
}) {
  if (tour.format === 'team') return <TeamStandingsView tour={tour} pairings={pairings} me={me} />;
  if (tour.format === 'double_elim') return <DoubleElimView tour={tour} pairings={pairings} me={me} entryName={entryName} onOpenMatch={onOpenMatch} />;
  if (tour.format === 'round_robin') return <CrossTableView tour={tour} pairings={pairings} me={me} entryName={entryName} />;
  return <SwissStandingsView tour={tour} pairings={pairings} me={me} entryName={entryName} onOpenMatch={onOpenMatch} />;
}
