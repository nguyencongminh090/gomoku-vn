/**
 * club-chat.tsx — the club chat channel (client/js/club.js chat part). REST polling only (a second socket would evict the
 * lobby's). Own messages can be edited (PATCH), others' reported; "@" and "/" open hint lists; poll cards show named voters.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { ActionSheet, Menu, Quote, Sheet, Tools, actionsFor, coarse, copyText, shut, useHold } from './club-msg-actions';
import type { ClubData, Msg, Person, Poll } from './club-util';
import { P, dayKey, dayLabel, decode, fmtWhen, ic } from './club-util';
import { lang, t } from './i18n';
import { profilePath } from './router';
import { Avatar, Button, Link } from './ui';

export type Act = (method: string, path: string, body?: unknown, confirmKey?: string) => Promise<Record<string, any> | null>;

const CHAT_POLL_MS = 8000;
const CHAT_PAGE = 50;
const CMD_ICONS: Record<string, string> = { pin: 'megaphone', challenge: 'handshake', poll: 'check-square', calendar: 'calendar' };
const MENTION_RE = /(^|[^A-Za-z0-9_@])@([A-Za-z0-9_]{3,20})(?![A-Za-z0-9_])/g;
const GROUPS = ['officers', 'all', 'tatca'];

/** Case and diacritic folding: "Đức" → "duc". */
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/đ/g, 'd');

/** [from, to) in `name` of the first word starting with the folded query, or null. */
export function wordMatch(name: string, q: string): [number, number] | null {
  let folded = '';
  const from: number[] = [];
  const to: number[] = [];
  let at = 0;
  for (const ch of name) {
    const f = fold(ch);
    for (let k = 0; k < f.length; k++) { from.push(at); to.push(at + ch.length); }
    at += ch.length;
    if (!f && to.length) to[to.length - 1] = at;
    folded += f;
  }
  for (let i = 0; i < folded.length; i++) {
    if ((i === 0 || /[\s_]/.test(folded[i - 1]!)) && folded.startsWith(q, i)) return q ? [from[i]!, to[i + q.length - 1]!] : [0, 0];
  }
  return null;
}

interface Hint { cmd: string; kind?: string; args?: string; desc?: string; aliases?: string[]; bare?: boolean; name?: string; range?: [number, number] | null; person?: Person & { role?: string }; start?: number; end?: number }

/** Decoded text with the @username of a club member highlighted (mine gets is-me). Nodes only, never innerHTML. */
function Text({ raw, author, delivered, club }: { raw: string; author?: string; delivered?: string[]; club: ClubData }) {
  const set = club.chat ?? {};
  const roleOf = (u?: string) => club.leaderboard.find((x) => x.username === u)?.role ?? null;
  const allCounts = !!set.notifyAll && ['owner', 'officer'].includes(roleOf(author) ?? '');
  const members = new Set(club.leaderboard.map((x) => x.username.toLowerCase()));
  const me = club.leaderboard.find((x) => x.mine)?.username.toLowerCase();
  const text = decode(raw);
  const out: ComponentChildren[] = [];
  let at = 0;
  for (const m of text.matchAll(MENTION_RE)) {
    const name = m[2]!.toLowerCase();
    const all = name === 'all' || name === 'tatca';
    const staffGroup = name === 'officers' && set.notifyMention;
    if (!delivered?.includes(name) && !staffGroup && (all ? !allCounts : !members.has(name))) continue;
    const start = m.index! + m[1]!.length;
    if (start > at) out.push(text.slice(at, start));
    const isMe = delivered ? delivered.includes(name) : all || name === me;
    out.push(<b class={`cb-chat__at${isMe ? ' is-me' : ''}`}>@{m[2]}</b>);
    at = start + 1 + m[2]!.length;
  }
  if (at < text.length) out.push(text.slice(at));
  return <div class="cb-chat__text">{out}</div>;
}

const mentionsMe = (m: Msg, club: ClubData): boolean => {
  const me = club.leaderboard.find((x) => x.mine)?.username.toLowerCase();
  if (!me || m.mine) return false;
  if (m.mentioned) return m.mentioned.length > 0; // the words delivered to me: my name or a group I am in (#703)
  return [...decode(m.text).matchAll(MENTION_RE)].some((x) => x[2]!.toLowerCase() === me);
};

function PollCard({ m, base, act, onChange }: { m: Msg; base: string; act: Act; onChange: (id: number, p: Poll) => void }) {
  const p = m.poll!;
  const [voters, setVoters] = useState<Array<Array<{ username: string; displayName: string }>> | null>(null);
  const loadVoters = async () => {
    const res = await fetch(`${base}/messages/${m.id}/voters`, { credentials: 'same-origin' });
    if (res.ok) setVoters(((await res.json()) as { voters: Array<Array<{ username: string; displayName: string }>> }).voters);
  };
  const vote = async (i: number) => {
    const res = await act('POST', `/messages/${m.id}/vote`, { option: p.myOption === i ? null : i });
    if (res?.poll) { onChange(m.id, res.poll as Poll); if (voters) void loadVoters(); }
  };
  return (
    <div class="cb-poll" data-id={m.id} data-open={p.closed ? '0' : '1'}>
      <div class="cb-poll__opts">
        {p.options.map((text, i) => {
          const n = p.counts[i] || 0;
          return (
            <button key={i} type="button" class={`cb-poll__opt${p.myOption === i ? ' is-mine' : ''}`} disabled={p.closed} aria-pressed={p.myOption === i} aria-label={`${decode(text)}, ${t('clubs.poll_votes', { n })}`} style={{ '--pct': `${p.total ? Math.round((n / p.total) * 100) : 0}%` }} onClick={() => vote(i)}>
              <span class="cb-poll__label">{p.myOption === i && ic('check-circle')}{decode(text)}</span><span class="cb-poll__n">{t('clubs.poll_votes', { n })}</span>
            </button>
          );
        })}
      </div>
      <div class="cb-poll__foot">
        <span class="cl-count">{t('clubs.poll_total', { n: p.total })}</span>
        <span class={`cl-count${p.closed ? '' : ' cb-poll__open'}`}>{p.closed ? t('clubs.poll_closed') : t('clubs.poll_until', { when: fmtWhen(p.closesAt) })}</span>
        {p.total > 0 && <button type="button" class="cb-poll__link" aria-expanded={!!voters} onClick={() => (voters ? setVoters(null) : void loadVoters())}>{t('clubs.poll_voters')}</button>}
        {p.canClose && <button type="button" class="cb-poll__link" onClick={async () => { const r = await act('POST', `/messages/${m.id}/close`, undefined, 'clubs.confirm_poll_close'); if (r?.poll) onChange(m.id, r.poll as Poll); }}>{t('clubs.poll_close')}</button>}
      </div>
      {voters && (
        <div class="cb-poll__who">
          {p.options.map((text, i) => (voters[i]?.length ? (
            <div key={i} class="cb-poll__whorow"><b>{decode(text)}</b>
              <span class="cb-poll__names">{voters[i]!.map((v, j) => <>{j > 0 && ', '}<Link to={profilePath(v.username)} class="cl-nm">{v.displayName}</Link></>)}</span></div>
          ) : null))}
        </div>
      )}
    </div>
  );
}

/** "@name" under the caret, or "/word" when the input is only that. */
function computeHints(value: string, caret: number, club: ClubData, editing: boolean, member: boolean): Hint[] {
  const set = club.chat ?? {};
  const staff = P.isStaff(club.myRole);
  const cmd = !editing && /^\/([A-Za-z]*)$/.exec(value);
  const at = /(?:^|[^A-Za-z0-9_@])@([\p{L}\p{M}\p{N}_]*)$/u.exec(value.slice(0, caret));
  if (at && member) {
    const q = fold(at[1]!);
    const start = caret - at[1]!.length - 1;
    const end = caret + /^[\p{L}\p{M}\p{N}_]*/u.exec(value.slice(caret))![0].length;
    const match = (username: string, name: string) => {
      const range = wordMatch(name, q);
      return range || fold(username).startsWith(q) || wordMatch(username, q) ? { range } : null;
    };
    const people: Hint[] = club.leaderboard.filter((x) => !x.mine).flatMap((x) => {
      const name = x.displayName || x.username;
      const hit = match(x.username, name);
      return hit ? [{ cmd: `@${x.username}`, name, range: hit.range, person: x, start, end }] : [];
    }).slice(0, 8);
    const groups: Array<[string, string, string]> = [];
    if (set.notifyMention) groups.push(['officers', t('clubs.mention_officers'), t('clubs.mention_officers_desc')]);
    if (staff && set.notifyAll) groups.push(['all', t('clubs.mention_all'), t('clubs.mention_all_desc')]);
    return people.concat(groups.flatMap(([word, name, desc]) => { const hit = match(word, name); return hit ? [{ cmd: `@${word}`, name, range: hit.range, desc, start, end }] : []; }));
  }
  if (!cmd) return [];
  const prefix = cmd[1]!.toLowerCase();
  return P.available(club.myRole, set).flatMap(({ kind, words }) => {
    const word = words.find((w) => w.startsWith(prefix));
    if (!word) return [];
    const calendar = kind === 'calendar';
    return [{ cmd: `/${word}`, kind, args: calendar && !staff ? '' : t(`clubs.cmd_${kind}_args`), desc: t(`clubs.cmd_${calendar && staff ? 'calendar_staff' : kind}`), aliases: words.filter((w) => w !== word), bare: calendar || kind === 'poll' }];
  });
}

function HintRow({ h, i, on, onPick }: { h: Hint; i: number; on: boolean; onPick: (i: number) => void }) {
  const role = h.person?.role;
  return (
    <li class="cl-hint" id={`cb-hint-${i}`} role="option" aria-selected={on} onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()} onClick={() => onPick(i)}>
      {h.person
        ? <Avatar cls="cl-hint__av" frameTier={h.person.frameTier} url={h.person.avatarUrl ?? null} name={h.name ?? ''} />
        : <span class="cl-hint__tile">{ic(h.kind ? CMD_ICONS[h.kind]! : 'users-three')}</span>}
      <span class="cl-hint__main">
        <span class="cl-hint__t">{h.kind ? <><b>{h.cmd}</b><code class="cl-hint__args">{h.args}</code></> : <Marked name={h.name ?? ''} range={h.range ?? null} />}</span>
        <span class="cl-hint__sub">{h.kind ? <span class="cl-hint__desc">{h.desc}</span> : <><span>{h.cmd}</span>{h.desc && <span class="cl-hint__desc">{h.desc}</span>}</>}</span>
      </span>
      {h.aliases?.length ? <small class="cl-hint__alias"><span class="cl-sr">{t('clubs.cmd_alias')}</span> /{h.aliases[0]}</small> : null}
      {(role === 'owner' || role === 'officer') && <span class="cl-role">{t(`clubs.role_${role}`)}</span>}
    </li>
  );
}

function Marked({ name, range }: { name: string; range: [number, number] | null }) {
  if (!range || range[0] === range[1]) return <b>{name}</b>;
  return <b>{name.slice(0, range[0])}<mark>{name.slice(range[0], range[1])}</mark>{name.slice(range[1])}</b>;
}

const REASONS = ['spam', 'abuse', 'nsfw', 'other'];

/** = v1 fitHints: the list never grows past the room between the channel header and the input, minus 96px of messages. */
function fitHints() {
  const box = document.getElementById('cb-chat-hints');
  const composer = box?.parentElement?.querySelector('.cl-compose__box');
  const head = document.getElementById('cb-head-title')?.closest('.cl-head');
  if (!box || !composer || !head) return;
  const above = document.getElementById('cb-editbar')?.offsetHeight || 0;
  const free = composer.getBoundingClientRect().top - head.getBoundingClientRect().bottom - above - 96;
  const phone = window.matchMedia?.('(max-width: 860px)').matches;
  box.style.setProperty('--cl-hint-max', `${Math.max(120, Math.min(free, phone ? 4 * 52 + 34 : 340))}px`);
}

export function Chat({ club, slug, base, act, load, setMsg, onEvents, onNewest, vvHeight }: { vvHeight: number; club: ClubData; slug: string; base: string; act: Act; load: () => Promise<void>; setMsg: (s: string) => void; onEvents: () => void; onNewest?: (id: number) => void }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [older, setOlder] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [text, setText] = useState('');
  const [editing, setEditing] = useState<Msg | null>(null);
  const [pollOpen, setPollOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [delMsg, setDelMsg] = useState<Msg | null>(null);
  const [report, setReport] = useState<Msg | null>(null);
  const [why, setWhy] = useState('abuse');
  const [more, setMore] = useState('');
  const [repErr, setRepErr] = useState('');
  const [menu, setMenu] = useState(0); // message id of the open ⋯ menu
  const [sheet, setSheet] = useState<{ id: number; byKeyboard: boolean } | null>(null);
  const [selecting, setSelecting] = useState(0);
  const log = useRef<HTMLDivElement>(null);
  const sheetBox = useRef<HTMLDialogElement>(null);
  const delBox = useRef<HTMLDialogElement>(null);
  const reportBox = useRef<HTMLDialogElement>(null);
  const [hints, setHints] = useState<Hint[]>([]);
  const [hint, setHint] = useState(0);
  const cur = useRef({ msgs, busy: false, rev: undefined as number | undefined, ver: new Map<number, number>(), editing: null as Msg | null });
  cur.current.msgs = msgs;
  cur.current.editing = editing; // the interval keeps the first render's fetchChat
  const scroller = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const stick = useRef(true);
  const set = club.chat ?? {};
  const roleOf = (u?: string) => club.leaderboard.find((x) => x.username === u)?.role ?? null;
  const SEEN = `gvn_club_seen_${slug}`;
  const mentionNames = useMemo(() => {
    const names = new Set<string>();
    for (const m of text.matchAll(MENTION_RE)) if (!GROUPS.includes(m[2]!.toLowerCase())) names.add(m[2]!.toLowerCase());
    return names;
  }, [text]);

  const fetchChat = async (mode: 'newest' | 'older' | 'newer') => {
    const c = cur.current;
    if (c.busy) return;
    c.busy = true;
    try {
      const list = c.msgs;
      let q = mode === 'older' ? `?before=${list[0]?.id ?? 0}` : mode === 'newer' ? `?after=${list[list.length - 1]?.id ?? 0}` : '';
      const shown = mode === 'newer' ? list.slice(0, 200) : [];
      if (mode === 'newer' && list.length) {
        q += `&visible=${shown.map((m) => m.id).join(',')}`;
        if (c.rev !== undefined) q += `&rev=${c.rev}`;
        const open = list.filter((m) => m.poll && !m.poll.closed).slice(-20).map((m) => m.id);
        if (open.length) q += `&polls=${open.join(',')}`;
      }
      const sentVer = new Map(c.ver); // every row: an open poll can sit past `shown`
      const res = await fetch(`${base}/messages${q}`, { credentials: 'same-origin' });
      if (!res.ok) return;
      const d = await res.json() as { messages: Msg[]; polls?: Record<string, Poll>; removed?: number[]; rev?: number; edited?: Array<{ id: number; text: string; editedAt: string; mentioned?: string[] }> };
      const el = scroller.current;
      stick.current = !el || el.scrollHeight - el.scrollTop - el.clientHeight < 40;
      // An edit or a poll lands only on a row not re-versioned since this request left (my PATCH bumps as it leaves, my vote or close as it is answered).
      const fresh = (id: number) => (c.ver.get(id) ?? 0) === (sentVer.get(id) ?? 0);
      const edits = new Map((d.edited ?? []).filter((e) => fresh(e.id)).map((e) => [e.id, e]));
      const polls = Object.fromEntries(Object.entries(d.polls ?? {}).filter(([id]) => fresh(Number(id))));
      if (Number.isInteger(d.rev) && (mode === 'newest' || (mode === 'newer' && shown.length))) c.rev = d.rev;
      setMsgs((prev) => {
        let next = prev.filter((m) => !d.removed?.includes(m.id)).map((m) => {
          const e = edits.get(m.id);
          const p = m.poll && polls[m.id];
          return e || p ? { ...m, ...(e ? { text: e.text, editedAt: e.editedAt, mentioned: e.mentioned ?? [] } : {}), ...(p ? { poll: p } : {}) } : m;
        });
        if (mode === 'older') next = [...d.messages, ...next];
        else if (mode === 'newer') next = [...next, ...d.messages.filter((x) => !next.some((m) => m.id === x.id))];
        else next = d.messages;
        return next;
      });
      if (c.editing && d.removed?.includes(c.editing.id)) endEdit();
      if (mode === 'newest') { setLoaded(true); stick.current = true; }
      if (mode !== 'newer') setOlder(d.messages.length >= CHAT_PAGE);
      const last = d.messages[d.messages.length - 1]?.id;
      if (last && mode !== 'older') {
        onNewest?.(last);
        try { if (last > (Number(localStorage.getItem(SEEN)) || 0)) localStorage.setItem(SEEN, String(last)); } catch { /* no storage */ }
      }
    } catch { /* next poll retries */ } finally { c.busy = false; }
  };
  useEffect(() => { void fetchChat('newest'); }, [slug]);
  useEffect(() => {
    const id = setInterval(() => { if (!document.hidden) void fetchChat('newer'); }, CHAT_POLL_MS);
    return () => clearInterval(id);
  }, [slug]);
  useEffect(() => { const el = scroller.current; if (el && stick.current) el.scrollTop = el.scrollHeight; }, [msgs]);

  // A layout effect: it measures after the page has folded for the keyboard (vvHeight changes on every viewport resize).
  useLayoutEffect(() => {
    if (!hints.length) return;
    fitHints();
    document.getElementById(`cb-hint-${hint}`)?.scrollIntoView?.({ block: 'nearest' });
  }, [hints, hint, editing, vvHeight]);

  const endEdit = () => { setEditing(null); setText(''); setHints([]); };
  const startEdit = (m: Msg) => {
    if (!m.mine || m.kind !== 'text') return;
    setEditing(m);
    setText(decode(m.text));
    setHints([]);
    input.current?.focus(); // inside the tap, so a phone opens its keyboard
    setTimeout(() => { const i = input.current; if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 0);
  };
  const saveEdit = async (v: string) => {
    const m = editing!;
    if (v === decode(m.text)) { endEdit(); return; }
    cur.current.ver.set(m.id, (cur.current.ver.get(m.id) ?? 0) + 1);
    const res = await act('PATCH', `/messages/${m.id}`, { text: v });
    if (!res) return; // stay in edit mode with the text
    if (!res.unchanged) setMsgs((p) => p.map((x) => (x.id === m.id ? { ...x, text: res.text, editedAt: res.editedAt } : x)));
    endEdit();
    input.current?.focus();
  };

  const refreshHints = (value: string, caret: number) => {
    const list = computeHints(value, caret, club, !!editing, P.isMember(club.myRole));
    setHints(list);
    setHint((h) => Math.min(h, Math.max(0, list.length - 1)));
  };
  const pick = (i: number) => {
    const h = hints[i];
    const el = input.current;
    if (!h || !el) return;
    if (h.start !== undefined) {
      const end = h.end! + (text[h.end!] === ' ' ? 1 : 0);
      const v = `${text.slice(0, h.start)}${h.cmd} ${text.slice(end)}`;
      setText(v);
      const pos = h.start + h.cmd.length + 1;
      setTimeout(() => el.setSelectionRange(pos, pos), 0);
    } else setText(`${h.cmd} `);
    setHints([]);
    el.focus();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.isComposing || (e as any).keyCode === 229) return; // IME (Telex/VNI) composing: its Enter is not ours
    if (hints.length) {
      const n = hints.length;
      const h = hints[hint]!;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') setHint((hint + (e.key === 'ArrowDown' ? 1 : -1) + n) % n);
      else if (e.key === 'Enter' && h.bare && text.toLowerCase() === h.cmd) { setHints([]); return; } // "/lich" is complete: Enter sends it
      else if (e.key === 'Enter' || e.key === 'Tab') pick(hint);
      else if (e.key === 'Escape') setHints([]);
      else return;
      e.preventDefault();
      return;
    }
    if (e.key === 'Escape' && editing) { endEdit(); e.preventDefault(); return; }
    if (e.key === 'ArrowUp' && !editing && !text) {
      const last = [...msgs].reverse().find((m) => m.mine && m.kind === 'text');
      if (last) { startEdit(last); e.preventDefault(); }
    }
  };

  const send = async (e: Event) => {
    e.preventDefault();
    const v = text.trim();
    if (!v) return;
    setHints([]);
    if (editing) { await saveEdit(v); return; } // an edit is never parsed as a command
    const m = /^\/([a-z]+)(?:\s+([\s\S]*))?$/i.exec(v);
    const command = m && P.find(m[1]!);
    const arg = (m?.[2] ?? '').trim();
    if (command?.kind === 'help') { setText('/'); refreshHints('/', 1); return; }
    if (command?.kind === 'calendar' && !arg && set.cmdCalendar) { setText(''); onEvents(); return; }
    if (command?.kind === 'poll' && set.cmdPoll) { setQuestion(arg); setOptions(['', '']); setPollOpen(true); setText(''); return; }
    if (command?.kind === 'calendar' && P.isStaff(club.myRole) && set.cmdCalendar) {
      const draft = P.parseEventArg(arg);
      setText('');
      onEvents();
      sessionStorage.setItem('gvn_club_event_draft', JSON.stringify({ title: draft.title || arg, at: draft.startsAt || null }));
      window.dispatchEvent(new Event('club-event-draft'));
      return;
    }
    const sent = await act('POST', '/messages', { text: v });
    if (!sent) return;
    setText('');
    stick.current = true;
    if (sent.kind === 'pin') void load();
    if (sent.kind === 'event') { await load(); onEvents(); return; }
    await fetchChat('newer');
  };
  const sendPoll = async (e: Event) => {
    e.preventDefault();
    if (!(await act('POST', '/polls', { question, options }))) return;
    setPollOpen(false);
    stick.current = true;
    await fetchChat('newer');
  };
  const rowOf = (id: number) => log.current?.querySelector<HTMLElement>(`.cb-chat__msg[data-id="${id}"]`);
  const focusMore = (id: number) => rowOf(id)?.querySelector<HTMLElement>('.cb-tools__more')?.focus();
  const openReport = (m: Msg) => { setReport(m); setWhy('abuse'); setMore(''); setRepErr(''); };
  const doAct = (name: string, m: Msg) => {
    if (name === 'edit') startEdit(m);
    else if (name === 'delete') setDelMsg(m);
    else if (name === 'report') openReport(m);
    else if (name === 'select') setSelecting(m.id);
    else {
      focusMore(m.id);
      void navigator.clipboard?.writeText(copyText(m)).then(() => setMsg(t('clubs.copied')), () => {});
    }
  };
  const openMenu = (id: number) => setMenu(id);
  const closeMenu = (id: number, focusBack: boolean) => { if (focusBack) focusMore(id); setMenu((v) => (v === id ? 0 : v)); };
  const openSheet = (id: number, byKeyboard = false) => { setMenu(0); setSheet({ id, byKeyboard }); };
  useHold(log, scroller, openSheet, openMenu);
  useLayoutEffect(() => {
    if (!selecting) return;
    const text = rowOf(selecting)?.querySelector('.cb-chat__text');
    if (text) window.getSelection()?.selectAllChildren(text);
    const off = (e: Event) => { if (!rowOf(selecting)?.contains(e.target as Node)) setSelecting(0); };
    document.addEventListener('pointerdown', off, true);
    return () => document.removeEventListener('pointerdown', off, true);
  }, [selecting]);

  const del = async (m: Msg) => {
    shut(delBox.current);
    setDelMsg(null);
    if (!(await act('DELETE', `/messages/${m.id}`))) { focusMore(m.id); return; }
    setMsgs((p) => p.filter((x) => x.id !== m.id));
    if (editing?.id === m.id) endEdit();
    input.current?.focus(); // the row and its ⋯ are gone
    if (m.kind === 'pin') void load();
  };
  const sendReport = async (e: Event) => {
    e.preventDefault();
    const m = report!;
    const reason = why === 'other' ? more.trim() : t(`clubs.report_${why}`);
    if (!reason) { setRepErr(t('clubs.report_need_text')); return; }
    const res = await fetch(`${base}/messages/${m.id}/report`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason }) });
    if (!res.ok) { const b = await res.json().catch(() => null) as { error?: string } | null; setRepErr(b?.error ?? t('clubs.error')); return; }
    shut(reportBox.current);
    setReport(null);
    setMsg(t('clubs.report_sent'));
    focusMore(m.id);
  };
  const canDelete = (m: Msg) => !!m.mine || P.canModerate(club.myRole, roleOf(m.username));

  let prevDay = '';
  const rows = msgs.flatMap((m) => {
    const out: preact.VNode[] = [];
    const dk = dayKey(m.createdAt);
    if (dk !== prevDay) { prevDay = dk; out.push(<div key={`d${m.id}`} class="cl-day" role="separator">{dayLabel(m.createdAt)}</div>); }
    const sys = m.kind === 'pin' || m.kind === 'challenge' || m.kind === 'poll';
    const time = <time class="cb-chat__time" dateTime={m.createdAt} title={fmtWhen(m.createdAt)}>{new Date(m.createdAt).toLocaleTimeString(lang.value, { hour: '2-digit', minute: '2-digit' })}</time>;
    out.push(
      <div key={m.id} class={`cb-chat__msg${sys ? ' cb-chat__msg--sys' : ''}${editing?.id === m.id ? ' is-editing' : ''}${!sys && mentionsMe(m, club) ? ' is-mentioned' : ''}${menu === m.id ? ' is-hover' : ''}${sheet?.id === m.id ? ' is-selected' : ''}${selecting === m.id ? ' is-selecting' : ''}`} data-id={m.id}>
        {sys ? (
          <>
            <span class="cb-chat__tile">{ic({ pin: 'megaphone', challenge: 'handshake', poll: 'check-square' }[m.kind!]!)}</span>
            <div class="cb-chat__body">
              <div class="cb-chat__sys-t">{m.kind === 'poll' ? t('clubs.sys_poll', { name: m.displayName }) : m.kind === 'pin' ? t('clubs.sys_pin', { name: m.displayName }) : t('clubs.sys_challenge', { name: m.displayName, to: m.meta?.to?.displayName ?? '' })}{time}</div>
              {m.kind === 'challenge'
                ? <div class="cb-chat__terms"><span class="cl-count">{t(`rule.${m.meta?.rule}`)}</span><span class="cl-count">{m.meta?.time ?? ''}</span><span class="cl-count">{t('clubs.sys_unrated')}</span></div>
                : <div class={`cb-chat__text${m.kind === 'poll' ? ' cb-poll__q' : ''}`}>{decode(m.text)}</div>}
              {m.kind === 'poll' && m.poll && <PollCard m={m} base={base} act={act} onChange={(id, p) => { cur.current.ver.set(id, (cur.current.ver.get(id) ?? 0) + 1); setMsgs((prev) => prev.map((x) => (x.id === id ? { ...x, poll: p } : x))); }} />}
            </div>
          </>
        ) : (
          <>
            <Avatar cls="cl-av40" frameTier={m.frameTier} url={m.avatarUrl ?? null} name={m.displayName} />
            <div class="cb-chat__body">
              <div class="cb-chat__who">
                {m.username ? <Link to={profilePath(m.username)} class="cl-nm cb-chat__name">{m.displayName}</Link> : <b class="cl-nm cb-chat__name">{m.displayName}</b>}
                {(roleOf(m.username) === 'owner' || roleOf(m.username) === 'officer') && <span class="cl-role">{t(`clubs.role_${roleOf(m.username)}`)}</span>}
                {time}
                {m.editedAt && <span class="cb-chat__edited" title={t('clubs.edited_at', { when: fmtWhen(m.editedAt) })}>{t('clubs.edited')}</span>}
              </div>
              <Text raw={m.text} author={m.username} delivered={m.mentioned} club={club} />
            </div>
          </>
        )}
        <Tools m={m} canDelete={canDelete(m)} menuOpen={menu === m.id} onAct={(name) => doAct(name, m)}
          onMore={() => (coarse() ? openSheet(m.id, true) : menu === m.id ? closeMenu(m.id, true) : openMenu(m.id))} />
        {menu === m.id && <Menu key="menu" items={actionsFor(m, canDelete(m))} stream={scroller} onClose={(back) => closeMenu(m.id, back)} onAct={(name) => { setMenu(0); doAct(name, m); }} />}
      </div>,
    );
    return out;
  });

  const sheetMsg = sheet && msgs.find((m) => m.id === sheet.id);

  return (
    <section class="cl-panel cl-panel--chat" id="cb-panel-chat">
      <div id="cb-chat" class="cl-chat">
        <div class="cl-stream" id="cb-stream" ref={scroller}>
          {club.announcement && <div class="cl-pinned" id="cb-announce">{ic('megaphone')}<div><b>{t('clubs.pinned')}</b><p id="cb-announce-text">{club.announcement}</p></div></div>}
          {older && <Button small class="cl-older" id="cb-chat-older" onClick={() => void fetchChat('older')}>{t('clubs.chat_older')}</Button>}
          <div id="cb-chat-log" ref={log} class="cl-log" role="log" aria-live="polite">{rows}</div>
          {loaded && !msgs.length && <p id="cb-chat-empty" class="pnote cl-empty">{t('clubs.chat_empty')}</p>}
        </div>
        {pollOpen && (
          <form id="cb-poll-form" class="ppanel pform" onSubmit={sendPoll}>
            <h3 class="ph2">{t('clubs.poll_sheet_title')}</h3>
            <label for="cb-question">{t('clubs.question')}</label>
            <input id="cb-question" maxLength={140} autoComplete="off" value={question} onInput={(e) => setQuestion(e.currentTarget.value)} />
            <span class="pform__label">{t('clubs.options')}</span>
            {options.map((o, i) => <input key={i} aria-label={`${t('clubs.options')} ${i + 1}`} maxLength={50} autoComplete="off" value={o} onInput={(e) => setOptions(options.map((x, j) => (j === i ? e.currentTarget.value : x)))} />)}
            {options.length < 6 && <Button small id="cb-add-option" onClick={() => setOptions([...options, ''])}>{t('clubs.add_option')}</Button>}
            <div class="cb-preview" id="cb-poll-preview">
              <span class="cb-preview__label">{t('clubs.preview')}</span>
              <div class="cb-poll"><div class="cb-poll__q cb-chat__text">{question || '…'}</div>
                <div class="cb-poll__opts">{options.filter((o) => o.trim()).map((o, i) => <button key={i} type="button" class="cb-poll__opt" disabled style={{ '--pct': '0%' }}><span class="cb-poll__label">{o}</span><span class="cb-poll__n">{t('clubs.poll_votes', { n: 0 })}</span></button>)}</div></div>
            </div>
            <p class="cb-warn">{t('clubs.poll_note')}</p>
            <div class="pform__row"><Button type="submit" variant="primary">{t('clubs.publish_poll')}</Button><Button id="cb-poll-cancel" onClick={() => setPollOpen(false)}>{t('clubs.cancel_draft')}</Button></div>
          </form>
        )}
        {delMsg && (
          <Sheet key={delMsg.id} id="cb-dlg-delete" labelledBy="cb-dlg-delete-h" box={delBox} focus="#cb-dlg-delete-cancel" onDismiss={() => { setDelMsg(null); focusMore(delMsg.id); }}>
            <div class="cb-sheet__in">
              <div class="cb-sheet__grip" />
              <div class="cb-sheet__head"><h3 id="cb-dlg-delete-h">{delMsg.mine ? t('clubs.confirm_delete_message') : t('clubs.delete_title_other', { name: delMsg.displayName })}</h3></div>
              <Quote m={delMsg} />
              <p class="cb-warn">{t(delMsg.mine ? 'clubs.delete_warn_own' : 'clubs.delete_warn_staff')}</p>
              <div class="cb-sheet__foot"><Button variant="danger" id="cb-dlg-delete-ok" onClick={() => void del(delMsg)}>{t('clubs.delete_ok')}</Button><Button id="cb-dlg-delete-cancel" onClick={() => delBox.current?.close()}>{t('clubs.cancel_draft')}</Button></div>
            </div>
          </Sheet>
        )}
        {report && (
          <Sheet key={report.id} id="cb-dlg-report" labelledBy="cb-dlg-report-h" box={reportBox} focus="input:checked" onDismiss={() => { setReport(null); focusMore(report.id); }}>
            <form class="cb-sheet__in" id="cb-report-form" onSubmit={sendReport}>
              <div class="cb-sheet__grip" />
              <div class="cb-sheet__head"><h3 id="cb-dlg-report-h">{t('clubs.report_title')}</h3><button type="button" class="cl-ib" id="cb-dlg-report-x" aria-label={t('clubs.close')} title={t('clubs.close')} onClick={() => reportBox.current?.close()}>{ic('x')}</button></div>
              <Quote m={report} />
              <fieldset class="cb-radios"><legend>{t('clubs.report_why')}</legend>
                {REASONS.map((r) => <label key={r} class="cb-radio"><input type="radio" name="why" value={r} checked={why === r} onChange={() => setWhy(r)} /><span>{t(`clubs.report_${r}`)}</span></label>)}
              </fieldset>
              {why === 'other' && <label class="cb-field" id="cb-report-more"><span class="cb-field__top"><span>{t('clubs.report_more')}</span> <small id="cb-report-count">{more.length}/200</small></span><textarea class="cb-in" id="cb-report-text" maxLength={200} value={more} onInput={(e) => setMore(e.currentTarget.value)} /></label>}
              <p class="cb-err" id="cb-report-error" role="alert">{repErr}</p>
              <p class="cb-warn">{t('clubs.report_note')}</p>
              <div class="cb-sheet__foot"><Button type="submit" variant="primary">{t('clubs.report_send')}</Button><Button id="cb-dlg-report-cancel" onClick={() => reportBox.current?.close()}>{t('clubs.cancel_draft')}</Button></div>
            </form>
          </Sheet>
        )}
        {sheetMsg && (
          <ActionSheet key={sheetMsg.id} m={sheetMsg} items={actionsFor(sheetMsg, canDelete(sheetMsg))} byKeyboard={sheet.byKeyboard} box={sheetBox} stream={scroller}
            onDismiss={() => { setSheet(null); focusMore(sheetMsg.id); }} onAct={(name) => { if (shut(sheetBox.current)) { setSheet(null); doAct(name, sheetMsg); } }} />
        )}
        <form id="cb-chat-form" class="cl-compose" onSubmit={send}>
          {hints.length > 0 && (
            <ul id="cb-chat-hints" class="cl-hints" role="listbox" aria-label={t(/^\/[A-Za-z]*$/.test(text) && !editing ? 'clubs.cmd_list' : 'clubs.mention_list')}>
              <li class="cl-hints__head" role="presentation" aria-hidden="true"><span>{t(hints[0]!.kind ? 'clubs.cmd_list' : 'clubs.mention_head')}</span><span>{hints[0]!.kind ? t('clubs.cmd_keys') : t('clubs.hint_count', { n: hints.length })}</span></li>
              {hints.map((h, i) => <HintRow key={h.cmd} h={h} i={i} on={i === hint} onPick={pick} />)}
            </ul>
          )}
          {editing && (
            <div class="cb-editbar" id="cb-editbar">{ic('pencil-simple')}<span><b>{t('clubs.editing')}</b><small id="cb-edit-orig">{decode(editing.text)}</small></span>
              <button type="button" class="cl-ib" id="cb-edit-cancel" aria-label={t('clubs.edit_cancel')} title={t('clubs.edit_cancel')} onClick={endEdit}>{ic('x')}</button></div>
          )}
          {!editing && set.notifyMention && mentionNames.size >= 5 && <p id="cb-mention-cap" class="cl-compose__note" role="status">{t('clubs.mention_cap')}</p>}
          <span id="cb-hint-count" class="cl-sr" aria-live="polite">{hints.length ? t('clubs.hint_count', { n: hints.length }) : ''}</span>
          <div class="cl-compose__box">
            <input id="cb-chat-input" ref={input} type="text" maxLength={500} autoComplete="off" role="combobox" aria-autocomplete="list" aria-controls="cb-chat-hints" aria-expanded={hints.length > 0} aria-activedescendant={hints.length ? `cb-hint-${hint}` : undefined}
              placeholder={t('clubs.chat_placeholder')} aria-label={t('clubs.chat_placeholder')} value={text}
              onInput={(e) => { setText(e.currentTarget.value); setMsg(''); setHint(0); refreshHints(e.currentTarget.value, e.currentTarget.selectionStart ?? e.currentTarget.value.length); }}
              onKeyDown={onKey} onBlur={() => setHints([])} />
            {set.cmdPoll && !editing && <button type="button" class="cl-ib" id="cb-poll-new" aria-label={t('clubs.new_poll')} title={t('clubs.new_poll')} onClick={() => { setQuestion(''); setOptions(['', '']); setPollOpen(true); }}>{ic('check-square')}</button>}
            <button type="submit" class="cl-send" id="cb-chat-send" aria-label={t(editing ? 'clubs.edit_save' : 'clubs.chat_send')} title={t(editing ? 'clubs.edit_save' : 'clubs.chat_send')}>{ic(editing ? 'check' : 'paper-plane-tilt')}</button>
          </div>
        </form>
      </div>
    </section>
  );
}
