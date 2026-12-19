/** #655 test support: mount the site's real confirm dialog and answer it like a user. */
import { render } from 'preact';
import { ConfirmHost } from '../src/confirm-dialog';

export function mountConfirmHost(): void {
  let el = document.getElementById('confirm-root');
  if (!el) { el = document.createElement('div'); el.id = 'confirm-root'; document.body.appendChild(el); }
  render(<ConfirmHost />, el);
}
export const confirmOpen = (): boolean => !!document.querySelector('[data-testid=confirm-dialog]');
/** Click OK (or Cancel) on the open dialog; `flush` is the test's own settle function. */
export async function answerConfirm(flush: () => Promise<unknown>, ok = true): Promise<void> {
  await flush();
  const b = document.querySelector<HTMLElement>(ok ? '[data-testid=confirm-yes]' : '[data-testid=confirm-dialog] .btn-cancel');
  if (!b) throw new Error('no confirm dialog open');
  b.click();
  await flush();
}
