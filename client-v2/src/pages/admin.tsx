/**
 * admin.tsx — v2 SPA staff console (F598), parity with client/admin.html + client/js/admin*.js.
 * Loaded lazily ONLY after AdminGate confirms /api/admin/me grants at least one tab permission.
 * Pulls in puzzles.css, admin-integrity-viz.js, puzzle-board.js, coords.js, escape-utils.js, and
 * virtual:i18n-admin/* exclusively into this chunk so non-admin bundles carry zero admin code.
 */
import '@v1/css/puzzles.css';
import './admin.css';
import { useEffect, useState } from 'preact/hooks';
import { lang, registerDictLoader, t, type Lang } from '../i18n';
import { Link } from '../ui';
import { PuzzlesTab } from '../admin/puzzles-tab';
import { UsersTab } from '../admin/users-tab';
import { IntegrityTab } from '../admin/integrity-tab';
import { CheatTab, ClubsTab, NewsTab, ReportsTab } from '../admin/moderation-tabs';

export type AdminTabId = 'puzzles' | 'reports' | 'cheat' | 'integrity' | 'users' | 'clubs' | 'news';

interface TabDef {
  id: AdminTabId;
  perm: string;
  labelKey: string;
  countUrl?: string;
}

const TABS: TabDef[] = [
  { id: 'puzzles', perm: 'puzzle.review', labelKey: 'admin.tab_puzzles', countUrl: '/api/puzzles/review' },
  { id: 'reports', perm: 'cheat.review', labelKey: 'admin.tab_reports' },
  { id: 'cheat', perm: 'cheat.review', labelKey: 'admin.tab_cheat', countUrl: '/api/admin/cheat-reports?page=1' },
  { id: 'integrity', perm: 'rating.integrity', labelKey: 'admin.tab_integrity' },
  { id: 'users', perm: 'user.manage', labelKey: 'admin.tab_users' },
  { id: 'clubs', perm: 'club.manage', labelKey: 'shell.clubs_short' },
  { id: 'news', perm: 'news.manage', labelKey: 'admin.tab_news' },
];

const loadAdminDict = async (l: Lang): Promise<Record<string, string>> =>
  (l === 'en' ? await import('virtual:i18n-admin/en') : await import('virtual:i18n-admin/vi')).default;

export interface AdminPageProps {
  role: string;
  permissions: string[];
}

export default function AdminPage({ role, permissions }: AdminPageProps) {
  const allowed = TABS.filter((tab) => permissions.includes(tab.perm));
  const allowedKey = allowed.map((tab) => tab.id).join(',');

  const pickFromHash = (): AdminTabId | null => {
    if (!allowed.length) return null;
    const want = location.hash.slice(1) as AdminTabId;
    return allowed.some((tab) => tab.id === want) ? want : allowed[0]!.id;
  };

  const [dictReady, setDictReady] = useState(false);
  const [active, setActive] = useState<AdminTabId | null>(() => pickFromHash());
  const [mounted, setMounted] = useState<Set<AdminTabId>>(() => {
    const first = pickFromHash();
    return first ? new Set([first]) : new Set();
  });
  const [counts, setCounts] = useState<Partial<Record<AdminTabId, number>>>({});

  // Subscribe to lang.value so tab labels re-render on VI ↔ EN switch.
  void lang.value;

  useEffect(() => {
    let alive = true;
    void registerDictLoader(loadAdminDict).then(() => { if (alive) setDictReady(true); });
    return () => { alive = false; };
  }, []);

  // Re-evaluate allowed tab when permissions change (e.g. account switch).
  useEffect(() => {
    const first = pickFromHash();
    setActive(first);
    setMounted(first ? new Set([first]) : new Set());
  }, [allowedKey]);

  // Sync active tab with location.hash.
  useEffect(() => {
    const onHash = () => {
      const next = pickFromHash();
      if (!next) return;
      setActive(next);
      setMounted((prev) => (prev.has(next) ? prev : new Set([...prev, next])));
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [allowedKey]);

  // Load open-queue counts ONLY for tabs the caller is permitted to see.
  useEffect(() => {
    let alive = true;
    for (const tab of allowed) {
      if (!tab.countUrl) continue;
      fetch(tab.countUrl, { credentials: 'same-origin' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!alive || !d?.pagination || typeof d.pagination.total !== 'number') return;
          setCounts((prev) => ({ ...prev, [tab.id]: d.pagination.total }));
        })
        .catch(() => { /* label stays plain */ });
    }
    return () => { alive = false; };
  }, [allowedKey]);

  function selectTab(id: AdminTabId) {
    if (!allowed.some((tab) => tab.id === id)) return;
    if (location.hash !== `#${id}`) {
      history.replaceState(null, '', `${location.pathname}${location.search}#${id}`);
    }
    setActive(id);
    setMounted((prev) => (prev.has(id) ? prev : new Set([...prev, id])));
  }

  if (!allowed.length) {
    return (
      <main class="papp adm" role="main">
        <div class="pintro"><h1>{t('admin.h1')}</h1></div>
        <p id="adm-msg" class="pnote" role="alert">{t('admin.forbidden')}</p>
      </main>
    );
  }

  if (!dictReady) {
    return (
      <main class="papp adm" role="main" aria-busy="true">
        <div class="pintro"><h1>{t('admin.h1')}</h1></div>
      </main>
    );
  }

  const updateCount = (id: AdminTabId) => (n: number) => setCounts((prev) => ({ ...prev, [id]: n }));

  return (
    <main class="papp adm" role="main" data-testid="admin-console">
      <div class="pintro">
        <div class="adm-head__title">
          <h1>{t('admin.h1')}</h1>
          <p id="adm-role" class="muted small">{t(`admin.role_${role}`)}</p>
        </div>
        <div class="adm-tools">
          <a class="pbtn pbtn--ghost pbtn--sm" href="/diagnostic.html" target="_blank" rel="noopener" data-testid="adm-link-diag">
            {t('v2.diagnostics')}
          </a>
          <Link to="/tournaments" class="pbtn pbtn--ghost pbtn--sm" data-testid="adm-link-tournaments">
            {t('shell.tournaments_short')}
          </Link>
          <Link to="/clubs" class="pbtn pbtn--ghost pbtn--sm" data-testid="adm-link-clubs">
            {t('shell.clubs_short')}
          </Link>
        </div>
      </div>

      <div id="adm-tabs" class="ptabs ui-tabs--folder" role="tablist">
        {allowed.map((tab) => {
          const on = active === tab.id;
          const n = counts[tab.id];
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`adm-tab-${tab.id}`}
              class="ptab"
              data-tab={tab.id}
              data-perm={tab.perm}
              aria-selected={on ? 'true' : 'false'}
              onClick={() => selectTab(tab.id)}
            >
              <span>{t(tab.labelKey)}</span>
              {typeof n === 'number' && <span class="ptab__n">{` (${n})`}</span>}
            </button>
          );
        })}
      </div>

      {mounted.has('puzzles') && (
        <div class="adm-panel" hidden={active !== 'puzzles'}>
          <PuzzlesTab onCount={updateCount('puzzles')} />
        </div>
      )}
      {mounted.has('reports') && (
        <div class="adm-panel" hidden={active !== 'reports'}>
          <ReportsTab onJumpTab={(tab) => selectTab(tab as AdminTabId)} />
        </div>
      )}
      {mounted.has('cheat') && (
        <div class="adm-panel" hidden={active !== 'cheat'}>
          <CheatTab onCount={updateCount('cheat')} />
        </div>
      )}
      {mounted.has('integrity') && (
        <div class="adm-panel" hidden={active !== 'integrity'}>
          <IntegrityTab />
        </div>
      )}
      {mounted.has('users') && (
        <div class="adm-panel" hidden={active !== 'users'}>
          <UsersTab />
        </div>
      )}
      {mounted.has('clubs') && (
        <div class="adm-panel" hidden={active !== 'clubs'}>
          <ClubsTab />
        </div>
      )}
      {mounted.has('news') && (
        <div class="adm-panel" hidden={active !== 'news'}>
          <NewsTab />
        </div>
      )}
    </main>
  );
}
