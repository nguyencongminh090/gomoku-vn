/**
 * puzzles.tsx — /puzzles: puzzle catalog as a training path (F595, parity with client/puzzles.html + puzzles.js).
 *
 * No level selected → one shelf per non-empty level with per-level progress bars and a hero "continue" link
 * to the first unsolved puzzle. Selecting a level ("See all" or filter chip) switches to a paged grid.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../i18n';
import {
  isMemberUser,
  PUZZLE_LEVELS,
  PUZZLE_RULES,
  PUZZLE_TAGS,
  type PuzzleLevel,
  type PuzzleLevelProgress,
  type PuzzleListResponse,
  type PuzzlePagination,
  type PuzzleProgressResponse,
  type PuzzleRule,
  type PuzzleSummary,
  type PuzzleTag,
} from '../puzzle-kit';
import { href, puzzlePath, route } from '../router';
import { me } from '../socket';
import { Icon, Link } from '../ui';
import { LangLink } from '../seed';

interface FilterState {
  level: PuzzleLevel | '';
  rule: PuzzleRule | '';
  tag: PuzzleTag | '';
  page: number;
}

interface ShelfData {
  level: PuzzleLevel;
  puzzles: PuzzleSummary[];
  total: number;
}

function pickAllowed<T extends string>(val: string | null, allowed: readonly T[]): T | '' {
  return val && (allowed as readonly string[]).includes(val) ? (val as T) : '';
}

function initialFilters(q: URLSearchParams): FilterState {
  return {
    level: pickAllowed(q.get('level'), PUZZLE_LEVELS),
    rule: pickAllowed(q.get('rule'), PUZZLE_RULES),
    tag: pickAllowed(q.get('tag'), PUZZLE_TAGS),
    page: Math.max(1, parseInt(q.get('page') ?? '', 10) || 1),
  };
}

function buildQuery(s: FilterState, over?: Partial<FilterState>): string {
  const m = { ...s, ...over };
  const q = new URLSearchParams();
  if (m.level) q.set('level', m.level);
  if (m.rule) q.set('rule', m.rule);
  if (m.tag) q.set('tag', m.tag);
  if (m.page > 1) q.set('page', String(m.page));
  return q.toString();
}

async function getJson<T>(url: string, signal: AbortSignal): Promise<T> {
  const res = await fetch(url, { credentials: 'same-origin', signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json() as Promise<T>;
}

function PuzzleCard({ p }: { p: PuzzleSummary }) {
  return (
    <Link to={puzzlePath(p.id)} class={`pz-card pz-panel${p.solved ? ' is-solved' : ''}`}>
      <div class="pz-card__head">
        <span class="pz-num">{p.number ? `#${p.number}` : ''}</span>
        {p.solved
          ? <span class="pz-tag pz-tag--ok"><Icon name="ph-regular-check-circle" />{t('puzzles.solved')}</span>
          : <span />}
      </div>
      <b class="pz-card__title">{p.title}</b>
      {p.prompt && <p class="pz-card__prompt">{p.prompt}</p>}
      <div class="pz-card__meta">
        <span class={`pz-tag pz-tag--lv-${p.level}`}>{t(`puzzles.level_${p.level}`)}</span>
        <span class="pz-tag">{t(`puzzles.rule_${p.rule}`)}</span>
        <span class="pz-tag">{`${p.boardSize}×${p.boardSize}`}</span>
        {p.toMove && (
          <span class="pz-tag">
            <span class={`pz-dot pz-dot--${p.toMove}`} aria-hidden="true" />
            {t(p.toMove === 'WHITE' ? 'puzzles.side_white_short' : 'puzzles.side_black_short')}
          </span>
        )}
        {(p.tags ?? []).map((tg) => <span key={tg} class="pz-tag">{t(`puzzles.tag_${tg}`)}</span>)}
      </div>
      {p.author && <small class="pz-card__by">{t('puzzles.by', { name: p.author.displayName })}</small>}
    </Link>
  );
}

function LevelHead({
  level, prog, total, onSeeAll, headingTabIndex,
}: {
  level: PuzzleLevel; prog?: PuzzleLevelProgress; total: number; onSeeAll?: () => void; headingTabIndex?: number;
}) {
  const solved = prog && typeof prog.solved === 'number' ? prog.solved : null;
  const count = prog && typeof prog.total === 'number' ? prog.total : total;
  return (
    <>
      <div class="pz-shelf__head">
        <div>
          <h2 id={`pz-sh-${level}`} class="pz-h2" tabIndex={headingTabIndex}>{t(`puzzles.level_${level}`)}</h2>
          <p class="pz-help">
            {solved === null ? t('puzzles.total', { n: count }) : t('puzzles.shelf_progress', { n: solved, m: count })}
          </p>
        </div>
        {onSeeAll && (
          <button type="button" class="mtbtn mtbtn--quiet mtbtn--sm" onClick={onSeeAll}>
            {t('puzzles.shelf_all')}
          </button>
        )}
      </div>
      {solved !== null && count > 0 && (
        <div
          class="pz-progress"
          role="progressbar"
          aria-label={t('puzzles.shelf_progress_aria', { level: t(`puzzles.level_${level}`) })}
          aria-valuemin={0}
          aria-valuemax={count}
          aria-valuenow={solved}
        >
          <i style={{ width: `${Math.round((solved / count) * 100)}%` }} />
        </div>
      )}
    </>
  );
}

export default function Puzzles() {
  const member = isMemberUser(me.value);
  const [filters, setFilters] = useState<FilterState>(() => initialFilters(route.value.query));
  const [statusKey, setStatusKey] = useState<string>('puzzles.loading');
  const [canClear, setCanClear] = useState(false);
  const [prog, setProg] = useState<PuzzleProgressResponse | null>(null);
  const [shelves, setShelves] = useState<ShelfData[]>([]);
  const [levelPuzzles, setLevelPuzzles] = useState<PuzzleSummary[]>([]);
  const [pagination, setPagination] = useState<PuzzlePagination | null>(null);
  const [cardsById, setCardsById] = useState<Map<string, PuzzleSummary>>(() => new Map());

  const seqRef = useRef(0);
  const toTopRef = useRef(false);
  const listRef = useRef<HTMLDivElement>(null);
  const levelHeadRef = useRef<HTMLDivElement>(null);
  const levelsRef = useRef<HTMLDivElement>(null);
  const statusRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const my = ++seqRef.current;
    const ac = new AbortController();
    const qs = buildQuery(filters);
    const nextUrl = href('/puzzles' + (qs ? `?${qs}` : ''));
    if (location.pathname + location.search !== nextUrl) {
      history.replaceState(null, '', nextUrl);
    }

    setStatusKey('puzzles.loading');
    setCanClear(false);
    setShelves([]);
    setLevelPuzzles([]);
    setPagination(null);
    setProg(null);
    setCardsById(new Map());

    const toTop = toTopRef.current;
    toTopRef.current = false;

    const getProgress = () =>
      getJson<PuzzleProgressResponse>('/api/puzzles/progress?' + buildQuery(filters, { level: '', page: 1 }), ac.signal)
        .catch(() => null);

    (async () => {
      try {
        if (filters.level) {
          const [pData, listData] = await Promise.all([
            getProgress(),
            getJson<PuzzleListResponse>('/api/puzzles?' + qs, ac.signal),
          ]);
          if (my !== seqRef.current) return;
          setProg(pData);
          setLevelPuzzles(listData.puzzles);
          setPagination(listData.pagination);
          setCardsById(new Map(listData.puzzles.map((p) => [p.id, p])));
          if (listData.puzzles.length) {
            setStatusKey('');
            setCanClear(false);
            requestAnimationFrame(() => {
              if (document.activeElement === statusRef.current) {
                const target = toTop ? listRef.current : (levelHeadRef.current?.querySelector('h2') as HTMLElement | null);
                target?.focus({ preventScroll: toTop });
              }
              if (toTop) listRef.current?.scrollIntoView?.({ block: 'start' });
            });
          } else {
            setStatusKey('puzzles.empty');
            setCanClear(Boolean(filters.level || filters.rule || filters.tag || filters.page > 1));
          }
        } else {
          const [pData, ...lists] = await Promise.all([
            getProgress(),
            ...PUZZLE_LEVELS.map((lv) => getJson<PuzzleListResponse>('/api/puzzles?' + buildQuery(filters, { level: lv, page: 1 }), ac.signal)),
          ]);
          if (my !== seqRef.current) return;
          const byId = new Map<string, PuzzleSummary>();
          const built: ShelfData[] = [];
          PUZZLE_LEVELS.forEach((lv, i) => {
            const data = lists[i];
            if (!data?.puzzles?.length) return;
            data.puzzles.forEach((p) => byId.set(p.id, p));
            built.push({ level: lv, puzzles: data.puzzles, total: data.pagination.total });
          });
          setProg(pData);
          setShelves(built);
          setCardsById(byId);
          if (built.length) {
            setStatusKey('');
            setCanClear(false);
            requestAnimationFrame(() => {
              if (document.activeElement === statusRef.current) {
                (levelsRef.current?.firstElementChild as HTMLElement | null)?.focus();
              }
            });
          } else {
            setStatusKey('puzzles.empty');
            setCanClear(Boolean(filters.level || filters.rule || filters.tag || filters.page > 1));
          }
        }
      } catch (err) {
        if (ac.signal.aborted || my !== seqRef.current) return;
        setStatusKey('puzzles.error');
        setCanClear(false);
      }
    })();

    return () => { ac.abort(); };
  }, [filters, member]);

  const toggleFilter = <K extends 'level' | 'rule' | 'tag'>(key: K, value: FilterState[K]) => {
    setFilters((prev) => ({ ...prev, [key]: prev[key] === value ? '' : value, page: 1 }));
  };

  const goPage = (page: number) => {
    toTopRef.current = true;
    setFilters((prev) => ({ ...prev, page }));
  };

  const clearFilters = () => {
    setFilters({ level: '', rule: '', tag: '', page: 1 });
  };

  const totalText = prog && typeof prog.total === 'number'
    ? (typeof prog.solved === 'number' ? t('puzzles.path_solved', { n: prog.solved, m: prog.total }) : t('puzzles.total', { n: prog.total }))
    : '';

  const continueLevel = prog?.levels ? PUZZLE_LEVELS.map((l) => prog.levels[l]).find((x) => x && x.nextId) : null;
  const continueCard = continueLevel?.nextId ? cardsById.get(continueLevel.nextId) : null;

  return (
    <div class="pz-page pz-index">
      <main class="papp" role="main">
        <section class="pz-hero pz-panel" aria-labelledby="pz-h1">
          <div>
            <p class="pz-eyebrow">{t('puzzles.eyebrow')}</p>
            <h1 id="pz-h1">{t('puzzles.path_h1')}</h1>
            <p class="pz-lead">{t('puzzles.path_lead')}</p>
            <p id="pz-total" class="pz-help">{totalText}</p>
          </div>
          <div class="pz-hero__actions">
            {member && (
              <div id="pz-actions" class="pz-row">
                <Link to="/puzzles/mine" class="mtbtn mtbtn--quiet">{t('puzzles.mine')}</Link>
                <Link to="/puzzles/new" class="mtbtn">
                  <Icon name="ph-regular-plus-circle" />
                  <span>{t('puzzles.new')}</span>
                </Link>
              </div>
            )}
            {continueLevel?.nextId && (
              <Link id="pz-continue" to={puzzlePath(continueLevel.nextId)} class="mbtn mbtn--primary">
                {continueCard ? t('puzzles.continue', { title: continueCard.title }) : t('puzzles.continue_plain')}
              </Link>
            )}
          </div>
        </section>

        <div class="pz-filters">
          <div class="pz-filter">
            <span class="pz-filter__label">{t('puzzles.filter_level')}</span>
            <div ref={levelsRef} id="pz-levels" class="mseg" role="group" aria-label={t('puzzles.filter_level')}>
              {PUZZLE_LEVELS.map((lv) => (
                <button
                  key={lv}
                  type="button"
                  class="mseg__opt"
                  aria-pressed={String(filters.level === lv) as 'true' | 'false'}
                  onClick={() => toggleFilter('level', lv)}
                >{t(`puzzles.level_${lv}`)}</button>
              ))}
            </div>
          </div>
          <div class="pz-filter">
            <span class="pz-filter__label">{t('puzzles.filter_rule')}</span>
            <div id="pz-rules" class="mseg" role="group" aria-label={t('puzzles.filter_rule')}>
              {PUZZLE_RULES.map((rl) => (
                <button
                  key={rl}
                  type="button"
                  class="mseg__opt"
                  aria-pressed={String(filters.rule === rl) as 'true' | 'false'}
                  onClick={() => toggleFilter('rule', rl)}
                >{t(`puzzles.rule_${rl}`)}</button>
              ))}
            </div>
          </div>
          <div class="pz-filter">
            <span class="pz-filter__label">{t('puzzles.filter_tag')}</span>
            <div id="pz-tags" class="mseg" role="group" aria-label={t('puzzles.filter_tag')}>
              {PUZZLE_TAGS.map((tg) => (
                <button
                  key={tg}
                  type="button"
                  class="mseg__opt"
                  aria-pressed={String(filters.tag === tg) as 'true' | 'false'}
                  onClick={() => toggleFilter('tag', tg)}
                >{t(`puzzles.tag_${tg}`)}</button>
              ))}
            </div>
          </div>
        </div>

        <div id="pz-shelves" aria-live="polite">
          {!filters.level && shelves.map((sh) => (
            <section key={sh.level} class="pz-shelf" aria-labelledby={`pz-sh-${sh.level}`}>
              <LevelHead
                level={sh.level}
                prog={prog?.levels?.[sh.level]}
                total={sh.total}
                onSeeAll={() => setFilters((prev) => ({ ...prev, level: sh.level, page: 1 }))}
              />
              <div class="pz-strip">
                {sh.puzzles.map((p) => <PuzzleCard key={p.id} p={p} />)}
              </div>
            </section>
          ))}
        </div>

        <div ref={levelHeadRef} id="pz-level-head" class="pz-shelf" hidden={!filters.level || !pagination}>
          {filters.level && pagination && (
            <LevelHead
              level={filters.level}
              prog={prog?.levels?.[filters.level]}
              total={pagination.total}
              headingTabIndex={-1}
            />
          )}
        </div>

        <div
          ref={listRef}
          id="pz-list"
          class="pz-grid"
          role="region"
          aria-live="polite"
          aria-labelledby={filters.level && pagination ? `pz-sh-${filters.level}` : undefined}
          tabIndex={-1}
        >
          {filters.level && levelPuzzles.map((p) => <PuzzleCard key={p.id} p={p} />)}
        </div>

        <div id="pz-empty" class="pz-empty" hidden={!statusKey}>
          <span ref={statusRef} id="pz-status" role="status" tabIndex={-1}>{statusKey ? t(statusKey) : ''}</span>
          <button
            id="pz-clear-filters"
            type="button"
            class="mtbtn mtbtn--quiet"
            hidden={!canClear}
            onClick={clearFilters}
          >{t('puzzles.clear_filters')}</button>
        </div>

        <div id="pz-pager" class="ppager">
          {pagination && pagination.totalPages > 1 && (
            <>
              <button
                type="button"
                class="mtbtn mtbtn--quiet"
                disabled={pagination.page <= 1}
                onClick={() => goPage(pagination.page - 1)}
              >{t('rankings.prev')}</button>
              <span>{`${pagination.page} / ${pagination.totalPages}`}</span>
              <button
                type="button"
                class="mtbtn mtbtn--quiet"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => goPage(pagination.page + 1)}
              >{t('rankings.next')}</button>
            </>
          )}
        </div>
        {statusKey !== 'puzzles.loading' && <LangLink to="/puzzles" />}
      </main>
    </div>
  );
}
