/**
 * club-poll-sheet.tsx — the club poll sheet (v1 client/js/club.js, B479): slash prefill, reorderable options, per-field
 * errors with a summary, counters and a preview. Limits and the duplicate rule mirror server validatePoll
 * (ClubChatCommands.js); a test pins parity.
 */
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Sheet } from './club-msg-actions';
import { ic } from './club-util';
import { t } from './i18n';
import { Button } from './ui';

const POLL = { MIN: 2, MAX: 6, QUESTION: 140, OPTION: 50 };

/** The slash form "q | a | b", read like the server's parsePollArg; extra options stay, marked too_many. */
function pollDraft(arg: string) {
  const [question = '', ...rest] = arg.split('|').map((v) => v.replace(/\s+/g, ' ').trim());
  const options = rest.filter(Boolean);
  while (options.length < POLL.MIN) options.push('');
  return { question, options };
}

/** Per-field error codes ('' = fine). `dupOf` = index of the earlier option a duplicate repeats. */
function pollErrors(question: string, values: string[]) {
  const q = question.trim();
  const seen = new Map<string, number>();
  const options = values.map((raw, i) => {
    const v = raw.trim();
    const key = v.toLocaleLowerCase('vi'); // no diacritic stripping: the server does not either
    const dupOf = v ? seen.get(key) ?? -1 : -1;
    if (v && dupOf < 0) seen.set(key, i);
    const code = i >= POLL.MAX ? 'too_many' : !v ? 'usage_option' : v.length > POLL.OPTION ? 'long_option' : dupOf >= 0 ? 'duplicate' : '';
    return { code, dupOf: code === 'duplicate' ? dupOf : -1 };
  });
  return { question: !q ? 'usage_question' : q.length > POLL.QUESTION ? 'long_question' : '', options };
}

const FieldError = ({ id, text }: { id: string; text: string }) => <p class="cb-opt__err" id={id} hidden={!text}>{text && <>{ic('warning')}<span>{text}</span></>}</p>;

/** `onPublish` returns the server's error text, or '' when there is nothing to show here. */
export function PollSheet({ arg, box, onPublish, onDismiss }: { arg: string; box: { current: HTMLDialogElement | null }; onPublish: (question: string, options: string[]) => Promise<string>; onDismiss: () => void }) {
  const nextKey = useRef(0);
  const newRow = (value: string) => ({ key: nextKey.current++, value });
  const [draft] = useState(() => pollDraft(arg));
  const [question, setQuestion] = useState(draft.question);
  const [rows, setRows] = useState(() => draft.options.map(newRow));
  const [tried, setTried] = useState(false); // after a failed submit every error shows, not only the ones typing cannot fix
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState('');
  // Applied after the render that moved, added or marked the field.
  const [focusAt, setFocusAt] = useState<{ sel: string } | null>(null);
  useLayoutEffect(() => { if (focusAt) box.current?.querySelector<HTMLElement>(focusAt.sel)?.focus(); }, [focusAt]);
  useLayoutEffect(() => { if (serverError) box.current?.querySelector('#cb-poll-summary')?.scrollIntoView?.({ block: 'nearest' }); }, [serverError]);
  const focus = (sel: string) => setFocusAt({ sel });

  const errs = pollErrors(question, rows.map((r) => r.value));
  const shown = (code: string) => !!code && (tried || !code.startsWith('usage'));
  const questionError = shown(errs.question) ? t(`clubs.poll_err_${errs.question}`, { max: POLL.QUESTION }) : '';
  const optionErrors = errs.options.map(({ code, dupOf }) => (shown(code) ? t(`clubs.poll_err_${code}`, { n: dupOf + 1, max: code === 'too_many' ? POLL.MAX : POLL.OPTION }) : ''));
  const twins = new Set(errs.options.map((e) => e.dupOf));
  const bad = [
    ...(questionError ? [{ id: 'cb-question', label: t('clubs.poll_err_ref_question') }] : []),
    ...optionErrors.flatMap((text, i) => (text ? [{ id: `cb-opt-${i}`, label: t('clubs.poll_err_ref_option', { n: i + 1 }) }] : [])),
  ];
  const summary = tried && (bad.length > 0 || !!serverError);

  const add = () => { setRows([...rows, newRow('')]); focus(`#cb-opt-${rows.length}`); };
  const move = (i: number, by: -1 | 1) => {
    const next = [...rows];
    const j = i + by;
    [next[i], next[j]] = [next[j]!, next[i]!];
    setRows(next);
    const atEnd = j === (by < 0 ? 0 : next.length - 1); // that button is disabled now
    focus(atEnd ? `#cb-opt-${j}` : `.cb-opt:nth-child(${j + 1}) [data-move="${by < 0 ? 'up' : 'down'}"]`);
  };
  const remove = (i: number) => { setRows(rows.filter((_, k) => k !== i)); focus(`#cb-opt-${Math.min(i, rows.length - 2)}`); };
  const onEnter = (e: KeyboardEvent, i: number) => {
    if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
    e.preventDefault(); // Enter in an option never publishes
    if (i < rows.length - 1) focus(`#cb-opt-${i + 1}`);
    else if (rows.length < POLL.MAX) add();
  };
  const submit = async (e: Event) => {
    e.preventDefault();
    if (busy) return;
    setTried(true);
    setServerError('');
    const at = errs.options.findIndex((o) => o.code);
    if (errs.question || at >= 0) { focus(errs.question ? '#cb-question' : `#cb-opt-${at}`); return; }
    setBusy(true);
    try { setServerError(await onPublish(question, rows.map((r) => r.value))); } finally { setBusy(false); }
  };
  const close = () => box.current?.close();
  const tool = (act: 'up' | 'down' | 'remove', icon: string, label: string, disabled: boolean, onClick: () => void) => (
    <button type="button" class="cl-ib" data-move={act} aria-label={label} title={label} disabled={disabled} onClick={onClick}>{ic(icon)}</button>
  );

  return (
    <Sheet id="cb-poll-editor" cls="cb-sheet--wide cl-editor" labelledBy="cb-poll-heading" box={box} focus="#cb-question" onDismiss={onDismiss}>
      <form id="cb-poll-form" class="cb-sheet__in" noValidate onSubmit={submit} onInput={() => setServerError('')}>
        <div class="cb-sheet__grip" />
        <div class="cb-sheet__head"><h3 id="cb-poll-heading">{t('clubs.poll_sheet_title')}</h3><button type="button" class="cl-ib" id="cb-poll-x" aria-label={t('clubs.close')} title={t('clubs.close')} onClick={close}>{ic('x')}</button></div>
        {/* role=alert stays mounted and unchanged errors leave its nodes alone, so typing does not repeat it */}
        <div class="cb-summary" id="cb-poll-summary" role="alert" hidden={!summary}>
          {summary && <>{ic('warning')}<div>
            {bad.length ? <><span>{t('clubs.poll_err_summary', { n: bad.length })}</span>
              <ul>{bad.map(({ id, label }) => <li key={id}><a href={`#${id}`} onClick={(e) => { e.preventDefault(); focus(`#${id}`); }}>{label}</a></li>)}</ul></> : serverError}
          </div></>}
        </div>
        <div class="cb-field">
          <span class="cb-field__top"><label for="cb-question">{t('clubs.question')}</label><small id="cb-question-n">{question.length}/{POLL.QUESTION}</small></span>
          <input id="cb-question" class="cb-in" maxLength={POLL.QUESTION} autoComplete="off" value={question} onInput={(e) => setQuestion(e.currentTarget.value)}
            aria-invalid={!!questionError} aria-describedby={questionError ? 'cb-question-err' : undefined} />
          <FieldError id="cb-question-err" text={questionError} />
        </div>
        <div class="cb-field">
          <span class="cb-field__top"><span id="cb-opts-label">{t('clubs.options')}</span><small id="cb-options-n">{rows.length}/{POLL.MAX}</small></span>
          <ol id="cb-options" class="cb-opts" aria-labelledby="cb-opts-label">
            {rows.map(({ key, value }, i) => {
              const name = `${t('clubs.option')} ${i + 1}`;
              const error = optionErrors[i]!;
              return (
                <li key={key} class="cb-opt">
                  <span class="cb-opt__n" aria-hidden="true">{i + 1}</span>
                  <span class="cb-opt__field">
                    <input id={`cb-opt-${i}`} class="cb-in" maxLength={POLL.OPTION} autoComplete="off" placeholder={name} aria-label={name} value={value}
                      aria-invalid={!!error || twins.has(i)} aria-describedby={error ? `cb-opt-err-${i}` : undefined}
                      onInput={(e) => { const v = e.currentTarget.value; setRows(rows.map((r) => (r.key === key ? { key, value: v } : r))); }} onKeyDown={(e) => onEnter(e, i)} />
                    <small class="cb-opt__count" aria-hidden="true">{value.length}/{POLL.OPTION}</small>
                  </span>
                  <span class="cb-opt__btns">
                    {tool('up', 'arrow-up', t('clubs.move_up'), i === 0, () => move(i, -1))}
                    {tool('down', 'arrow-down', t('clubs.move_down'), i === rows.length - 1, () => move(i, 1))}
                    {tool('remove', 'x', t('clubs.remove_option'), rows.length <= POLL.MIN, () => remove(i))}
                  </span>
                  <FieldError id={`cb-opt-err-${i}`} text={error} />
                </li>
              );
            })}
          </ol>
          {rows.length < POLL.MAX && <Button small icon="plus-circle" id="cb-add-option" onClick={add}>{t('clubs.add_option')}</Button>}
        </div>
        <div class="cb-preview" id="cb-poll-preview">
          <span class="cb-preview__label">{t('clubs.preview')}</span>
          <div class="cb-poll"><div class="cb-poll__q cb-chat__text">{question || '…'}</div>
            <div class="cb-poll__opts">{rows.filter((r) => r.value.trim()).map((r) => <button key={r.key} type="button" class="cb-poll__opt" disabled style={{ '--pct': '0%' }}><span class="cb-poll__label">{r.value}</span><span class="cb-poll__n">{t('clubs.poll_votes', { n: 0 })}</span></button>)}</div></div>
        </div>
        <p class="cb-warn">{t('clubs.poll_note')}</p>
        <div class="cb-sheet__foot"><Button type="submit" variant="primary" disabled={busy}>{t('clubs.publish_poll')}</Button><Button id="cb-poll-cancel" onClick={close}>{t('clubs.cancel_draft')}</Button></div>
      </form>
    </Sheet>
  );
}
