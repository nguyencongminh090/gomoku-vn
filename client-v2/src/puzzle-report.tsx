/** puzzle-report.tsx — #666: a member reports a public puzzle to the reviewers, once. Mount with key = puzzle id. */
import { useState } from 'preact/hooks';
import { t } from './i18n';
import { puzzleApiError } from './puzzle-kit';
import { Button, DialogButton, Modal } from './ui';

const REASONS = ['wrong_answer', 'wrong_prompt', 'duplicate', 'offensive_title', 'other'] as const;
type Reason = (typeof REASONS)[number];

export function PuzzleReport({ puzzleId, reported }: { puzzleId: string; reported: boolean }) {
  const [done, setDone] = useState(reported);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<Reason>('wrong_answer');
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function send() {
    if (busy) return;
    if (reason === 'other' && !note.trim()) { setErr(t('puzzles.rp_need_note')); return; }
    setBusy(true);
    setErr('');
    try {
      const res = await fetch(`/api/puzzles/${encodeURIComponent(puzzleId)}/report`, {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason, note: note.trim() }),
      });
      const data = await res.json().catch(() => ({})) as { code?: string };
      if (res.ok || data.code === 'PUZZLE_REPORTED') { setDone(true); setOpen(false); }
      else setErr(puzzleApiError(data, t('puzzles.error'), t));
    } catch {
      setErr(t('puzzles.error'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div id="pz-report">
      {done
        ? <p id="pz-report-done" class="pz-help" role="status">{t('puzzles.rp_done')}</p>
        : <Button id="pz-report-btn" variant="quiet" onClick={() => setOpen(true)}>{t('puzzles.rp_btn')}</Button>}
      {open && (
        <Modal id="pz-report-dialog" title={t('puzzles.rp_title')} closeLabel={t('common.close_x')} noValidate onClose={() => setOpen(false)} onSubmit={() => void send()}
          actions={<><DialogButton kind="cancel" onClick={() => setOpen(false)}>{t('modal.btn_cancel')}</DialogButton><DialogButton type="submit" id="pz-report-send" disabled={busy}>{t('puzzles.rp_send')}</DialogButton></>}>
          <fieldset class="pz-radios">
            <legend>{t('puzzles.rp_why')}</legend>
            {REASONS.map((r) => (
              <label key={r} class="pz-radio">
                <input type="radio" name="pz-report-reason" value={r} checked={reason === r} onChange={() => { setReason(r); setErr(''); }} />
                <span>{t(`puzzles.rp_${r}`)}</span>
              </label>
            ))}
          </fieldset>
          <label class="pz-report-note">
            <span>{t(reason === 'other' ? 'puzzles.rp_note_required' : 'puzzles.rp_note')}</span>
            <textarea id="pz-report-note" rows={2} maxLength={200} value={note} onInput={(e) => { setNote(e.currentTarget.value); setErr(''); }} />
          </label>
          <p id="pz-report-error" class="pz-result is-wrong" role="alert" hidden={!err}>{err}</p>
          <p class="muted small">{t('puzzles.rp_privacy')}</p>
        </Modal>
      )}
    </div>
  );
}
