/** moderation-tabs.tsx — Reports, Cheat, Clubs, and News tabs (F598). */
import { useEffect, useRef, useState } from 'preact/hooks';
import EscapeUtilsModule from '@shared/js/escape-utils.js';
import { t } from '../i18n';
import { href, replayPath } from '../router';
import { adminApiError, adminFetch, AdminPager, type Pagination } from './shared';

const EscapeUtils = EscapeUtilsModule as unknown as { decodeChatText(s: string): string };
const decodeClubText = (txt: string | null | undefined) => (txt ? EscapeUtils.decodeChatText(txt) : '');

// ── Reports tab (perm cheat.review) ─────────────────────────────────────────

interface CheatReport {
  id: string;
  accused: { displayName: string; username: string };
  reporter: { displayName: string };
  accusedOpenGames: number;
  accusedConfirmedGames: number;
  createdAt: string;
  reason: string;
  game?: { id: string; black: string; white: string; accusedSide: string } | null;
}

export function ReportsTab({ onJumpTab }: { onJumpTab: (tab: string) => void }) {
  const [rows, setRows] = useState<Array<{ kind: 'cheat'; target: string; reporter: string; at: string }>>([]);
  const [total, setTotal] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [errMsg, setErrMsg] = useState('');

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await adminFetch<{ reports?: CheatReport[]; pagination?: Pagination }>('GET', '/api/admin/cheat-reports?page=1');
        if (!alive) return;
        const list = res.ok && Array.isArray(res.data?.reports) ? res.data.reports : [];
        const merged = list
          .map((r) => ({ kind: 'cheat' as const, target: r.accused.displayName, reporter: r.reporter.displayName, at: r.createdAt }))
          .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
        setRows(merged);
        setTotal(res.ok && res.data?.pagination ? res.data.pagination.total : 0);
        setLoaded(true);
      } catch {
        if (alive) setErrMsg(t('admin.error'));
      }
    })();
    return () => { alive = false; };
  }, []);

  return (
    <section id="adm-reports" role="tabpanel" data-testid="adm-reports">
      {loaded && <p id="rl-total" class="muted small">{t('admin.r_open', { n: total })}</p>}
      {errMsg && <p id="rl-msg" class="pnote" role="alert">{errMsg}</p>}
      {loaded && !errMsg && !rows.length && <p id="rl-msg" class="pnote">{t('admin.r_empty')}</p>}
      <div id="rl-table" class="ptable-wrap" aria-live="polite">
        {rows.length > 0 && (
          <table class="ptable">
            <thead>
              <tr>
                {(['r_col_kind', 'r_col_target', 'r_col_reporter', 'r_col_time', 'r_col_review'] as const).map((k) => (
                  <th key={k} scope="col">{t(`admin.${k}`)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td><span class="pbadge">{t(`admin.r_kind_${r.kind}`)}</span></td>
                  <td>{r.target}</td>
                  <td>{r.reporter}</td>
                  <td><time class="muted small">{new Date(r.at).toLocaleString()}</time></td>
                  <td>
                    <button type="button" class="pbtn pbtn--ghost pbtn--sm" onClick={() => onJumpTab(r.kind)}>
                      {t('admin.r_review')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}

// ── Cheat tab (perm cheat.review) ───────────────────────────────────────────

export function CheatTab({ onCount }: { onCount?: (n: number) => void }) {
  const [page, setPage] = useState(1);
  const [reports, setReports] = useState<CheatReport[]>([]);
  const [pg, setPg] = useState<Pagination | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [errMsg, setErrMsg] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  async function load(p: number) {
    try {
      const res = await adminFetch<{ reports?: CheatReport[]; pagination?: Pagination; code?: string; error?: string }>(
        'GET', `/api/admin/cheat-reports?page=${p}`,
      );
      if (!res.ok) {
        setErrMsg(adminApiError(res.data));
        setReports([]);
        return;
      }
      const list = res.data.reports ?? [];
      setReports(list);
      setPg(res.data.pagination ?? null);
      onCount?.(res.data.pagination?.total ?? list.length);
      setErrMsg('');
      setLoaded(true);
    } catch {
      setErrMsg(t('admin.error'));
    }
  }

  useEffect(() => { void load(page); }, [page]);

  async function resolve(id: string, confirm: boolean) {
    setBusyId(id);
    try {
      const res = await adminFetch('POST', `/api/admin/cheat-reports/${encodeURIComponent(id)}/resolve`, { confirm });
      if (!res.ok) {
        window.alert(adminApiError(res.data));
        if (res.status === 409) void load(page);
        return;
      }
      void load(page);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section id="adm-cheat" role="tabpanel" data-testid="adm-cheat">
      {loaded && pg && <p id="ch-total" class="muted small">{t('admin.c_open', { n: pg.total })}</p>}
      {errMsg && <p id="ch-msg" class="pnote" role="alert">{errMsg}</p>}
      {loaded && !errMsg && !reports.length && <p id="ch-msg" class="pnote">{t('admin.c_empty')}</p>}
      <div id="ch-list" class="prows prows--tickets" aria-live="polite">
        {reports.map((r) => (
          <div key={r.id} class="prow adm-report">
            <div class="adm-meta">
              <b>{r.accused.displayName}</b>
              <span class="muted small">{r.accused.username}</span>
              <span class="pbadge">{t('admin.c_history', { open: r.accusedOpenGames, confirmed: r.accusedConfirmedGames })}</span>
              <span class="muted small">{t('admin.c_by', { name: r.reporter.displayName })}</span>
              <time class="muted small">{new Date(r.createdAt).toLocaleString()}</time>
            </div>
            {r.game && (
              <p class="pnote">
                <span>{`${t('admin.c_game', { black: r.game.black, white: r.game.white, side: t(`admin.c_side_${r.game.accusedSide}`) })} `}</span>
                <a href={href(replayPath(r.game.id))} target="_blank" rel="noopener">{t('admin.c_open_replay')}</a>
              </p>
            )}
            <p class="pnote">{t('admin.c_reason', { reason: r.reason })}</p>
            <div class="pactions">
              <button type="button" class="pbtn pbtn--ghost pbtn--sm" disabled={busyId === r.id} onClick={() => void resolve(r.id, false)}>
                {t('admin.c_dismiss')}
              </button>
              <button type="button" class="pbtn pbtn--primary pbtn--sm" disabled={busyId === r.id} onClick={() => void resolve(r.id, true)}>
                {t('admin.c_confirm')}
              </button>
            </div>
          </div>
        ))}
      </div>
      <AdminPager id="ch-pager" pg={pg} onPage={setPage} />
    </section>
  );
}

// ── Clubs tab (perm club.manage) ────────────────────────────────────────────

const CLUB_LABELS: Record<string, string> = {
  hide: 'Ẩn nhóm', show: 'Hiện nhóm', lock: 'Khóa nhóm', unlock: 'Mở khóa', delete: 'Xóa nhóm',
  remove: 'Gỡ tin nhắn', dismiss: 'Bỏ qua báo cáo', uphold: 'Gỡ tin bị báo cáo',
};

interface ClubDirItem { slug: string; name: string; hidden?: boolean; locked?: boolean }
interface ClubReportItem {
  id: number;
  slug: string;
  name: string;
  reason: string;
  excerpt: string;
  prior?: Array<{ body: string; editedAt?: string }> | null;
  later?: { action: 'edited' | 'deleted'; body?: string; at?: string } | null;
}
interface ClubAuditItem { created_at: string; username?: string; action: string; slug?: string; detail?: string }
interface ClubDirectory { clubs: ClubDirItem[]; total: number; reports: ClubReportItem[]; history: ClubAuditItem[] }
interface ClubDetail {
  slug: string;
  name: string;
  description?: string;
  hidden?: boolean;
  locked?: boolean;
  messages: Array<{ id: number; username: string; body?: string | null; kind: string }>;
  log: Array<{ at: string; actor?: { username?: string }; type?: string; target?: { username?: string }; detail?: string }>;
}

export function ClubsTab() {
  const [queryInput, setQueryInput] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [dir, setDir] = useState<ClubDirectory | null>(null);
  const [detail, setDetail] = useState<ClubDetail | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const verRef = useRef(0);
  const detailRef = useRef<HTMLElement>(null);

  async function api(path: string, body?: unknown) {
    const res = await adminFetch<any>(body ? 'POST' : 'GET', `/api/admin/clubs${path}`, body);
    if (!res.ok) throw new Error(res.data?.error || 'Không thể tải hội nhóm.');
    return res.data;
  }

  async function loadDir(nextPage: number, nextQ: string) {
    const token = ++verRef.current;
    try {
      const d: ClubDirectory = await api(`?page=${nextPage}&q=${encodeURIComponent(nextQ)}`);
      if (token !== verRef.current) return;
      setDir(d);
      setDetail(null);
      setStatus(`${d.total} hội nhóm`);
    } catch (e: any) {
      setStatus(e?.message || 'Không thể tải hội nhóm.');
    }
  }

  useEffect(() => { void loadDir(page, q); }, [page, q]);

  async function openClub(slug: string) {
    const token = ++verRef.current;
    try {
      const d = await api(`/${encodeURIComponent(slug)}`);
      if (token !== verRef.current) return;
      setDetail({ ...d, slug });
      requestAnimationFrame(() => { detailRef.current?.scrollIntoView?.({ block: 'start' }); });
    } catch (e: any) {
      setStatus(e?.message || 'Không thể tải hội nhóm.');
    }
  }

  async function runAction(slug: string, kind: string, id?: number) {
    const label = CLUB_LABELS[kind] || kind;
    if (!window.confirm(`${label} · ${slug}?`)) return;
    const key = `${slug}:${kind}:${id ?? ''}`;
    setBusyKey(key);
    try {
      await api(`/${encodeURIComponent(slug)}/actions`, { action: kind, id });
      await loadDir(page, q);
      if (kind !== 'delete') await openClub(slug);
    } catch (e: any) {
      setStatus(e?.message || 'Không thể tải hội nhóm.');
    } finally {
      setBusyKey(null);
    }
  }

  const ActBtn = ({ slug, kind, id }: { slug: string; kind: string; id?: number }) => {
    const key = `${slug}:${kind}:${id ?? ''}`;
    return (
      <button type="button" class="pbtn pbtn--sm" disabled={busyKey === key} onClick={() => void runAction(slug, kind, id)}>
        {CLUB_LABELS[kind] || kind}
      </button>
    );
  };

  return (
    <section id="adm-clubs" role="tabpanel" data-testid="adm-clubs">
      <form id="ac-search" class="pform" onSubmit={(e) => { e.preventDefault(); setQ(queryInput); setPage(1); }}>
        <label for="ac-query">Tìm hội nhóm</label>
        <div class="pform__row">
          <input id="ac-query" type="search" maxLength={60} value={queryInput} onInput={(e) => setQueryInput(e.currentTarget.value)} />
          <button type="submit" class="pbtn">Tìm</button>
        </div>
      </form>
      <p id="ac-status" role="status">{status}</p>
      <div id="ac-list" class="prows">
        {(dir?.clubs ?? []).map((c) => (
          <button key={c.slug} type="button" class="pbtn pbtn--sm" onClick={() => void openClub(c.slug)}>
            {c.name + (c.hidden ? ' · Đã ẩn' : '') + (c.locked ? ' · Đã khóa' : '')}
          </button>
        ))}
      </div>
      <div id="ac-pages" class="pactions">
        {page > 1 && <button type="button" class="pbtn pbtn--sm" onClick={() => setPage((p) => p - 1)}>Trang trước</button>}
        {dir && page * 30 < dir.total && <button type="button" class="pbtn pbtn--sm" onClick={() => setPage((p) => p + 1)}>Trang sau</button>}
      </div>
      <h3>Báo cáo đang chờ</h3>
      <div id="ac-reports" class="prows">
        {(dir?.reports ?? []).map((r) => (
          <div key={r.id} class="prow">
            {[r.name, r.reason, decodeClubText(r.excerpt)].join(' · ')}
            {(r.prior || []).map((p, i) => <p key={i} class="pnote">{`Bản trước: ${decodeClubText(p.body)}`}</p>)}
            {r.later?.action === 'edited' && <p class="pnote">{`Sau báo cáo, đã sửa thành: ${decodeClubText(r.later.body)}`}</p>}
            {r.later?.action === 'deleted' && <p class="pnote">{`Sau báo cáo, đã xoá lúc ${new Date(r.later.at || '').toLocaleString()}`}</p>}
            <ActBtn slug={r.slug} kind="dismiss" id={r.id} />
            <ActBtn slug={r.slug} kind="uphold" id={r.id} />
          </div>
        ))}
      </div>
      {detail && (
        <section id="ac-detail" class="ppanel" ref={detailRef}>
          <h2>{detail.name}</h2>
          <p>{detail.description || ''}</p>
          <div class="pactions">
            <ActBtn slug={detail.slug} kind={detail.hidden ? 'show' : 'hide'} />
            <ActBtn slug={detail.slug} kind={detail.locked ? 'unlock' : 'lock'} />
            <ActBtn slug={detail.slug} kind="delete" />
          </div>
          <h3>Tin nhắn</h3>
          {detail.messages.map((m) => (
            <div key={m.id} class="prow">
              {`${m.username} · ${m.body ? decodeClubText(m.body) : m.kind}`}
              <ActBtn slug={detail.slug} kind="remove" id={m.id} />
            </div>
          ))}
          <h3>Nhật ký hội nhóm</h3>
          {detail.log.map((l, i) => (
            <p key={i}>{[new Date(l.at).toLocaleString(), l.actor?.username, l.type, l.target?.username, l.detail].filter(Boolean).join(' · ')}</p>
          ))}
        </section>
      )}
      <h3>Nhật ký quản trị</h3>
      <div id="ac-audit">
        {(dir?.history ?? []).map((l, i) => (
          <p key={i}>{[new Date(l.created_at).toLocaleString(), l.username, CLUB_LABELS[l.action] || l.action, l.slug, l.detail].filter(Boolean).join(' · ')}</p>
        ))}
      </div>
    </section>
  );
}

// ── News tab (perm news.manage) ─────────────────────────────────────────────

interface NewsItem { id: string; body: string; link?: string | null; createdAt: string }

export function NewsTab() {
  const [items, setItems] = useState<NewsItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [body, setBody] = useState('');
  const [link, setLink] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  async function load() {
    try {
      const r = await adminFetch<{ items?: NewsItem[]; code?: string; error?: string }>('GET', '/api/admin/news');
      if (!r.ok) { setItems([]); setMsg(adminApiError(r.data)); return; }
      setItems(r.data.items ?? []);
      setLoaded(true);
    } catch {
      setMsg(t('admin.error'));
    }
  }

  useEffect(() => { void load(); }, []);

  function resetForm() {
    setEditing(null);
    setBody('');
    setLink('');
  }

  function startEdit(item: NewsItem) {
    setEditing(item.id);
    setBody(item.body);
    setLink(item.link || '');
    bodyRef.current?.focus();
  }

  async function onSubmit(e: Event) {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    const payload = { body, link: link.trim() };
    try {
      const r = editing
        ? await adminFetch('PUT', `/api/admin/news/${encodeURIComponent(editing)}`, payload)
        : await adminFetch('POST', '/api/admin/news', payload);
      if (!r.ok) { setMsg(adminApiError(r.data)); return; }
      resetForm();
      void load();
    } catch {
      setMsg(t('admin.error'));
    } finally {
      setBusy(false);
    }
  }

  async function removeItem(id: string) {
    if (!window.confirm(t('admin.n_delete_confirm'))) return;
    setBusy(true);
    try {
      const r = await adminFetch('DELETE', `/api/admin/news/${encodeURIComponent(id)}`);
      if (!r.ok) { setMsg(adminApiError(r.data)); return; }
      if (editing === id) resetForm();
      void load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="adm-news" role="tabpanel" data-testid="adm-news">
      <form id="nw-form" class="pform" onSubmit={(e) => void onSubmit(e)}>
        <p class="muted small pform__hint">{t('admin.n_hint')}</p>
        <label for="nw-body">{t('admin.n_body')}</label>
        <textarea id="nw-body" ref={bodyRef} rows={2} maxLength={200} required value={body} onInput={(e) => setBody(e.currentTarget.value)} />
        <label for="nw-link">{t('admin.n_link')}</label>
        <input id="nw-link" type="text" maxLength={200} autocomplete="off" placeholder="/puzzles" value={link} onInput={(e) => setLink(e.currentTarget.value)} />
        <div class="pactions">
          <button type="submit" id="nw-save" class="pbtn pbtn--primary" disabled={busy}>
            {t(editing ? 'admin.n_update' : 'admin.n_publish')}
          </button>
          {editing && (
            <button type="button" id="nw-cancel" class="pbtn pbtn--ghost" onClick={resetForm}>
              {t('admin.n_cancel')}
            </button>
          )}
        </div>
      </form>
      {msg && <p id="nw-msg" class="pnote" role="alert">{msg}</p>}
      <div id="nw-list" class="prows prows--tickets" aria-live="polite">
        {loaded && !items.length && <p class="muted small">{t('admin.n_empty')}</p>}
        {items.map((item, i) => (
          <div key={item.id} class="prow">
            <div class="prow__body">
              <div class="prow__t">{item.body}</div>
              <div class="prow__meta">
                {i === 0 && <span>{t('admin.n_live')}</span>}
                <span>{new Date(item.createdAt).toLocaleString()}</span>
                {item.link && <span>{item.link}</span>}
              </div>
            </div>
            <div class="pactions">
              <button type="button" class="pbtn pbtn--ghost pbtn--sm" onClick={() => startEdit(item)}>{t('admin.n_edit')}</button>
              <button type="button" class="pbtn pbtn--ghost pbtn--sm" disabled={busy} onClick={() => void removeItem(item.id)}>{t('admin.n_delete')}</button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
