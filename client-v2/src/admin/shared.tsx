/** shared.tsx — small helpers shared only across the lazy admin chunk (F598). */
import { t } from '../i18n';

export interface Pagination {
  page: number;
  total: number;
  totalPages: number;
}

export function adminApiError(data: { code?: string; error?: string } | null | undefined, fallback = 'admin.error'): string {
  if (data?.code) {
    const k = `err.${data.code.toLowerCase()}`;
    const msg = t(k);
    if (msg !== k) return msg;
  }
  return data?.error || t(fallback);
}

export async function adminFetch<T = any>(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  url: string,
  body?: unknown,
): Promise<{ ok: boolean; status: number; data: T }> {
  const res = await fetch(url, {
    method,
    credentials: 'same-origin',
    cache: method === 'GET' ? 'no-store' : undefined,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as T;
  return { ok: res.ok, status: res.status, data };
}

export function AdminPager({ id, pg, onPage }: { id?: string; pg: Pagination | null | undefined; onPage: (p: number) => void }) {
  if (!pg || pg.totalPages <= 1) return <div id={id} class="ppager" />;
  return (
    <div id={id} class="ppager">
      <button type="button" class="pbtn" disabled={pg.page <= 1} onClick={() => onPage(pg.page - 1)}>{t('rankings.prev')}</button>
      <span>{pg.page} / {pg.totalPages}</span>
      <button type="button" class="pbtn" disabled={pg.page >= pg.totalPages} onClick={() => onPage(pg.page + 1)}>{t('rankings.next')}</button>
    </div>
  );
}
