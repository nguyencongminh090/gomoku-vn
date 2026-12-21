/** users-tab.tsx — "Người dùng" tab (perm user.manage), parity with client/js/admin-users.js. */
import { useEffect, useState } from 'preact/hooks';
import { t } from '../i18n';
import { confirmDialog } from '../confirm-dialog';
import { adminApiError, adminFetch, AdminPager, type Pagination } from './shared';
import { frameClass, PlayerPhoto } from '../player-avatar';
import { Button } from '../ui';

const ROLES = ['member', 'moderator', 'admin'] as const;

interface AdminUserRow {
  id: string;
  username: string;
  displayName: string;
  role: string;
  locked: boolean;
  google?: boolean;
  frameTier?: number; avatarUrl?: string | null;
  lastIp?: string | null;
  lastIpGeo?: string | null;
}
interface GraphNode { id: string; name: string; role?: string; deleted?: boolean }
interface GraphEdge {
  from: string;
  to: string;
  action: string;
  at: string;
  detail: { from?: string; to?: string; reason?: string };
}
interface UserDetail { user: AdminUserRow; nodes: GraphNode[]; edges: GraphEdge[] }

function nameOf(nodes: GraphNode[], id: string): string {
  return (nodes.find((n) => n.id === id) || { name: '?' }).name;
}

function describeEdge(e: GraphEdge, nodes: GraphNode[]): string {
  return t(`admin.u_edge_${e.action}`, {
    actor: nameOf(nodes, e.from),
    target: nameOf(nodes, e.to),
    from: e.detail?.from ?? '',
    to: e.detail?.to ?? '',
    reason: e.detail?.reason || '',
  });
}

function UserGraph({ data, onOpen }: { data: UserDetail; onOpen: (id: string) => void }) {
  const cx = 160; const cy = 120; const R = 85;
  const others = data.nodes.filter((n) => n.id !== data.user.id);
  const pos = new Map<string, { x: number; y: number }>([[data.user.id, { x: cx, y: cy }]]);
  others.forEach((n, i) => {
    const a = (2 * Math.PI * i) / Math.max(others.length, 1) - Math.PI / 2;
    pos.set(n.id, { x: cx + R * Math.cos(a), y: cy + R * Math.sin(a) });
  });

  const seen = new Map<string, number>();
  const lines = data.edges.map((e, i) => {
    const a = pos.get(e.from); const b = pos.get(e.to);
    if (!a || !b) return null;
    const key = [e.from, e.to].sort().join('|');
    const k = seen.get(key) || 0;
    seen.set(key, k + 1);
    const dx = b.x - a.x; const dy = b.y - a.y; const len = Math.hypot(dx, dy) || 1;
    const off = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 6;
    const ox = (-dy / len) * off; const oy = (dx / len) * off;
    return (
      <line key={i} x1={a.x + ox} y1={a.y + oy} x2={b.x + ox} y2={b.y + oy} class={`us-edge us-edge--${e.action}`}>
        <title>{describeEdge(e, data.nodes)}</title>
      </line>
    );
  });

  return (
    <svg id="us-graph" class="us-graph" viewBox="0 0 320 240" role="img" aria-label={t('admin.u_graph')}>
      {lines}
      {data.nodes.map((n) => {
        const p = pos.get(n.id)!;
        const self = n.id === data.user.id;
        return (
          <g key={n.id}>
            <circle
              cx={p.x}
              cy={p.y}
              r={self ? 16 : 12}
              class={`us-node${self ? ' us-node--self' : ''}`}
              onClick={() => { if (!self && !n.deleted) onOpen(n.id); }}
            >
              <title>{n.name + (n.role ? ` · ${t(`admin.role_${n.role}`)}` : '')}</title>
            </circle>
            <text x={p.x} y={p.y + (self ? 28 : 24)}>{n.name.length > 12 ? `${n.name.slice(0, 11)}…` : n.name}</text>
          </g>
        );
      })}
    </svg>
  );
}

export function UsersTab() {
  const [queryInput, setQueryInput] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [pg, setPg] = useState<Pagination | null>(null);
  const [listMsg, setListMsg] = useState('');
  const [detail, setDetail] = useState<UserDetail | null>(null);
  const [reason, setReason] = useState('');
  const [roleVal, setRoleVal] = useState('member');
  const [status, setStatus] = useState<{ msg: string; good: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  async function loadList(nextPage: number, nextQ: string) {
    try {
      const res = await adminFetch<{ users?: AdminUserRow[]; pagination?: Pagination; code?: string; error?: string }>(
        'GET', `/api/admin/users?page=${nextPage}&q=${encodeURIComponent(nextQ)}`,
      );
      if (!res.ok) { setListMsg(adminApiError(res.data)); return; }
      const rows = res.data.users ?? [];
      setUsers(rows);
      setPg(res.data.pagination ?? null);
      setListMsg(rows.length ? '' : t('admin.u_none'));
    } catch {
      setListMsg(t('admin.error'));
    }
  }

  useEffect(() => { void loadList(page, q); }, [page, q]);

  async function openUser(id: string) {
    try {
      const res = await adminFetch<UserDetail & { code?: string; error?: string }>('GET', `/api/admin/users/${encodeURIComponent(id)}`);
      if (!res.ok) { setStatus({ msg: adminApiError(res.data), good: false }); return; }
      setDetail(res.data);
      setRoleVal(res.data.user.role);
      setReason('');
      setStatus(null);
    } catch {
      setStatus({ msg: t('admin.error'), good: false });
    }
  }

  async function applyChange(fn: () => Promise<{ ok: boolean; data: any }>) {
    if (busy || !detail) return;
    setBusy(true);
    try {
      const res = await fn();
      if (!res.ok) {
        setStatus({ msg: adminApiError(res.data), good: false });
        setRoleVal(detail.user.role);
        return;
      }
      await openUser(detail.user.id);
      setStatus({ msg: t('admin.u_saved'), good: true });
      void loadList(page, q);
    } catch {
      setStatus({ msg: t('admin.error'), good: false });
      setRoleVal(detail.user.role);
    } finally {
      setBusy(false);
    }
  }

  const u = detail?.user ?? null;
  const ipParts = u ? [u.lastIp, u.lastIpGeo].filter(Boolean) : [];

  return (
    <section id="adm-users" role="tabpanel" data-testid="adm-users">
      <form id="us-form" class="pform us-search" role="search" onSubmit={(e) => { e.preventDefault(); setQ(queryInput.trim()); setPage(1); }}>
        <input
          id="us-q"
          type="search"
          maxLength={50}
          autocomplete="off"
          placeholder={t('admin.u_search')}
          aria-label={t('admin.u_search')}
          value={queryInput}
          onInput={(e) => setQueryInput(e.currentTarget.value)}
        />
      </form>
      {listMsg && <p id="us-msg" class="pnote">{listMsg}</p>}
      <div class="pz-review">
        <div>
          <div id="us-list" class="prows prows--tickets" aria-live="polite">
            {users.map((row) => (
              <button
                key={row.id}
                type="button"
                data-id={row.id}
                class={`prow us-row${u?.id === row.id ? ' is-active' : ''}`}
                onClick={() => void openUser(row.id)}
              >
                <div class="prow__body">
                  <b class="prow__t">{row.displayName}</b>
                  <div class="prow__meta">
                    <span class="muted small">{row.username}</span>
                    {(row.lastIpGeo || row.lastIp) && <span class="muted small">{` · ${row.lastIpGeo || row.lastIp}`}</span>}
                  </div>
                </div>
                <div class="us-row__badges">
                  <span class={`pbadge us-role us-role--${row.role}`}>{t(`admin.role_${row.role}`)}</span>
                  {row.locked && <span class="pbadge pz-dup">{t('admin.u_locked')}</span>}
                </div>
              </button>
            ))}
          </div>
          <AdminPager id="us-pager" pg={pg} onPage={setPage} />
        </div>
        {detail && u && (
          <div id="us-detail" class="ppanel">
            <h2 id="us-name" class="pz-title">{u.displayName}</h2>
            <p id="us-meta" class="muted small">
              {u.username + (u.google ? ' · Google' : '') + (u.locked ? ` · ${t('admin.u_locked')}` : '')}
            </p>
            {ipParts.length > 0 && <p id="us-ip" class="muted small">{t('admin.u_last_ip', { value: ipParts.join(' · ') })}</p>}
            {u.avatarUrl && (
              <div id="us-avatar" class="us-avatar">
                <span class={'admin-photo' + frameClass(u.frameTier)}><PlayerPhoto id="us-avatar-img" url={u.avatarUrl} size={64} /></span>
                <Button
                  id="us-avatar-remove"
                  variant="ghost" small
                  disabled={busy}
                  onClick={async () => {
                    if (!(await confirmDialog({ message: t('admin.u_avatar_confirm'), danger: true }))) return;
                    void applyChange(() => adminFetch('DELETE', `/api/admin/users/${encodeURIComponent(u.id)}/avatar`));
                  }}
                >
                  {t('admin.u_avatar_remove')}
                </Button>
              </div>
            )}
            <div class="pform">
              <label for="us-role">{t('admin.u_role')}</label>
              <select
                id="us-role"
                value={roleVal}
                disabled={busy}
                onChange={(e) => {
                  const nextRole = e.currentTarget.value;
                  setRoleVal(nextRole);
                  void applyChange(() => adminFetch('POST', `/api/admin/users/${encodeURIComponent(u.id)}/role`, { role: nextRole }));
                }}
              >
                {ROLES.map((r) => <option key={r} value={r}>{t(`admin.role_${r}`)}</option>)}
              </select>
              {!u.locked && (
                <>
                  <label for="us-reason">{t('admin.u_reason')}</label>
                  <input id="us-reason" type="text" maxLength={200} value={reason} onInput={(e) => setReason(e.currentTarget.value)} />
                </>
              )}
              {status && <p id="us-result" class={`pz-result ${status.good ? 'is-right' : 'is-wrong'}`} role="status">{status.msg}</p>}
              <div class="pactions">
                <Button
                  id="us-lock"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => void applyChange(() => adminFetch('POST', `/api/admin/users/${encodeURIComponent(u.id)}/lock`, {
                    locked: !u.locked,
                    reason,
                  }))}
                >
                  {t(u.locked ? 'admin.u_unlock' : 'admin.u_lock')}
                </Button>
              </div>
            </div>
            <h3>{t('admin.u_graph')}</h3>
            <UserGraph data={detail} onOpen={(id) => void openUser(id)} />
            <h3>{t('admin.u_history')}</h3>
            <ol id="us-history" class="us-history">
              {!detail.edges.length
                ? <li class="muted">{t('admin.u_no_history')}</li>
                : detail.edges.map((e, i) => <li key={i}>{`${describeEdge(e, detail.nodes)} — ${new Date(e.at).toLocaleString()}`}</li>)}
            </ol>
          </div>
        )}
      </div>
    </section>
  );
}
