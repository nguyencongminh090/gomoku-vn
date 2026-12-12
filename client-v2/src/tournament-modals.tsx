/**
 * tournament-modals.tsx — Create Tournament modal, Schedule Time Picker modal
 * (report / reschedule / organizer resolve), Dispute, Adjust Pairing, and Cancel Tournament modals.
 */
import { useEffect, useState } from 'preact/hooks';
import { t } from './i18n';
import {
  describePickedTime, partsToDate, quickTimes, toDateTimeParts,
  type TournamentFormat, type TournamentRuleSet,
} from './tournament-core';
import { Icon } from './ui';

export interface CreateTournamentPayload {
  name?: string;
  format: TournamentFormat;
  ruleSet: TournamentRuleSet;
  clubSlug?: string;
}

export function CreateTournamentModal({
  open,
  clubSlug,
  onClose,
  onSubmit,
}: {
  open: boolean;
  clubSlug: string | null;
  onClose: () => void;
  onSubmit: (payload: CreateTournamentPayload) => void;
}) {
  const [name, setName] = useState('');
  const [format, setFormat] = useState<TournamentFormat>('swiss');
  const [playMode, setPlayMode] = useState<'scheduled' | 'autoQueue'>('scheduled');
  const [boardSize, setBoardSize] = useState(15);
  const [winRule, setWinRule] = useState('freestyle');
  const [openRule, setOpenRule] = useState('none');
  const [ruleWall, setRuleWall] = useState(false);
  const [rulePortal, setRulePortal] = useState(false);
  const [timerMode, setTimerMode] = useState('per_move');
  const [timerSeconds, setTimerSeconds] = useState('60');
  const [timerIncrement, setTimerIncrement] = useState('0');
  const [schedulingHours, setSchedulingHours] = useState('48');
  const [startsDate, setStartsDate] = useState('');
  const [startsTime, setStartsTime] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [regClosesAt, setRegClosesAt] = useState('');
  const [maxPlayers, setMaxPlayers] = useState('');
  const [seriesMode, setSeriesMode] = useState<'single' | 'fixedCount' | 'raceToMargin'>('single');
  const [seriesGameCount, setSeriesGameCount] = useState('3');
  const [seriesTarget, setSeriesTarget] = useState('3');
  const [seriesMargin, setSeriesMargin] = useState('2');
  const [boardCount, setBoardCount] = useState('3');
  const [teamRounds, setTeamRounds] = useState('2');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!open) return;
    setErr('');
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const isTeam = format === 'team';
  const isAuto = !isTeam && playMode === 'autoQueue';
  const renju15 = winRule === 'renju' && boardSize === 15;
  const effectiveOpen = (!renju15 && (openRule === 'taraguchi10' || openRule === 'yamaguchi')) ? 'none' : openRule;
  const disableBoardMods = effectiveOpen === 'swap2' || effectiveOpen === 'taraguchi10' || effectiveOpen === 'yamaguchi';

  const onWinRuleChange = (next: string) => {
    setWinRule(next);
    if (next === 'renju') setBoardSize(15);
  };

  const submit = (e: Event) => {
    e.preventDefault();
    setErr('');
    let startsAt: string | null = null;
    if (startsTime && !startsDate) { setErr(t('tournaments.start_date_required')); return; }
    if (startsDate && startsTime) {
      const d = new Date(`${startsDate}T${startsTime}`);
      if (Number.isNaN(d.getTime()) || d.getTime() <= Date.now()) { setErr(t('tournaments.start_time_past')); return; }
      startsAt = d.toISOString();
    } else if (startsDate) {
      startsAt = startsDate;
    }

    const effEndsAt = isAuto ? null : (endsAt || null);
    if (startsDate && effEndsAt && effEndsAt < startsDate) { setErr(t('tournaments.period_validation')); return; }
    if (format === 'round_robin' && !isAuto && !effEndsAt) { setErr(t('tournaments.rr_end_required')); return; }

    const tSec = parseInt(timerSeconds, 10) || 60;
    const tInc = timerMode === 'blitz' ? (parseInt(timerIncrement, 10) || 0) : 0;
    const hours = parseInt(schedulingHours, 10) || 48;
    const ruleSwap2 = effectiveOpen === 'swap2';
    const openingRule = (effectiveOpen === 'taraguchi10' || effectiveOpen === 'yamaguchi') && renju15 ? effectiveOpen : null;
    const wall = disableBoardMods ? false : ruleWall;
    const portal = disableBoardMods ? false : rulePortal;

    let ruleSet: TournamentRuleSet;
    if (isTeam) {
      const bc = parseInt(boardCount, 10);
      const tr = parseInt(teamRounds, 10);
      if (!(Number.isInteger(bc) && bc >= 1 && bc <= 30)) { setErr(t('tournaments.team_validation_boards')); return; }
      if (!(Number.isInteger(tr) && tr >= 1 && tr <= 10)) { setErr(t('tournaments.team_validation_rounds')); return; }
      ruleSet = {
        boardSize, winningRule: winRule, ruleWall: wall, rulePortal: portal, ruleSwap2, openingRule,
        timerMode, timerSeconds: tSec, timerIncrementSeconds: tInc,
        schedulingWindowMs: hours * 60 * 60 * 1000,
        startsAt, endsAt: endsAt || null, maxPlayers: null, registrationClosesAt: regClosesAt || null,
        seriesMode: 'single', seriesGameCount: null, seriesTargetScore: null, seriesMargin: null,
        playMode: 'scheduled', boardCount: bc, teamRounds: tr,
      };
    } else {
      const mp = parseInt(maxPlayers, 10) || null;
      if (mp !== null && !(mp >= 2 && mp <= 512)) { setErr(t('tournaments.max_players_validation')); return; }
      const sCount = seriesMode === 'fixedCount' ? parseInt(seriesGameCount, 10) : null;
      const sTarget = seriesMode === 'raceToMargin' ? parseInt(seriesTarget, 10) : null;
      const sMargin = seriesMode === 'raceToMargin' ? parseInt(seriesMargin, 10) : null;
      if (seriesMode === 'fixedCount' && !(Number.isInteger(sCount) && (sCount ?? 0) >= 2)) {
        setErr(t('tournaments.series_validation_count')); return;
      }
      if (seriesMode === 'raceToMargin' && !((sTarget ?? 0) > 0 && (sMargin ?? 0) > 0)) {
        setErr(t('tournaments.series_validation_race')); return;
      }
      ruleSet = {
        boardSize, winningRule: winRule, ruleWall: wall, rulePortal: portal, ruleSwap2, openingRule,
        timerMode, timerSeconds: tSec, timerIncrementSeconds: tInc,
        schedulingWindowMs: isAuto ? null : hours * 60 * 60 * 1000,
        playMode: isAuto ? 'autoQueue' : 'scheduled',
        startsAt, endsAt: effEndsAt, maxPlayers: mp, registrationClosesAt: regClosesAt || null,
        seriesMode, seriesGameCount: sCount, seriesTargetScore: sTarget, seriesMargin: sMargin,
      };
    }

    onSubmit({ name: name.trim() || undefined, format, ruleSet, clubSlug: clubSlug || undefined });
    onClose();
  };

  return (
    <div id="modal-create-tournament" class="modal-overlay modal-overlay--form visible" role="dialog" aria-modal="true" aria-labelledby="modal-create-title" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form class="modal" onSubmit={submit}>
        <div class="modal__header">
          <h2 class="modal__title" id="modal-create-title">{t('tournaments.modal_title')}</h2>
          <button type="button" class="modal__close" aria-label={t('modal.close')} onClick={onClose}><Icon name="ph-bold-x" /></button>
        </div>
        <div class="modal__body">
          {clubSlug && <p class="dispute-notice" id="tournament-club-note">{t('tournaments.club_note', { slug: clubSlug })}</p>}
          {err && <p class="v2-err" role="alert">{err}</p>}

          <div class="setting-row">
            <label class="setting-label" for="tournament-name">{t('tournaments.name_label')}</label>
            <div class="timer-input timer-input--block"><input id="tournament-name" type="text" maxlength={80} value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} placeholder={t('tournaments.name_placeholder')} /></div>
          </div>

          <div class="setting-row">
            <label class="setting-label" for="t-format-select">{t('tournaments.format_label')}</label>
            <select class="setting-select" id="t-format-select" name="tFormat" value={format} onChange={(e) => setFormat((e.target as HTMLSelectElement).value as TournamentFormat)}>
              <option value="swiss">{t('tournaments.format_swiss')}</option>
              <option value="round_robin">{t('tournaments.format_round_robin')}</option>
              <option value="double_elim">{t('tournaments.format_double_elim')}</option>
              <option value="team">{t('tournaments.format_team')}</option>
            </select>
          </div>

          {!isTeam && (
            <div class="setting-row" id="t-play-mode-row">
              <label class="setting-label" for="t-play-mode">{t('tournaments.play_mode_label')}</label>
              <select class="setting-select" id="t-play-mode" name="tPlayMode" value={playMode} onChange={(e) => setPlayMode((e.target as HTMLSelectElement).value as 'scheduled' | 'autoQueue')}>
                <option value="scheduled">{t('tournaments.play_mode_scheduled')}</option>
                <option value="autoQueue">{t('tournaments.play_mode_auto')}</option>
              </select>
            </div>
          )}
          {isAuto && <p class="dispute-notice" id="t-play-mode-warning">{t('tournaments.play_mode_auto_warning')}</p>}

          <div class="setting-row">
            <label class="setting-label" for="tbs-select">{t('modal.board_size')}</label>
            <select class="setting-select" id="tbs-select" name="tBoardSize" value={String(boardSize)} onChange={(e) => setBoardSize(parseInt((e.target as HTMLSelectElement).value, 10))}>
              <option value="15">15 × 15</option>
              <option value="17">17 × 17</option>
              <option value="19">19 × 19</option>
            </select>
          </div>

          <div class="setting-row">
            <label class="setting-label" for="twr-select">{t('modal.win_rule')}</label>
            <select class="setting-select" id="twr-select" name="tWinRule" value={winRule} onChange={(e) => onWinRuleChange((e.target as HTMLSelectElement).value)}>
              <option value="freestyle">{t('rule.freestyle')}</option>
              <option value="standard">{t('rule.standard')}</option>
              <option value="caro">{t('rule.caro')}</option>
              <option value="renju">{t('rule.renju')}</option>
            </select>
          </div>

          <div class="setting-row">
            <label class="setting-label" for="tor-select">{t('modal.opening')}</label>
            <select class="setting-select" id="tor-select" name="tOpenRule" value={effectiveOpen} onChange={(e) => setOpenRule((e.target as HTMLSelectElement).value)}>
              <option value="none">{t('rule.none')}</option>
              <option value="swap2">Swap2</option>
              <option value="taraguchi10" disabled={!renju15}>{t('rule.opening_taraguchi10')}</option>
              <option value="yamaguchi" disabled={!renju15}>{t('rule.opening_yamaguchi')}</option>
            </select>
          </div>
          {winRule === 'renju' && !renju15 && <p class="small muted" id="tor-renju-hint">{t('modal.opening_renju_hint')}</p>}

          <div class="setting-row" style={disableBoardMods ? { opacity: '0.45' } : undefined}>
            <span class="setting-label">{t('modal.special_rules')}</span>
            <div class="toggle-row">
              <span class="toggle-name">{t('modal.rule_wall')}</span>
              <label class="toggle-switch">
                <input type="checkbox" id="t-rule-wall" aria-label={t('modal.rule_wall')} checked={!disableBoardMods && ruleWall} disabled={disableBoardMods} onChange={(e) => setRuleWall((e.target as HTMLInputElement).checked)} />
                <span class="toggle-slider"></span>
              </label>
            </div>
            <div class="toggle-row">
              <span class="toggle-name">{t('modal.rule_portal')}</span>
              <label class="toggle-switch">
                <input type="checkbox" id="t-rule-portal" aria-label={t('modal.rule_portal')} checked={!disableBoardMods && rulePortal} disabled={disableBoardMods} onChange={(e) => setRulePortal((e.target as HTMLInputElement).checked)} />
                <span class="toggle-slider"></span>
              </label>
          </div>
        </div>

          <div class="setting-row">
            <label class="setting-label" for="t-timer-mode">{t('modal.timer_mode')}</label>
            <select class="setting-select" id="t-timer-mode" name="tTimerMode" value={timerMode} onChange={(e) => setTimerMode((e.target as HTMLSelectElement).value)}>
              <option value="per_move">{t('modal.per_move')}</option>
              <option value="per_game">{t('modal.per_game')}</option>
              <option value="blitz">{t('modal.blitz')}</option>
            </select>
          </div>

          <div class="setting-row">
            <label class="setting-label" for="t-timer-seconds">{t('modal.time_label')}</label>
            <div class="timer-input">
              <input id="t-timer-seconds" type="number" min={10} max={7200} value={timerSeconds} onInput={(e) => setTimerSeconds((e.target as HTMLInputElement).value)} />
              <span class="unit">{t('modal.time_unit')}</span>
            </div>
          </div>

          <div class="setting-row" id="t-timer-increment-row" style={timerMode === 'blitz' ? undefined : { opacity: '0.45' }}>
            <label class="setting-label" for="t-timer-increment">{t('modal.time_plus')}</label>
            <div class="timer-input">
              <input id="t-timer-increment" type="number" min={0} max={120} disabled={timerMode !== 'blitz'} value={timerMode === 'blitz' ? timerIncrement : '0'} onInput={(e) => setTimerIncrement((e.target as HTMLInputElement).value)} />
              <span class="unit">{t('modal.time_unit')}</span>
            </div>
          </div>

          {!isAuto && (
            <div class="setting-row" id="t-scheduling-window-wrap">
              <label class="setting-label" for="t-scheduling-hours">{t('tournaments.scheduling_window_label')}</label>
              <div class="timer-input">
                <input id="t-scheduling-hours" type="number" min={1} max={336} value={schedulingHours} onInput={(e) => setSchedulingHours((e.target as HTMLInputElement).value)} />
                <span class="unit">{t('tournaments.scheduling_window_unit')}</span>
              </div>
            </div>
          )}

          {isTeam && (
            <div id="t-team-options">
              <div class="setting-row">
                <label class="setting-label" for="t-board-count">{t('tournaments.board_count_label')}</label>
                <div class="timer-input timer-input--block"><input id="t-board-count" type="number" min={1} max={30} value={boardCount} onInput={(e) => setBoardCount((e.target as HTMLInputElement).value)} /></div>
              </div>
              <div class="setting-row">
                <label class="setting-label" for="t-team-rounds">{t('tournaments.team_rounds_label')}</label>
                <div class="timer-input timer-input--block"><input id="t-team-rounds" type="number" min={1} max={10} value={teamRounds} onInput={(e) => setTeamRounds((e.target as HTMLInputElement).value)} /></div>
              </div>
            </div>
          )}

          {!isTeam && (
            <>
              <div class="setting-row">
                <label class="setting-label" for="t-max-players">{t('tournaments.max_players_label')}</label>
                <div class="timer-input timer-input--block"><input id="t-max-players" type="number" min={2} max={512} value={maxPlayers} onInput={(e) => setMaxPlayers((e.target as HTMLInputElement).value)} placeholder="—" /></div>
              </div>
              <div class="setting-row">
                <label class="setting-label" for="t-series-mode">{t('tournaments.series_mode_label')}</label>
                <select class="setting-select" id="t-series-mode" name="tSeriesMode" value={seriesMode} onChange={(e) => setSeriesMode((e.target as HTMLSelectElement).value as any)}>
                  <option value="single">{t('tournaments.series_single')}</option>
                  <option value="fixedCount">{t('tournaments.series_fixed')}</option>
                  <option value="raceToMargin">{t('tournaments.series_race')}</option>
                </select>
              </div>
              {seriesMode === 'fixedCount' && (
                <div class="setting-row" id="t-series-count-row">
                  <label class="setting-label" for="t-series-game-count">{t('tournaments.series_game_count_label')}</label>
                  <div class="timer-input timer-input--block"><input id="t-series-game-count" type="number" min={2} max={21} value={seriesGameCount} onInput={(e) => setSeriesGameCount((e.target as HTMLInputElement).value)} /></div>
                </div>
              )}
              {seriesMode === 'raceToMargin' && (
                <>
                  <div class="setting-row" id="t-series-race-row">
                    <label class="setting-label" for="t-series-target">{t('tournaments.series_target_label')}</label>
                    <div class="timer-input timer-input--block"><input id="t-series-target" type="number" min={1} max={20} value={seriesTarget} onInput={(e) => setSeriesTarget((e.target as HTMLInputElement).value)} /></div>
                  </div>
                  <div class="setting-row" id="t-series-margin-row">
                    <label class="setting-label" for="t-series-margin">{t('tournaments.series_margin_label')}</label>
                    <div class="timer-input timer-input--block"><input id="t-series-margin" type="number" min={1} max={10} value={seriesMargin} onInput={(e) => setSeriesMargin((e.target as HTMLInputElement).value)} /></div>
                  </div>
                </>
              )}
            </>
          )}

          <div class="setting-row">
            <label class="setting-label" for="t-starts-at">{t('tournaments.starts_at_label')}</label>
            <div class="setting-row--pair">
              <div class="timer-input timer-input--block"><input id="t-starts-at" type="date" value={startsDate} onInput={(e) => setStartsDate((e.target as HTMLInputElement).value)} /></div>
              <div class="timer-input timer-input--block"><input id="t-starts-at-time" type="time" value={startsTime} onInput={(e) => setStartsTime((e.target as HTMLInputElement).value)} /></div>
            </div>
          </div>

          {!isAuto && (
            <div class="setting-row" id="t-ends-at-wrap">
              <label class="setting-label" for="t-ends-at">{t('tournaments.ends_at_label')}</label>
              <div class="timer-input timer-input--block"><input id="t-ends-at" type="date" value={endsAt} onInput={(e) => setEndsAt((e.target as HTMLInputElement).value)} /></div>
            </div>
          )}

          <div class="setting-row">
            <label class="setting-label" for="t-reg-closes-at">{t('tournaments.reg_closes_label')}</label>
            <div class="timer-input timer-input--block"><input id="t-reg-closes-at" type="date" value={regClosesAt} onInput={(e) => setRegClosesAt((e.target as HTMLInputElement).value)} /></div>
          </div>

          <div class="modal__actions">
            <button type="button" class="btn btn-cancel" id="modal-tournament-cancel" onClick={onClose}>{t('modal.btn_cancel')}</button>
            <button type="submit" class="btn btn-confirm" id="modal-tournament-confirm">{t('tournaments.btn_create')}</button>
          </div>
        </div>
      </form>
    </div>
  );
}

/** Reusable time-picker modal (Report Time / Request Reschedule / Organizer Resolve). */
export function TimePickerModal({
  open,
  title,
  hint,
  label,
  confirmLabel,
  onClose,
  onSubmit,
}: {
  open: boolean;
  title: string;
  hint?: string;
  label: string;
  confirmLabel: string;
  onClose: () => void;
  onSubmit: (iso: string) => void;
}) {
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [missingErr, setMissingErr] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDate('');
    setTime('');
    setMissingErr(false);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const q = quickTimes();
  const picked = partsToDate(date, time);
  const info = describePickedTime(picked);

  const pickChip = (key: 'now' | 'plus1h' | 'tonight' | 'plus2h' | 'tomorrow') => {
    const at = quickTimes()[key];
    if (!at) return;
    const p = toDateTimeParts(at);
    setDate(p.date);
    setTime(p.time);
    setMissingErr(false);
  };

  const submit = () => {
    const d = partsToDate(date, time);
    if (!d) { setMissingErr(true); return; }
    onSubmit(d.toISOString());
    onClose();
  };

  const chips: Array<{ key: 'now' | 'plus1h' | 'tonight' | 'plus2h' | 'tomorrow'; label: string }> = [
    { key: 'now', label: t('sched.quick_now') },
    { key: 'plus1h', label: t('sched.quick_plus1h') },
    { key: 'tonight', label: t('sched.quick_tonight', { time: '20:00' }) },
    { key: 'plus2h', label: t('sched.quick_plus2h') },
    { key: 'tomorrow', label: t('sched.quick_tomorrow', { time: '20:00' }) },
  ];

  return (
    <div class="modal-overlay modal-overlay--form visible" role="dialog" aria-modal="true" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div class="modal">
        <div class="modal__header">
          <h2 class="modal__title">{title}</h2>
          <button type="button" class="modal__close" aria-label={t('modal.close')} onClick={onClose}><Icon name="ph-bold-x" /></button>
        </div>
        <div class="modal__body">
          {hint && <p style={{ fontSize: '13px', color: 'var(--c-ink-2)', margin: '0 0 12px' }}>{hint}</p>}
          <div class={`setting-row sched${missingErr ? ' sched--error' : ''}${info?.past ? ' sched--past' : ''}`} data-sched>
            <span class="setting-label">{label}</span>
            <div class="sched__quick" role="group">
              {chips.map((c) => {
                const at = q[c.key];
                if (!at) return null;
                const pressed = !!(picked && c.key !== 'now' && at.getTime() === picked.getTime());
                return (
                  <button key={c.key} type="button" class="sched__chip" data-sched-quick={c.key} aria-pressed={pressed ? 'true' : 'false'} onClick={() => pickChip(c.key)}>
                    {c.key === 'now' && <Icon name="ph-regular-timer" />}
                    <span>{c.label}</span>
                  </button>
                );
              })}
            </div>
            <div class="sched__fields">
              <label class="sched__field">
                <span class="sched__field-label">{t('sched.date')}</span>
                <span class="timer-input">
                  <input type="date" data-sched-date value={date} aria-invalid={missingErr && !date ? 'true' : undefined}
                    onInput={(e) => { const v = (e.target as HTMLInputElement).value; setDate(v); if (v && !time) setTime('20:00'); setMissingErr(false); }} />
                </span>
              </label>
              <label class="sched__field">
                <span class="sched__field-label">{t('sched.time')}</span>
                <span class="timer-input">
                  <input type="time" data-sched-time value={time} aria-invalid={missingErr && !time ? 'true' : undefined}
                    onInput={(e) => { const v = (e.target as HTMLInputElement).value; setTime(v); if (v && !date) setDate(toDateTimeParts(new Date()).date); setMissingErr(false); }} />
                </span>
              </label>
            </div>
            <p class="sched__preview" aria-live="polite">
              {missingErr
                ? <span class="sched__main sched__main--error">{t('tdetail.err_missing_time')}</span>
                : info
                  ? <><span class="sched__main">{info.main}</span>{info.sub && <span class="sched__sub">{info.sub}</span>}</>
                  : <span class="sched__main sched__main--empty">{t('sched.empty')}</span>}
            </p>
          </div>
          <div class="modal__actions">
            <button type="button" class="btn btn-cancel" onClick={onClose}>{t('modal.btn_cancel')}</button>
            <button type="button" class="btn btn-confirm" data-testid="time-modal-confirm" onClick={submit}>{confirmLabel}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Confirmation / reason modal for Dispute Time, Adjust Pairing, or Cancel Tournament. */
export function ReasonModal({
  open,
  title,
  notice,
  withReason,
  confirmLabel,
  danger,
  onClose,
  onSubmit,
}: {
  open: boolean;
  title: string;
  notice: string;
  withReason?: boolean;
  confirmLabel: string;
  danger?: boolean;
  onClose: () => void;
  onSubmit: (reason?: string) => void;
}) {
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (!open) return;
    setReason('');
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div class="modal-overlay modal-overlay--form visible" role="dialog" aria-modal="true" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div class="modal">
        <div class="modal__header">
          <h2 class="modal__title">{title}</h2>
          <button type="button" class="modal__close" aria-label={t('modal.close')} onClick={onClose}><Icon name="ph-bold-x" /></button>
        </div>
        <div class="modal__body">
          <div class="dispute-notice"><Icon name="ph-regular-warning" /><span>{notice}</span></div>
          {withReason && (
            <div class="setting-row">
              <span class="setting-label">{t('tdetail.reason_label')}</span>
              <div class="timer-input" style={{ width: '100%' }}>
                <input type="text" style={{ width: '100%', boxSizing: 'border-box' }} maxlength={200} value={reason} onInput={(e) => setReason((e.target as HTMLInputElement).value)} />
              </div>
            </div>
          )}
          <div class="modal__actions">
            <button type="button" class="btn btn-cancel" onClick={onClose}>{t('modal.btn_cancel')}</button>
            <button type="button" class={`btn ${danger ? 'btn-danger' : 'btn-confirm'}`} data-testid="reason-modal-confirm" onClick={() => { onSubmit(reason.trim() || undefined); onClose(); }}>
              {confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
