/** #655: the built dictionary keeps only listed prefixes; the confirm dialog's own texts must be in it. */
import { describe, expect, it } from 'vitest';
import { setLang, t } from '../src/i18n';

describe('confirm dialog texts', () => {
  it.each(['vi', 'en'] as const)('are shipped in %s', async (l) => {
    await setLang(l);
    for (const key of ['confirm.title', 'confirm.ok', 'modal.btn_cancel', 'common.close_x']) expect(t(key)).not.toBe(key);
  });
});
