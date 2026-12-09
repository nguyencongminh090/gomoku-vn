/**
 * puzzles_mine.tsx — /puzzles/mine: author's own puzzles (F595, parity with client/puzzles-mine.html + puzzles-mine.js).
 *
 * Member-only: shows status counts, rejected puzzles ("needs your action") first, inline rename (PATCH /title),
 * edit link, view link (approved), delete with confirmation, pagination, and admin review-queue link.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../i18n';
import {
  isMemberUser,
  puzzleApiError,
  PuzzleBoard,
  type PuzzleDetail,
  type PuzzleMineResponse,
  type PuzzlePagination,
} from '../puzzle-kit';
import { puzzleEditPath, puzzlePath } from '../router';
import { me } from '../socket';
import { Icon, Link } from '../ui';

function MineRow({
  p, onRenamed, onDeleted,
}: {
  p: PuzzleDetail;
  onRenamed: (id: string, title: string) => void;
  onDeleted: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(p.title);
  const [renameErr, setRenameErr] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const renameBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);

  const openRename = () => {
    setDraft(p.title);
    setRenameErr('');
    setEditing(true);
  };

  const closeRename = () => {
    setEditing(false);
    setRenameErr('');
    requestAnimationFrame(() => renameBtnRef.current?.focus());
  };

  const saveRename = async () => {
    if (saving) return;
    setSaving(true);
    setRenameErr('');
    try {
      const res = await fetch(`/api/puzzles/${encodeURIComponent(p.id)}/title`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: inputRef.current ? inputRef.current.value : draft }),
      });
      const data = await res.json().catch(() => ({})) as { title?: string; code?: string };
      if (!res.ok) {
        setRenameErr(puzzleApiError(data, t('puzzles.rename_error'), t));
        setSaving(false);
        return;
      }
      onRenamed(p.id, data.title ?? (inputRef.current ? inputRef.current.value : draft));
      setSaving(false);
      closeRename();
    } catch {
      setRenameErr(t('puzzles.rename_error'));
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (deleting) return;
    if (!window.confirm(t('puzzles.delete_confirm', { title: p.title }))) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/puzzles/${encodeURIComponent(p.id)}`, { method: 'DELETE', credentials: 'same-origin' });
      if (!res.ok && res.status !== 404) throw new Error(`HTTP ${res.status}`);
      onDeleted();
    } catch {
      setDeleting(false);
      window.alert(t('puzzles.delete_error'));
    }
  };

  return (
    <div class={`prow pz-mine${editing ? ' pz-mine--editing' : ''}`}>
      <div class="pz-mine__main">
        {editing ? (
          <span class="pz-rename-form">
            <input
              ref={inputRef}
              type="text"
              class="pz-rename"
              maxLength={60}
              value={draft}
              aria-invalid={renameErr ? 'true' : undefined}
              onInput={(e) => { setDraft(e.currentTarget.value); if (renameErr) setRenameErr(''); }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') { e.preventDefault(); void saveRename(); }
                else if (e.key === 'Escape') closeRename();
              }}
            />
            <button type="button" class="mtbtn mtbtn--sm" disabled={saving} onClick={() => void saveRename()}>
              {t('puzzles.save')}
            </button>
            <button type="button" class="mtbtn mtbtn--quiet mtbtn--sm" onClick={closeRename}>
              {t('modal.btn_cancel')}
            </button>
            <small class="pz-rename-form__err" role="alert">
              {renameErr && <><Icon name="ph-regular-warning" />{renameErr}</>}
            </small>
          </span>
        ) : (
          <b>{PuzzleBoard.name(p)}</b>
        )}
        <span class={`pz-tag pz-tag--${p.status}`}>{t(`puzzles.status_${p.status}`)}</span>
      </div>

      <div class="pz-row">
        <span class={`pz-tag pz-tag--lv-${p.level}`}>{t(`puzzles.level_${p.level}`)}</span>
        <span class="pz-tag">{t(`puzzles.rule_${p.rule}`)}</span>
        <span class="pz-tag">{`${p.boardSize}×${p.boardSize}`}</span>
      </div>

      {p.status === 'rejected' && p.reviewNote && (
        <p class="pz-result is-wrong pz-mine__note">{t('puzzles.reject_note', { note: p.reviewNote })}</p>
      )}

      <div class="pactions">
        <Link to={puzzleEditPath(p.id)} class="mtbtn mtbtn--sm">
          <Icon name="ph-regular-pencil-simple" />
          {t('puzzles.edit')}
        </Link>
        {p.status === 'approved' && (
          <Link to={puzzlePath(p.id)} class="mtbtn mtbtn--quiet mtbtn--sm">{t('puzzles.view')}</Link>
        )}
        {!editing && (
          <button ref={renameBtnRef} type="button" class="mtbtn mtbtn--quiet mtbtn--sm" onClick={openRename}>
            {t('puzzles.rename')}
          </button>
        )}
        <button type="button" class="mtbtn mtbtn--danger mtbtn--sm" disabled={deleting} onClick={() => void handleDelete()}>
          {t('puzzles.delete')}
        </button>
      </div>
    </div>
  );
}

export default function PuzzlesMine() {
  const member = isMemberUser(me.value);
  const [page, setPage] = useState(1);
  const [reloadTick, setReloadTick] = useState(0);
  const [puzzles, setPuzzles] = useState<PuzzleDetail[]>([]);
  const [pagination, setPagination] = useState<PuzzlePagination | null>(null);
  const [counts, setCounts] = useState<{ pending: number; approved: number; rejected: number } | null>(null);
  const [reviewTotal, setReviewTotal] = useState<number | null>(null);
  const [msg, setMsg] = useState<string>(() => (member ? '' : t('puzzles.login_to_submit')));

  const listRef = useRef<HTMLDivElement>(null);
  const toTopRef = useRef(false);
  const checkedReviewRef = useRef(false);

  useEffect(() => {
    if (!member) {
      setPuzzles([]);
      setPagination(null);
      setCounts(null);
      setReviewTotal(null);
      setMsg(t('puzzles.login_to_submit'));
      return undefined;
    }

    const ac = new AbortController();
    const toTop = toTopRef.current;
    toTopRef.current = false;

    (async () => {
      try {
        const res = await fetch('/api/puzzles/mine' + (page > 1 ? `?page=${page}` : ''), {
          credentials: 'same-origin',
          signal: ac.signal,
        });
        if (res.status === 401 || res.status === 403) {
          setMsg(t('puzzles.login_to_submit'));
          setPuzzles([]);
          setPagination(null);
          return;
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json() as PuzzleMineResponse;
        setPuzzles(data.puzzles ?? []);
        setPagination(data.pagination);
        setCounts(data.counts ?? null);
        setMsg(data.puzzles?.length ? '' : t('puzzles.mine_empty'));
        if (toTop) listRef.current?.scrollIntoView?.({ block: 'start' });

        if (data.canReview && !checkedReviewRef.current) {
          checkedReviewRef.current = true;
          try {
            const rv = await fetch('/api/puzzles/review', { credentials: 'same-origin', signal: ac.signal });
            if (rv.ok) {
              const d = await rv.json() as { pagination?: { total?: number } };
              if (typeof d.pagination?.total === 'number') setReviewTotal(d.pagination.total);
            }
          } catch { /* ignore admin queue failure */ }
        }
      } catch {
        if (ac.signal.aborted) return;
        setMsg(t('puzzles.error'));
      }
    })();

    return () => { ac.abort(); };
  }, [member, page, reloadTick]);

  const handleRenamed = (id: string, title: string) => {
    setPuzzles((prev) => prev.map((p) => (p.id === id ? { ...p, title } : p)));
  };

  const handleDeleted = () => {
    if (page > 1 && puzzles.length === 1) setPage((p) => p - 1);
    else setReloadTick((n) => n + 1);
  };

  const needs = puzzles.filter((p) => p.status === 'rejected');
  const active = puzzles.filter((p) => p.status !== 'rejected');

  return (
    <div class="pz-page">
      <main class="papp" role="main">
        <section class="pz-hero pz-panel" aria-labelledby="mn-h1">
          <div>
            <p class="pz-eyebrow">{t('puzzles.eyebrow')}</p>
            <h1 id="mn-h1">{t('puzzles.mine_h1')}</h1>
            <p id="mn-count" class="pz-help">{pagination ? t('puzzles.total', { n: pagination.total }) : ''}</p>
          </div>
          {member && (
            <div id="mn-actions" class="pz-hero__actions">
              {reviewTotal !== null && (
                <a id="mn-review" class="mtbtn" href="/admin#puzzles">{t('puzzles.review_link', { n: reviewTotal })}</a>
              )}
              <Link to="/puzzles" class="mtbtn mtbtn--quiet">{t('puzzles.all')}</Link>
              <Link to="/puzzles/new" class="mbtn mbtn--primary">
                <Icon name="ph-regular-plus-circle" />
                <span>{t('puzzles.new')}</span>
              </Link>
            </div>
          )}
        </section>

        <div
          id="mn-stats"
          class="pz-stats"
          role="group"
          aria-label={t('puzzles.mine_stats')}
          hidden={!counts || !pagination?.total}
        >
          <div class="pz-stat"><b id="mn-n-pending">{counts ? counts.pending : ''}</b><span>{t('puzzles.status_pending')}</span></div>
          <div class="pz-stat"><b id="mn-n-approved">{counts ? counts.approved : ''}</b><span>{t('puzzles.status_approved')}</span></div>
          <div class="pz-stat"><b id="mn-n-rejected">{counts ? counts.rejected : ''}</b><span>{t('puzzles.status_rejected')}</span></div>
        </div>

        <div ref={listRef} id="mn-list" class="pz-mine-list" aria-live="polite">
          {needs.length > 0 && (
            <section class="pz-mine-sec">
              <h2 class="pz-h2">{t('puzzles.mine_needs')}</h2>
              <div class="pz-mine-grid">
                {needs.map((p) => <MineRow key={p.id} p={p} onRenamed={handleRenamed} onDeleted={handleDeleted} />)}
              </div>
            </section>
          )}
          {active.length > 0 && (
            <section class="pz-mine-sec">
              <h2 class="pz-h2">{t('puzzles.mine_active')}</h2>
              <div class="pz-mine-grid">
                {active.map((p) => <MineRow key={p.id} p={p} onRenamed={handleRenamed} onDeleted={handleDeleted} />)}
              </div>
            </section>
          )}
        </div>

        <div id="mn-pager" class="ppager">
          {pagination && pagination.totalPages > 1 && (
            <>
              <button
                type="button"
                class="mtbtn mtbtn--quiet"
                disabled={pagination.page <= 1}
                onClick={() => { toTopRef.current = true; setPage(pagination.page - 1); }}
              >{t('rankings.prev')}</button>
              <span>{`${pagination.page} / ${pagination.totalPages}`}</span>
              <button
                type="button"
                class="mtbtn mtbtn--quiet"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => { toTopRef.current = true; setPage(pagination.page + 1); }}
              >{t('rankings.next')}</button>
            </>
          )}
        </div>

        <p id="mn-msg" class="pz-empty" hidden={!msg}>{msg}</p>
      </main>
    </div>
  );
}
