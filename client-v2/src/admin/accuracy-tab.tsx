/** accuracy-tab.tsx — pending Accuracy Check requests, for the engine owner's account only (#645). */
import { useEffect, useState } from 'preact/hooks';
import { t } from '../i18n';
import { href, replayPath } from '../router';
import { adminApiError, adminFetch, type Pagination } from './shared';
import { Button } from '../ui';

interface Item {
  id: number; gameId: string; source: 'game' | 'tournament'; createdAt: string;
  black: string | null; white: string | null; moves: number; requesters: string[];
}

export function AccuracyTab({ onCount }: { onCount?: (n: number) => void }) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [errMsg, setErrMsg] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);

  async function load() {
    try {
      const res = await adminFetch<{ items?: Item[]; pagination?: Pagination; code?: string; error?: string }>('GET', '/api/accuracy/queue');
      if (!res.ok) { setErrMsg(adminApiError(res.data)); return; }
      setItems(res.data.items ?? []);
      onCount?.(res.data.pagination?.total ?? 0);
      setErrMsg('');
    } catch { setErrMsg(t('admin.error')); }
  }
  // The check runs in the replay tab: refresh when the owner comes back to this one.
  useEffect(() => {
    void load();
    const onFocus = () => void load();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, []);

  async function decline(id: number) {
    setBusyId(id);
    try {
      const res = await adminFetch('POST', `/api/accuracy/queue/${id}/decline`, {});
      if (res.ok || res.status === 404) await load();
      else setErrMsg(adminApiError(res.data));
    } catch { setErrMsg(t('admin.error')); }
    setBusyId(null);
  }

  return (
    <section id="adm-accuracy" role="tabpanel" data-testid="adm-accuracy">
      {errMsg && <p class="pnote" role="alert">{errMsg}</p>}
      {items && !errMsg && !items.length && <p class="pnote">{t('admin.a_empty')}</p>}
      <div class="ptable-wrap" aria-live="polite">
        {!!items?.length && (
          <table class="ptable">
            <thead>
              <tr>
                {(['a_col_game', 'a_col_moves', 'a_col_by', 'r_col_time'] as const).map((k) => <th key={k} scope="col">{t(`admin.${k}`)}</th>)}
                <th scope="col">{t('admin.r_review')}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((r) => (
                <tr key={r.id}>
                  <td>{r.black ?? '?'} vs {r.white ?? '?'}</td>
                  <td>{r.moves}</td>
                  <td>{r.requesters.join(', ')}</td>
                  <td><time class="muted small" dateTime={r.createdAt}>{new Date(r.createdAt).toLocaleString()}</time></td>
                  <td>
                    <a class="pbtn pbtn--sm pbtn--primary" target="_blank" rel="noopener"
                      href={`${href(replayPath(r.gameId, r.source === 'tournament' ? { source: 'tournament' } : {}))}#accuracy`}>{t('admin.a_open')}</a>{' '}
                    <Button small variant="ghost" disabled={busyId === r.id} onClick={() => void decline(r.id)}>{t('admin.a_decline')}</Button>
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
