/**
 * tournament-modals.tsx — Create Tournament modal, Schedule Time Picker modal
 * (report / reschedule / organizer resolve), Dispute, Adjust Pairing, and Cancel Tournament modals.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { t } from './i18n';
import {
  describePickedTime, partsToDate, quickTimes, toDateTimeParts,
  type TournamentFormat, type TournamentRuleSet,
} from './tournament-core';
import { DialogButton, Icon, Modal, SelectField, TextField, ToggleRow } from './ui';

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
  // One object so the mark and its message always clear together; a new one per failed submit, so it scrolls again.
  const [error, setError] = useState<{ field: string; message: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
  }, [open]);

  // After render: focus() in fail() runs before the message exists. Centred, to clear the sticky buttons.
  useLayoutEffect(() => {
    if (error) document.getElementById(error.field)?.closest('.setting-row')?.scrollIntoView?.({ block: 'center' });
  }, [error]);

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

  // Focus here, not in an effect on `error`: then a screen reader hears the message once, from the alert.
  const fail = (field: string, message: string) => {
    setError({ field, message });
    document.getElementById(field)?.focus();
  };
  const errorFor = (fieldId: string) => (error?.field === fieldId ? error.message : undefined);
  const startError = errorFor('t-starts-at') ?? errorFor('t-starts-at-time');
  // The two plain inputs of the start row share one message; only the wrong one points at it.
  const startAria = (fieldId: string) => (errorFor(fieldId) ? { 'aria-invalid': true, 'aria-describedby': 't-starts-at-e' } : {});
  const edit = (fieldId: string, set: (v: string) => void) => (v: string) => {
    set(v);
    setError((cur) => (cur?.field === fieldId ? null : cur));
  };

  const submit = (e: Event) => {
    e.preventDefault();
    setError(null);
    let startsAt: string | null = null;
    if (startsTime && !startsDate) { fail('t-starts-at', t('tournaments.start_date_required')); return; }
    if (startsDate && startsTime) {
      const d = new Date(`${startsDate}T${startsTime}`);
      if (Number.isNaN(d.getTime()) || d.getTime() <= Date.now()) {
        // A day already gone fails at any time, so the date must change; today, only the time.
        fail(startsDate < toDateTimeParts(new Date()).date ? 't-starts-at' : 't-starts-at-time', t('tournaments.start_time_past'));
        return;
      }
      startsAt = d.toISOString();
    } else if (startsDate) {
      startsAt = startsDate;
    }

    const effEndsAt = isAuto ? null : (endsAt || null);
    if (startsDate && effEndsAt && effEndsAt < startsDate) { fail('t-ends-at', t('tournaments.period_validation')); return; }
    if (format === 'round_robin' && !isAuto && !effEndsAt) { fail('t-ends-at', t('tournaments.rr_end_required')); return; }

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
      if (!(Number.isInteger(bc) && bc >= 1 && bc <= 30)) { fail('t-board-count', t('tournaments.team_validation_boards')); return; }
      if (!(Number.isInteger(tr) && tr >= 1 && tr <= 10)) { fail('t-team-rounds', t('tournaments.team_validation_rounds')); return; }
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
      if (mp !== null && !(mp >= 2 && mp <= 512)) { fail('t-max-players', t('tournaments.max_players_validation')); return; }
      const sCount = seriesMode === 'fixedCount' ? parseInt(seriesGameCount, 10) : null;
      const sTarget = seriesMode === 'raceToMargin' ? parseInt(seriesTarget, 10) : null;
      const sMargin = seriesMode === 'raceToMargin' ? parseInt(seriesMargin, 10) : null;
      if (seriesMode === 'fixedCount' && !(Number.isInteger(sCount) && (sCount ?? 0) >= 2)) {
        fail('t-series-game-count', t('tournaments.series_validation_count')); return;
      }
      if (seriesMode === 'raceToMargin' && !((sTarget ?? 0) > 0 && (sMargin ?? 0) > 0)) {
        fail((sTarget ?? 0) > 0 ? 't-series-margin' : 't-series-target', t('tournaments.series_validation_race')); return;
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
    <Modal id="modal-create-tournament" title={t('tournaments.modal_title')} closeLabel={t('modal.close')} onClose={onClose} onSubmit={submit}>
          {clubSlug && <p class="dispute-notice" id="tournament-club-note">{t('tournaments.club_note', { slug: clubSlug })}</p>}

          <TextField skin="setting" label={t('tournaments.name_label')} controlId="tournament-name" type="text" maxLength={80} value={name} placeholder={t('tournaments.name_placeholder')} onValue={setName} />

          <SelectField skin="setting" label={t('tournaments.format_label')} controlId="t-format-select" name="tFormat" value={format} onValue={(v) => setFormat(v as TournamentFormat)}
            options={[['swiss', t('tournaments.format_swiss')], ['round_robin', t('tournaments.format_round_robin')], ['double_elim', t('tournaments.format_double_elim')], ['team', t('tournaments.format_team')]]} />

          {!isTeam && (
            <SelectField skin="setting" label={t('tournaments.play_mode_label')} controlId="t-play-mode" name="tPlayMode" rowId="t-play-mode-row" value={playMode} onValue={(v) => setPlayMode(v as 'scheduled' | 'autoQueue')}
            options={[['scheduled', t('tournaments.play_mode_scheduled')], ['autoQueue', t('tournaments.play_mode_auto')]]} />
          )}
          {isAuto && <p class="dispute-notice" id="t-play-mode-warning">{t('tournaments.play_mode_auto_warning')}</p>}

          <SelectField skin="setting" label={t('modal.board_size')} controlId="tbs-select" name="tBoardSize" value={String(boardSize)} onValue={(v) => setBoardSize(parseInt(v, 10))}
            options={[['15', "15 × 15"], ['17', "17 × 17"], ['19', "19 × 19"]]} />

          <SelectField skin="setting" label={t('modal.win_rule')} controlId="twr-select" name="tWinRule" value={winRule} onValue={(v) => onWinRuleChange(v)}
            options={[['freestyle', t('rule.freestyle')], ['standard', t('rule.standard')], ['caro', t('rule.caro')], ['renju', t('rule.renju')]]} />

          <SelectField skin="setting" label={t('modal.opening')} controlId="tor-select" name="tOpenRule" value={effectiveOpen} onValue={(v) => setOpenRule(v)}
            options={[['none', t('rule.none')], ['swap2', "Swap2"], ['taraguchi10', t('rule.opening_taraguchi10'), !renju15], ['yamaguchi', t('rule.opening_yamaguchi'), !renju15]]} />
          {winRule === 'renju' && !renju15 && <p class="small muted" id="tor-renju-hint">{t('modal.opening_renju_hint')}</p>}

          <div class="setting-row" style={disableBoardMods ? { opacity: '0.45' } : undefined}>
            <span class="setting-label">{t('modal.special_rules')}</span>
            <ToggleRow id="t-rule-wall" label={t('modal.rule_wall')} checked={!disableBoardMods && ruleWall} disabled={disableBoardMods} onChange={setRuleWall} />
            <ToggleRow id="t-rule-portal" label={t('modal.rule_portal')} checked={!disableBoardMods && rulePortal} disabled={disableBoardMods} onChange={setRulePortal} />
        </div>

          <SelectField skin="setting" label={t('modal.timer_mode')} controlId="t-timer-mode" name="tTimerMode" value={timerMode} onValue={(v) => setTimerMode(v)}
            options={[['per_move', t('modal.per_move')], ['per_game', t('modal.per_game')], ['blitz', t('modal.blitz')]]} />

          <TextField skin="setting" label={t('modal.time_label')} controlId="t-timer-seconds" type="number" min={10} max={7200} value={timerSeconds} onValue={setTimerSeconds} unit={t('modal.time_unit')} />

          <TextField skin="setting" label={t('modal.time_plus')} controlId="t-timer-increment" rowId="t-timer-increment-row" dim={!(timerMode === 'blitz')} type="number" min={0} max={120} disabled={timerMode !== 'blitz'} value={timerMode === 'blitz' ? timerIncrement : '0'} onValue={setTimerIncrement} unit={t('modal.time_unit')} />

          {!isAuto && (
            <TextField skin="setting" label={t('tournaments.scheduling_window_label')} controlId="t-scheduling-hours" rowId="t-scheduling-window-wrap" type="number" min={1} max={336} value={schedulingHours} onValue={setSchedulingHours} unit={t('tournaments.scheduling_window_unit')} />
          )}

          {isTeam && (
            <div id="t-team-options">
              <TextField skin="setting" label={t('tournaments.board_count_label')} controlId="t-board-count" type="number" min={1} max={30} value={boardCount} onValue={edit('t-board-count', setBoardCount)} error={errorFor('t-board-count')} />
              <TextField skin="setting" label={t('tournaments.team_rounds_label')} controlId="t-team-rounds" type="number" min={1} max={10} value={teamRounds} onValue={edit('t-team-rounds', setTeamRounds)} error={errorFor('t-team-rounds')} />
            </div>
          )}

          {!isTeam && (
            <>
              <TextField skin="setting" label={t('tournaments.max_players_label')} controlId="t-max-players" type="number" min={2} max={512} value={maxPlayers} placeholder="—" onValue={edit('t-max-players', setMaxPlayers)} error={errorFor('t-max-players')} />
              <SelectField skin="setting" label={t('tournaments.series_mode_label')} controlId="t-series-mode" name="tSeriesMode" value={seriesMode} onValue={(v) => setSeriesMode(v as any)}
            options={[['single', t('tournaments.series_single')], ['fixedCount', t('tournaments.series_fixed')], ['raceToMargin', t('tournaments.series_race')]]} />
              {seriesMode === 'fixedCount' && (
                <TextField skin="setting" label={t('tournaments.series_game_count_label')} controlId="t-series-game-count" rowId="t-series-count-row" type="number" min={2} max={21} value={seriesGameCount} onValue={edit('t-series-game-count', setSeriesGameCount)} error={errorFor('t-series-game-count')} />
              )}
              {seriesMode === 'raceToMargin' && (
                <>
                  <TextField skin="setting" label={t('tournaments.series_target_label')} controlId="t-series-target" rowId="t-series-race-row" type="number" min={1} max={20} value={seriesTarget} onValue={edit('t-series-target', setSeriesTarget)} error={errorFor('t-series-target')} />
                  <TextField skin="setting" label={t('tournaments.series_margin_label')} controlId="t-series-margin" rowId="t-series-margin-row" type="number" min={1} max={10} value={seriesMargin} onValue={edit('t-series-margin', setSeriesMargin)} error={errorFor('t-series-margin')} />
                </>
              )}
            </>
          )}

          <div class="setting-row">
            <label class="setting-label" for="t-starts-at">{t('tournaments.starts_at_label')}</label>
            <div class="setting-row--pair">
              <div class="timer-input timer-input--block"><input id="t-starts-at" type="date" value={startsDate} {...startAria('t-starts-at')} onInput={(e) => edit('t-starts-at', setStartsDate)((e.target as HTMLInputElement).value)} /></div>
              <div class="timer-input timer-input--block"><input id="t-starts-at-time" type="time" value={startsTime} {...startAria('t-starts-at-time')} onInput={(e) => edit('t-starts-at-time', setStartsTime)((e.target as HTMLInputElement).value)} /></div>
            </div>
            {startError && <p id="t-starts-at-e" class="pnote pnote--error" role="alert">{startError}</p>}
          </div>

          {!isAuto && (
            <TextField skin="setting" label={t('tournaments.ends_at_label')} controlId="t-ends-at" rowId="t-ends-at-wrap" type="date" value={endsAt} onValue={edit('t-ends-at', setEndsAt)} error={errorFor('t-ends-at')} />
          )}

          <TextField skin="setting" label={t('tournaments.reg_closes_label')} controlId="t-reg-closes-at" type="date" value={regClosesAt} onValue={setRegClosesAt} />

          <div class="modal__actions">
            <DialogButton kind="cancel" id="modal-tournament-cancel" onClick={onClose}>{t('modal.btn_cancel')}</DialogButton>
            <DialogButton type="submit" id="modal-tournament-confirm">{t('tournaments.btn_create')}</DialogButton>
          </div>
    </Modal>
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
  const dateRef = useRef<HTMLInputElement>(null);
  const timeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setDate('');
    setTime('');
    setMissingErr(false);
  }, [open]);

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
    if (!d) {
      setMissingErr(true);
      (date ? timeRef : dateRef).current?.focus();
      return;
    }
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
    <Modal title={title} closeLabel={t('modal.close')} onClose={onClose}>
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
                  <input type="date" ref={dateRef} data-sched-date value={date} aria-invalid={missingErr && !date ? 'true' : undefined}
                    onInput={(e) => { const v = (e.target as HTMLInputElement).value; setDate(v); if (v && !time) setTime('20:00'); setMissingErr(false); }} />
                </span>
              </label>
              <label class="sched__field">
                <span class="sched__field-label">{t('sched.time')}</span>
                <span class="timer-input">
                  <input type="time" ref={timeRef} data-sched-time value={time} aria-invalid={missingErr && !time ? 'true' : undefined}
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
            <DialogButton kind="cancel" onClick={onClose}>{t('modal.btn_cancel')}</DialogButton>
            <DialogButton data-testid="time-modal-confirm" onClick={submit}>{confirmLabel}</DialogButton>
          </div>
    </Modal>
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
  }, [open]);

  if (!open) return null;

  return (
    <Modal title={title} closeLabel={t('modal.close')} onClose={onClose}>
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
            <DialogButton kind="cancel" onClick={onClose}>{t('modal.btn_cancel')}</DialogButton>
            <DialogButton kind={danger ? 'danger' : 'confirm'} data-testid="reason-modal-confirm" onClick={() => { onSubmit(reason.trim() || undefined); onClose(); }}>
              {confirmLabel}
            </DialogButton>
          </div>
    </Modal>
  );
}
