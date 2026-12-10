/**
 * club-calendar.tsx — the club events channel: month grid (APG grid, one tab stop on the selected day), the selected day's
 * agenda, and the staff "create event" sheet. Club times are Vietnam time (UTC+7): date and time inputs carry no zone and are
 * read as VN wall time, never the viewer's (B450, B480).
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Act } from './club-chat';
import type { ClubData, EventRow } from './club-util';
import { P, decode, ic, pad } from './club-util';
import { lang, t } from './i18n';

interface Day { y: number; m: number; d: number }
const EVENT_TITLE_MAX = 60;
const TIME_CHIPS = ['19:00', '19:30', '20:00', '21:00'];

const monthKey = (y: number, m: number) => `${y}-${pad(m)}`;
export const isoDay = (p: Day) => `${p.y}-${pad(p.m)}-${pad(p.d)}`;
const addDays = (p: Day, n: number): Day => { const v = new Date(Date.UTC(p.y, p.m - 1, p.d + n)); return { y: v.getUTCFullYear(), m: v.getUTCMonth() + 1, d: v.getUTCDate() }; };
const weekday = (p: Day) => new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay();
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
export const shiftMonth = (p: Day, n: number): Day => { const i = p.y * 12 + p.m - 1 + n; const y = Math.floor(i / 12); const m = (i % 12) + 1; return { y, m, d: Math.min(p.d, daysIn(y, m)) }; };
const vnToday = (): Day & { wd: number } => { const p = P.vnParts(Date.now())!; return { y: p.y, m: p.m, d: p.d, wd: weekday(p) }; };
const fmtDay = (p: Day, o: Intl.DateTimeFormatOptions) => new Date(Date.UTC(p.y, p.m - 1, p.d)).toLocaleDateString(lang.value, { timeZone: 'UTC', ...o });
const hhmm = (p: { hh: number; mi: number }) => `${pad(p.hh)}:${pad(p.mi)}`;
const dayOf = (iso: string): string => isoDay(P.vnParts(iso)!);
/** Month navigation lands on today in today's month, else on the 1st. */
export function monthStart(p: Day): Day { const n = vnToday(); return n.y === p.y && n.m === p.m ? { y: n.y, m: n.m, d: n.d } : { y: p.y, m: p.m, d: 1 }; }

function EventCard({ e, preview, member, staff, act, load }: { e: Partial<EventRow> & { title: string; time?: string }; preview?: boolean; member: boolean; staff: boolean; act: Act; load: () => Promise<void> }) {
  const at = e.startsAt ? P.vnParts(e.startsAt) : null;
  const past = !preview && !!e.startsAt && Date.parse(e.startsAt) <= Date.now();
  return (
    <div class={`cb-ev${past ? ' is-past' : ''}${e.mine ? ' is-going' : ''}`} data-event={preview ? undefined : e.id}>
      <span class="cb-ev__time">{at ? hhmm(at) : e.time || '--:--'}<small>GMT+7</small></span>
      <div class="cb-ev__body">
        <div class="cb-ev__t">{e.title}</div>
        <div class="cb-ev__m">{e.going ? t('clubs.event_going_n', { n: e.going }) : t('clubs.event_going_none')}</div>
        <div class="cb-ev__acts">
          {past ? <span class="cl-count">{t('clubs.event_past')}</span> : (preview || member) && (
            <button type="button" class="pbtn pbtn--sm" aria-pressed={!!e.mine} disabled={preview} title={t('clubs.event_join_hint')}
              onClick={async () => { if (await act(e.mine ? 'DELETE' : 'POST', `/events/${encodeURIComponent(e.id!)}/rsvp`)) await load(); }}>
              {e.mine && ic('check')}{t(e.mine ? 'clubs.event_going' : 'clubs.event_join')}
            </button>
          )}
          {staff && !preview && <button type="button" class="cl-ib" aria-label={t('clubs.delete_event')} title={t('clubs.delete_event')} onClick={async () => { if (await act('DELETE', `/events/${encodeURIComponent(e.id!)}`, undefined, 'clubs.confirm_delete_event')) await load(); }}>{ic('trash')}</button>}
        </div>
      </div>
    </div>
  );
}

function Sheet({ draft, sel, onClose, act, load, onCreated }: { draft: { title: string; at: string | null }; sel: Day; onClose: () => void; act: Act; load: () => Promise<void>; onCreated: (p: Day) => void }) {
  const today = vnToday();
  const when = draft.at ? P.vnParts(draft.at) : null;
  const first = isoDay(sel) >= isoDay(today) ? sel : today;
  const [title, setTitle] = useState(draft.title);
  const [date, setDate] = useState(isoDay(when ?? first));
  const [time, setTime] = useState(when ? hhmm(when) : '20:00');
  const [tried, setTried] = useState(false);
  const [serverErr, setServerErr] = useState('');
  const [busy, setBusy] = useState(false);
  const titleEl = useRef<HTMLInputElement>(null);
  useEffect(() => titleEl.current?.focus(), []);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, []);
  const next = (wd: number): Day => addDays(today, (wd - today.wd + 7) % 7);
  const chips: Array<[string, Day]> = [['clubs.event_chip_today', today], ['clubs.event_chip_sat', next(6)], ['clubs.event_chip_sun', next(0)]];
  const dayChips = chips.filter(([, p], i) => i === 0 || isoDay(p) !== isoDay(today));
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const tm = /^(\d{2}):(\d{2})/.exec(time);
  const day = dm ? { y: +dm[1]!, m: +dm[2]!, d: +dm[3]! } : null;
  const iso = day && tm ? P.vnToIso({ ...day, hh: +tm[1]!, mi: +tm[2]! }) : null;
  const problem: [string, string] | null = !title.trim() ? ['clubs.event_err_title', 'cb-event-title'] : !day ? ['clubs.event_err_day', 'cb-event-date'] : !iso ? ['clubs.event_err_time', 'cb-event-time'] : Date.parse(iso) <= Date.now() ? ['clubs.event_err_past', 'cb-event-time'] : null;
  const shown = serverErr || (tried && problem ? t(problem[0]) : '');
  const bad = (id: string) => (tried && problem?.[1] === id) || (!!serverErr && id === 'cb-event-title') ? 'true' : undefined;
  const submit = async (e: Event) => {
    e.preventDefault();
    setTried(true);
    if (problem) { document.getElementById(problem[1])?.focus(); return; }
    setBusy(true);
    try {
      const r = await act('POST', '/events', { title: title.trim(), startsAt: iso });
      if (!r) { setServerErr(document.getElementById('cb-msg')?.textContent || t('clubs.error')); return; }
      onClose();
      onCreated(P.vnParts(iso!)!);
      await load();
    } finally { setBusy(false); }
  };
  return (
    <dialog class="cb-sheet cb-sheet--wide cl-editor" id="cb-event-editor" aria-labelledby="cb-event-heading" open>
      <form id="cb-event-form" class="cb-sheet__in" noValidate onSubmit={submit}>
        <div class="cb-sheet__head"><h3 id="cb-event-heading">{t('clubs.event_new')}</h3><button type="button" class="cl-ib" id="cb-event-x" aria-label={t('clubs.close')} title={t('clubs.close')} onClick={onClose}>{ic('x')}</button></div>
        <div class="cb-field">
          <span class="cb-field__top"><label for="cb-event-title">{t('clubs.event_title')}</label><small id="cb-event-title-n">{title.length}/{EVENT_TITLE_MAX}</small></span>
          <input id="cb-event-title" ref={titleEl} class="cb-in" maxLength={EVENT_TITLE_MAX} autoComplete="off" value={title} aria-invalid={bad('cb-event-title')} onInput={(e) => { setTitle(e.currentTarget.value); setServerErr(''); }} />
        </div>
        <div class="cb-field">
          <span class="cb-field__top" id="cb-event-day-l">{t('clubs.event_day')}</span>
          <div class="cb-chips" role="group" aria-labelledby="cb-event-day-l" id="cb-event-days">{dayChips.map(([k, p]) => <button key={k} type="button" class="pchip" data-date={isoDay(p)} aria-pressed={date === isoDay(p)} onClick={() => setDate(isoDay(p))}>{t(k)}</button>)}</div>
          <input class="cb-in" type="date" id="cb-event-date" min={isoDay(today)} aria-label={t('clubs.event_day_other')} value={date} aria-invalid={bad('cb-event-date')} onInput={(e) => setDate(e.currentTarget.value)} />
        </div>
        <div class="cb-field">
          <span class="cb-field__top" id="cb-event-time-l">{t('clubs.event_time')}</span>
          <div class="cb-chips" role="group" aria-labelledby="cb-event-time-l" id="cb-event-times">{TIME_CHIPS.map((v) => <button key={v} type="button" class="pchip" data-time={v} aria-pressed={time === v} onClick={() => setTime(v)}>{v}</button>)}</div>
          <input class="cb-in" type="time" step={900} id="cb-event-time" aria-label={t('clubs.event_time_other')} value={time} aria-invalid={bad('cb-event-time')} onInput={(e) => setTime(e.currentTarget.value)} />
          <p class="cb-tzline">{ic('globe')}<span>{t('clubs.event_tz_note')}</span></p>
        </div>
        {shown && <p class="cb-opt__err" id="cb-event-err" role="alert">{shown}</p>}
        <div class="cb-preview"><span class="cb-preview__label">{t('clubs.preview')}</span>
          <div id="cb-event-preview"><h4 class="cb-agenda__h">{day ? fmtDay(day, { weekday: 'long', day: 'numeric', month: 'numeric' }) : t('clubs.event_pick_day')}</h4>
            <EventCard e={{ title: title.trim() || t('clubs.event_title'), startsAt: iso ?? undefined, time, going: 0 }} preview member staff={false} act={act} load={load} /></div></div>
        <div class="cb-sheet__foot"><button type="submit" class="pbtn pbtn--primary" disabled={busy}>{t('clubs.event_new')}</button><button type="button" class="pbtn" id="cb-event-cancel" onClick={onClose}>{t('clubs.cancel_draft')}</button></div>
      </form>
    </dialog>
  );
}

export function Events({ club, base, member, staff, act, load }: { club: ClubData; base: string; member: boolean; staff: boolean; act: Act; load: () => Promise<void> }) {
  const [sel, setSel] = useState<Day>(() => { const n = vnToday(); return { y: n.y, m: n.m, d: n.d }; });
  const [months, setMonths] = useState<Record<string, EventRow[]>>({});
  const [failed, setFailed] = useState<Record<string, true>>({});
  const [draft, setDraft] = useState<{ title: string; at: string | null } | null>(null);
  const gen = useRef(0);
  const grid = useRef<HTMLTableSectionElement>(null);
  const refocus = useRef(false);
  const key = monthKey(sel.y, sel.m);

  // A club reload (create / delete / RSVP) drops every fetched month: an answer fetched before it is stale.
  useEffect(() => { gen.current++; setMonths({}); setFailed({}); }, [club]);
  useEffect(() => {
    if (months[key] || failed[key]) return;
    const g = gen.current;
    fetch(`${base}/events?month=${key}`, { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { events?: EventRow[] } | null) => {
        if (g !== gen.current) return;
        if (d && Array.isArray(d.events)) setMonths((m) => ({ ...m, [key]: d.events! })); else setFailed((f) => ({ ...f, [key]: true }));
      })
      .catch(() => { if (g === gen.current) setFailed((f) => ({ ...f, [key]: true })); });
  }, [key, club, months[key], failed[key]]);
  useEffect(() => { if (refocus.current) { refocus.current = false; (grid.current?.querySelector('[tabindex="0"]') as HTMLElement | null)?.focus(); } });
  // "/lich 25/12 20:00 Giao hữu" hands its parsed draft over from the chat composer.
  useEffect(() => {
    const take = () => {
      const raw = sessionStorage.getItem('gvn_club_event_draft');
      if (!raw || !staff) return;
      sessionStorage.removeItem('gvn_club_event_draft');
      try { setDraft(JSON.parse(raw)); } catch { /* ignore */ }
    };
    take();
    window.addEventListener('club-event-draft', take);
    return () => window.removeEventListener('club-event-draft', take);
  }, [staff]);

  const list = months[key] ?? club.events;
  const eventsOn = (p: Day) => list.filter((e) => dayOf(e.startsAt) === isoDay(p));
  const go = (p: Day, focus = false) => { refocus.current = focus; setSel(p); };
  const today = vnToday();
  const lead = (weekday({ y: sel.y, m: sel.m, d: 1 }) + 6) % 7; // Monday first
  const weeks = Math.ceil((lead + daysIn(sel.y, sel.m)) / 7);
  let p = addDays({ y: sel.y, m: sel.m, d: 1 }, -lead);
  const rows: preact.VNode[] = [];
  for (let w = 0; w < weeks; w++) {
    const cells: preact.VNode[] = [];
    for (let i = 0; i < 7; i++, p = addDays(p, 1)) {
      const c = p;
      const k = isoDay(c);
      const evs = eventsOn(c);
      const selected = k === isoDay(sel);
      cells.push(
        <td key={k} role="gridcell" class={`cb-day${c.m !== sel.m ? ' is-out' : ''}${k < isoDay(today) ? ' is-past' : ''}`} data-date={k} tabIndex={selected ? 0 : -1} aria-selected={selected} aria-current={k === isoDay(today) ? 'date' : undefined}
          aria-label={fmtDay(c, { weekday: 'long', day: 'numeric', month: 'long' }) + (evs.length ? `, ${t('clubs.cal_n_events', { n: evs.length })}` : '')} onClick={() => go(c, true)}>
          <span class="cb-day__n">{c.d}</span><span class="cb-day__dots">{Array.from({ length: Math.min(3, evs.length) }, (_, j) => <i key={j} />)}</span>
        </td>,
      );
    }
    rows.push(<tr key={w}>{cells}</tr>);
  }
  const onKey = (e: KeyboardEvent) => {
    if (!(e.target as HTMLElement).closest('td[data-date]')) return;
    const fromMonday = (weekday(sel) + 6) % 7;
    const to: Record<string, () => Day> = {
      ArrowLeft: () => addDays(sel, -1), ArrowRight: () => addDays(sel, 1), ArrowUp: () => addDays(sel, -7), ArrowDown: () => addDays(sel, 7),
      Home: () => addDays(sel, -fromMonday), End: () => addDays(sel, 6 - fromMonday),
      PageUp: () => shiftMonth(sel, e.shiftKey ? -12 : -1), PageDown: () => shiftMonth(sel, e.shiftKey ? 12 : 1),
    };
    const f = to[e.key];
    if (!f) return;
    e.preventDefault();
    go(f(), true);
  };
  const title = t('clubs.cal_month', { m: sel.m, y: sel.y, name: fmtDay({ y: sel.y, m: sel.m, d: 1 }, { month: 'long' }) });
  const evs = eventsOn(sel);
  const emptyKey = failed[key] ? 'clubs.error' : months[key] ? 'clubs.cal_empty_day' : 'clubs.cal_loading';
  return (
    <section class="cl-panel cl-page" id="cb-panel-events">
      <div class="cb-cal">
        <div class="cb-cal__bar">
          <button type="button" class="cl-ib" id="cb-cal-prev" aria-label={t('clubs.cal_prev')} title={t('clubs.cal_prev')} onClick={() => go(monthStart(shiftMonth(sel, -1)))}>{ic('caret-left')}</button>
          <h3 class="cb-cal__title" id="cb-cal-title" aria-live="polite">{title}</h3>
          <button type="button" class="cl-ib" id="cb-cal-next" aria-label={t('clubs.cal_next')} title={t('clubs.cal_next')} onClick={() => go(monthStart(shiftMonth(sel, 1)))}>{ic('caret-right')}</button>
          <button type="button" class="pbtn pbtn--sm" id="cb-cal-today" onClick={() => go({ y: today.y, m: today.m, d: today.d })}>{t('clubs.day_today')}</button>
          {staff && <button type="button" class="pbtn pbtn--primary pbtn--sm" id="cb-event-new" onClick={() => setDraft({ title: '', at: null })}>{ic('plus-circle')}<span>{t('clubs.event_new')}</span></button>}
          <span class="cb-cal__tz">{ic('globe')}<span>{t('clubs.cal_tz')}</span></span>
        </div>
        <div class="cb-grid"><table role="grid" aria-labelledby="cb-cal-title">
          <thead><tr id="cb-cal-wd">{t('clubs.cal_wd').split(',').map((label, i) => <th key={i} scope="col"><abbr title={fmtDay(addDays({ y: 2024, m: 1, d: 1 }, i), { weekday: 'long' })}>{label}</abbr></th>)}</tr></thead>
          <tbody id="cb-cal-days" ref={grid} onKeyDown={onKey}>{rows}</tbody>
        </table></div>
        <div class="cb-agenda">
          <h3 class="cb-agenda__h" id="cb-agenda-h">{fmtDay(sel, { weekday: 'long', day: 'numeric', month: 'numeric' })}</h3>
          <div id="cb-events" class="cb-agenda__list">
            {evs.length ? evs.map((e) => <EventCard key={e.id} e={{ ...e, title: decode(e.title) }} member={member} staff={staff} act={act} load={load} />) : <p class="cb-empty">{t(emptyKey)}</p>}
          </div>
        </div>
      </div>
      {draft && <Sheet draft={draft} sel={sel} onClose={() => setDraft(null)} act={act} load={load} onCreated={(d) => go({ y: d.y, m: d.m, d: d.d })} />}
    </section>
  );
}
