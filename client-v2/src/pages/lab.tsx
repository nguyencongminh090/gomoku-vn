/** lab.tsx — one page that shows, on any device, the numbers the prototype is judged on. Nothing leaves the device. */
import { Fragment } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { EnginePanel } from '../engine-panel';
import { LAB } from '../engine';
import { t } from '../i18n';
import { engineRun, moveAckMs, movePaintMs, percentile, ready } from '../metrics';
import { me, request } from '../socket';
import { Link } from '../ui';
import { KitGallery } from './kit-gallery';

const ms = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `${Math.round(v)} ms`);

function beacon(): string {
  const r = performance.getEntriesByType('resource').find((e) => e.name.includes('cloudflareinsights.com') || e.name.includes('/cdn-cgi/rum'));
  return r ? `seen, ${Math.round(r.duration)} ms` : 'not on this page';
}

export default function Lab() {
  const [copied, setCopied] = useState(false);
  const [pings, setPings] = useState<number[]>([]);
  const [pinging, setPinging] = useState(false);
  const pingingRef = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const signedIn = !!me.value;
  const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  const e = engineRun.value;
  const facts: Array<[string, string]> = [
    ['build', __COMMIT__],
    ['crossOriginIsolated', String(globalThis.crossOriginIsolated)],
    ['SharedArrayBuffer', String(typeof SharedArrayBuffer === 'function')],
    ['Web Locks', String(!!navigator.locks)],
    ['cores', String(navigator.hardwareConcurrency)],
    ['TTFB', ms(nav?.responseStart)],
    ['DOMContentLoaded', ms(nav?.domContentLoadedEventEnd)],
    ...Object.entries(ready.value).map(([k, v]): [string, string] => [`ready: ${k}`, ms(v)]),
    ['socket RTT p50 / p95', `${ms(percentile(pings, 50))} / ${ms(percentile(pings, 95))}`],
    ['move ack p50 / p95', `${ms(percentile(moveAckMs, 50))} / ${ms(percentile(moveAckMs, 95))} (n=${moveAckMs.length})`],
    ['move → next frame p50', ms(percentile(movePaintMs, 50))],
    ['engine', e ? `${e.variant}, ${e.threads} threads, ${Math.round(e.nps / 1000)} kn/s, depth ${e.depth}, load ${e.loadMs} ms` : '—'],
    ['Cloudflare beacon', beacon()],
    ['browser', navigator.userAgent],
  ];
  async function copy() {
    try {
      await navigator.clipboard.writeText(facts.map(([k, v]) => `${k}: ${v}`).join('\n'));
      setCopied(true);
    } catch { /* refused: the list is selectable text */ }
  }
  async function ping() {
    if (pingingRef.current || !me.value) return;
    pingingRef.current = true;
    setPinging(true);
    const out: number[] = [];
    try {
      for (let i = 0; i < 20; i++) {
        if (!mounted.current || !me.value) break;
        const at = performance.now();
        try { await request('net:ping', {}, 5000); out.push(performance.now() - at); } catch { /* lost: not a sample */ }
        if (!mounted.current) return;
        setPings([...out]);
      }
    } finally {
      pingingRef.current = false;
      if (mounted.current) setPinging(false);
    }
  }
  return (
    <main class="papp v2-home">
      <h1>{t('v2.lab')}</h1>
      <dl class="v2-facts" data-testid="lab">{facts.map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd>{v}</dd></Fragment>)}</dl>
      <div class="v2-row">
        {signedIn && <button type="button" class="pbtn" data-testid="ping" disabled={pinging} onClick={() => void ping()}>Ping ×20</button>}
        <button type="button" class="pbtn" data-testid="copy" onClick={() => void copy()}>{t(copied ? 'v2.copied' : 'v2.copy')}</button>
      </div>
      {signedIn
        ? <EnginePanel gameId={LAB} boardSize={15} />
        : <p class="v2-box" data-testid="lab-login"><Link to="/login">{t('login.btn_login')}</Link></p>}
      <KitGallery />
    </main>
  );
}
