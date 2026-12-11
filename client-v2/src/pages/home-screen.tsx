/**
 * home-screen.tsx — v1's "Trang chủ" (#604): the DOM of client/index.html's #screen-home with its classes and ids, so
 * home-hero.css (phones) and home-lamp.css (≥861px) style it unchanged. The lamp itself is v1's home-lamp.js.
 */
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { mountLamp } from '@v1/js/home-lamp.js';
import { t } from '../i18n';
import { navigate, roomPath, tournamentMatchPath, tournamentPath } from '../router';
import { Link } from '../ui';

export interface HomeThumb { cols: number; rows: number; cells: string; last: number }
export interface HomeLiveGame { roomId: string; black: string; white: string; viewers?: number; moves?: number; thumb?: HomeThumb | null }
export interface HomeMyGame { roomId: string; roomName?: string; state: string; opponent?: string | null; myTurn?: boolean; winningRule?: string; timerMode?: string; timerSeconds?: number; timerIncrementSeconds?: number }
export interface HomeMyMatch { tournamentId: string; tournamentName: string; pairingId: string; roundIndex?: number | null; opponent: string; state: string }
export interface HomeNews { id: number; body: string; link?: string | null; createdAt?: string }
export interface HomePayload {
  myGame?: HomeMyGame | null;
  myMatches?: HomeMyMatch[];
  live?: HomeLiveGame[];
  queue?: Record<string, number>;
  queueEta?: Record<string, number>;
  stats?: { online: number; playing: number; searching: number };
  news?: HomeNews[];
}

export const QM_AUTO = 'auto';
const QM_MENU_TIMES = [QM_AUTO, 'm45', 'm30', '1+1'];
export interface QmPick { rule: 'freestyle' | 'caro'; wall: boolean; portal: boolean; time: string; rated: boolean }
const SAFE_LINK = /^\/(?![/\\])[^\s\\]*$/;

const SPRITE = '/assets/icons/phosphor-sprite.svg';
const Ic = ({ name }: { name: string }) => <svg class="icon" aria-hidden="true"><use href={`${SPRITE}#${name}`} /></svg>;

const timeLabel = (v: string) => (v === QM_AUTO ? t('qm.time_auto') : v.startsWith('m') ? t('home.per_move', { s: v.slice(1) }) : v);
const ruleWallLabel = (rule: string, wall: boolean) => (wall ? `${t(`rankings.cat_${rule}`)} (${t('room.rule_wall')})` : t(`rankings.cat_${rule}`));

type Blank = 'rule' | 'time' | 'mode';

/** The three picks of the sentence: what the listbox offers, what is chosen and how to choose. */
function blankSpec(key: Blank, qm: QmPick, member: boolean, update: (p: Partial<QmPick>) => void) {
  if (key === 'rule') {
    const rules = ['freestyle', 'caro'];
    return {
      aria: 'qm.pick_rule', current: `${qm.rule}${qm.wall ? '+wall' : ''}`,
      options: rules.flatMap((r) => [{ v: r, label: ruleWallLabel(r, false) }, { v: `${r}+wall`, label: ruleWallLabel(r, true) }]),
      blank: ruleWallLabel(qm.rule, qm.wall),
      pick: (v: string) => update({ wall: v.endsWith('+wall'), rule: v.replace('+wall', '') as QmPick['rule'] }),
    };
  }
  if (key === 'time') {
    const values = QM_MENU_TIMES.includes(qm.time) ? QM_MENU_TIMES : [...QM_MENU_TIMES, qm.time];
    return {
      aria: 'qm.pick_time', current: qm.time, options: values.map((v) => ({ v, label: timeLabel(v) })),
      blank: qm.time === QM_AUTO ? t('qm.blank_time_auto') : timeLabel(qm.time), pick: (v: string) => update({ time: v }),
    };
  }
  return {
    aria: 'qm.pick_mode', current: qm.rated ? '1' : '0', options: [{ v: '1', label: t('qm.find_rated') }, { v: '0', label: t('qm.find_casual') }],
    blank: t(member && qm.rated ? 'qm.blank_rated' : 'qm.blank_casual'), pick: (v: string) => update({ rated: v === '1' }),
  };
}

function MiniBoard({ th, i }: { th?: HomeThumb | null; i: number }) {
  if (!th || !(th.cols > 0) || !(th.rows > 0) || th.cells?.length !== th.cols * th.rows) return <span class={`hh-mini hh-mini--${i % 3}`} aria-hidden="true" />;
  const P = 10; const W = th.cols * P; const H = th.rows * P;
  const c = (n: number) => n * P + P / 2;
  let d = '';
  for (let x = 0; x < th.cols; x++) d += `M${c(x)} 0V${H}`;
  for (let y = 0; y < th.rows; y++) d += `M0 ${c(y)}H${W}`;
  const uid = `hm${i}`;
  return (
    <svg class="hh-mini hh-mini--real" viewBox={`0 0 ${W} ${H}`} data-cols={th.cols} data-rows={th.rows} aria-hidden="true">
      <defs>
        <radialGradient id={`${uid}b`} cx="36%" cy="30%" r="72%"><stop offset="0" stop-color="#6e6e6e" /><stop offset=".35" stop-color="#262626" /><stop offset="1" stop-color="#050505" /></radialGradient>
        <radialGradient id={`${uid}w`} cx="36%" cy="30%" r="75%"><stop offset="0" stop-color="#fff" /><stop offset=".6" stop-color="#ececea" /><stop offset="1" stop-color="#b9b9b4" /></radialGradient>
      </defs>
      <path class="hh-mini__grid" d={d} />
      <g class="hh-mini__stones">
        {[...th.cells].map((v, n) => (v !== 'b' && v !== 'w' ? null : (
          <>
            <circle class={`is-${v}`} data-c={n} cx={c(n % th.cols)} cy={c(Math.floor(n / th.cols))} r={4.1} fill={`url(#${uid}${v})`} />
            {n === th.last && <circle class="is-last" cx={c(n % th.cols)} cy={c(Math.floor(n / th.cols))} r={4.7} />}
          </>
        )))}
      </g>
    </svg>
  );
}

/** One scoreboard plate per digit (#366). */
function Digits({ id, n, known }: { id: string; n: number; known: boolean }) {
  const text = known ? String(n) : '–';
  return <b class={`hq-dig${n ? '' : ' is-zero'}${text.length === 1 ? ' is-1' : ''}`} id={id}>{[...text].map((c, i) => <i key={i}>{c}</i>)}</b>;
}

/** The 3-box room code: auto-advance, a pasted "#a3f" fills all of them. */
function CodeBoxes({ onRoom, parse, children }: { onRoom: (id: string) => void; parse: (raw: string) => string | null; children: preact.ComponentChildren }) {
  const form = useRef<HTMLFormElement>(null);
  const [err, setErr] = useState('');
  const boxes = () => [...form.current!.querySelectorAll<HTMLInputElement>('.hq-code__box')];
  const fill = (text: string, from: number) => {
    const all = boxes();
    let i = from;
    for (const c of text.replace(/[^a-z0-9]/gi, '').toUpperCase()) { if (i >= all.length) break; all[i++]!.value = c; }
    all[Math.min(i, all.length - 1)]!.focus();
  };
  return (
    <form class="hq-code" id="home-code" novalidate ref={form} onSubmit={(e) => {
      e.preventDefault();
      const all = boxes();
      const id = parse(all.map((b) => b.value).join(''));
      if (!id) { setErr(t('lobby.join_code_invalid')); (all.find((b) => !b.value) ?? all[0]!).focus(); return; }
      onRoom(id);
    }}>
      <span class="hq-code__hash" aria-hidden="true">#</span>
      {[0, 1, 2].map((i) => (
        <input key={i} class="hq-code__box" maxLength={1} autocomplete="off" autocapitalize="characters" spellcheck={false} inputMode="text"
          aria-label={t(`home.code_char_${i + 1}`)}
          onFocus={(e) => e.currentTarget.select()}
          onInput={(e) => {
            setErr('');
            const b = e.currentTarget;
            const v = b.value;
            if (v.length > 1) { b.value = ''; fill(v, i); return; }
            b.value = v.replace(/[^a-z0-9]/gi, '').toUpperCase();
            if (b.value && i < 2) boxes()[i + 1]!.focus();
          }}
          onKeyDown={(e) => {
            const all = boxes();
            if (e.key === 'Backspace' && !e.currentTarget.value && i > 0) { e.preventDefault(); all[i - 1]!.value = ''; all[i - 1]!.focus(); }
            else if (e.key === 'ArrowLeft' && i > 0) { e.preventDefault(); all[i - 1]!.focus(); }
            else if (e.key === 'ArrowRight' && i < 2) { e.preventDefault(); all[i + 1]!.focus(); }
          }}
          onPaste={(e) => {
            const text = e.clipboardData?.getData('text');
            if (!text) return;
            e.preventDefault();
            setErr('');
            fill(text, i);
          }} />
      ))}
      <button type="submit" class="hq-enter"><Ic name="ph-regular-door-open" /><span>{t('home.enter_room')}</span></button>
      {children}
      <p class="hq-code__err" id="home-code-error" role="alert" hidden={!err}>{err}</p>
    </form>
  );
}

export interface HomeScreenProps {
  data: HomePayload | null;
  displayName: string | null;
  member: boolean;
  qm: QmPick;
  update(p: Partial<QmPick>): void;
  searching: boolean;
  elapsed: number;
  inBucket: number;
  waiting: number;
  eta: number;
  error: string;
  notice: string;
  elsewhere: string | null;
  play(): void;
  cancel(): void;
  /** ruleParts: the sentence's rule, time and mode labels (v1 lobby-home.js openChallenge). */
  challenge(ruleParts: string[]): void;
  /** v1's picker sits inside .hq-go, under the button. */
  challengePanel?: ComponentChildren;
  create(): void;
  parseCode(raw: string): string | null;
  /** Open a room or the room list. */
  enter(path: string): void;
  /** #613: the signed-out landing: its one <h1> is in the intro below, so the titles here are not headings. */
  landing?: boolean;
}

/** Lamp (≥861px). v1's module binds window and media-query listeners and gives no way back, so it gets a recording window. */
function useLamp() {
  useEffect(() => {
    const undo: Array<() => void> = [];
    const bind = (target: EventTarget) => (type: string, fn: EventListener) => {
      target.addEventListener(type, fn);
      undo.push(() => target.removeEventListener(type, fn));
    };
    const win = {
      get devicePixelRatio() { return window.devicePixelRatio; },
      requestAnimationFrame: (fn: FrameRequestCallback) => window.requestAnimationFrame(fn),
      ResizeObserver: window.ResizeObserver && class extends window.ResizeObserver {
        constructor(fn: ResizeObserverCallback) { super(fn); undo.push(() => this.disconnect()); }
      },
      addEventListener: bind(window),
      matchMedia: (q: string) => {
        const m = window.matchMedia(q);
        return { get matches() { return m.matches; }, addEventListener: bind(m) };
      },
    };
    if (typeof window.matchMedia === 'function') mountLamp(document, win as unknown as Window & typeof globalThis);
    return () => undo.forEach((f) => f());
  }, []);
}

export function HomeScreen(p: HomeScreenProps) {
  useLamp();
  const { data, qm, member, searching } = p;
  const [open, setOpen] = useState<Blank | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const spec = (k: Blank) => blankSpec(k, qm, member, p.update);
  const shown = open && !searching ? spec(open) : null;

  useEffect(() => {
    if (!shown) return undefined;
    list.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
    const away = (e: Event) => { if (!list.current?.contains(e.target as Node)) setOpen(null); };
    document.addEventListener('click', away);
    return () => document.removeEventListener('click', away);
  }, [open]);

  const toggle = (k: Blank) => (e: Event) => { e.stopPropagation(); setOpen(open === k ? null : k); };
  const choose = (v: string) => { shown!.pick(v); setOpen(null); };

  const st = data?.stats;
  const known = !!st;
  const live = (data?.live ?? []).filter((g) => g?.black && g?.white);
  const news = (data?.news ?? []).filter((n) => n?.body);
  const g = data?.myGame;
  const matches = data?.myMatches ?? [];
  const hello = p.displayName && member ? t('home.hello', { name: '%%' }).split('%%') : null;
  const sentence = t('home.q', { rule: '%%rule%%', time: '%%time%%', mode: '%%mode%%' }).split(/%%(rule|time|mode)%%/);

  const chip = (k: Blank) => {
    const s = spec(k);
    const fixed = k === 'mode' && !member;
    const label = k === 'rule' ? t(`rankings.cat_${qm.rule}`) : k === 'time' ? timeLabel(qm.time) : t(member && qm.rated ? 'home.chip_rated' : 'home.chip_casual');
    const icon = k === 'rule' ? 'ph-regular-scales' : k === 'time' ? 'ph-regular-timer' : member && qm.rated ? 'ph-regular-trophy' : 'ph-regular-handshake';
    const body = <><Ic name={icon} /><span class="hh-chip__t">{label}</span>{k === 'rule' && qm.wall && <Ic name="ph-regular-lock" />}</>;
    return fixed
      ? <span key={k} class="hh-chip hh-chip--fixed">{body}</span>
      : <button key={k} type="button" class="hh-chip" data-chip={k} disabled={searching} aria-label={`${t(s.aria)}: ${s.options.find((o) => o.v === s.current)?.label ?? ''}`}
          aria-haspopup="listbox" aria-expanded={open === k} title={k === 'rule' && qm.wall ? s.blank : undefined} onClick={toggle(k)}>{body}</button>;
  };

  const row = (key: string, title: string, meta: string[], action: string, onClick: () => void, bullet: boolean, testid?: string) => (
    <button key={key} type="button" class="prow hrow" data-testid={testid} onClick={onClick}>
      <span class={`hbullet${bullet ? ' on' : ''}`} />
      <div class="prow__body"><div class="prow__t">{title}</div><div class="prow__m hrow__meta">{meta.filter(Boolean).map((m) => <span key={m}>{m}</span>)}</div></div>
      <span class="prow__act">{action}</span>
    </button>
  );

  const gameMeta = (m: NonNullable<HomePayload['myGame']>) => {
    const out: string[] = [];
    if (m.opponent && m.winningRule) out.push(t(`rankings.cat_${m.winningRule}`));
    const s = m.timerSeconds;
    if (m.opponent && s) {
      if (m.timerMode === 'blitz') out.push(`${s % 60 === 0 ? s / 60 : `${s}s`}+${m.timerIncrementSeconds || 0}`);
      else if (m.timerMode === 'per_game') out.push(s % 60 === 0 ? t('home.per_game', { m: s / 60 }) : t('home.per_game_s', { s }));
      else if (m.timerMode === 'per_move') out.push(t('home.per_move', { s }));
    }
    out.push(m.state === 'playing' ? t(m.myTurn ? 'home.your_turn' : 'home.opp_turn') : t('home.waiting'));
    return out;
  };

  // v1's sheets pick the visible tiles by their literal href (home-hero.css, home-lamp.css), so these keep v1's hrefs
  // and route in-app on a plain click; at the root the server serves v2 for both.
  const tiles = (cls: string) => [['/puzzles', '/puzzles', 'ph-regular-target', 'shell.learn'], ['/index.html#tournaments', '/tournaments', 'ph-regular-trophy', 'tabs.tournaments'],
    ['/clubs.html', '/clubs', 'ph-regular-users-three', 'lobby.clubs']]
    .map(([v1Href, to, icon, key]) => (
      <a key={to} class={cls} href={v1Href} onClick={(e) => {
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        navigate(to!);
      }}><Ic name={icon!} /><span>{t(key!)}</span></a>
    ));

  const rooms = (e: Event) => { e.preventDefault(); p.enter('/#rooms'); };
  const Title = p.landing ? 'p' : 'h1';
  const hasMine = !!g || matches.length > 0 || !!p.elsewhere;

  return (
    <section class="lobby-home hq" id="screen-home" aria-labelledby="home-q">
      <div class="hl-scene" id="home-lamp" aria-hidden="true">
        <div class="hl-wood" />
        <div class="hl-win"><div class="hl-under"><div class="hl-grid" /><div class="hl-stones" /></div></div>
        <div class="hl-pool" />
        <i class="hl-d hl-d--t" /><i class="hl-d hl-d--b" /><i class="hl-d hl-d--l" /><i class="hl-d hl-d--r" />
        <i class="hl-rule" />
      </div>
      <div class="hq-hello">
        <span class="hq-hi" id="home-hello">{hello ? [hello[0], <b>{p.displayName}</b>, hello[1]] : t(p.landing ? 'landing.eyebrow' : 'home.hello_anon')}</span>
        <span class="hq-online" id="home-online" hidden={!st?.online}><span class="hq-online__dot" /><span>{t('home.online', { n: st?.online ?? 0 })}</span></span>
      </div>
      <Title class="hl-title"><span>{t('home.lamp_a')}</span> <em>{t('home.lamp_b')}</em></Title>
      <div class="hnews" id="home-news" data-testid="home-news" hidden={!news.length}>
        {news.length > 0 && <h2 class="hnews__head"><Ic name="ph-regular-megaphone" />{t('home.news_title')}</h2>}
        {news.map((n) => {
          const at = n.createdAt ? new Date(n.createdAt) : null;
          const body = <>
            <span class="hnews__tag">{t('home.news')}</span><span class="hnews__body">{n.body}</span>
            {SAFE_LINK.test(n.link || '') && <span class="hnews__go">›</span>}
            {at && !Number.isNaN(at.getTime()) && <time class="hnews__at" dateTime={at.toISOString()}>{`${String(at.getDate()).padStart(2, '0')}/${String(at.getMonth() + 1).padStart(2, '0')}`}</time>}
          </>;
          return SAFE_LINK.test(n.link || '') ? <a key={n.id} class="hnews__line" href={n.link!}>{body}</a> : <p key={n.id} class="hnews__line">{body}</p>;
        })}
      </div>
      <div class="ppanel hp-mine" id="home-mine-card" data-testid="active-game-banner" hidden={!hasMine}>
        <h2 class="ph2">{t('home.my_games')}</h2>
        <div class="prows" id="home-mine">
          {g && row('game', g.opponent ? t('home.vs', { name: g.opponent }) : (g.roomName || g.roomId), gameMeta(g), t('home.go_game'), () => p.enter(roomPath(g.roomId)), true, 'resume-my-game')}
          {!g && p.elsewhere && row('elsewhere', t('v2.back_to_game'), [], t('v2.back'), () => navigate(roomPath(p.elsewhere!)), true, 'resume-my-game')}
          {matches.map((m) => row(m.pairingId, m.tournamentName,
            [m.roundIndex != null ? t('home.round', { n: m.roundIndex + 1 }) : '', t('home.vs', { name: m.opponent }), t(`home.match_${m.state}`)],
            t('home.details'), () => navigate(m.state === 'InProgress' ? tournamentMatchPath(m.tournamentId, m.pairingId) : tournamentPath(m.tournamentId)), m.state === 'Ready'))}
        </div>
      </div>
      <div class="hq-main">
        <Title class="hh-title" id="home-brand">Play<b>3CR</b></Title>
        <p class="hh-sub">{t('home.slogan')}</p>
        <Title class="hq-q" id="home-q">
          {sentence.map((part, i) => {
            if (i % 2 === 0) return part;
            const k = part as Blank;
            if (k === 'mode' && !member) return <span class="hq-blank hq-blank--fixed">{spec(k).blank}</span>;
            return <button key={k} type="button" class="hq-blank" data-blank={k} disabled={searching} aria-haspopup="listbox" aria-controls="qm-pick" aria-expanded={open === k} onClick={toggle(k)}>{spec(k).blank}</button>;
          })}
        </Title>
        <ul class="hq-menu" id="qm-pick" role="listbox" ref={list} hidden={!shown} aria-label={shown ? t(shown.aria) : undefined}
          onKeyDown={(e) => {
            const opts = [...list.current!.children] as HTMLElement[];
            const i = opts.indexOf(document.activeElement as HTMLElement);
            const go = (j: number) => { e.preventDefault(); opts[j]!.focus(); };
            if (e.key === 'ArrowDown') go(Math.min(opts.length - 1, i + 1));
            else if (e.key === 'ArrowUp') go(Math.max(0, i - 1));
            else if ((e.key === 'Enter' || e.key === ' ') && i >= 0) { e.preventDefault(); choose(shown!.options[i]!.v); }
            else if (e.key === 'Escape' || e.key === 'Tab') setOpen(null);
          }}>
          {shown?.options.map((o) => (
            <li key={o.v} class="hq-opt" role="option" data-value={o.v} aria-selected={o.v === shown.current} tabIndex={o.v === shown.current ? 0 : -1}
              onClick={(e) => { e.stopPropagation(); choose(o.v); }}>{o.label}</li>
          ))}
        </ul>
        <div class="hh-chips" id="home-chips" role="group" aria-label={t('home.chips_aria')}>{chip('rule')}{chip('time')}{chip('mode')}</div>
        <div class="hq-go">
          <button type="button" class="hq-play" id="qm-play" data-testid="qm-play" hidden={searching} disabled={searching} onClick={p.play}>
            <span class="hq-play__disc"><Ic name="ph-fill-play" /></span><span class="hq-play__t">{t('qm.play')}</span><span class="hl-play">{t('home.play_now')}</span>
          </button>
          <button type="button" class="hq-chal" id="qm-challenge" data-testid="qm-challenge" aria-haspopup="dialog" aria-expanded={!!p.challengePanel}
            aria-controls={p.challengePanel ? 'home-ch' : undefined} hidden={!member || searching}
            onClick={() => p.challenge((['rule', 'time', 'mode'] as const).map((k) => { const s = spec(k); return s.options.find((o) => o.v === s.current)?.label ?? ''; }))}>
            <span class="hq-chal__disc"><Ic name="ph-regular-sword" /></span><span>{t('qm.challenge')}</span>
          </button>
          <div class="hq-search" id="qm-search" data-testid="qm-searching" hidden={!searching}>
            <span class="hq-ring" aria-hidden="true" />
            <span class="hq-search__text" id="qm-status" aria-live="polite">
              {searching && <>
                <span class="qm-line__lead">{t(qm.rated && member ? 'qm.searching_rated' : 'qm.searching_casual', { t: `${Math.floor(p.elapsed / 60)}:${String(p.elapsed % 60).padStart(2, '0')}` })}</span>
                {p.inBucket > 1 && <span class="rtag">{t('qm.in_queue', { n: p.inBucket })}</span>}
              </>}
            </span>
            <div class="pactions" id="qm-actions">
              {searching && <button type="button" class="link-action hq-cancel" data-testid="qm-cancel" onClick={p.cancel}>{t('qm.cancel')}</button>}
            </div>
          </div>
          {p.challengePanel}
        </div>
        <button type="button" class="hh-create" id="hh-create" disabled={searching} onClick={p.create}><Ic name="ph-regular-plus-circle" /><span>{t('home.create_room')}</span></button>
        <nav class="hq-tiles" aria-label={t('home.more_aria')}>{tiles('hq-tile')}</nav>
        <dl class="hh-stats" id="home-stats-phone">
          <div><dt>{t('home.s_online')}</dt><dd id="home-s-online">{known ? st!.online : '–'}</dd></div>
          <div><dt>{t('home.s_search')}</dt><dd id="home-s-search">{known ? st!.searching : '–'}</dd></div>
          <div><dt>{t('home.s_playing')}</dt><dd id="home-s-live">{known ? st!.playing : '–'}</dd></div>
        </dl>
        <p class="hq-pulse" id="home-pulse">
          <span class="hq-pulse__dot" aria-hidden="true" />
          <span class="hq-pulse__part" id="home-pulse-search"><b class={st?.searching ? '' : 'is-zero'}>{known ? st!.searching : '–'}</b><span>{t('home.pulse_searching')}</span></span>
          <span class="hq-pulse__sep" aria-hidden="true" />
          <a class="hq-pulse__part" id="home-pulse-live" href={st?.playing ? '#rooms' : undefined} title={st?.playing ? t('home.pulse_watch') : undefined} onClick={rooms}>
            <b class={st?.playing ? '' : 'is-zero'}>{known ? st!.playing : '–'}</b><span>{t('home.pulse_playing')}</span>
          </a>
        </p>
        <p class="muted small qm-line" id="qm-line" aria-live="polite">
          {searching ? null : p.error ? p.error : p.notice ? p.notice : <>
            {p.waiting > 0 && <span class="qm-line__lead">{t('qm.in_queue', { n: p.waiting })}</span>}
            {p.eta > 0 && <span class="rtag">{t('qm.eta', { s: p.eta })}</span>}
            {!member && <span class="qm-line__note">{t(p.landing ? 'landing.play_note' : 'qm.guest_casual_only')} — <Link class="qm-line__login" to="/login">{t('qm.guest_login_rated')}</Link></span>}
          </>}
        </p>
        <p class="hq-or">{t('home.or_code')}</p>
        <CodeBoxes parse={p.parseCode} onRoom={(id) => p.enter(roomPath(id))}>
          <a class="hq-list" id="hub-rooms" href="#rooms" onClick={rooms}>
            <span class="hq-list__t">{t('home.open_rooms')}</span>
            <span class="hl-rooms"><b>{t('home.rooms_title')}</b><small><i aria-hidden="true" /><b id="home-lamp-live">{known ? st!.playing : '–'}</b> <span>{t('home.s_playing')}</span></small></span>
            <Ic name="ph-regular-caret-right" />
          </a>
        </CodeBoxes>
      </div>
      <section class="hh-card hh-livecard" id="home-live-card" aria-labelledby="home-live-h">
        <div class="hh-card__top">
          <h2 id="home-live-h"><i class="hh-dot" aria-hidden="true" /><span>{t('home.live_title')}</span></h2>
          <a class="hh-more" id="home-live-all" href="#rooms" onClick={rooms}><span>{t('home.see_all')}</span><Ic name="ph-regular-arrow-right" /></a>
        </div>
        <ul class="hh-live" id="home-live" data-testid="home-live-list">
          {live.map((x, i) => (
            <li key={x.roomId}>
              <button type="button" class="hh-game" aria-label={t('home.live_aria', { black: x.black, white: x.white, n: x.viewers || 0 })} onClick={() => p.enter(roomPath(x.roomId))}>
                <MiniBoard th={x.thumb} i={i} />
                <span class="hh-game__p"><span class="hh-game__n">{x.black}</span><span class="hh-game__vs">{t('home.live_vs_word')}</span><span class="hh-game__n">{x.white}</span></span>
                <span class="hh-game__w" aria-hidden="true"><Ic name="ph-regular-eye" />{x.viewers || 0}</span>
              </button>
            </li>
          ))}
          {!live.length && <li class="hh-live__empty">{t('home.live_empty')}</li>}
        </ul>
      </section>
      <div class="hq-side" id="home-stats" data-testid="home-stats" role="group" aria-label={t('home.side_aria')}>
        <section class="hq-board" aria-labelledby="home-board-h">
          <h2 class="hq-board__top"><span id="home-board-h">{t('home.board_title')}</span><span class="hq-board__live"><i aria-hidden="true" /><span>{t('home.board_live')}</span></span></h2>
          <p class="hq-row hq-row--on"><Digits id="home-n-online" n={st?.online ?? 0} known={known} /><span class="hq-row__l"><span>{t('home.board_online')}</span></span></p>
          <p class="hq-row"><Digits id="home-n-search" n={st?.searching ?? 0} known={known} /><span class="hq-row__l" id="home-n-search-l">
            <span>{t('home.pulse_searching')}</span>{!!st?.searching && p.eta > 0 && <span>{t('home.eta_short', { s: p.eta })}</span>}
          </span></p>
          <p class="hq-row"><Digits id="home-n-live" n={st?.playing ?? 0} known={known} /><span class="hq-row__l" id="home-n-live-l"><span>{t('home.pulse_playing')}</span></span></p>
          <div id="home-live-one">
            {live[0] && <button type="button" class="hq-live" onClick={() => p.enter(roomPath(live[0]!.roomId))}>
              <span class="hq-live__t">{`${live[0].black} vs ${live[0].white}`}</span><span class="hq-live__m">{t('home.moves', { n: live[0].moves || 0 })}</span>
            </button>}
          </div>
        </section>
        <nav class="hub-more" aria-label={t('home.more_aria')}>{tiles('hq-chip')}</nav>
      </div>
      {p.landing && (
        <a class="lp-more" href="#public-landing" onClick={(e) => { e.preventDefault(); document.getElementById('public-landing')?.scrollIntoView({ behavior: 'smooth' }); }}>
          {t('landing.more')} ↓
        </a>
      )}
    </section>
  );
}
