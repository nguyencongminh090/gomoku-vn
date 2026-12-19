/**
 * confirm-dialog.tsx — #655: the site's replacement for window.confirm(). `await confirmDialog({ message })` resolves
 * true (confirm) or false (cancel / Esc / scrim). One <ConfirmHost/> is mounted in App(); a second call while one is
 * open resolves the first with false.
 */
import { signal } from '@preact/signals';
import { t } from './i18n';
import { DialogButton, Modal } from './ui';

type Ask = { info?: boolean; title?: string; message: string; confirmLabel?: string; danger?: boolean; done: (ok: boolean) => void };
const open = signal<Ask | null>(null);

export function confirmDialog(o: { title?: string; message: string; confirmLabel?: string; danger?: boolean }): Promise<boolean> {
  open.value?.done(false);
  return new Promise<boolean>((resolve) => { open.value = { ...o, done: resolve }; });
}

/** window.alert() replacement: one OK button. */
export function alertDialog(message: string, title?: string): Promise<void> {
  open.value?.done(false);
  return new Promise<void>((resolve) => { open.value = { info: true, title, message, done: () => resolve() }; });
}

export function ConfirmHost() {
  const a = open.value;
  if (!a) return null;
  const close = (ok: boolean) => { if (open.value === a) open.value = null; a.done(ok); };
  return (
    <Modal title={a.title ?? t('confirm.title')} closeLabel={t('common.close_x')} onClose={() => close(false)} testid="confirm-dialog"
      actions={<>{!a.info && <DialogButton kind="cancel" onClick={() => close(false)}>{t('modal.btn_cancel')}</DialogButton>}<DialogButton kind={a.danger ? 'danger' : 'confirm'} data-testid="confirm-yes" onClick={() => close(true)}>{a.confirmLabel ?? t('confirm.ok')}</DialogButton></>}>
      <p>{a.message}</p>
    </Modal>
  );
}
