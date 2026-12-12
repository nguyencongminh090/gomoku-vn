/** integrity-tab.tsx — "Toàn vẹn xếp hạng" tab (perm rating.integrity), parity with admin-integrity.js + admin-integrity-viz.js. */
import { useEffect, useRef, useState } from 'preact/hooks';
import '@shared/js/admin-integrity-viz.js';
import { lang, t } from '../i18n';
import { adminApiError, adminFetch } from './shared';

interface IntegrityPlayer {
  displayName: string;
  flags: string[];
  topOpponentFriend?: boolean;
  topOpponentSameClub?: boolean;
  games: number;
  effectiveOpponents: number;
  uniqueOpponents: number;
  topGainShare: number;
  topOpponentName?: string | null;
}
interface IntegrityPair {
  aName: string;
  bName: string;
  weakerWins?: boolean;
  friends?: boolean;
  sameClub?: boolean;
  games: number;
  aWins: number;
  bWins: number;
  z: number;
}
interface IntegrityGroup { names: string[]; games: number; internalShare: number }
interface IntegrityReport {
  population: number;
  activePlayers: number;
  thresholds: { POP_MIN: number; MIN_GAMES: number };
  players: IntegrityPlayer[];
  pairs: IntegrityPair[];
  groups: IntegrityGroup[];
  viz?: { nodes?: unknown[]; edges?: unknown[]; [k: string]: unknown };
}
interface PresencePlayer {
  displayName: string;
  games: number;
  disconnects: number;
  disconnectMs?: number;
  awayCount: number;
  longestAwayMs?: number;
  ownTurnAwayShare: number;
}
interface PresenceReport { keepDays: number; minGames: number; players?: PresencePlayer[] }

const pct = (x: number) => Math.round(x * 100);
const mins = (ms?: number) => Math.round((ms || 0) / 60000);
const ctxBadges = (friends?: boolean, club?: boolean) => [friends && t('admin.i_friends'), club && t('admin.i_club')].filter(Boolean) as string[];

function Card({ title, badges, detail }: { title: string; badges: string[]; detail: string }) {
  return (
    <div class="prow ri-card">
      <div class="prow__body">
        <b class="prow__t">{title}</b>
        <p class="prow__m">{detail}</p>
      </div>
      {badges.length > 0 && (
        <div class="us-row__badges">
          {badges.map((b, i) => <span key={i} class="pbadge">{b}</span>)}
        </div>
      )}
    </div>
  );
}

function Section({ title, count, hint, children }: { title: string; count: number; hint?: string; children: any }) {
  return (
    <section class="ri-sec">
      <h3 class="ri-sec__h">
        <span>{title}</span>
        <span class={`pbadge ri-sec__n${count ? ' is-hot' : ''}`}>{count}</span>
      </h3>
      {hint && <p class="pnote">{hint}</p>}
      <div class="prows prows--tickets">
        {count ? children : <p class="pnote">{t('admin.i_empty')}</p>}
      </div>
    </section>
  );
}

export function IntegrityTab() {
  const [report, setReport] = useState<IntegrityReport | null>(null);
  const [presence, setPresence] = useState<PresenceReport | null>(null);
  const [errMsg, setErrMsg] = useState('');
  const vizRef = useRef<HTMLDivElement>(null);
  const curLang = lang.value;

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await adminFetch<IntegrityReport & { code?: string; error?: string }>('GET', '/api/admin/rating-integrity');
        if (!alive) return;
        if (!res.ok) { setErrMsg(adminApiError(res.data)); return; }
        setErrMsg('');
        setReport(res.data);
      } catch {
        if (alive) setErrMsg(t('admin.error'));
        return;
      }
      try {
        const p = await adminFetch<PresenceReport>('GET', '/api/admin/presence-signals');
        if (alive && p.ok) setPresence(p.data);
      } catch { /* collusion report still stands */ }
    })();
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const el = vizRef.current;
    const viz = (window as any).IntegrityViz;
    if (!el || !viz || !report) return;
    viz.render(el, report.viz);
  }, [report, curLang]);

  const hint = report
    ? t('admin.i_hint', { n: report.population })
      + (report.activePlayers < report.thresholds.POP_MIN
        ? ` ${t('admin.i_sparse', { n: report.thresholds.POP_MIN, min: report.thresholds.MIN_GAMES, active: report.activePlayers })}`
        : '')
    : '';

  return (
    <section id="adm-integrity" role="tabpanel" data-testid="adm-integrity">
      {hint && <p id="ri-hint" class="ri-hint">{hint}</p>}
      {errMsg && <p id="ri-msg" class="pnote" role="alert">{errMsg}</p>}
      <div id="ri-viz" class="ri-viz" ref={vizRef} hidden={!report?.viz?.nodes?.length} />
      {report && (
        <div id="ri-list" class="ri-list" aria-live="polite">
          <Section title={t('admin.i_players')} count={report.players.length}>
            {report.players.map((p, i) => (
              <Card
                key={i}
                title={p.displayName}
                badges={[...p.flags.map((f) => t(`admin.i_flag_${f}`)), ...ctxBadges(p.topOpponentFriend, p.topOpponentSameClub)]}
                detail={t('admin.i_player', { games: p.games, eff: p.effectiveOpponents, uniq: p.uniqueOpponents, share: pct(p.topGainShare), top: p.topOpponentName || '?' })}
              />
            ))}
          </Section>
          <Section title={t('admin.i_pairs')} count={report.pairs.length}>
            {report.pairs.map((p, i) => (
              <Card
                key={i}
                title={`${p.aName} – ${p.bName}`}
                badges={[p.weakerWins && t('admin.i_weaker'), ...ctxBadges(p.friends, p.sameClub)].filter(Boolean) as string[]}
                detail={t('admin.i_pair', { games: p.games, a: p.aName, aw: p.aWins, b: p.bName, bw: p.bWins, z: p.z })}
              />
            ))}
          </Section>
          <Section title={t('admin.i_groups')} count={report.groups.length}>
            {report.groups.map((g, i) => (
              <Card
                key={i}
                title={g.names.join(', ')}
                badges={[]}
                detail={t('admin.i_group', { games: g.games, share: pct(g.internalShare) })}
              />
            ))}
          </Section>
          {presence && (
            <Section
              title={t('admin.i_presence')}
              count={(presence.players || []).length}
              hint={t('admin.i_presence_hint', { days: presence.keepDays, games: presence.minGames })}
            >
              {(presence.players || []).map((p, i) => (
                <Card
                  key={i}
                  title={p.displayName}
                  badges={[
                    t('admin.i_p_games', { n: p.games }),
                    t('admin.i_p_disc', { n: p.disconnects, min: mins(p.disconnectMs) }),
                    t('admin.i_p_away', { n: p.awayCount }),
                    t('admin.i_p_longest', { s: Math.round((p.longestAwayMs || 0) / 1000) }),
                  ]}
                  detail={t('admin.i_presence_row', { share: pct(p.ownTurnAwayShare) })}
                />
              ))}
            </Section>
          )}
        </div>
      )}
    </section>
  );
}
